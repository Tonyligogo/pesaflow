package expo.modules.pesaflowsms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.util.Log
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** Runs in the default app process without starting React Native or the financial database. */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val ctx = context.applicationContext
        val capturedAt = System.currentTimeMillis()
        // No PDU decoding unless the user opted in and permission is still granted.
        val message = try {
            if (!SmsCaptureSettings.isActive(ctx)) return
            val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
            val assembled = parts.map { part ->
                // Malformed/null PDUs are not silently skipped.
                if (part == null) return
                SmsPart(part.originatingAddress, part.messageBody)
            }
            PendingMessageFilter.assemble(assembled) ?: return
        } catch (_: Exception) {
            Log.w(TAG, "SMS capture could not decode the broadcast.")
            return
        }
        // Disk I/O and Keystore operations must not block the broadcast main thread.
        val pending = goAsync()
        try {
            executor.execute {
                try {
                    if (SmsCaptureSettings.enqueueIfEnabled(ctx, message, capturedAt)) {
                        Log.d(TAG, "Supported SMS queued.")
                        // Only a committed encrypted write may wake the JS consumer.
                        PendingMessageEvents.signal()
                    }
                } catch (_: Exception) {
                    // Never log message text, sender, reference, ID, or throwable details.
                    Log.w(TAG, "SMS capture could not persist a message.")
                } finally {
                    pending.finish()
                }
            }
        } catch (_: Exception) {
            pending.finish()
            Log.w(TAG, "SMS capture worker unavailable.")
        }
    }

    companion object {
        private const val TAG = "PesaFlowSms"
        // Accepted financial messages are normally infrequent; keep work serial and bounded.
        // The idle worker exits. Android still enforces its broadcast execution deadline.
        private val executor = ThreadPoolExecutor(1, 1, 30L, TimeUnit.SECONDS,
            ArrayBlockingQueue<Runnable>(16)).apply { allowCoreThreadTimeOut(true) }
    }
}

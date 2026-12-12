package expo.modules.pesaflowsms

import android.Manifest
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import org.json.JSONObject

/** Capture consent is distinct from both queue availability and OS permission.
 * A4 is development-only. A6 will replace the debug gate with production consent UI.
 * All writes and capture commits share a lock so disabling capture cannot race a queued write.
 */
internal object SmsCaptureSettings {
    private val lock = Any()
    private const val PREFS = "pesaflow_sms_capture_v1"
    private const val ENABLED = "enabled"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun debug(context: Context) = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    private fun granted(context: Context) = context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    private fun enabled(context: Context) = prefs(context).getBoolean(ENABLED, false)
    private fun canCapture(context: Context) = debug(context) && granted(context) && enabled(context)

    fun status(context: Context): String = synchronized(lock) {
        JSONObject().put("developmentBuild", debug(context))
            .put("permissionGranted", granted(context))
            .put("captureEnabled", enabled(context))
            .put("active", canCapture(context)).toString()
    }

    fun setEnabled(context: Context, value: Boolean): String = synchronized(lock) {
        if (value) {
            check(debug(context)) { "SMS capture is development-only in Phase A4." }
            check(granted(context)) { "SMS permission is not granted." }
        }
        check(prefs(context).edit().putBoolean(ENABLED, value).commit()) { "Could not save capture preference." }
        status(context)
    }

    fun isActive(context: Context): Boolean = canCapture(context)

    fun enqueueIfEnabled(context: Context, message: String, capturedAtMillis: Long): Boolean = synchronized(lock) {
        // Recheck consent/permission immediately before storage; an async receiver may have been waiting.
        if (!canCapture(context)) return@synchronized false
        check(PendingMessageFilter.acceptsContent(message)) { "Unsupported message." }
        PendingMessageStore.live(context).enqueue(message, capturedAtMillis)
        true
    }
}

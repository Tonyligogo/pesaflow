package expo.modules.pesaflowsms

import android.os.Bundle
import android.util.Log
import android.content.Context
import android.content.pm.ApplicationInfo
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PesaFlowSmsModule : Module() {
    private fun context(): Context = appContext.reactContext?.applicationContext
        ?: error("Android application context unavailable.")

    private val queueListener: () -> Unit = {
        try {
            if (appContext.hasActiveReactInstance) {
                sendEvent("onPendingMessagesChanged", Bundle())
            }
        } catch (_: Exception) {
            // A signal is best-effort. The encrypted queue remains the source of truth.
            Log.w("PesaFlowSms", "Could not notify the pending message consumer.")
        }
    }

    override fun definition() = ModuleDefinition {
        // Must match pending-message-source.ts from Phase A2 exactly.
        Name("PesaFlowSms")
        Events("onPendingMessagesChanged")

        // Explicit capability probe: older A4 binaries have an Expo emitter too,
        // but do not declare this event.
        Function("supportsPendingMessagesChangedEvents") { true }

        OnStartObserving("onPendingMessagesChanged") {
            PendingMessageEvents.add(queueListener)
            // Catch up after the listener attaches, including a write racing initial scan.
            PendingMessageEvents.signal()
        }
        OnStopObserving("onPendingMessagesChanged") {
            PendingMessageEvents.remove(queueListener)
        }
        OnDestroy {
            PendingMessageEvents.remove(queueListener)
        }

        AsyncFunction("getPendingMessages") {
            PendingMessageStore.live(context()).list()
        }

        AsyncFunction("removePendingMessage") { id: String ->
            PendingMessageStore.live(context()).remove(id)
            true
        }

        AsyncFunction("getCaptureStatus") {
            SmsCaptureSettings.status(context())
        }

        AsyncFunction("setCaptureEnabled") { enabled: Boolean ->
            SmsCaptureSettings.setEnabled(context(), enabled)
        }

        // No general enqueue API.
        // Even if this method exists in a release binary, the native guard denies it.
        AsyncFunction("runStorageSelfTest") {
            val ctx = context()
            check(ctx.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
                "Storage self-test is only available in debuggable builds."
            }
            PendingMessageStore.selfTest(ctx)
        }
    }
}

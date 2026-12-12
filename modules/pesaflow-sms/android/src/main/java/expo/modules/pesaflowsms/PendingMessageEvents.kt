package expo.modules.pesaflowsms

import android.os.Handler
import android.os.Looper

/** Process-local bridge; the manifest receiver uses the default app process. */
internal object PendingMessageEvents {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val signal = QueueChangeSignal { task -> mainHandler.post { task() } }

    fun add(listener: () -> Unit) = signal.add(listener)
    fun remove(listener: () -> Unit) = signal.remove(listener)
    fun signal() = signal.signal()
}

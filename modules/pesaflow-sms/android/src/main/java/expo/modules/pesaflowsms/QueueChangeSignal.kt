package expo.modules.pesaflowsms

/** Coalesces wake-up hints, never holds SMS content or a queue of events. */
internal class QueueChangeSignal(private val post: (() -> Unit) -> Boolean) {
    private val lock = Any()
    private val listeners = linkedSetOf<() -> Unit>()
    private var scheduled = false

    fun add(listener: () -> Unit) = synchronized(lock) { listeners.add(listener); Unit }
    fun remove(listener: () -> Unit) = synchronized(lock) { listeners.remove(listener); Unit }

    fun signal() {
        synchronized(lock) {
            if (listeners.isEmpty() || scheduled) return
            scheduled = true
        }
        // No React instance is created when nobody is observing.
        val accepted = try { post(::deliver) } catch (_: Exception) { false }
        if (!accepted) synchronized(lock) { scheduled = false }
    }

    private fun deliver() {
        val snapshot = synchronized(lock) {
            // Clear before notifying so a write during delivery schedules another hint.
            scheduled = false
            listeners.toList()
        }
        for (listener in snapshot) {
            if (!synchronized(lock) { listeners.contains(listener) }) continue
            // Listener failure must not stop other listeners or undo a committed write.
            try { listener() } catch (_: Exception) { /* best effort */ }
        }
    }
}

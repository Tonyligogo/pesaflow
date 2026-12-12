package expo.modules.pesaflowsms

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/** Queue shared by the native receiver (A4) and the Expo bridge.
 * All access is serialized in the app's default process. No separate receiver process.
 * The store is internal: only the future receiver may enqueue real messages,
 * after sender/content filtering and capture-consent checks.
 */
internal class PendingMessageStore private constructor(
    private val root: File,
    private val key: PendingMessageKey
) {
    private fun directory(): File {
        if (!root.isDirectory && !root.mkdirs() && !root.isDirectory) {
            throw IOException("Could not open pending queue.")
        }
        return root
    }

    private fun files(): Array<File> = directory().listFiles()
        ?: throw IOException("Could not enumerate pending queue.")

    private fun entryIds(): List<String> = files().mapNotNull { file ->
        when {
            file.name.endsWith(".bin.bak") -> file.name.removeSuffix(".bin.bak")
            file.name.endsWith(".bin") -> file.name.removeSuffix(".bin")
            else -> null // .new is uncommitted, never a pending message
        }
    }.distinct().sorted()

    private fun file(id: String): File = File(directory(), "$id.bin")

    private fun validateId(id: String) {
        require(UUID_PATTERN.matches(id) && UUID.fromString(id).toString() == id) {
            "Invalid pending message identifier."
        }
    }

    private fun validateContent(content: String) {
        require(content.isNotBlank() && content.toByteArray(Charsets.UTF_8).size <= MAX_MESSAGE_BYTES) {
            "Invalid pending message content."
        }
    }

    private fun timestamp(atMillis: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date(atMillis))

    private fun read(file: File): ByteArray = AtomicFile(file).openRead().use { input ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        while (true) {
            val count = input.read(buffer)
            if (count == -1) break
            if (output.size() + count > PendingMessageEncryption.MAX_FILE_BYTES) {
                throw IOException("Pending entry exceeds size limit.")
            }
            output.write(buffer, 0, count)
        }
        output.toByteArray()
    }

    /** Internal only. Phase A4 must filter financial senders and content before calling. */
    fun enqueue(content: String, capturedAtMillis: Long = System.currentTimeMillis()): String =
        synchronized(LOCK) {
            val normalized = content.trim()
            validateContent(normalized)
            require(capturedAtMillis in 0L..253402300799999L) { "Invalid capture timestamp." }
            val ids = entryIds()
            val secret = key.get(allowCreate = ids.isEmpty())
            val id = UUID.randomUUID().toString()
            val path = file(id)
            check(!path.exists() && !File(path.path + ".bak").exists()) { "Queue ID collision." }
            val plain = JSONObject().put("id", id).put("content", normalized)
                .put("capturedAt", timestamp(capturedAtMillis)).toString().toByteArray(Charsets.UTF_8)
            val encoded = try { PendingMessageEncryption.encrypt(secret, id, plain) }
                finally { plain.fill(0) }
            val atomic = AtomicFile(path)
            val stream = atomic.startWrite()
            try {
                stream.write(encoded)
                stream.fd.sync()
                atomic.finishWrite(stream)
            } catch (e: Exception) {
                atomic.failWrite(stream)
                throw e
            }
            // AtomicFile can log a failed rename rather than throw. Verify committed bytes.
            check(read(path).contentEquals(encoded)) { "Pending queue write was not committed." }
            id
        }

    fun list(): String = synchronized(LOCK) {
        val ids = entryIds()
        val messages = mutableListOf<JSONObject>()
        val unreadable = JSONArray()
        // A missing/unavailable key is a scan failure, not an empty queue.
        val secret = if (ids.isNotEmpty()) key.get(allowCreate = false) else null
        for (id in ids) {
            try {
                validateId(id)
                val plain = PendingMessageEncryption.decrypt(checkNotNull(secret), id, read(file(id)))
                val entry = try { JSONObject(String(plain, Charsets.UTF_8)) }
                    finally { plain.fill(0) }
                require(entry.getString("id") == id)
                val content = entry.getString("content")
                validateContent(content)
                val at = entry.getString("capturedAt")
                require(TIMESTAMP_PATTERN.matches(at))
                messages.add(JSONObject().put("id", id).put("content", content).put("capturedAt", at))
            } catch (_: Exception) {
                // Retain corrupt/unreadable records. Do not log their contents or auto-delete.
                unreadable.put(id)
            }
        }
        messages.sortWith(compareBy<JSONObject> { it.getString("capturedAt") }
            .thenBy { it.getString("id") })
        val result = JSONArray()
        messages.forEach { result.put(it) }
        JSONObject().put("messages", result).put("unreadableIds", unreadable).toString()
    }

    fun remove(id: String) = synchronized(LOCK) {
        validateId(id)
        val path = file(id)
        AtomicFile(path).delete()
        // Do not report success when deletion silently failed. An absent ID is success.
        val remaining = files().any { it.name in setOf("$id.bin", "$id.bin.bak", "$id.bin.new") }
        if (remaining) throw IOException("Pending message removal failed.")
    }

    companion object {
        private val LOCK = Any()
        private const val MAX_MESSAGE_BYTES = 8192
        private val UUID_PATTERN = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
        private val TIMESTAMP_PATTERN = Regex("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z")

        fun live(context: Context): PendingMessageStore {
            // Credential-encrypted app-private storage; do not use direct-boot storage.
            val ctx = context.applicationContext
            check(!ctx.isDeviceProtectedStorage) { "Pending queue requires credential storage." }
            return PendingMessageStore(File(ctx.noBackupFilesDir, "pesaflow-pending-messages-v1"),
                PendingMessageKey("pesaflow.sms.pending.v1"))
        }

        /** Isolated debug test; never writes to the real pending queue. */
        fun selfTest(context: Context): String = synchronized(LOCK) {
            val token = UUID.randomUUID().toString()
            val directory = File(context.noBackupFilesDir, "pesaflow-sms-selftest-$token")
            val key = PendingMessageKey("pesaflow.sms.selftest.$token")
            val queue = PendingMessageStore(directory, key)
            val passed = JSONArray()
            fun test(name: String, action: () -> Unit) {
                try { action(); passed.put(name) }
                catch (_: Exception) { error("Storage self-test failed: $name") }
            }
            fun messages() = JSONObject(queue.list()).getJSONArray("messages")
            try {
                test("empty queue") { check(messages().length() == 0) }
                val text = "PESAFLOW-TEST storage only"
                var later = ""
                var earlier = ""
                test("encrypted persistence and chronological order") {
                    later = queue.enqueue(text, 2000L)
                    earlier = queue.enqueue(text, 1000L)
                    val reopened = PendingMessageStore(directory, key)
                    val items = JSONObject(reopened.list()).getJSONArray("messages")
                    check(items.length() == 2 && items.getJSONObject(0).getString("id") == earlier)
                    check(items.getJSONObject(1).getString("content") == text)
                    check(!String(queue.file(later).readBytes(), Charsets.ISO_8859_1).contains(text))
                }
                test("randomized encryption") {
                    val secret = key.get(false)
                    val data = text.toByteArray()
                    check(!PendingMessageEncryption.encrypt(secret, earlier, data)
                        .contentEquals(PendingMessageEncryption.encrypt(secret, earlier, data)))
                }
                test("reject invalid input and IDs") {
                    check(runCatching { queue.enqueue(" ") }.isFailure)
                    check(runCatching { queue.enqueue("x".repeat(8193)) }.isFailure)
                    check(runCatching { queue.remove("../outside") }.isFailure)
                }
                test("ciphertext tampering retained and reported") {
                    val target = queue.file(later)
                    val bytes = target.readBytes()
                    bytes[bytes.lastIndex] = (bytes.last().toInt() xor 1).toByte()
                    target.writeBytes(bytes)
                    val result = JSONObject(queue.list())
                    check(result.getJSONArray("messages").length() == 1)
                    check(result.getJSONArray("unreadableIds").getString(0) == later && target.exists())
                }
                test("idempotent acknowledgement") {
                    queue.remove(earlier); queue.remove(earlier); queue.remove(later)
                    check(messages().length() == 0)
                    check(JSONObject(queue.list()).getJSONArray("unreadableIds").length() == 0)
                }
                test("missing key fails closed") {
                    val id = queue.enqueue(text)
                    key.deleteForSelfTest()
                    check(runCatching { queue.list() }.isFailure)
                    check(runCatching { queue.enqueue(text) }.isFailure)
                    check(queue.file(id).exists())
                    queue.remove(id)
                }
                JSONObject().put("ok", true).put("checks", passed).toString()
            } finally {
                // Only remove isolated test data, never the live queue or its key.
                try { check(directory.deleteRecursively()) { "Self-test cleanup failed." } }
                finally { key.deleteForSelfTest() }
            }
        }
    }
}

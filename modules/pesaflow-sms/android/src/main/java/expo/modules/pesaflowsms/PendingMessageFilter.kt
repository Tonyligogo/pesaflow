package expo.modules.pesaflowsms

/** First privacy gate. Full transaction validation remains in the existing TS parser. */
internal object PendingMessageFilter {
    private const val MAX_BYTES = 8192
    private val senders = setOf("MPESA", "M-PESA")
    private val authentication = Regex("\\b(?:OTP|verification code|one[- ]time (?:password|code))\\b", RegexOption.IGNORE_CASE)
    private val reference = Regex("^[A-Z0-9]{10}\\s+Confirmed\\.", RegexOption.IGNORE_CASE)
    private val amount = Regex("\\bKsh\\s*[0-9]", RegexOption.IGNORE_CASE)

    fun acceptsSender(sender: String?): Boolean =
        sender?.trim()?.let { value -> senders.any { it.equals(value, ignoreCase = true) } } == true

    fun acceptsContent(content: String): Boolean {
        val value = content.trim()
        return value.isNotEmpty() && value.toByteArray(Charsets.UTF_8).size <= MAX_BYTES &&
            !authentication.containsMatchIn(value) && reference.containsMatchIn(value) && amount.containsMatchIn(value)
    }

    /** Android delivers the multipart PDUs together, in message order. Never trim individual parts. */
    fun assemble(parts: List<SmsPart>): String? {
        if (parts.isEmpty()) return null
        val first = parts.first().sender?.trim() ?: return null
        if (!acceptsSender(first)) return null
        val content = StringBuilder()
        for (part in parts) {
            if (!acceptsSender(part.sender) || !first.equals(part.sender?.trim(), ignoreCase = true)) return null
            val body = part.body ?: return null
            if (body.isEmpty() || body.length > MAX_BYTES - content.length) return null
            content.append(body)
        }
        val message = content.toString().trim()
        return message.takeIf(::acceptsContent)
    }
}

internal data class SmsPart(val sender: String?, val body: String?)

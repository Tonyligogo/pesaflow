package expo.modules.pesaflowsms

import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Versioned authenticated ciphertext. Never supplies an IV for encryption. */
internal object PendingMessageEncryption {
    private const val VERSION: Byte = 1
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private const val TAG_BYTES = TAG_BITS / 8
    internal const val MAX_FILE_BYTES = 64 * 1024

    private fun aad(id: String): ByteArray =
        "PesaFlowSms:pending:v1:$id".toByteArray(Charsets.UTF_8)

    fun encrypt(key: SecretKey, id: String, plaintext: ByteArray): ByteArray {
        require(plaintext.size <= MAX_FILE_BYTES - 1 - IV_BYTES - TAG_BYTES)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = cipher.iv
        check(iv.size == IV_BYTES) { "Unexpected encryption nonce length." }
        cipher.updateAAD(aad(id))
        return byteArrayOf(VERSION) + iv + cipher.doFinal(plaintext)
    }

    fun decrypt(key: SecretKey, id: String, encoded: ByteArray): ByteArray {
        require(encoded.size in (1 + IV_BYTES + TAG_BYTES)..MAX_FILE_BYTES)
        require(encoded[0] == VERSION) { "Unsupported queue format." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key,
            GCMParameterSpec(TAG_BITS, encoded.copyOfRange(1, 1 + IV_BYTES)))
        cipher.updateAAD(aad(id))
        return cipher.doFinal(encoded, 1 + IV_BYTES, encoded.size - 1 - IV_BYTES)
    }
}

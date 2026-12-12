package expo.modules.pesaflowsms

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** Accessed only under PendingMessageStore's process-wide lock. */
internal class PendingMessageKey(private val alias: String) {
    private fun store(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    fun get(allowCreate: Boolean): SecretKey {
        val ks = store()
        if (ks.containsAlias(alias)) {
            return ks.getKey(alias, null) as? SecretKey
                ?: error("Pending queue key unavailable.")
        }
        // Do not silently replace the key when encrypted records already exist.
        check(allowCreate) { "Pending queue key unavailable." }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            .apply {
                init(KeyGenParameterSpec.Builder(alias,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setKeySize(256)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setRandomizedEncryptionRequired(true)
                    // Background capture after first device unlock needs a key
                    // that does not prompt for biometrics for every message.
                    .setUserAuthenticationRequired(false)
                    .build())
            }.generateKey()
    }

    fun deleteForSelfTest() { store().deleteEntry(alias) }
}

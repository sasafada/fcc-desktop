package app.fcc.ai

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Cifra as chaves que o app guarda (GitHub, voz, conexões). A chave mestra mora no cofre do Android (Keystore) e não sai
 * do aparelho: copiar os arquivos do app não basta para ler. Aparelho com Keystore defeituoso: guarda como antes.
 */
object Segredo {
    private const val ALIAS = "sasa.segredos"
    private const val MARK = "k1:"
    private val seen = ConcurrentHashMap<String, String>()

    @Synchronized private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        }.generateKey()
    }

    fun sealed(v: String) = v.startsWith(MARK)

    fun seal(v: String): String {
        if (v.isEmpty() || sealed(v)) return v
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key())
            val out = MARK + java.util.Base64.getEncoder().encodeToString(c.iv + c.doFinal(v.toByteArray()))
            if (raw(out) != v) v else out.also { seen[it] = v }          // só troca se conseguir ler de volta
        } catch (e: Exception) { android.util.Log.w("fcc", "cofre: ${e.javaClass.simpleName}"); v }
    }

    /** Texto original; "" quando não dá mais para ler (a pessoa conecta de novo). */
    fun open(v: String): String {
        if (!sealed(v)) return v
        seen[v]?.let { return it }
        for (n in 0..2) try { return raw(v).also { seen[v] = it } }
            catch (_: javax.crypto.AEADBadTagException) { return "" }
            catch (_: Exception) { try { Thread.sleep(150) } catch (_: InterruptedException) {} }   // o serviço de chaves às vezes demora a responder
        return ""
    }

    private fun raw(v: String): String {
        val b = java.util.Base64.getDecoder().decode(v.substring(MARK.length)); val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12)); return String(c.doFinal(b, 12, b.size - 12))
    }

    fun read(p: android.content.SharedPreferences, name: String): String {
        val v = p.getString(name, "").orEmpty(); if (v.isEmpty() || sealed(v)) return open(v)
        val s = seal(v); if (s != v) p.edit().putString(name, s).apply(); return v          // veio de uma versão anterior
    }
}

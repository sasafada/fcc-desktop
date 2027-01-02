package app.fcc.ai

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.zip.InflaterInputStream
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Arquivos do app (interface, habilidades, kits) cifrados em assets/sasa.bin por scripts/proteger.js.
 * A chave sai da assinatura do APK: se alguém mudar e assinar de novo com outra chave, o arquivo não abre.
 * Sem o sasa.bin (compilação simples, sem proteção), lê os assets normais.
 */
object Cofre {
    class Alterado : Exception("Esta cópia do app foi alterada.")

    private const val FILE = "sasa.bin"
    @Volatile private var files: Map<String, ByteArray>? = null

    fun open(ctx: Context, path: String): InputStream {
        val m = load(ctx); if (m.isEmpty()) return ctx.assets.open(path)
        return ByteArrayInputStream(m[path] ?: return ctx.assets.open(path))
    }

    /** Nomes dos arquivos de uma pasta. */
    fun list(ctx: Context, dir: String): List<String> {
        val m = load(ctx); if (m.isEmpty()) return ctx.assets.list(dir).orEmpty().toList()
        return m.keys.filter { it.startsWith("$dir/") }.map { it.removePrefix("$dir/") }.filter { '/' !in it }
    }

    /** Confere a cópia. Lança [Alterado] quando a assinatura não é a original. */
    @Synchronized fun load(ctx: Context): Map<String, ByteArray> {
        files?.let { return it }
        val raw = try { ctx.assets.open(FILE).use { it.readBytes() } } catch (_: java.io.FileNotFoundException) { null }
        val m = if (raw == null) emptyMap() else signers(ctx).firstNotNullOfOrNull { try { decode(raw, it) } catch (_: java.security.GeneralSecurityException) { null } } ?: throw Alterado()
        files = m; return m
    }

    @Suppress("DEPRECATION")
    private fun signers(ctx: Context): List<ByteArray> {
        val pm = ctx.packageManager
        val s = if (Build.VERSION.SDK_INT >= 28) pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
            else pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures
        return s.orEmpty().map { it.toByteArray() }
    }

    /** "SASA1" + sal (16) + iv (12) + AES-GCM de um deflate com [tamanho do nome][nome][tamanho][dados]… */
    internal fun decode(raw: ByteArray, cert: ByteArray): Map<String, ByteArray> {
        if (raw.size < 49 || String(raw, 0, 5, Charsets.US_ASCII) != "SASA1") throw java.security.GeneralSecurityException("formato")
        val key = MessageDigest.getInstance("SHA-256").run { update("sasa-ai/cofre/1".toByteArray()); update(raw, 5, 16); update(cert); digest() }
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, raw, 21, 12))
        val out = HashMap<String, ByteArray>()
        DataInputStream(InflaterInputStream(ByteArrayInputStream(c.doFinal(raw, 33, raw.size - 33))).buffered()).use { d ->
            repeat(d.readInt()) { val n = ByteArray(d.readUnsignedShort()).also(d::readFully); out[String(n)] = ByteArray(d.readInt()).also(d::readFully) }
        }
        return out
    }
}

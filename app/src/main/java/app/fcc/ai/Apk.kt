package app.fcc.ai

import com.android.apksig.ApkSigner
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.PKCS8EncodedKeySpec
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Transforma um jogo ou site pronto em um APK instalável, no próprio celular: pega o molde (assets/apk/molde.apk,
 * gerado por scripts/molde-apk), troca pacote, nome, versão, orientação e ícone, põe os arquivos e assina.
 */
object Apk {
    class Icon(val legacy: ByteArray, val back: ByteArray, val front: ByteArray)
    /** orientation: 1 em pé, 6 deitada, -1 livre. */
    class Info(val pkg: String, val name: String, val code: Int, val orientation: Int, val game: Boolean, val start: String, val icon: Icon?)

    private const val ATTR_CODE = 0x0101021b
    private const val ATTR_ORIENTATION = 0x0101001e

    fun build(template: InputStream, files: Sequence<Pair<String, File>>, info: Info, keyDir: File, out: File) {
        val raw = File(out.path + ".tmp")
        try {
            ZipOutputStream(raw.outputStream().buffered()).use { z ->
                val parts = LinkedHashMap<String, ByteArray>()
                ZipInputStream(template).use { t -> while (true) { val e = t.nextEntry ?: break; parts[e.name] = t.readBytes() } }
                // o Android exige esta tabela sem compressão e em posição múltipla de 4: sendo a primeira do zip, os dados começam no byte 44
                stored(z, "resources.arsc", parts.remove("resources.arsc") ?: error("molde incompleto"))
                for ((n, b) in parts) {
                    when {
                        n == "AndroidManifest.xml" -> put(z, n, manifest(b, info))
                        info.icon != null && n.endsWith("/icone.png") -> put(z, n, info.icon.legacy)
                        info.icon != null && n.endsWith("/fundo.png") -> put(z, n, info.icon.back)
                        info.icon != null && n.endsWith("/frente.png") -> put(z, n, info.icon.front)
                        else -> put(z, n, b)
                        }
                }
                put(z, "assets/inicio", info.start.toByteArray())
                if (info.game) put(z, "assets/jogo", ByteArray(0))
                for ((path, f) in files) { z.putNextEntry(ZipEntry("assets/www/$path")); f.inputStream().use { it.copyTo(z) }; z.closeEntry() }
            }
            val (key, cert) = signer(keyDir)
            ApkSigner.Builder(listOf(ApkSigner.SignerConfig.Builder("sasa", key, listOf(cert)).build()))
                .setInputApk(raw).setOutputApk(out).setMinSdkVersion(24)
                .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true).setV4SigningEnabled(false).build().sign()
            check(aligned(out)) { "o arquivo saiu desalinhado" }
        } catch (e: Throwable) { out.delete(); throw e } finally { raw.delete() }
    }

    private fun aligned(f: File): Boolean = java.io.RandomAccessFile(f, "r").use { r ->
        val h = ByteArray(44).also { r.readFully(it) }; val b = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN)
        String(h, 30, 14) == "resources.arsc" && b.getShort(8).toInt() == 0 && (30 + b.getShort(26) + b.getShort(28)) % 4 == 0
    }

    private fun put(z: ZipOutputStream, name: String, b: ByteArray) { z.putNextEntry(ZipEntry(name)); z.write(b); z.closeEntry() }
    private fun stored(z: ZipOutputStream, name: String, b: ByteArray) {
        z.putNextEntry(ZipEntry(name).apply { method = ZipEntry.STORED; size = b.size.toLong(); compressedSize = size; crc = CRC32().apply { update(b) }.value }); z.write(b); z.closeEntry()
    }

    // ------------------------------------------------------------------ AndroidManifest binário
    private fun manifest(b: ByteArray, i: Info): ByteArray {
        val x = strings(b) { s -> when (s) { "SASA_NOME" -> i.name; "SASA_VERSAO" -> "1.${i.code}"; "app.sasa.molde" -> i.pkg; else -> s } }
        setInt(x, ATTR_CODE, i.code); setInt(x, ATTR_ORIENTATION, i.orientation)
        return x
    }

    /** Refaz a tabela de textos do XML binário (sempre em UTF-16) com as trocas pedidas. */
    internal fun strings(b: ByteArray, swap: (String) -> String): ByteArray {
        val r = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
        val p = 8; require(r.getShort(p).toInt() == 1) { "manifesto inesperado" }
        val size = r.getInt(p + 4); val n = r.getInt(p + 8); val utf8 = r.getInt(p + 16) and 0x100 != 0; val start = p + r.getInt(p + 20)
        require(r.getInt(p + 12) == 0) { "manifesto inesperado" }
        val list = (0 until n).map { k ->
            var o = start + r.getInt(p + 28 + k * 4)
            if (utf8) {
                fun len(): Int { val a = b[o++].toInt() and 255; return if (a and 128 != 0) ((a and 127) shl 8) or (b[o++].toInt() and 255) else a }
                len(); val l = len(); String(b, o, l, Charsets.UTF_8)
            } else {
                var l = r.getShort(o).toInt() and 0xffff; o += 2
                if (l and 0x8000 != 0) { l = ((l and 0x7fff) shl 16) or (r.getShort(o).toInt() and 0xffff); o += 2 }
                String(b, o, l * 2, Charsets.UTF_16LE)
            }
        }.map(swap)
        val data = ByteArrayOutputStream(); val off = IntArray(n)
        fun u16(v: Int) { data.write(v and 255); data.write((v shr 8) and 255) }
        list.forEachIndexed { k, s -> off[k] = data.size(); u16(s.length); data.write(s.toByteArray(Charsets.UTF_16LE)); u16(0) }
        while (data.size() % 4 != 0) data.write(0)
        val pool = ByteBuffer.allocate(28 + n * 4 + data.size()).order(ByteOrder.LITTLE_ENDIAN)
        pool.putShort(1).putShort(28).putInt(pool.capacity()).putInt(n).putInt(0).putInt(0).putInt(28 + n * 4).putInt(0)
        off.forEach { pool.putInt(it) }; pool.put(data.toByteArray())
        val out = ByteBuffer.allocate(b.size - size + pool.capacity()).order(ByteOrder.LITTLE_ENDIAN)
        out.put(b, 0, 8).put(pool.array()).put(b, p + size, b.size - p - size); out.putInt(4, out.capacity())
        return out.array()
    }

    /** Troca o número de um atributo android:* pelo código dele. */
    private fun setInt(b: ByteArray, attr: Int, value: Int) {
        val r = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN); var p = 8; var ids = IntArray(0); var hits = 0
        while (p + 8 <= b.size) {
            val type = r.getShort(p).toInt(); val head = r.getShort(p + 2).toInt(); val size = r.getInt(p + 4)
            if (type == 0x0180) ids = IntArray((size - head) / 4) { r.getInt(p + head + it * 4) }
            if (type == 0x0102) {
                val ext = p + head; val first = ext + (r.getShort(ext + 8).toInt() and 0xffff); val each = r.getShort(ext + 10).toInt(); val count = r.getShort(ext + 12).toInt()
                for (k in 0 until count) { val a = first + k * each; if (ids.getOrNull(r.getInt(a + 4)) == attr) { r.put(a + 15, 0x10); r.putInt(a + 16, value); hits++ } }
            }
            p += size
        }
        check(hits == 1) { "manifesto sem o campo ${attr.toString(16)}" }
    }

    // ------------------------------------------------------------------ chave: uma por instalação, guardada só no app
    @Synchronized private fun signer(dir: File): Pair<PrivateKey, X509Certificate> {
        val k = File(dir, "apk.chave"); val c = File(dir, "apk.cert")
        if (!k.isFile || !c.isFile) {
            val kp = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
            dir.mkdirs(); c.writeBytes(selfSigned(kp.private, kp.public.encoded)); k.writeBytes(kp.private.encoded)
        }
        val key = KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(k.readBytes()))
        return key to CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(c.readBytes())) as X509Certificate
    }

    private fun der(tag: Int, vararg parts: ByteArray): ByteArray {
        val n = parts.sumOf { it.size }
        val len = when { n < 128 -> byteArrayOf(n.toByte()); n < 256 -> byteArrayOf(0x81.toByte(), n.toByte()); else -> byteArrayOf(0x82.toByte(), (n shr 8).toByte(), n.toByte()) }
        return parts.fold(byteArrayOf(tag.toByte()) + len) { a, b -> a + b }
    }

    /** Certificado próprio, válido de 2020 a 2049, como o Android pede para aplicativos. */
    private fun selfSigned(key: PrivateKey, public: ByteArray): ByteArray {
        val alg = der(0x30, byteArrayOf(6, 9, 0x2a, 0x86.toByte(), 0x48, 0x86.toByte(), 0xf7.toByte(), 0x0d, 1, 1, 0x0b), byteArrayOf(5, 0))   // SHA256 com RSA
        val name = der(0x30, der(0x31, der(0x30, byteArrayOf(6, 3, 0x55, 4, 3), der(0x0c, "Criado no Sasa AI".toByteArray()))))
        val serial = der(2, byteArrayOf(0x51) + java.security.SecureRandom().generateSeed(7))
        val body = der(0x30, der(0xa0, der(2, byteArrayOf(2))), serial, alg, name, der(0x30, der(0x17, "200101000000Z".toByteArray()), der(0x17, "491231235959Z".toByteArray())), name, public)
        val sig = Signature.getInstance("SHA256withRSA").apply { initSign(key); update(body) }.sign()
        return der(0x30, body, alg, der(3, byteArrayOf(0) + sig))
    }

    // ------------------------------------------------------------------ dados do projeto
    /** O que faz parte do aplicativo: tudo ao lado da página, menos o que é só do trabalho. */
    fun files(dir: File, pages: String): Sequence<Pair<String, File>> = dir.walkTopDown()
        .onEnter { it == dir || (!it.name.startsWith(".") && it.name != "node_modules" && !(it.parentFile == dir && it.name in setOf("videos", "anexos") && !pages.contains(it.name + "/"))) }
        .filter { it.isFile && !it.name.startsWith(".") && it.extension.lowercase() !in setOf("apk", "zip", "md", "p12", "jks", "keystore", "pem") }
        .map { it.relativeTo(dir).invariantSeparatorsPath to it }

    /** Nome de pacote estável: mesmo projeto, mesmo aplicativo (a versão nova instala por cima). */
    fun packageOf(title: String, seed: String): String {
        val s = java.text.Normalizer.normalize(title.lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("[^a-z0-9]"), "").take(24).trimStart { it.isDigit() }.ifEmpty { "jogo" }
        val h = java.security.MessageDigest.getInstance("SHA-256").digest(seed.toByteArray()).take(4).joinToString("") { "%02x".format(it) }
        return "app.sasa.$s.x$h"
    }

    /** O personagem principal, se for um emoji, vira sugestão de ícone. */
    fun emoji(html: String): String = Regex("heroi\\s*:\\s*(?:\\{[^}]{0,80}?figura\\s*:\\s*)?[\"']([^\"'\\w\\s]{1,12})[\"']").find(html)?.groupValues?.get(1).orEmpty()
    fun landscape(html: String): Boolean {
        if (Obras.isWorld(html)) return true
        val w = Regex("largura\\s*:\\s*(\\d{3,4})").find(html)?.groupValues?.get(1)?.toIntOrNull() ?: return false
        return w > (Regex("altura\\s*:\\s*(\\d{3,4})").find(html)?.groupValues?.get(1)?.toIntOrNull() ?: 640)
    }
}

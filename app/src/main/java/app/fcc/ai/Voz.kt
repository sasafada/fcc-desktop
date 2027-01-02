package app.fcc.ai

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Narração por IA (Gemini) com a chave da própria pessoa, e gravação da voz pelo microfone. */
object Voz {
    private const val BASE = "https://generativelanguage.googleapis.com/v1beta/models/"
    /** A cota é por modelo: se a do primeiro acabar, tenta o segundo. */
    private val MODELS = listOf("gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts")
    private const val CACHE_MAX = 80L * 1024 * 1024

    class Falha(message: String, val quota: Boolean = false, val wait: Int = 0) : IOException(message)

    // ------------------------------------------------------------------ chave
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("fcc", Context.MODE_PRIVATE)
    /** Chave do Gemini já conectada no app para conversar. */
    private fun fccKey(ctx: Context): String = try {
        val l = File(Proot.rootfs(ctx), "root/.fcc/.env").takeIf { it.isFile }?.readLines()?.firstOrNull { it.trim().removePrefix("export ").startsWith("GEMINI_API_KEY=") }
        keyIn(l?.substringAfter('=').orEmpty())
    } catch (_: Exception) { "" }
    fun keyIn(s: String): String = Regex("[A-Za-z0-9_][A-Za-z0-9_.-]{29,}").find(s)?.value.orEmpty()
    private fun key(ctx: Context): String = Segredo.read(prefs(ctx), "voice_key").ifEmpty { if (prefs(ctx).getBoolean("voice_fcc", false)) fccKey(ctx) else "" }

    /** O que a interface pode saber: nunca a chave. */
    fun state(ctx: Context): Map<String, Any?> = mapOf("mode" to prefs(ctx).getString("voice_mode", "phone"), "narrator" to prefs(ctx).getString("voice_narrator", "Puck"),
        "hasKey" to key(ctx).isNotEmpty(), "connected" to fccKey(ctx).isNotEmpty(), "elevenVoice" to prefs(ctx).getString("eleven_voice", ""), "elevenName" to prefs(ctx).getString("eleven_name", ""))

    fun set(ctx: Context, m: Map<String, Any?>): String? {
        val e = prefs(ctx).edit()
        (m["key"] as? String)?.trim()?.let { k -> if (k.isNotEmpty() && keyIn(k) != k) return "Essa chave parece incompleta. Copie de novo."; e.putString("voice_key", Segredo.seal(k)) }
        (m["useConnected"] as? Boolean)?.let { e.putBoolean("voice_fcc", it) }
        (m["narrator"] as? String)?.takeIf { it.matches(Regex("[A-Za-z]{3,20}")) }?.let { e.putString("voice_narrator", it) }
        (m["elevenVoice"] as? String)?.takeIf { it.matches(Regex("[A-Za-z0-9]{8,40}")) }?.let { e.putString("eleven_voice", it).putString("eleven_name", (m["elevenName"] as? String).orEmpty().take(30)) }
        (m["mode"] as? String)?.takeIf { it == "phone" || it == "ai" || it == "eleven" }?.let { e.putString("voice_mode", it) }
        e.commit(); return null
    }

    // ------------------------------------------------------------------ voz por IA
    private fun sha(s: String) = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }

    /** Devolve um WAV. O que já foi gerado fica guardado: repetir o vídeo não gasta de novo. */
    fun speak(ctx: Context, text: String, voice: String, style: String): ByteArray {
        val dir = File(ctx.filesDir, "vozes").apply { mkdirs() }; val f = File(dir, sha("$voice|$style|$text") + ".wav")
        if (f.length() > 44) { f.setLastModified(System.currentTimeMillis()); return f.readBytes() }
        val k = key(ctx); if (k.isEmpty()) throw Falha("Falta a chave do Google para a voz de IA.")
        var last: Falha? = null
        for (model in MODELS) try {
            val wav = call(model, k, text, voice, style)
            val tmp = File(dir, f.name + ".part"); tmp.writeBytes(wav); tmp.renameTo(f); trimCache(dir); return wav
        } catch (e: Falha) { if (last == null || e.wait > 0) last = e; if (!e.quota) throw e }
        throw last!!
    }

    private fun trimCache(dir: File) {
        val l = dir.listFiles().orEmpty().filter { it.name.endsWith(".wav") }.sortedByDescending { it.lastModified() }; var n = 0L
        for (f in l) { n += f.length(); if (n > CACHE_MAX) f.delete() }
    }

    fun body(text: String, voice: String, style: String): String = MiniJson.stringify(mapOf(
        "contents" to listOf(mapOf("role" to "user", "parts" to listOf(mapOf("text" to text, "speech_metadata" to mapOf("style" to style))))),
        "generationConfig" to mapOf("responseModalities" to listOf("AUDIO"), "speechConfig" to mapOf("voiceConfig" to mapOf("voice" to voice)))))

    private fun call(model: String, key: String, text: String, voice: String, style: String): ByteArray {
        val c = URL("$BASE$model:generateContent").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"; c.connectTimeout = 20_000; c.readTimeout = 150_000; c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("x-goog-api-key", key)
            c.outputStream.use { it.write(body(text, voice, style).toByteArray()) }
            val code = c.responseCode
            if (code == 200) return audio(c.inputStream.bufferedReader().use { it.readText() })
            throw problem(code, c.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty())
        } finally { c.disconnect() }
    }

    @Suppress("UNCHECKED_CAST")
    fun problem(code: Int, text: String): Falha {
        val msg = try { ((MiniJson.parse(text) as? Map<String, Any?>)?.get("error") as? Map<String, Any?>)?.get("message") as? String } catch (_: Exception) { null }.orEmpty()
        val wait = Regex("\"retryDelay\"\\s*:\\s*\"(\\d+)").find(text)?.groupValues?.get(1)?.toIntOrNull() ?: 0
        return when {
            code == 429 -> if (text.contains("PerDay", true) || wait == 0 || wait > 70) Falha("O limite de hoje da voz grátis do Google acabou.", true) else Falha("O Google pediu para esperar um pouco.", true, wait + 1)
            code == 400 && Regex("api.?key", RegexOption.IGNORE_CASE).containsMatchIn(msg) || code == 401 || code == 403 -> Falha("O Google não aceitou a chave da voz. Confira em Voz dos vídeos.")
            code == 404 -> Falha("Este modelo de voz não está disponível na sua conta.", true)
            code >= 500 -> Falha("O serviço de voz do Google está fora do ar. Tente daqui a pouco.", true)
            else -> Falha("O Google recusou a narração" + (if (msg.isEmpty()) "." else ": " + msg.take(160)))
        }
    }

    @Suppress("UNCHECKED_CAST")
    fun audio(json: String): ByteArray {
        val r = MiniJson.parse(json) as? Map<String, Any?>; val cand = (r?.get("candidates") as? List<Any?>)?.firstOrNull() as? Map<String, Any?>
        val out = ByteArrayOutputStream(); var rate = 24000; var wav: ByteArray? = null
        for (p in ((cand?.get("content") as? Map<String, Any?>)?.get("parts") as? List<Any?>).orEmpty()) {
            val d = (p as? Map<String, Any?>)?.let { it["inlineData"] ?: it["inline_data"] } as? Map<String, Any?> ?: continue
            val b = android.util.Base64.decode(d["data"] as? String ?: continue, android.util.Base64.DEFAULT)
            Regex("rate=(\\d+)").find((d["mimeType"] ?: d["mime_type"]) as? String ?: "")?.let { rate = it.groupValues[1].toInt() }
            if (b.size > 12 && String(b, 0, 4, Charsets.ISO_8859_1) == "RIFF") { if (wav == null) wav = b } else out.write(b)
        }
        wav?.let { return it }
        if (out.size() < 200) throw Falha("O Google não devolveu áudio para esse texto.")
        return wrap(out.toByteArray(), rate)
    }

    fun wrap(pcm: ByteArray, rate: Int): ByteArray {
        val b = java.nio.ByteBuffer.allocate(44 + pcm.size).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        b.put("RIFF".toByteArray()).putInt(36 + pcm.size).put("WAVEfmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16).put("data".toByteArray()).putInt(pcm.size).put(pcm)
        return b.array()
    }

    // ------------------------------------------------------------------ microfone
    @Volatile private var rec: Thread? = null
    @Volatile private var on = false
    val recording get() = on

    /** Grava até [stop] (no máximo 60 s) e chama [done] com o WAV, ou null se falhou. A permissão já foi dada. */
    @android.annotation.SuppressLint("MissingPermission")
    fun start(done: (ByteArray?) -> Unit): Boolean {
        if (on) return false
        val rate = 44100; val min = android.media.AudioRecord.getMinBufferSize(rate, android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT)
        if (min <= 0) return false
        val a = try { android.media.AudioRecord(android.media.MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT, min * 4) } catch (_: Exception) { return false }
        if (a.state != android.media.AudioRecord.STATE_INITIALIZED) { a.release(); return false }
        on = true
        rec = Thread {
            val out = ByteArrayOutputStream(); val buf = ByteArray(min)
            try {
                a.startRecording()
                while (on && out.size() < rate * 2 * 60) { val n = a.read(buf, 0, buf.size); if (n <= 0) break; out.write(buf, 0, n) }
                a.stop()
            } catch (_: Exception) {} finally { a.release(); on = false }
            done(if (out.size() > rate / 4) wrap(out.toByteArray(), rate) else null)
        }.apply { start() }
        return true
    }
    fun stop() { on = false }
}

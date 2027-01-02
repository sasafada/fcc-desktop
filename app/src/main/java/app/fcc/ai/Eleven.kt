package app.fcc.ai

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** ElevenLabs com a chave da própria pessoa: vozes dos vídeos e áudios pedidos na conversa. */
class Eleven(private val cache: File, private val base: String = "https://api.elevenlabs.io") {
    class Falha(message: String, val model: Boolean = false) : IOException(message)
    private val models = listOf("eleven_v4", "eleven_v3", "eleven_multilingual_v2")

    private fun call(key: String, method: String, path: String, body: Map<String, Any?>? = null): ByteArray {
        val c = URL(base + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method; c.connectTimeout = 20_000; c.readTimeout = 150_000; c.setRequestProperty("xi-api-key", key)
            if (body != null) { c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(MiniJson.stringify(body).toByteArray()) } }
            val code = c.responseCode; if (code in 200..299) return c.inputStream.use { it.readBytes() }
            throw problem(code, c.errorStream?.use { String(it.readBytes()) }.orEmpty())
        } catch (e: Falha) { throw e } catch (_: java.net.SocketTimeoutException) { throw Falha("A ElevenLabs demorou demais para responder.") } catch (_: IOException) { throw Falha("Sem conexão com a ElevenLabs.") } finally { c.disconnect() }
    }

    fun problem(code: Int, text: String): Falha {
        val d = try { (MiniJson.parse(text) as? Map<*, *>)?.get("detail") } catch (_: Exception) { null }; val m = d as? Map<*, *>; val st = ((m?.get("status") ?: m?.get("code")) as? String).orEmpty(); val msg = (m?.get("message") as? String) ?: d as? String ?: ""
        return when {
            "quota" in st -> Falha("Seus créditos da ElevenLabs acabaram.")
            "missing_permissions" in st -> Falha("Sua chave da ElevenLabs não tem permissão para isso. Crie outra com acesso a Text to Speech e Voices.")
            "payment" in st || code == 402 || "free users" in msg.lowercase() -> Falha("Essa voz ou recurso só funciona no plano pago da ElevenLabs. Escolha uma voz padrão.")
            code == 401 -> Falha("A ElevenLabs não aceitou a chave. Copie de novo ou crie outra.")
            "model" in st || "model" in msg.lowercase() -> Falha("Este modelo de voz não está disponível na sua conta.", true)
            code == 404 || "voice_not_found" in st -> Falha("Essa voz não existe mais na sua conta. Escolha outra.")
            code == 429 -> Falha("A ElevenLabs pediu para esperar um pouco. Tente de novo.")
            code >= 500 -> Falha("A ElevenLabs está fora do ar. Tente daqui a pouco.")
            else -> Falha("A ElevenLabs recusou" + (if (msg.isEmpty()) " ($code)." else ": " + msg.take(160)))
        }
    }

    /** Vozes da conta, com as padrão primeiro: são as que funcionam no plano grátis. */
    fun voices(key: String): List<Map<String, Any?>> {
        val r = MiniJson.parse(String(call(key, "GET", "/v2/voices?page_size=100"))) as? Map<*, *>
        return (r?.get("voices") as? List<*>).orEmpty().mapNotNull { it as? Map<*, *> }.mapNotNull { v ->
            val l = v["labels"] as? Map<*, *>; val id = v["voice_id"] as? String ?: return@mapNotNull null
            mapOf("id" to id, "name" to (v["name"] as? String ?: id).substringBefore(" - ").take(24), "fem" to (l?.get("gender") == "female"), "age" to (l?.get("age") ?: ""), "std" to (v["category"] == "premade"))
        }.distinctBy { it["id"] }.sortedBy { if (it["std"] == true) 0 else 1 }.take(60)
    }

    /** Créditos que restam, ou null se a chave não pode ver isso. */
    fun credits(key: String): Long? = try { val r = MiniJson.parse(String(call(key, "GET", "/v1/user/subscription"))) as? Map<*, *>; val a = r?.get("character_limit") as? Long; val b = r?.get("character_count") as? Long; if (a == null || b == null) null else maxOf(0, a - b) } catch (_: Falha) { null }

    private fun sha(s: String) = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    /** MP3 da fala. O que já foi gerado fica guardado: repetir não gasta de novo. */
    fun speak(key: String, text: String, voice: String): ByteArray {
        if (!voice.matches(Regex("[A-Za-z0-9]{8,40}"))) throw Falha("Voz desconhecida."); val t = text.trim(); if (t.isEmpty()) throw Falha("O texto está vazio.")
        cache.mkdirs(); val f = File(cache, "e" + sha("$voice|$t") + ".mp3"); if (f.length() > 500) { f.setLastModified(System.currentTimeMillis()); return f.readBytes() }
        var last: Falha? = null
        for (m in models) try {
            val old = m == "eleven_multilingual_v2"; val b = linkedMapOf<String, Any?>("text" to (if (old) t.replace(Regex("\\[[^\\]]{2,30}\\]\\s*"), "") else t), "model_id" to m); if (!old) b["language_code"] = "pt"
            val a = call(key, "POST", "/v1/text-to-speech/$voice?output_format=mp3_44100_128", b); if (a.size < 500) throw Falha("A ElevenLabs não devolveu áudio.")
            val p = File(f.path + ".part"); p.writeBytes(a); p.renameTo(f); return a
        } catch (e: Falha) { last = e; if (!e.model) throw e }
        throw last!!
    }
    fun sound(key: String, text: String, sec: Double?): ByteArray = call(key, "POST", "/v1/sound-generation?output_format=mp3_44100_128", mapOf("text" to text.take(440)) + (if (sec == null) emptyMap() else mapOf("duration_seconds" to sec.coerceIn(.5, 22.0))))

    // ------------------------------------------------------------------ ferramentas para a IA (MCP)
    private fun tool(n: String, d: String, p: Map<String, Any?>, need: List<String>, read: Boolean) = mapOf("name" to n, "description" to d, "inputSchema" to mapOf("type" to "object", "properties" to p, "required" to need), "annotations" to mapOf("readOnlyHint" to read))
    private fun str(d: String) = mapOf("type" to "string", "description" to d)
    private val list = listOf(
        tool("listar_vozes", "Lista as vozes disponíveis na conta (nome, gênero, idade).", emptyMap(), emptyList(), true),
        tool("saldo", "Mostra quantos créditos restam. Cada letra falada gasta cerca de 1 crédito.", emptyMap(), emptyList(), true),
        tool("gerar_fala", "Transforma texto em um áudio MP3 com voz natural e entrega o arquivo para a pessoa na conversa. Gasta créditos: gere uma vez só, com o texto final. Aceita marcações de emoção em inglês, como [excited], [sad], [whispers].", mapOf("texto" to str("Texto a ser falado, até 3000 letras"), "voz" to str("Nome de uma voz de listar_vozes (opcional)"), "arquivo" to str("Nome curto do arquivo (opcional)")), listOf("texto"), false),
        tool("gerar_efeito", "Cria um efeito sonoro curto em MP3 a partir de uma descrição em inglês. Gasta créditos.", mapOf("descricao" to str("O som, em inglês"), "segundos" to mapOf("type" to "number", "description" to "De 0.5 a 22 (opcional)"), "arquivo" to str("Nome curto do arquivo (opcional)")), listOf("descricao"), false))

    fun mcp(m: Map<String, Any?>, key: String, narrator: String, dir: File): Map<String, Any?> = when (m["method"]) {
        "initialize" -> mapOf("protocolVersion" to ((m["params"] as? Map<*, *>)?.get("protocolVersion") ?: "2025-06-18"), "capabilities" to mapOf("tools" to emptyMap<String, Any?>()), "serverInfo" to mapOf("name" to "elevenlabs", "version" to "1"))
        "ping" -> emptyMap()
        "tools/list" -> mapOf("tools" to list)
        "tools/call" -> { val p = m["params"] as? Map<*, *>; val a = p?.get("arguments") as? Map<*, *> ?: emptyMap<String, Any?>(); mapOf("content" to listOf(mapOf("type" to "text", "text" to run(p?.get("name") as? String ?: "", a, key, narrator, dir))), "isError" to false) }
        else -> throw Falha("Método desconhecido.")
    }
    private fun run(n: String, a: Map<*, *>, key: String, narrator: String, dir: File): String {
        fun s(k: String) = (a[k] as? String).orEmpty().trim()
        fun save(b: ByteArray, name: String): String {
            val d = File(dir, "audios"); if (!d.canonicalPath.startsWith(dir.canonicalPath + File.separator)) throw Falha("Pasta inválida."); d.mkdirs()
            val c = java.text.Normalizer.normalize(name.removeSuffix(".mp3"), java.text.Normalizer.Form.NFD).lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').take(40).trim('-').ifEmpty { "audio" }; var f = File(d, "$c.mp3"); var i = 2; while (f.exists()) f = File(d, "$c-${i++}.mp3"); f.writeBytes(b)
            return "Pronto: audios/${f.name}. O aplicativo já mostra o áudio com botão de tocar; não cole links nem repita o texto."
        }
        return when (n) {
            "listar_vozes" -> voices(key).joinToString("\n") { "${it["name"]} (${if (it["fem"] == true) "feminina" else "masculina"}, ${it["age"]}${if (it["std"] == true) "" else ", pode exigir plano pago"})" }.ifEmpty { "Nenhuma voz na conta." }
            "saldo" -> credits(key)?.let { "Restam $it créditos." } ?: "A chave não permite ver o saldo."
            "gerar_fala" -> { val t = s("texto"); if (t.length > 3000) throw Falha("Texto longo demais: ${t.length} letras, o máximo é 3000. Divida em partes."); val want = s("voz"); val v = if (want.isEmpty() && narrator.isNotEmpty()) narrator else { val l = voices(key); (l.find { it["id"] == want || (it["name"] as String).equals(want, true) } ?: if (want.isEmpty()) l.firstOrNull() else null)?.get("id") as? String ?: throw Falha("Não achei a voz \"$want\". Use listar_vozes.") }; save(speak(key, t, v), s("arquivo").ifEmpty { t.take(28) }) }
            "gerar_efeito" -> save(sound(key, s("descricao").ifEmpty { throw Falha("Descreva o som.") }, (a["segundos"] as? Number)?.toDouble()), s("arquivo").ifEmpty { s("descricao").take(28) })
            else -> throw Falha("Ferramenta desconhecida.")
        }
    }
}

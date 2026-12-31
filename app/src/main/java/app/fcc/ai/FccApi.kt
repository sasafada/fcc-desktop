package app.fcc.ai

import java.net.HttpURLConnection
import java.net.URL

/** Conversa com o FCC Server local para o app ter tela própria de modelos e chaves (sem abrir o painel). */
object FccApi {
    private fun call(port: Int, path: String, body: String? = null, timeout: Int = 20_000): Map<String, Any?> {
        val c = URL("http://127.0.0.1:$port$path").openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 3000; c.readTimeout = timeout
            if (body != null) {
                c.requestMethod = "POST"; c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toByteArray()) }
            }
            val ok = c.responseCode in 200..299
            val text = (if (ok) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (!ok) throw java.io.IOException("o assistente respondeu ${c.responseCode}")
            @Suppress("UNCHECKED_CAST")
            return MiniJson.parse(text) as? Map<String, Any?> ?: emptyMap()
        } finally { c.disconnect() }
    }

    /** Modelos disponíveis nos provedores conectados: [{id, name, provider}]. */
    fun models(port: Int, refresh: Boolean): Map<String, Any?> {
        val r = if (refresh) call(port, "/admin/api/models/refresh", "{}", 90_000) else call(port, "/admin/api/models")
        return present(r, call(port, "/admin/api/config"))
    }

    @Suppress("UNCHECKED_CAST")
    fun present(models: Map<String, Any?>, config: Map<String, Any?>): Map<String, Any?> {
        val status = (config["provider_status"] as? List<Any?>).orEmpty().mapNotNull { it as? Map<String, Any?> }
        val fields = (config["fields"] as? List<Any?>).orEmpty().mapNotNull { it as? Map<String, Any?> }.associateBy { it["key"] as? String ?: "" }
        val names = status.associate { (it["provider_id"] as? String ?: "") to (it["display_name"] as? String ?: "") }
        val ready = status.filter { it["status"] in setOf("configured", "connected") }.map { it["provider_id"] as? String ?: "" }.toSet()
        val labels = models["model_labels"] as? Map<String, Any?> ?: emptyMap()
        val list = (models["models"] as? List<Any?>).orEmpty().mapNotNull { it as? String }.filter { it.contains('/') }.map { id ->
            val p = id.substringBefore('/')
            linkedMapOf("id" to id, "name" to ((labels[id] as? String)?.takeIf { it != id } ?: id.substringAfter('/')), "provider" to (names[p] ?: p), "ready" to (p in ready))
        }
        val providers = status.map { p ->
            val key = (p["configuration_keys"] as? List<Any?>).orEmpty().mapNotNull { it as? String }.firstOrNull { fields[it]?.get("type") == "api_key_list" }
            val f = key?.let { fields[it] }
            linkedMapOf("id" to p["provider_id"], "name" to p["display_name"], "ready" to (p["provider_id"] in ready),
                "kind" to if (key != null) "key" else if (p["kind"] == "connected_account") "account" else "other", "key" to key,
                "link" to Regex("https?://[^\\s)\\]]+").find(f?.get("description") as? String ?: "")?.value)
        }
        val def = fields["MODEL"]?.get("value") as? String ?: ""
        return linkedMapOf("models" to list, "providers" to providers, "default" to def)
    }

    /** Acrescenta uma chave de API ao provedor. Devolve null se deu certo ou a mensagem do problema. */
    @Suppress("UNCHECKED_CAST")
    fun addKey(port: Int, field: String, value: String): String? {
        val cfg = call(port, "/admin/api/config")
        val f = (cfg["fields"] as? List<Any?>).orEmpty().mapNotNull { it as? Map<String, Any?> }.firstOrNull { it["key"] == field && it["type"] == "api_key_list" }
            ?: return "Este provedor não aceita chave por aqui."
        val cur = f["value"] as? Map<String, Any?>
        // a chave nova vai na frente: é a que o FCC usa primeiro
        val entries = listOf(mapOf("value" to value)) + (cur?.get("entries") as? List<Any?>).orEmpty().mapNotNull { e -> (e as? Map<String, Any?>)?.get("reference")?.let { mapOf("retain" to it) } }
        val r = call(port, "/admin/api/config/apply", MiniJson.stringify(mapOf("values" to mapOf(field to mapOf("revision" to cur?.get("revision"), "entries" to entries)))), 90_000)
        if (r["applied"] == true) return null
        val msg = ((r["credential_checks"] as? List<Any?>).orEmpty() + (r["credential_row_errors"] as? List<Any?>).orEmpty()).firstNotNullOfOrNull { (it as? Map<String, Any?>)?.get("message") as? String }
            ?: (r["errors"] as? List<Any?>)?.firstOrNull()?.toString()
        return "A chave não foi aceita" + (if (msg.isNullOrBlank()) "." else ": $msg")
    }
}

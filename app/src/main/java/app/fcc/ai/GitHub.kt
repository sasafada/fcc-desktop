package app.fcc.ai

import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64

/** Envia um projeto para o GitHub pela API oficial, sem git nem terminal. A chave fica só neste aparelho. */
class GitHub(private val token: String, private val api: String = "https://api.github.com") {
    class Falha(msg: String, val code: Int = 0) : Exception(msg)
    class Result(val repo: String, val url: String, val page: String?, val sent: Int, val files: List<String>, val private: Boolean, val pageError: String?)

    private fun call(method: String, path: String, body: Any? = null, ok: Set<Int> = emptySet()): Pair<Int, Any?> {
        val c = URL(api + path).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 15_000; c.readTimeout = 60_000
            try { c.requestMethod = method } catch (_: java.net.ProtocolException) { c.requestMethod = "POST"; c.setRequestProperty("X-HTTP-Method-Override", method) }   // só fora do Android
            c.setRequestProperty("Authorization", "Bearer $token"); c.setRequestProperty("Accept", "application/vnd.github+json")
            c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28"); c.setRequestProperty("User-Agent", "Sasa-AI")
            if (body != null) { c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(MiniJson.stringify(body).toByteArray()) } }
            val code = c.responseCode
            val text = (if (code < 400) c.inputStream else c.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
            val json = try { if (text.isBlank()) null else MiniJson.parse(text) } catch (_: Exception) { null }
            if (code in 200..299 || code in ok) return code to json
            throw Falha(explain(code, json as? Map<*, *>, c.getHeaderField("X-RateLimit-Remaining") == "0"), code)
        } catch (e: java.io.IOException) { throw Falha("Sem conexão com o GitHub. Confira a internet e tente de novo.") } finally { c.disconnect() }
    }

    private fun explain(code: Int, j: Map<*, *>?, limit: Boolean): String {
        val msg = (j?.get("message") as? String).orEmpty(); val more = (j?.get("errors") as? List<*>).orEmpty().mapNotNull { (it as? Map<*, *>)?.get("message") as? String }.joinToString(" ")
        return when {
            code == 401 -> "A chave do GitHub não vale mais. Conecte de novo."
            limit -> "O GitHub pediu uma pausa. Tente de novo em alguns minutos."
            code == 403 || (code == 404 && msg == "Not Found") -> "Sua chave do GitHub não tem permissão para isso. Crie outra com a opção \"repo\" marcada."
            "already exists" in more -> "Você já tem um repositório com esse nome. Escolha outro nome."
            "secret" in (msg + more).lowercase() -> "O GitHub bloqueou o envio porque achou uma senha ou chave dentro de um arquivo."
            else -> "O GitHub recusou ($code): ${(msg + " " + more).trim().take(160)}"
        }
    }

    private fun Any?.m() = this as? Map<*, *> ?: emptyMap<Any, Any>()
    private fun Map<*, *>.s(k: String) = this[k] as? String ?: ""

    fun user(): String = call("GET", "/user").second.m().s("login").ifEmpty { throw Falha("O GitHub não respondeu como esperado.") }

    /**
     * Cria o repositório (quando [known] é falso) ou atualiza o que já existe. Nunca apaga o que a pessoa pôs lá por fora:
     * só remove arquivos de [before], que o próprio app tinha enviado e não existem mais.
     */
    fun send(owner: String, name: String, known: Boolean, private: Boolean, files: List<Pair<String, File>>, before: List<String>, message: String, publish: Boolean, step: (String) -> Unit): Result {
        val at = "/repos/$owner/$name"; var repo: Map<*, *>
        if (known) { step("Abrindo o repositório…"); repo = call("GET", at, ok = setOf(404)).let { (c, j) -> if (c == 404) emptyMap<Any, Any>() else j.m() } } else repo = emptyMap<Any, Any>()
        if (repo.isEmpty()) { step("Criando o repositório…"); repo = call("POST", "/user/repos", mapOf("name" to name, "private" to private, "auto_init" to true, "description" to "Criado no Sasa AI")).second.m() }
        else if (publish && repo["private"] == true && !private) { step("Deixando público…"); repo = call("PATCH", at, mapOf("private" to false)).second.m() }
        val branch = repo.s("default_branch").ifEmpty { "main" }
        // um repositório recém-criado pode levar uns segundos para aceitar arquivos
        var head = ""; for (n in 0..6) { val (c, j) = call("GET", "$at/git/ref/heads/$branch", ok = setOf(404, 409)); if (c == 200) { head = j.m()["object"].m().s("sha"); break }; Thread.sleep(700L + n * 500) }
        if (head.isEmpty()) throw Falha("O repositório está vazio ou ainda não ficou pronto. Tente de novo em um minuto.")
        val base = call("GET", "$at/git/commits/$head").second.m()["tree"].m().s("sha")
        val there = (call("GET", "$at/git/trees/$base?recursive=1").second.m()["tree"] as? List<*>).orEmpty().map { it.m() }.filter { it["type"] == "blob" }.associate { it.s("path") to it.s("sha") }
        val tree = ArrayList<Map<String, Any?>>(); var n = 0
        val all = files.map { it.first }.toSet()
        val fresh = files.map { (p, f) -> Triple(p, f.readBytes(), 0) }.filter { (p, b, _) -> there[p] != blobSha(b) }
        for ((p, b, _) in fresh) {
            step("Enviando ${++n} de ${fresh.size}…")
            val sha = call("POST", "$at/git/blobs", mapOf("content" to Base64.getEncoder().encodeToString(b), "encoding" to "base64")).second.m().s("sha")
            tree += mapOf("path" to p, "mode" to "100644", "type" to "blob", "sha" to sha)
        }
        before.filter { it !in all && it in there }.forEach { tree += mapOf("path" to it, "mode" to "100644", "type" to "blob", "sha" to null) }
        if (publish && ".nojekyll" !in there) { val sha = call("POST", "$at/git/blobs", mapOf("content" to "", "encoding" to "utf-8")).second.m().s("sha"); tree += mapOf("path" to ".nojekyll", "mode" to "100644", "type" to "blob", "sha" to sha) }
        if (tree.isNotEmpty()) {
            step("Salvando…")
            val t = call("POST", "$at/git/trees", mapOf("base_tree" to base, "tree" to tree)).second.m().s("sha")
            val c = call("POST", "$at/git/commits", mapOf("message" to message, "tree" to t, "parents" to listOf(head))).second.m().s("sha")
            call("PATCH", "$at/git/refs/heads/$branch", mapOf("sha" to c, "force" to false))
        }
        var page: String? = null; var why: String? = null
        if (publish) try {
            step("Publicando na internet…")
            val (c, j) = call("POST", "$at/pages", mapOf("source" to mapOf("branch" to branch, "path" to "/")), ok = setOf(409))
            page = (if (c == 409) call("GET", "$at/pages").second else j).m().s("html_url").ifEmpty { "https://${owner.lowercase()}.github.io/$name/" }
        } catch (e: Falha) { why = e.message }   // os arquivos já foram; só a publicação falhou
        return Result("$owner/$name", repo.s("html_url").ifEmpty { "https://github.com/$owner/$name" }, page, fresh.size, files.map { it.first }, repo["private"] == true, why)
    }

    companion object {
        /** Nome aceito pelo GitHub. */
        fun repoName(s: String): String = java.text.Normalizer.normalize(s.lowercase(), java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").replace(Regex("[^a-z0-9._-]+"), "-").trim('-', '.').take(60).ifEmpty { "meu-projeto" }

        private val NEVER = Regex("(^|/)(\\.|node_modules/|id_rsa|id_ed25519)|\\.(p12|jks|keystore|pem|key|pfx|apk)$", RegexOption.IGNORE_CASE)
        private val SECRET = Regex("\\b(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[A-Za-z0-9_-]{30,}|nvapi-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|xox[bp]-[A-Za-z0-9-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY")
        private val TEXT = setOf("html", "htm", "js", "ts", "jsx", "tsx", "css", "json", "txt", "md", "py", "java", "kt", "php", "rb", "go", "sh", "yml", "yaml", "xml", "toml", "ini", "sql", "env")

        /** Arquivos que podem ir: nada oculto, nada de chave, nada acima do limite do GitHub. */
        fun collect(dir: File): List<Pair<String, File>> = dir.walkTopDown().onEnter { it == dir || (!it.name.startsWith(".") && it.name != "node_modules") }
            .filter { it.isFile }.map { it.relativeTo(dir).invariantSeparatorsPath to it }.filter { (p, _) -> !NEVER.containsMatchIn(p) }.take(1001).toList()
            .also { l ->
                if (l.isEmpty()) throw Falha("Ainda não há arquivos para enviar."); if (l.size > 1000) throw Falha("São mais de 1000 arquivos. Envie uma pasta menor.")
                l.firstOrNull { it.second.length() > 35_000_000 }?.let { throw Falha("O arquivo ${it.first} é grande demais para enviar (limite de 35 MB).") }
            }

        /** Arquivos que parecem ter senha ou chave de acesso dentro. */
        fun secrets(files: List<Pair<String, File>>): List<String> = files.filter { (_, f) -> f.extension.lowercase() in TEXT && f.length() < 2_000_000 && SECRET.containsMatchIn(f.readText()) }.map { it.first }

        fun blobSha(b: ByteArray): String = java.security.MessageDigest.getInstance("SHA-1").apply { update("blob ${b.size}\u0000".toByteArray()); update(b) }.digest().joinToString("") { "%02x".format(it) }
    }
}

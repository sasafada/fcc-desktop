package app.fcc.ai

import android.content.Context
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

/**
 * Instala habilidades (SKILL.md) e plugins do Claude Code a partir de link, arquivo ou texto.
 * Tudo é baixado para uma área de espera; só entra no app o que a pessoa confirmar.
 */
object Packs {
    private const val MAX_BYTES = 150L * 1024 * 1024
    private const val MAX_FILES = 15_000
    private val SKIP = setOf(".git", "node_modules", "__MACOSX")
    private val MARKETS = mapOf("claude-plugins-official" to "anthropics/claude-plugins-official", "anthropic-agent-skills" to "anthropics/skills",
        "claude-code-plugins" to "anthropics/claude-code", "claude-code-marketplace" to "anthropics/claude-code")

    class Item(val key: String, val plugin: Boolean, val name: String, val desc: String, var dir: File?, val link: String?, val extra: Map<String, Any?>? = null)
    /** O plugin traz partes que rodam sozinhas: a pessoa precisa decidir. */
    class NeedsChoice(val names: List<String>, val parts: List<String>) : Exception()

    private var items: List<Item> = emptyList()
    private fun area(ctx: Context) = File(ctx.cacheDir, "pacotes")

    // ------------------------------------------------------------------ entrada
    /** Link do GitHub, endereço direto de arquivo ou comando de instalação. Devolve o nome pedido no comando, se houver. */
    @Synchronized fun fromLink(ctx: Context, text: String): String {
        val t = text.trim()
        var want = ""; var link = t
        Regex("^/plugin\\s+install\\s+([\\w.-]+)(?:@([\\w./-]+))?", RegexOption.IGNORE_CASE).find(t)?.let { m ->
            want = m.groupValues[1]; val mk = m.groupValues[2].ifEmpty { "claude-plugins-official" }
            link = MARKETS[mk] ?: throw IOException("Não conheço o catálogo “$mk”. Cole o link do GitHub dele.")
        }
        Regex("^/plugin\\s+marketplace\\s+add\\s+(\\S+)", RegexOption.IGNORE_CASE).find(t)?.let { link = it.groupValues[1] }
        Regex("^(?:npx\\s+(?:-y\\s+)?)?(?:skills|plugins)(?:@\\S+)?\\s+add\\s+(\\S+)", RegexOption.IGNORE_CASE).find(t)?.let { link = it.groupValues[1]; want = Regex("(?:--skill|-s)[ =](\\S+)").find(t)?.groupValues?.get(1).orEmpty() }
        if (link == t) Regex("https?://\\S+").find(t)?.let { link = it.value.trimEnd('.', ',', ')', '"', '\'', '>') }
        val root = fresh(ctx); fetch(link, root)
        items = scan(root); if (items.isEmpty()) throw IOException("Não achei nenhuma habilidade ou plugin nesse endereço.")
        return want
    }

    @Synchronized fun fromFile(ctx: Context, name: String, open: () -> InputStream?) {
        val root = fresh(ctx); val i = open() ?: throw IOException("Não consegui abrir o arquivo.")
        i.use { if (name.lowercase().endsWith(".md") || name.lowercase().endsWith(".txt")) writeMd(root, name, String(readCapped(it, 2_000_000), Charsets.UTF_8)) else unzip(it, root, "", false) }
        items = scan(root); if (items.isEmpty()) throw IOException("Esse arquivo não tem habilidade nem plugin. Use .skill, .zip ou SKILL.md.")
    }

    @Synchronized fun fromText(ctx: Context, md: String) { val root = fresh(ctx); writeMd(root, "", md.take(2_000_000)); items = scan(root) }

    /** Um anexo do chat é habilidade ou plugin? */
    fun looksLike(f: File): Boolean = try {
        when (f.extension.lowercase()) {
            "md" -> f.length() < 2_000_000 && Skills.split(f.readText()).let { it.first.isNotEmpty() && it.second.isNotEmpty() }
            "skill", "plugin" -> true
            "zip" -> java.util.zip.ZipFile(f).use { z -> z.entries().asSequence().take(MAX_FILES).any { e -> !e.name.contains("node_modules/") && (e.name == "SKILL.md" || e.name.endsWith("/SKILL.md") || e.name.endsWith(".claude-plugin/plugin.json") || e.name.endsWith(".claude-plugin/marketplace.json")) } }
            else -> false
        }
    } catch (_: Exception) { false }

    fun found(ctx: Context): List<Map<String, Any?>> = items.sortedBy { it.name.lowercase() }.map {
        mapOf("key" to it.key, "plugin" to it.plugin, "name" to it.name, "desc" to it.desc.take(400), "have" to Skills.has(ctx, it.plugin, Skills.slug(it.name)))
    }

    // ------------------------------------------------------------------ instalar
    /** [mode]: "" = perguntar se houver partes que rodam sozinhas; "all" = tudo; "safe" = só instruções. */
    @Synchronized fun install(ctx: Context, keys: List<String>, mode: String): List<String> {
        val chosen = items.filter { it.key in keys }; if (chosen.isEmpty()) throw IOException("Escolha de novo: a lista expirou.")
        for ((n, it) in chosen.withIndex()) if (it.dir == null) {
            val d = File(area(ctx), "remoto-$n-${Skills.slug(it.name)}").apply { deleteRecursively(); mkdirs() }
            fetch(it.link!!, d); val got = scan(d)
            it.dir = (got.firstOrNull { g -> g.plugin && g.dir != null && Skills.slug(g.name) == Skills.slug(it.name) } ?: got.firstOrNull { g -> g.plugin && g.dir != null })?.dir
                ?: soleRoot(d)
        }
        if (mode.isEmpty()) {
            val hot = chosen.map { it.name to auto(it) }.filter { it.second.isNotEmpty() }
            if (hot.isNotEmpty()) throw NeedsChoice(hot.map { it.first }, hot.flatMap { it.second }.distinct())
        }
        val done = ArrayList<String>()
        for (it in chosen) {
            val name = Skills.slug(it.name)
            if (!Skills.valid(name) || (!it.plugin && name in Skills.BUILTIN)) throw IOException("O nome “${it.name}” não pode ser usado aqui.")
            val tmp = File(area(ctx), "pronto").apply { deleteRecursively() }
            // o plugin da raiz não leva junto outros plugins do mesmo projeto
            it.dir!!.walkTopDown().onEnter { d -> d.name !in SKIP }.filter { f -> f.isFile }.forEach { f -> f.copyTo(File(tmp, f.relativeTo(it.dir!!).path).apply { parentFile?.mkdirs() }, true) }
            if (it.plugin) manifest(tmp, it, name)
            if (mode == "safe") strip(tmp, it.plugin)
            tmp.walkTopDown().filter { f -> f.isFile && f.length() in 3..5_000_000 }.forEach { f -> val b = ByteArray(2); f.inputStream().use { i -> i.read(b) }; if (b[0] == '#'.code.toByte() && b[1] == '!'.code.toByte()) f.setExecutable(true, false) }
            Skills.put(ctx, it.plugin, name, tmp); done += name
        }
        Skills.sync(ctx); return done
    }

    private fun soleRoot(d: File): File { val k = d.listFiles().orEmpty().filter { it.name !in SKIP }; return if (k.size == 1 && k[0].isDirectory) k[0] else d }

    private fun readManifest(dir: File): Map<String, Any?>? = try { File(dir, ".claude-plugin/plugin.json").takeIf { it.isFile }?.let { obj(MiniJson.parse(it.readText())) } } catch (_: Exception) { null }
    @Suppress("UNCHECKED_CAST") private fun obj(x: Any?) = x as? Map<String, Any?>

    private val HOOKS = Regex("(?m)^hooks:.*\\n(?:[ \\t]+.*\\n|[ \\t]*\\n)*")
    private fun hasHookHeader(f: File) = f.readText().let { t -> t.startsWith("---") && HOOKS.containsMatchIn(t.substring(3).substringBefore("\n---") + "\n") }
    private fun docs(d: File) = d.walkTopDown().onEnter { it.name !in SKIP }.filter { it.isFile && it.extension.equals("md", true) && it.length() < 1_000_000 }

    /** Partes que agem sem a IA decidir: programas automáticos e conexões externas. */
    private fun auto(i: Item): List<String> {
        val d = i.dir!!; val out = ArrayList<String>(); val m = (if (i.plugin) readManifest(d) ?: i.extra else null).orEmpty()
        if ((i.plugin && (File(d, "hooks").isDirectory || m["hooks"] != null || File(d, "monitors").isDirectory || m["monitors"] != null)) || docs(d).any { hasHookHeader(it) }) out += "programas que rodam sozinhos"
        if (i.plugin && (File(d, ".mcp.json").isFile || m["mcpServers"] != null)) out += "conexões com serviços externos"
        return out
    }

    private fun strip(d: File, plugin: Boolean) {
        if (plugin) {
            for (n in listOf("hooks", "monitors", "bin", ".mcp.json", ".lsp.json", "settings.json")) File(d, n).deleteRecursively()
            val f = File(d, ".claude-plugin/plugin.json"); val m = readManifest(d)
            if (m != null) f.writeText(MiniJson.stringify(m - setOf("hooks", "mcpServers", "lspServers", "monitors", "channels", "settings")))
        }
        for (f in docs(d)) if (hasHookHeader(f)) { val t = f.readText(); val end = t.indexOf("\n---", 3); f.writeText("---" + HOOKS.replace(t.substring(3, end) + "\n", "").trimEnd('\n') + t.substring(end)) }
    }

    private fun manifest(d: File, i: Item, name: String) {
        val f = File(d, ".claude-plugin/plugin.json"); val m = LinkedHashMap(readManifest(d) ?: i.extra.orEmpty())
        m["name"] = name; if ((m["description"] as? String).isNullOrBlank()) m["description"] = i.desc
        f.parentFile?.mkdirs(); f.writeText(MiniJson.stringify(m))
    }

    // ------------------------------------------------------------------ descobrir o que há na pasta
    private fun inside(base: File, f: File) = f.canonicalFile.let { it == base.canonicalFile || it.path.startsWith(base.canonicalFile.path + File.separator) }

    private fun scan(root: File): List<Item> {
        val out = LinkedHashMap<String, Item>(); val plugins = LinkedHashSet<File>(); val skills = ArrayList<File>(); val markets = ArrayList<File>()
        root.walkTopDown().onEnter { it.name !in SKIP }.maxDepth(12).filter { it.isFile }.forEach { f ->
            if (f.parentFile?.name == ".claude-plugin") { if (f.name == "plugin.json") plugins += f.parentFile!!.parentFile!! else if (f.name == "marketplace.json") markets += f }
            else if (f.name == "SKILL.md") skills += f.parentFile!!
        }
        fun add(i: Item) { val k = (if (i.plugin) "p:" else "s:") + Skills.slug(i.name); if (k !in out) out[k] = i }
        for (mk in markets) {
            val base = mk.parentFile!!.parentFile!!; val j = try { obj(MiniJson.parse(mk.readText())) } catch (_: Exception) { null } ?: continue
            val sub = (obj(j["metadata"])?.get("pluginRoot") as? String).orEmpty()
            for (raw in (j["plugins"] as? List<*>).orEmpty().take(1500)) {
                val e = obj(raw) ?: continue; val name = e["name"] as? String ?: continue; val desc = (e["description"] as? String).orEmpty(); val key = "p:" + Skills.slug(name)
                when (val src = e["source"]) {
                    is String -> {
                        var d = File(base, src); if (!d.isDirectory && sub.isNotEmpty()) d = File(File(base, sub), src)
                        if (!d.isDirectory || !inside(root, d)) continue; d = d.canonicalFile
                        val own = File(d, ".claude-plugin/plugin.json").isFile
                        if (!own && d == base.canonicalFile) continue                       // só agrupa habilidades soltas: elas aparecem uma a uma
                        plugins += d; add(Item(key, true, name, desc, d, null, if (own) null else e.filterKeys { it in setOf("version", "author", "skills", "commands", "agents", "hooks", "mcpServers") }))
                    }
                    is Map<*, *> -> remote(src)?.let { add(Item(key, true, name, desc, null, it)) }
                }
            }
        }
        for (d in plugins) { val m = readManifest(d) ?: continue; val n = (m["name"] as? String)?.takeIf { it.isNotBlank() } ?: d.name; add(Item("p:" + Skills.slug(n), true, n, (m["description"] as? String).orEmpty(), d, null)) }
        val roots = plugins.map { it.canonicalFile }
        for (d in skills) {
            if (roots.any { inside(it, d) }) continue
            val (n, desc, body) = Skills.split(File(d, "SKILL.md").readText())
            val name = n.ifEmpty { if (d == root) "habilidade" else d.name }
            add(Item("s:" + Skills.slug(name), false, name, desc.ifEmpty { body.lineSequence().map { it.trim(' ', '#') }.firstOrNull { it.isNotEmpty() }.orEmpty().take(200) }, d, null))
        }
        return out.values.filter { Skills.valid(Skills.slug(it.name)) }
    }

    private fun remote(s: Map<*, *>): String? {
        val u = ((s["url"] ?: s["repo"]) as? String ?: return null).removeSuffix(".git"); val path = (s["path"] as? String).orEmpty().trim('/').removePrefix("./")
        val repo = Regex("^(?:https://github\\.com/|git@github\\.com:)?([\\w.-]+/[\\w.-]+)$").find(u)?.groupValues?.get(1) ?: return null
        val ref = ((s["sha"] ?: s["ref"]) as? String).orEmpty()
        return "https://github.com/$repo" + if (ref.isEmpty() && path.isEmpty()) "" else "/tree/${ref.ifEmpty { "HEAD" }}/$path"
    }

    // ------------------------------------------------------------------ baixar e abrir
    private fun fresh(ctx: Context): File { items = emptyList(); area(ctx).deleteRecursively(); return File(area(ctx), "novo").apply { mkdirs() } }

    private fun writeMd(root: File, file: String, md: String) {
        val (n, _, _) = Skills.split(md); val name = Skills.slug(n.ifEmpty { file.substringBeforeLast('.') }).ifEmpty { "habilidade" }
        File(root, name).apply { mkdirs() }.let { File(it, "SKILL.md").writeText(md) }
    }

    private fun fetch(link: String, root: File) {
        val gh = Regex("^(?:https?://)?(?:www\\.)?github\\.com/([\\w.-]+)/([\\w.-]+?)(?:\\.git)?(?:/(tree|blob|raw)/([^/?#]+)(?:/([^?#]*))?)?/?(?:[?#].*)?$").find(link) ?: Regex("^([\\w.-]+)/([\\w.-]+)()()()$").find(link)
        if (gh != null) {
            val (o, r, _, ref, p) = gh.destructured; val path = java.net.URLDecoder.decode(p, "UTF-8").trim('/')
            if (Regex("\\.(zip|skill|plugin)$", RegexOption.IGNORE_CASE).containsMatchIn(path)) return get("https://raw.githubusercontent.com/$o/$r/$ref/$p") { unzip(it, root, "", false) }
            return get("https://codeload.github.com/$o/$r/zip/${ref.ifEmpty { "HEAD" }}") { unzip(it, root, path.removeSuffix("SKILL.md").trim('/'), true) }
        }
        val u = try { URL(link) } catch (_: Exception) { null }
        if (u == null || u.protocol != "https" || u.port != -1) throw IOException("Cole um link do GitHub ou de um arquivo .skill, .zip ou .md.")
        val name = u.path.substringAfterLast('/')
        if (name.endsWith(".md", true)) get(link) { writeMd(root, if (name == "SKILL.md") u.path.trimEnd('/').split('/').dropLast(1).lastOrNull().orEmpty() + ".md" else name, String(readCapped(it, 2_000_000), Charsets.UTF_8)) }
        else if (Regex("\\.(zip|skill|plugin)$", RegexOption.IGNORE_CASE).containsMatchIn(name)) get(link) { unzip(it, root, "", false) }
        else throw IOException("Esse link não é do GitHub nem de um arquivo .skill, .zip ou .md.")
    }

    private fun get(url: String, use: (InputStream) -> Unit) {
        val c = URL(url).openConnection() as HttpURLConnection; c.connectTimeout = 20_000; c.readTimeout = 60_000
        try {
            when (c.responseCode) { 200 -> c.inputStream.buffered().use(use); 404 -> throw IOException("Não encontrei esse endereço. Ele precisa ser público."); else -> throw IOException("O site respondeu com erro ${c.responseCode}.") }
        } finally { c.disconnect() }
    }

    private fun readCapped(i: InputStream, max: Int): ByteArray { val o = java.io.ByteArrayOutputStream(); val b = ByteArray(1 shl 14); while (true) { val r = i.read(b); if (r < 0) break; o.write(b, 0, r); if (o.size() > max) throw IOException("Arquivo grande demais.") }; return o.toByteArray() }

    private fun unzip(i: InputStream, root: File, sub: String, dropFirst: Boolean) {
        var total = 0L; var count = 0; var any = false; val base = root.canonicalPath + File.separator
        ZipInputStream(i).use { z ->
            val b = ByteArray(1 shl 15)
            while (true) {
                val e = z.nextEntry ?: break; any = true
                val p = (if (dropFirst) e.name.substringAfter('/', "") else e.name).replace('\\', '/').trimStart('/')
                if (e.isDirectory || p.isEmpty() || p.split('/').any { it == ".." || it in SKIP } || (sub.isNotEmpty() && !p.startsWith("$sub/"))) continue
                val f = File(root, if (sub.isNotEmpty()) sub.substringAfterLast('/') + "/" + p.removePrefix("$sub/") else p)
                if (!f.canonicalPath.startsWith(base)) continue
                if (++count > MAX_FILES) throw IOException("Pacote com arquivos demais. Use o link da pasta.")
                f.parentFile?.mkdirs()
                f.outputStream().use { o -> while (true) { val r = z.read(b); if (r < 0) break; total += r; if (total > MAX_BYTES) throw IOException("Pacote grande demais. Use o link da pasta."); o.write(b, 0, r) } }
            }
        }
        if (!any) throw IOException("O arquivo não é um .zip válido.")
        if (count == 0) throw IOException("Essa pasta não existe no projeto.")
    }
}

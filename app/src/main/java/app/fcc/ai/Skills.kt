package app.fcc.ai

import android.content.Context
import java.io.File

/**
 * Habilidades (skills) do Claude Code: as do app ficam em assets/skills; as do usuário em filesDir/skills.
 * As ligadas são copiadas para ~/.claude/skills do Linux, onde o Claude Code as encontra sozinho.
 */
object Skills {
    val BUILTIN = listOf("criar-site", "criar-jogo", "criar-mundo", "criar-video", "usar-remotion")
    private val NAME = Regex("[a-z0-9][a-z0-9-]{0,47}")

    private fun mine(ctx: Context) = File(ctx.filesDir, "skills").apply { mkdirs() }
    private fun plugs(ctx: Context) = File(ctx.filesDir, "plugins").apply { mkdirs() }
    fun valid(name: String) = NAME.matches(name)
    fun has(ctx: Context, plugin: Boolean, name: String) = valid(name) && File(if (plugin) plugs(ctx) else mine(ctx), name).isDirectory

    /** Troca a versão instalada por [from] (pasta pronta). */
    fun put(ctx: Context, plugin: Boolean, name: String, from: File) {
        val dir = File(if (plugin) plugs(ctx) else mine(ctx), name); dir.deleteRecursively()
        if (!from.renameTo(dir)) from.copyRecursively(dir, overwrite = true)
        dir.setLastModified(System.currentTimeMillis()); val key = (if (plugin) "plugin:" else "") + name
        prefs(ctx).edit().putStringSet("skills_off", off(ctx) - key).apply()
    }

    /** Plugins ligados, como o Claude Code os recebe. */
    fun pluginArgs(ctx: Context): List<String> = plugs(ctx).listFiles().orEmpty().filter { valid(it.name) && isOn(ctx, "plugin:" + it.name) && File(it, ".claude-plugin/plugin.json").isFile }
        .sortedBy { it.name }.flatMap { listOf("--plugin-dir", "/root/.claude/fcc-plugins/" + it.name) }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("fcc", Context.MODE_PRIVATE)
    private fun off(ctx: Context): Set<String> = prefs(ctx).getStringSet("skills_off", emptySet()).orEmpty()
    fun isOn(ctx: Context, name: String) = name !in off(ctx)

    private fun asset(ctx: Context, name: String) = Cofre.open(ctx, "skills/$name/SKILL.md").bufferedReader().use { it.readText() }

    /** Separa o cabeçalho (name, description) do texto. */
    internal fun split(md: String): Triple<String, String, String> {
        val m = Regex("^\\uFEFF?---\\s*\\n([\\s\\S]*?)\\n---\\s*(?:\\n|$)").find(md.replace("\r\n", "\n")) ?: return Triple("", "", md.trim())
        val lines = m.groupValues[1].lines()
        fun field(k: String): String {
            val i = lines.indexOfFirst { it.startsWith("$k:") }; if (i < 0) return ""
            val first = lines[i].substringAfter(':').trim().trimStart('>', '|', '-').trim()
            val more = lines.drop(i + 1).takeWhile { it.startsWith(" ") || it.startsWith("\t") }.map { it.trim() }
            val v = (listOf(first) + more).filter { it.isNotEmpty() }.joinToString(" ")
            if (v.length > 1 && v.startsWith("\"") && v.endsWith("\"")) (try { MiniJson.parse(v) as? String } catch (_: Exception) { null })?.let { return it }
            return v.trim('"', '\'')
        }
        return Triple(field("name"), field("description"), md.replace("\r\n", "\n").substring(m.range.last + 1).trim())
    }

    /** Texto da habilidade do app, para ir direto na instrução quando o pedido é claramente do assunto. */
    fun guide(ctx: Context, name: String): String = if (!isOn(ctx, name)) "" else
        "\n\nHABILIDADE \"$name\" (já carregada aqui, não precisa abrir):\n" + split(asset(ctx, name)).third

    fun list(ctx: Context): List<Map<String, Any?>> {
        val app = BUILTIN.map { n -> linkedMapOf("name" to n, "desc" to split(asset(ctx, n)).second, "on" to isOn(ctx, n), "own" to false) }
        val own = mine(ctx).listFiles().orEmpty().filter { File(it, "SKILL.md").isFile }.sortedBy { it.name }.map { d ->
            val (_, desc, text) = split(File(d, "SKILL.md").readText())
            linkedMapOf("name" to d.name, "desc" to desc, "text" to text.take(60_000), "on" to isOn(ctx, d.name), "own" to true, "files" to d.walk().count { it.isFile })
        }
        val plug = plugs(ctx).listFiles().orEmpty().filter { File(it, ".claude-plugin/plugin.json").isFile }.sortedBy { it.name }.map { d ->
            @Suppress("UNCHECKED_CAST") val m = try { MiniJson.parse(File(d, ".claude-plugin/plugin.json").readText()) as? Map<String, Any?> } catch (_: Exception) { null }
            linkedMapOf("name" to d.name, "desc" to (m?.get("description") as? String).orEmpty(), "on" to isOn(ctx, "plugin:" + d.name), "own" to true, "plugin" to true,
                "skills" to File(d, "skills").listFiles().orEmpty().filter { File(it, "SKILL.md").isFile }.map { it.name }.sorted(),
                "commands" to File(d, "commands").listFiles().orEmpty().filter { it.extension == "md" }.map { it.nameWithoutExtension }.sorted(),
                "agents" to File(d, "agents").listFiles().orEmpty().count { it.extension == "md" },
                "auto" to (File(d, "hooks").isDirectory || m?.get("hooks") != null || File(d, ".mcp.json").isFile || m?.get("mcpServers") != null))
        }
        return app + own + plug
    }

    fun slug(s: String): String = java.text.Normalizer.normalize(s.lowercase(), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "").replace(Regex("[^a-z0-9]+"), "-").trim('-').take(48).trim('-')

    /** Cria ou altera uma habilidade escrita no app. Devolve o erro, ou null. */
    fun save(ctx: Context, old: String, title: String, desc: String, text: String): String? {
        val name = slug(title)
        if (!NAME.matches(name)) return "Dê um nome com letras ou números."
        if (desc.isBlank() || text.isBlank()) return "Preencha quando usar e as instruções."
        if (name in BUILTIN) return "Já existe uma habilidade do app com esse nome."
        val dir = File(mine(ctx), name)
        if (name != old && dir.exists()) return "Você já tem uma habilidade com esse nome."
        if (old.isNotEmpty() && old != name && NAME.matches(old) && File(mine(ctx), old).isDirectory && !File(mine(ctx), old).renameTo(dir)) return "Não consegui renomear."
        dir.mkdirs()
        File(dir, "SKILL.md").writeText("---\nname: $name\ndescription: ${MiniJson.stringify(desc.replace(Regex("\\s+"), " ").trim().take(900))}\n---\n${text.trim()}\n")
        sync(ctx); return null
    }

    fun toggle(ctx: Context, name: String, on: Boolean) {
        prefs(ctx).edit().putStringSet("skills_off", if (on) off(ctx) - name else off(ctx) + name).apply(); sync(ctx)
    }

    fun delete(ctx: Context, name: String) {
        val plugin = name.startsWith("plugin:"); val n = name.removePrefix("plugin:")
        if (!NAME.matches(n)) return
        File(if (plugin) plugs(ctx) else mine(ctx), n).deleteRecursively(); toggle(ctx, name, true)
    }

    /** Deixa ~/.claude/skills igual ao que está ligado no app; não mexe em pastas que não foram criadas aqui. */
    @Synchronized fun sync(ctx: Context) {
        val root = Proot.rootfs(ctx); if (!root.isDirectory) return
        val dst = File(root, "root/.claude/skills").apply { mkdirs() }
        val mark = File(dst, ".fcc-app")
        if (mark.isFile) mark.readLines().filter { NAME.matches(it) }.forEach { File(dst, it).deleteRecursively() }
        val done = ArrayList<String>()
        for (n in BUILTIN) if (isOn(ctx, n)) { File(dst, n).mkdirs(); File(dst, "$n/SKILL.md").writeText(asset(ctx, n)); done += n }
        for (d in mine(ctx).listFiles().orEmpty()) if (File(d, "SKILL.md").isFile && isOn(ctx, d.name)) { d.copyRecursively(File(dst, d.name), overwrite = true); done += d.name }
        mark.writeText(done.joinToString("\n"))
        // plugins: pasta só do app; copia de novo apenas quando mudou
        val pd = File(root, "root/.claude/fcc-plugins").apply { mkdirs() }; val live = plugs(ctx).listFiles().orEmpty().filter { valid(it.name) && isOn(ctx, "plugin:" + it.name) }
        pd.listFiles().orEmpty().forEach { d -> if (live.none { it.name == d.name }) d.deleteRecursively() }
        for (d in live) {
            val to = File(pd, d.name); val stamp = File(to, ".fcc-versao"); val v = d.lastModified().toString()
            if (stamp.isFile && stamp.readText() == v) continue
            to.deleteRecursively(); d.walkTopDown().filter { it.isFile }.forEach { f -> val o = File(to, f.relativeTo(d).path); o.parentFile?.mkdirs(); f.copyTo(o, true); if (f.canExecute()) o.setExecutable(true, false) }
            stamp.writeText(v)
        }
    }
}

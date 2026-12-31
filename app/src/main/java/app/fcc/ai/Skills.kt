package app.fcc.ai

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

/**
 * Habilidades (skills) do Claude Code: as do app ficam em assets/skills; as do usuário em filesDir/skills.
 * As ligadas são copiadas para ~/.claude/skills do Linux, onde o Claude Code as encontra sozinho.
 */
object Skills {
    val BUILTIN = listOf("criar-site", "criar-jogo", "criar-video")
    private const val MAX_BYTES = 30L * 1024 * 1024
    private val NAME = Regex("[a-z0-9][a-z0-9-]{0,47}")

    private fun mine(ctx: Context) = File(ctx.filesDir, "skills").apply { mkdirs() }
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("fcc", Context.MODE_PRIVATE)
    private fun off(ctx: Context): Set<String> = prefs(ctx).getStringSet("skills_off", emptySet()).orEmpty()
    fun isOn(ctx: Context, name: String) = name !in off(ctx)

    private fun asset(ctx: Context, name: String) = ctx.assets.open("skills/$name/SKILL.md").bufferedReader().use { it.readText() }

    /** Separa o cabeçalho (name, description) do texto. */
    private fun split(md: String): Triple<String, String, String> {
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
        return app + own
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
        if (!NAME.matches(name)) return
        File(mine(ctx), name).deleteRecursively(); toggle(ctx, name, true)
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
    }

    // ------------------------------------------------------------------ instalar do GitHub
    class Found(val path: String, val name: String, val desc: String)

    /**
     * Baixa habilidades de um endereço do GitHub (repositório, pasta ou SKILL.md).
     * Se houver várias e [pick] estiver vazio, devolve a lista para a pessoa escolher; se instalou, devolve o nome.
     */
    fun install(ctx: Context, link: String, pick: String): Pair<String?, List<Found>> {
        val m = Regex("^(?:https?://)?(?:www\\.)?github\\.com/([\\w.-]+)/([\\w.-]+?)(?:\\.git)?(?:/(?:tree|blob)/([^/?#]+)(?:/([^?#]*))?)?/?(?:[?#].*)?$").find(link.trim())
            ?: throw IOException("Cole um endereço do GitHub, como github.com/dono/projeto.")
        val (owner, repo, ref, sub0) = m.destructured
        val sub = java.net.URLDecoder.decode(sub0, "UTF-8").removeSuffix("SKILL.md").trim('/')
        val c = URL("https://codeload.github.com/$owner/$repo/zip/${ref.ifEmpty { "HEAD" }}").openConnection() as HttpURLConnection
        c.connectTimeout = 20_000; c.readTimeout = 60_000
        val files = HashMap<String, ByteArray>()
        try {
            if (c.responseCode == 404) throw IOException("Não encontrei esse projeto. Ele precisa ser público.")
            if (c.responseCode != 200) throw IOException("O GitHub respondeu com erro ${c.responseCode}.")
            var total = 0L
            ZipInputStream(c.inputStream.buffered()).use { z ->
                while (true) {
                    val e = z.nextEntry ?: break
                    val path = e.name.substringAfter('/', "")
                    if (e.isDirectory || path.isEmpty() || path.split('/').any { it == ".." || it.isEmpty() } || (sub.isNotEmpty() && !path.startsWith("$sub/"))) continue
                    val out = ByteArrayOutputStream(); val buf = ByteArray(1 shl 15)
                    while (true) { val r = z.read(buf); if (r < 0) break; total += r; if (total > MAX_BYTES) throw IOException("Projeto grande demais. Cole o endereço da pasta da habilidade."); out.write(buf, 0, r) }
                    files[path] = out.toByteArray()
                    if (files.size > 4000) throw IOException("Projeto com arquivos demais. Cole o endereço da pasta da habilidade.")
                }
            }
        } finally { c.disconnect() }
        val found = files.keys.filter { it == "SKILL.md" || it.endsWith("/SKILL.md") }.sorted().map { p ->
            val (n, d, _) = split(String(files.getValue(p), Charsets.UTF_8)); val dir = p.removeSuffix("SKILL.md").trim('/')
            Found(dir, n.ifEmpty { dir.substringAfterLast('/').ifEmpty { repo } }, d)
        }
        if (found.isEmpty()) throw IOException("Esse endereço não tem nenhuma habilidade (arquivo SKILL.md).")
        val one = if (found.size == 1) found[0] else found.firstOrNull { pick.isNotEmpty() && it.path == pick } ?: return null to found.take(80)
        val name = slug(one.name)
        if (!NAME.matches(name) || name in BUILTIN) throw IOException("O nome dessa habilidade não pode ser usado aqui.")
        val tmp = File(ctx.cacheDir, "skill-new").apply { deleteRecursively(); mkdirs() }
        val prefix = if (one.path.isEmpty()) "" else one.path + "/"
        files.filterKeys { it.startsWith(prefix) }.forEach { (p, b) -> File(tmp, p.removePrefix(prefix)).apply { parentFile?.mkdirs() }.writeBytes(b) }
        val dir = File(mine(ctx), name); dir.deleteRecursively(); tmp.copyRecursively(dir, overwrite = true); tmp.deleteRecursively()
        sync(ctx); return name to emptyList()
    }
}

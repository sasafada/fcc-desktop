package app.fcc.ai

import android.content.Context
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Sites e jogos criados pela IA: descobre o que abrir, completa os kits e empacota para compartilhar. */
object Obras {
    private val KITS = mapOf(
        "jogo-kit.js" to "criar-jogo", "jogo-moldes.js" to "criar-jogo", "jogo3d-kit.js" to "criar-jogo", "three.min.js" to "criar-jogo", "mundo-kit.js" to "criar-mundo",
        "site-kit.css" to "criar-site", "site-kit.js" to "criar-site")
    private val REF = Regex("(?:src|href)\\s*=\\s*[\"']([^\"'?#:]*?(jogo-kit\\.js|jogo-moldes\\.js|jogo3d-kit\\.js|mundo-kit\\.js|three\\.min\\.js|site-kit\\.css|site-kit\\.js))(?:[?#][^\"']*)?[\"']", RegexOption.IGNORE_CASE)
    /** Tamanho dos kits de versões antigas: em criações já feitas, eles são trocados pelos corrigidos. */
    private val OLD = mapOf("jogo-kit.js" to setOf(38851L), "jogo3d-kit.js" to setOf(6958L))
    private val SKIP = setOf("node_modules", "anexos", "videos", "vendor", "build", "dist-types")

    class Obra(val path: String, val title: String, val game: Boolean, val world: Boolean = false)

    /** Mundo de blocos feito com o mundo-kit. */
    fun isWorld(html: String) = html.contains("mundo-kit.js")

    private fun inside(base: File, f: File) = f.canonicalFile.path.startsWith(base.canonicalFile.path + File.separator)

    /** Páginas prontas para abrir que mudaram desde [since]. */
    fun changed(ctx: Context, base: File, since: Long): List<Obra> {
        val hits = base.walkTopDown().maxDepth(6).onEnter { it == base || (!it.name.startsWith(".") && it.name !in SKIP) }
            .filter { it.isFile && it.extension.lowercase() in setOf("html", "htm", "css", "js") && it.lastModified() >= since }.take(400).toList()
        val pages = LinkedHashSet<File>()
        for (f in hits) {
            var d = f.parentFile; var index: File? = null
            while (d != null && (d == base || inside(base, d))) { val i = File(d, "index.html"); if (i.isFile) { index = i; break }; if (d == base) break; d = d.parentFile }
            if (index != null) pages += index else if (f.extension.lowercase().startsWith("htm")) pages += f
        }
        return pages.take(3).mapNotNull { open(ctx, base, it) }
    }

    fun open(ctx: Context, base: File, f: File): Obra? {
        val html = f.readText().take(400_000)
        if (Regex("src=[\"']/?(\\./)?src/[^\"']+\\.(jsx?|tsx?|vue)|%PUBLIC_URL%").containsMatchIn(html)) return null   // projeto que precisa ser compilado
        fillKits(ctx, base, f)
        val title = Regex("<title[^>]*>([^<]*)</title>", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)?.trim()?.replace("&amp;", "&").orEmpty()
        return Obra(f.relativeTo(base).path, title.ifEmpty { f.nameWithoutExtension }.take(70), html.contains("jogo-kit") || isWorld(html) || html.contains("<canvas"), isWorld(html))
    }

    /** A IA só cita os kits; aqui os arquivos entram na pasta, para o projeto funcionar em qualquer lugar. */
    private fun fillKits(ctx: Context, base: File, page: File) {
        for (p in page.parentFile?.listFiles { x -> x.isFile && x.extension.lowercase().startsWith("htm") }.orEmpty().take(40)) for (m in REF.findAll(p.readText())) {
            val name = m.groupValues[2].lowercase(); val skill = KITS[name] ?: continue
            val dst = File(p.parentFile, m.groupValues[1]).canonicalFile
            if (!inside(base, dst) || (dst.length() > 0 && dst.length() !in OLD[name].orEmpty())) continue
            dst.parentFile?.mkdirs(); copy(ctx, "skills/$skill/$name", dst)
            if (name == "site-kit.css") Cofre.list(ctx, "skills/criar-site/fontes").forEach { copy(ctx, "skills/criar-site/fontes/$it", File(dst.parentFile, "fontes/$it")) }
        }
    }

    private fun copy(ctx: Context, asset: String, dst: File) { dst.parentFile?.mkdirs(); Cofre.open(ctx, asset).use { i -> dst.outputStream().use { o -> i.copyTo(o) } } }

    /** Uma página: vira um único .html que abre em qualquer navegador. Várias páginas ou projeto com módulos: .zip. */
    fun pack(ctx: Context, page: File, title: String): File {
        val dir = page.parentFile ?: throw java.io.IOException("pasta inválida")
        val out = File(ctx.cacheDir, "obras").apply { deleteRecursively(); mkdirs() }
        val name = Skills.slug(title).ifEmpty { "criacao" }
        val html = page.readText()
        val multi = Regex("<a\\b[^>]*href=[\"'](?!https?:)[^\"'#:]+\\.html", RegexOption.IGNORE_CASE).containsMatchIn(html) ||
            Regex("type=[\"']module[\"']|\\bfetch\\s*\\(", RegexOption.IGNORE_CASE).containsMatchIn(html)
        if (!multi) return File(out, "$name.html").apply { writeText(inline(dir, if (html.contains("charset", true)) html else html.replaceFirst(Regex("(<head[^>]*>|<html[^>]*>|<!doctype[^>]*>|^)", RegexOption.IGNORE_CASE), "\$1<meta charset=\"utf-8\">"))) }
        return File(out, "$name.zip").also { z ->
            ZipOutputStream(z.outputStream().buffered()).use { o ->
                dir.walkTopDown().onEnter { it == dir || (!it.name.startsWith(".") && it.name != "node_modules") }.filter { it.isFile && !it.name.startsWith(".") }.take(3000).forEach { f ->
                    o.putNextEntry(ZipEntry(f.relativeTo(dir).invariantSeparatorsPath)); f.inputStream().use { it.copyTo(o) }; o.closeEntry()
                }
            }
        }
    }

    private fun local(dir: File, ref: String): File? {
        if (ref.isBlank() || ref.startsWith("//") || ref.startsWith("#") || Regex("^[a-z][a-z0-9+.-]*:", RegexOption.IGNORE_CASE).containsMatchIn(ref)) return null
        return try { File(dir, java.net.URLDecoder.decode(ref.substringBefore('?').substringBefore('#').replace("+", "%2B"), "UTF-8")).canonicalFile.takeIf { it.isFile && inside(dir, it) } } catch (_: Exception) { null }
    }

    private fun data(f: File): String {
        val ext = f.extension.lowercase()
        val mime = mapOf("woff2" to "font/woff2", "woff" to "font/woff", "ttf" to "font/ttf", "svg" to "image/svg+xml", "jpg" to "image/jpeg", "png" to "image/png", "webp" to "image/webp", "gif" to "image/gif", "mp3" to "audio/mpeg", "mp4" to "video/mp4")[ext]
            ?: android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        return "data:$mime;base64," + android.util.Base64.encodeToString(f.readBytes(), android.util.Base64.NO_WRAP)
    }

    private fun css(dir: File, text: String) = Regex("url\\(\\s*[\"']?([^\"')]+)[\"']?\\s*\\)").replace(text) { m -> local(dir, m.groupValues[1])?.let { "url(${data(it)})" } ?: m.value }

    internal fun inline(dir: File, src: String): String {
        var s = Regex("<link\\b[^>]*>", RegexOption.IGNORE_CASE).replace(src) { m ->
            val f = if (m.value.contains("stylesheet", true)) Regex("href=[\"']([^\"']+)").find(m.value)?.let { local(dir, it.groupValues[1]) } else null
            if (f == null) m.value else "<style>" + css(f.parentFile ?: dir, f.readText()).replace("</style", "<\\/style") + "</style>"
        }
        s = Regex("<script\\b([^>]*)\\bsrc=[\"']([^\"']+)[\"']([^>]*)>\\s*</script>", RegexOption.IGNORE_CASE).replace(s) { m ->
            val f = local(dir, m.groupValues[2]); if (f == null) m.value else "<script>" + f.readText().replace("</script", "<\\/script", ignoreCase = true) + "</script>"
        }
        return Regex("(<(?:img|video|audio|source)\\b[^>]*\\bsrc=[\"'])([^\"']+)([\"'])", RegexOption.IGNORE_CASE).replace(s) { m -> local(dir, m.groupValues[2])?.let { m.groupValues[1] + data(it) + m.groupValues[3] } ?: m.value }
    }
}

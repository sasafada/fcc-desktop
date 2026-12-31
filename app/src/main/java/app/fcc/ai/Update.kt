package app.fcc.ai

/** Decide se o último Release do GitHub é mais novo que o app instalado. */
object Update {
    /** "v1.0.45" ou "1.0.45" → [1, 0, 45] */
    fun parts(v: String): List<Int> = Regex("\\d+(?:\\.\\d+)*").find(v)?.value?.split('.')?.mapNotNull { it.toIntOrNull() }.orEmpty()

    fun isNewer(tag: String, current: String): Boolean {
        val a = parts(tag); val b = parts(current); if (a.isEmpty() || b.isEmpty()) return false
        for (i in 0 until maxOf(a.size, b.size)) { val d = a.getOrElse(i) { 0 } - b.getOrElse(i) { 0 }; if (d != 0) return d > 0 }
        return false
    }

    @Suppress("UNCHECKED_CAST")
    fun newer(json: String, current: String): Map<String, Any?>? {
        val r = MiniJson.parse(json) as? Map<String, Any?> ?: return null
        val tag = r["tag_name"] as? String ?: return null
        if (!isNewer(tag, current)) return null
        val apk = (r["assets"] as? List<Any?>).orEmpty().mapNotNull { (it as? Map<String, Any?>)?.get("browser_download_url") as? String }.firstOrNull { it.endsWith(".apk", true) }
        val url = apk ?: r["html_url"] as? String ?: return null
        return mapOf("version" to parts(tag).joinToString("."), "url" to url, "notes" to (r["body"] as? String).orEmpty().trim().take(1500))
    }
}

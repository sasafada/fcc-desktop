package app.fcc.ai

import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Diz, para cada modelo conectado, se é grátis ou pago e quanto ele rende em cada tipo de pedido.
 * As notas vêm do catálogo público do OpenRouter (Design Arena e Artificial Analysis), baixado no máximo uma vez por dia, sem enviar nada da pessoa.
 * Sem internet, vale a última cópia ou a tabela que veio no app.
 */
class Modelos(private val file: File, private val url: String = "https://openrouter.ai/api/v1/models") {
    /** Notas de 0 a 2000 por tarefa (0 = sem nota), preço de entrada por milhão em dólar e se aceita ferramentas. */
    class Nota(val s: IntArray, val price: Double, val tools: Boolean)

    companion object {
        val TASKS = listOf("game", "site", "video", "code", "chat")
        /** Distância até os melhores para ser "ótimo" e "bom". Em sites e código as notas ficam mais juntas que em jogos. */
        private val GREAT = intArrayOf(170, 90, 130, 90, 170); private val GOOD = intArrayOf(280, 170, 230, 170, 280)
        private const val DAY = 24 * 3600_000L
        /* nome | jogos | 3d | código | site | inteligência | agente | preço (janeiro de 2027) */
        private const val SEED = """claude-opus-5-6|||||65|60|4
gpt-6-3-astra|||||61|55|8
claude-fable-5-2|1479|1468|1469|1412|62|58|8
gemini-4-neon|1374|1439|1432|1382|59|59|3
gemini-4-carbon|1365|1426|1429|1383|55|55|4
gpt-6-2-astra||||||53|8
gpt-6-2-sol|||||54|50|2
claude-fable-5-1|1319|1348|1384|1357||52|10
gemini-4-hydrogen|1296|1363|1376|1355|51|52|1.5
claude-sonnet-5-5|||||52||2
claude-opus-5|1287|1282|1370|1355|||5
claude-sonnet-5|1227|1194|1321|1316|||2
kimi-k3|1311|1324|1410|1395|||0.2
kimi-k3-1-pro|||||43||0.4
muse-spark-1-3|1297|1334|1405|1407||37|1.25
gemini-3-8-flash|1249|1231|1345|1339|||1.65
gemini-3-7-flash|1264|1244|1351|1344|||1.5
gemini-3-6-flash|1207|1207|1332|1339|||1.5
glm-5-3|1242|1252|1338|1328||40|0.08
glm-5-3-flash|1228|1253|1322|1306|26|37|0.08
glm-5-2|1207|1223|1328|1325|||0.07
grok-4-6|1232|1212|1331|1327|||2
grok-4-5|1202|1192|1316|1320|||2
kimi-k2-7-code|1164|1176|1295|1303|||0.6
deepseek-v4-1-flash-1017||||1345|31||0.04
deepseek-v4-flash-0731|1149|1143|1272|1276|||0.1
qwen4-max|||||39||1.4
mistral-large-4-0|||||24||0.7
claude-haiku-5-5||1274|||34||0.1
gpt-6-1-terra|||||47|49|1
gpt-6-luna|||||24||0.1
nemotron-3-5-super-vl|||1186||13||0.15
nemotron-3-ultra-550b-a55b|1073|1057|1183|1181|||0.3"""

        /** Nome sem fornecedor, versão de preço nem pontuação: "z-ai/GLM-5.3:free" vira "glm-5-3". */
        fun norm(id: String): String = id.substringAfterLast('/').lowercase().substringBefore(':').replace(Regex("[^a-z0-9]+"), "-").trim('-').replace(Regex("-(free|preview|latest|instruct|chat|it|fp8|fp16|bf16|nvfp4|awq|maas|tee|exp|experimental|versatile|instant|thinking|reasoning|fast)(?=-|$)"), "").let { s -> if (s.startsWith("claude-")) s.replace(Regex("-20\\d{6}$"), "") else s }
        /** O que sobra entre dois nomes é só tamanho ou data, e não outra versão do modelo ("flash", "mini")? */
        private fun same(rest: String) = rest.split('-').all { it.isEmpty() || it.matches(Regex("a?\\d+(\\.\\d+)?[bkmt]|\\d{4,8}|0+|v\\d")) }

        private val LOCAL = setOf("ollama", "lmstudio", "llamacpp", "local")
        private val SUB = setOf("openai", "github_copilot", "kimi_code", "qwencloud_coding", "cline_pass", "opencode_go", "zai")
        /** Plano grátis, mas com limite pequeno demais para criar jogos, sites e vídeos. */
        private val SHORT = setOf("groq", "sambanova", "cohere")
        private val GEMINI_PAID = Regex("pro|carbon|neon|argon|ultra|image|banana|omni|veo|imagen|lyria|computer", RegexOption.IGNORE_CASE)
        private val GEMINI_FREE = Regex("flash|hydrogen|helium|gemma|lite", RegexOption.IGNORE_CASE)
        private val OTHER = Regex("embed|rerank|whisper|(^|[-/_])(tts|stt|asr|ocr|guard|moderation|transcribe|vae|clip|reward|safety|parse|translate)([-/_.:]|$)|speech|image|video|veo|imagen|lyria|flux|diffusion|sora|dall-e|realtime|audio|banana|:batch|[-_]live", RegexOption.IGNORE_CASE)

        /** "free" (grátis com limite), "local", "sub" (incluído numa assinatura) ou "paid". Na dúvida, pago. */
        fun cost(id: String): String {
            val p = id.substringBefore('/'); val m = id.substringAfter('/').lowercase()
            return when {
                p in LOCAL -> "local"
                m.endsWith(":free") || m.endsWith("-free") -> "free"
                p == "nvidia_nim" || p == "cloudflare" || p in SHORT -> "free"
                p == "gemini" -> if (!GEMINI_PAID.containsMatchIn(m.replace("preview", "")) && GEMINI_FREE.containsMatchIn(m)) "free" else "paid"
                p in SUB -> "sub"
                else -> "paid"
            }
        }
        private fun mix(vararg x: Pair<Int, Double>): Int { val l = x.filter { it.first > 0 }; return if (l.isEmpty()) 0 else (l.sumOf { it.first * it.second } / l.sumOf { it.second }).toInt() }
        /** Junta as notas de cada área. Quem só tem índice geral entra por uma conversão aproximada para a mesma escala. */
        fun score(game: Int, d3: Int, code: Int, site: Int, ui: Int, full: Int, intel: Int, agent: Int): IntArray {
            val a = if (agent > 0) 900 + (agent * 8.7).toInt() else 0; val b = if (intel > 0) 1010 + (intel * 6.8).toInt() else 0; val est = if (a > 0 && b > 0) (a + b) / 2 else a + b
            // em código e site as notas da arena ficam mais altas que em jogos: cada tarefa só se compara com ela mesma
            return intArrayOf(if (game > 0) mix(game to .6, d3 to .2, code to .2) else if (d3 > 0) mix(d3 to .7, est to .3) else est, if (site > 0) mix(site to .6, ui to .2, code to .2) else if (est > 0) est + 30 else 0,
                if (code > 0) mix(code to .6, d3 to .4) else if (est > 0) est + 20 else 0, if (code > 0) mix(code to .5, full to .25, est to .25) else if (est > 0) est + 20 else 0, if (b > 0) b else if (a > 0) a else if (code > 0) code - 90 else 0)
        }
        @Suppress("UNCHECKED_CAST") private fun obj(x: Any?) = x as? Map<String, Any?>
        private fun num(x: Any?) = (x as? Number)?.toDouble() ?: (x as? String)?.toDoubleOrNull() ?: 0.0
    }

    @Volatile private var base: Map<String, Nota> = SEED.trim().lines().associate { l -> val c = l.split('|'); val n = { i: Int -> c[i].toIntOrNull() ?: 0 }; c[0] to Nota(score(n(1), n(2), n(3), n(4), 0, 0, n(5), n(6)), c[7].toDoubleOrNull() ?: -1.0, true) }
    @Volatile private var tops = IntArray(0)
    init { try { if (file.isFile) use(read(file.readText())) } catch (_: Exception) {}; if (tops.isEmpty()) use(emptyMap()) }

    @Synchronized private fun use(m: Map<String, Nota>) { base = base + m; tops = IntArray(TASKS.size) { t -> base.values.map { it.s[t] }.sortedDescending().getOrElse(1) { 0 } } }
    private fun read(t: String): Map<String, Nota> = obj(MiniJson.parse(t)).orEmpty().mapNotNull { (k, v) -> val l = v as? List<*> ?: return@mapNotNull null; k to Nota(IntArray(TASKS.size) { num(l.getOrNull(it)).toInt() }, num(l.getOrNull(5)), num(l.getOrNull(6)) > 0) }.toMap()

    /** Baixa as notas novas. Devolve true se algo mudou; uma falha só tenta de novo depois de uma hora. */
    fun refresh(force: Boolean = false): Boolean {
        val mark = File(file.path + ".hora"); val now = System.currentTimeMillis(); if (!force && ((file.isFile && now - file.lastModified() in 0..DAY) || (mark.isFile && now - mark.lastModified() in 0..3600_000L))) return false
        try { mark.writeText("1"); mark.setLastModified(now) } catch (_: Exception) {}
        val c = URL(url).openConnection() as HttpURLConnection
        return try {
            c.connectTimeout = 10_000; c.readTimeout = 30_000; c.setRequestProperty("User-Agent", "Sasa-AI"); if (c.responseCode != 200) return false
            val m = parse(c.inputStream.bufferedReader().use { it.readText() }); if (m.size < 20) return false
            val t = File(file.path + ".tmp"); t.writeText(MiniJson.stringify(m.mapValues { (_, n) -> n.s.toList() + listOf(n.price, if (n.tools) 1 else 0) })); if (!t.renameTo(file)) { file.delete(); t.renameTo(file) }; use(m); true
        } catch (_: Exception) { false } finally { c.disconnect() }
    }

    fun parse(text: String): Map<String, Nota> {
        val out = HashMap<String, Nota>()
        for (x in (obj(MiniJson.parse(text))?.get("data") as? List<*>).orEmpty()) {
            val m = obj(x) ?: continue; val id = m["id"] as? String ?: continue; if (id.startsWith("~") || Regex(":(batch|tee|free|extended|nitro|floor)$").containsMatchIn(id) || OTHER.containsMatchIn(id)) continue
            val b = obj(m["benchmarks"]); val a = obj(b?.get("artificial_analysis")); val e = HashMap<String, Int>(); (b?.get("design_arena") as? List<*>).orEmpty().forEach { r -> obj(r)?.let { val k = it["category"] as? String; if (k != null) e[k] = num(it["elo"]).toInt() } }
            val s = score(e["gamedev"] ?: 0, e["3d"] ?: 0, e["codecategories"] ?: 0, e["website"] ?: 0, e["uicomponent"] ?: 0, e["fullstack"] ?: 0, num(a?.get("intelligence_index")).toInt(), num(a?.get("coding_agent_index") ?: a?.get("coding_index")).toInt())
            val k = norm(id); val n = Nota(s, num(obj(m["pricing"])?.get("prompt")) * 1e6, (m["supported_parameters"] as? List<*>)?.contains("tools") == true); val old = out[k]; if (old == null || n.s.sum() > old.s.sum()) out[k] = n
        }
        return out
    }

    private fun find(id: String): Nota? {
        val k = norm(id); val b = base; b[k]?.let { return it }
        return b.entries.filter { (x, _) -> (k.startsWith("$x-") && same(k.removePrefix("$x-"))) || (x.startsWith("$k-") && same(x.removePrefix("$k-"))) }.maxByOrNull { it.key.length }?.value
    }

    /** Acrescenta a cada modelo: cost, price (1 a 3), grade por tarefa (3 ótimo, 2 bom, 1 simples, 0 sem nota), score e short. */
    fun mark(models: List<Map<String, Any?>>): List<Map<String, Any?>> = models.filter { !OTHER.containsMatchIn((it["id"] as? String).orEmpty().substringAfter('/')) }.map { m ->
        val id = m["id"] as? String ?: ""; val n = find(id); val p = id.substringBefore('/'); val c = cost(id); val s = n?.s ?: IntArray(TASKS.size); val noTools = n != null && !n.tools
        m + mapOf("cost" to c, "price" to (if (c != "paid" || n == null || n.price <= 0) 0 else if (n.price < .6) 1 else if (n.price < 2.6) 2 else 3), "short" to (p in SHORT), "tools" to !noTools,
            "score" to TASKS.indices.associate { TASKS[it] to s[it] }, "grade" to TASKS.indices.associate { t -> TASKS[t] to (if (s[t] <= 0) 0 else if (noTools && t != 4 && t != 2) 1 else (tops[t] - s[t]).let { d -> if (d <= GREAT[t]) 3 else if (d <= GOOD[t]) 2 else 1 }) })
    }
}

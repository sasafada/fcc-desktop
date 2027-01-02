package app.fcc.ai

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import java.io.File
import java.util.concurrent.Executors

/**
 * Cérebro do app: liga a interface (WebView) ao backend existente.
 * Conversas, histórico, pasta/sincronização, FCC Server e Claude Code (processo em modo -p).
 * Nada aqui desenha tela — tudo chega à interface como JSON pela ponte.
 */
class ChatController(private val ctx: Context, private val host: Host) {

    interface Host {
        fun js(code: String)
        fun pickFolder(convId: String)
        fun pickAttachment()
        fun pickPack()
        fun keepScreen(on: Boolean)
        fun askMic(done: (Boolean) -> Unit)
        fun openAdmin(view: String = "")
        fun openUrl(url: String)
        fun copy(text: String)
        fun retryExtraction()
        fun speak(id: String, text: String, rate: Float, pitch: Float)
        fun exportVideo(file: File, share: Boolean)
        fun openObra(conv: String, path: String, title: String)
        fun testObra(conv: String, path: String)
        fun installApk(file: File)
        fun perms(): Map<String, Boolean>
        fun askPerm(k: String)
        fun exitApp()
        fun listen(on: Boolean, drop: Boolean)
        fun notifyDone(title: String, text: String)
    }

    private class Turn(val runner: ClaudeRunner?, val msg: Message, val builder: MessageBuilder) { @Volatile var stopRequested = false }
    private class SyncInfo(var state: String = "idle", var last: Long = 0, var summary: String = "")

    private val ui = Handler(Looper.getMainLooper())
    private val prefs = ctx.getSharedPreferences("fcc", Context.MODE_PRIVATE)
    val store = ConversationStore(ctx)
    private val chats = ChatStore(File(ctx.filesDir, "chats"))
    private val cache = java.util.concurrent.ConcurrentHashMap<String, MutableList<Message>>()     // lidos por mais de uma linha de execução
    private val turns = java.util.concurrent.ConcurrentHashMap<String, Turn>()
    private val syncInfo = java.util.concurrent.ConcurrentHashMap<String, SyncInfo>()
    private val syncPool = Executors.newSingleThreadExecutor()
    private val modelPool = Executors.newSingleThreadExecutor()
    private val filePool = Executors.newSingleThreadExecutor()
    private val voicePool = Executors.newFixedThreadPool(2)
    private val linkPool = Executors.newCachedThreadPool()
    private val eleven = Eleven(File(ctx.filesDir, "vozes"))
    private val conex = Conexoes(File(ctx.filesDir, "conexoes.json"), { Segredo.read(prefs, "gh_token") }, { u -> ui.post { host.openUrl(u) } }, { pushConns() }, Segredo::seal, Segredo::open) { _, conv, m ->
        if (store.find(conv) == null) throw Eleven.Falha("Conversa não encontrada."); eleven.mcp(m, elevenKey(), prefs.getString("eleven_voice", "").orEmpty(), Workspace.dir(ctx, conv).apply { mkdirs() }) }
    private val lastSyncAt = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private val notices = ArrayList<Map<String, Any?>>()
    private var busy: Map<String, Any?>? = null
    private var started = false
    @Volatile private var model = ""                     // modelo padrão do FCC, mostrado na tela
    private val noticeFile = File(ctx.filesDir, "notices.json")

    init { loadNotices(); FccServer.listener = { st, msg -> ui.post { onServerState(st, msg) } } }

    // ------------------------------------------------------------------ ciclo de vida
    /** Chamado quando o Linux está pronto (extraído). */
    fun start() {
        started = true
        busy = null
        FccServer.ensure(ctx)
        pushAll()
    }

    fun setBusy(title: String?, text: String = "", pct: Double? = null, error: Boolean = false) {
        busy = if (title == null) null else linkedMapOf("title" to title, "text" to text, "pct" to (pct ?: -1.0), "error" to error)
        pushState()
    }

    @Volatile private var visible = true

    fun onForeground() {
        visible = true
        val c = store.active()
        if (started && c.treeUri != null && System.currentTimeMillis() - (lastSyncAt[c.id] ?: 0L) > 10_000) syncQuiet(c)
    }

    fun onBackground() { visible = false; if (started) syncQuiet(store.active()) }

    /** Relê qual modelo está em uso (servidor pronto, painel de provedores fechado). */
    fun refreshModel() {
        if (FccServer.state != FccServer.State.READY) return
        filePool.execute { val m = ProviderCheck.check(FccServer.port).model; if (m.isNotEmpty() && m != model) { model = m; ui.post { pushState() } } }
    }

    private val notas = Modelos(File(ctx.filesDir, "notas-modelos.json"))
    private val PICKS = listOf("chat", "code", "game", "video")
    /** Modelo deste pedido: o do vídeo ou do jogo, se a pessoa escolheu um; senão, o do Chat ou do Code. */
    private fun modelFor(c: Conversation, prompt: String): String {
        val past = msgsOf(c.id); val g = { k: String -> prefs.getString("model_$k", "").orEmpty() }; val base = g(if (c.kind == "chat") "chat" else "code")
        if (c.kind == "game") return g("game").ifEmpty { base }
        val apps = past.flatMap { it.blocks }.filter { it.kind == "app" }; val kinds = Prompts.guides(prompt, c.kind == "chat", false, past.any { it.role == "assistant" && it.plainText().contains("```video") }, apps.any { it.label == "jogo" }, apps.any { it.label == "site" })
        return (if ("criar-video" in kinds) g("video") else if ("criar-jogo" in kinds || "criar-mundo" in kinds) g("game") else "").ifEmpty { base }
    }

    private fun loadModels(refresh: Boolean) {
        val reply: (Map<String, Any?>) -> Unit = { host.js("FCC.models(${MiniJson.stringify(it)})") }
        if (FccServer.state != FccServer.State.READY) { reply(mapOf("error" to "O assistente ainda está iniciando. Aguarde alguns segundos.")); return }
        modelPool.execute {
            try {
                val r = FccApi.models(FccServer.port, refresh)
                (r["default"] as? String)?.takeIf { it.isNotEmpty() }?.let { model = it }
                @Suppress("UNCHECKED_CAST") fun full() = r + mapOf("models" to notas.mark((r["models"] as? List<Map<String, Any?>>).orEmpty()))
                reply(full()); voicePool.execute { if (notas.refresh()) reply(full()) }
            } catch (e: Exception) { reply(mapOf("error" to "Não consegui carregar os modelos: ${e.message}")) }
        }
    }

    private fun addKey(field: String, value: String, name: String) {
        if (field.isEmpty() || value.isEmpty()) return
        modelPool.execute {
            val err = try { FccApi.addKey(FccServer.port, field, value) } catch (e: Exception) { "Não consegui salvar a chave: ${e.message}" }
            host.js("FCC.keySaved(${MiniJson.stringify(name)}, ${MiniJson.stringify(err)})")
            if (err == null) loadModels(true)
        }
    }

    fun shutdown() {
        turns.values.forEach { it.runner?.stop() }
        FccServer.listener = null
    }

    // ------------------------------------------------------------------ mensagens vindas da interface
    @Suppress("UNCHECKED_CAST")
    fun onMessage(json: String) {
        val m = try { MiniJson.parse(json) as? Map<String, Any?> } catch (_: Exception) { null } ?: return
        when (m["a"] as? String) {
            "ready" -> pushAll()
            "send" -> send((m["text"] as? String).orEmpty(), (m["files"] as? List<Any?>).orEmpty().mapNotNull { it as? Map<String, Any?> })
            "stop" -> stop(store.active().id)
            "newConv" -> { val a = store.active(); val c = if (msgsOf(a.id).isEmpty()) a else store.add("", a.kind); store.setActive(c.id); rememberTab(); pushAll(); host.js("FCC.go('chat')") }
            "openConv" -> (m["id"] as? String)?.let { openConv(it) }
            "renameConv" -> { val c = store.find(m["id"] as? String ?: ""); val n = (m["name"] as? String)?.trim().orEmpty(); if (c != null && n.isNotEmpty()) { c.name = n.take(80); store.save(); pushState() } }
            "deleteConv" -> (m["id"] as? String)?.let { deleteConv(it) }
            "kind" -> openKind(kindIn(m))
            "kindMove" -> { val k = kindIn(m); store.active().kind = k; store.save(); rememberTab(); pushState() }
            "bringConv" -> bringConv(m["id"] as? String ?: "")
            "stat" -> videoStat(m["conv"] as? String ?: "", m["path"] as? String ?: "")
            "videoPart" -> filePool.execute { videoPart(m) }
            "videoExport" -> {
                val f = resolveIn(m["conv"] as? String ?: "", m["path"] as? String ?: "")
                if (f != null && f.isFile && (f.name.endsWith(".mp4", true) || f.name.endsWith(".mp3", true))) host.exportVideo(f, m["share"] == true) else toast("Não encontrei o arquivo.")
            }
            "appOpen" -> openObra(m["conv"] as? String ?: "", m["path"] as? String ?: "")
            "appTest" -> host.testObra(m["conv"] as? String ?: "", m["path"] as? String ?: "")
            "appShare" -> shareObra(m["conv"] as? String ?: "", m["path"] as? String ?: "")
            "terms" -> { prefs.edit().putInt("terms", (m["v"] as? Number)?.toInt() ?: 0).putLong("terms_at", System.currentTimeMillis()).apply(); pushState() }
            "introDone" -> { prefs.edit().putBoolean("intro", true).apply(); pushState() }
            "perm" -> host.askPerm(m["k"] as? String ?: "")
            "games" -> filePool.execute { pushGames() }
            "apkInfo" -> filePool.execute { apkInfo(m) }
            "apkMake" -> modelPool.execute { apkMake(m) }
            "apkInstall" -> lastApk?.takeIf { it.isFile }?.let { host.installApk(it) } ?: toast("Crie o APK de novo.")
            "apkShare" -> lastApk?.takeIf { it.isFile }?.let { host.exportVideo(it, true) } ?: toast("Crie o APK de novo.")
            "ghInfo" -> filePool.execute { ghInfo(m) }
            "ghToken" -> modelPool.execute { ghToken((m["token"] as? String).orEmpty().trim()) }
            "conns" -> filePool.execute { pushConns() }
            "connLink" -> linkPool.execute { link((m["id"] as? String).orEmpty()) { id -> conex.link(id, (m["key"] as? String).orEmpty()) { k -> val n = eleven.voices(k).size; eleven.credits(k)?.let { "$it créditos restantes" } ?: "$n vozes disponíveis" }; id } }
            "connCustom" -> linkPool.execute { link("") { conex.custom((m["name"] as? String).orEmpty(), (m["url"] as? String).orEmpty(), (m["key"] as? String).orEmpty().trim()) } }
            "connSet" -> filePool.execute { conex.option((m["id"] as? String).orEmpty(), (m["k"] as? String).orEmpty(), m["v"] == true) }
            "connDrop" -> filePool.execute { conex.drop((m["id"] as? String).orEmpty()); if (m["id"] == "elevenlabs") pushVoice(null) }
            "connCancel" -> conex.cancel()
            "elevenVoices" -> voicePool.execute { say("elevenVoices", try { val k = elevenKey(); val l = eleven.voices(k); val cr = eleven.credits(k); if (cr != null) conex.info("elevenlabs", "$cr créditos restantes"); mapOf("list" to l, "credits" to cr) } catch (e: Exception) { mapOf("error" to e.message) }) }
            "ghOut" -> { prefs.edit().remove("gh_token").remove("gh_user").apply(); pushState() }
            "ghSend" -> modelPool.execute { ghSend(m) }
            "skills" -> filePool.execute { pushSkills() }
            "skillToggle" -> filePool.execute { Skills.toggle(ctx, m["name"] as? String ?: "", m["on"] == true); pushSkills() }
            "skillDelete" -> filePool.execute { Skills.delete(ctx, m["name"] as? String ?: ""); pushSkills() }
            "skillSave" -> filePool.execute {
                val err = try { Skills.save(ctx, m["old"] as? String ?: "", m["name"] as? String ?: "", m["desc"] as? String ?: "", m["text"] as? String ?: "") } catch (e: Exception) { "Não consegui salvar: ${e.message}" }
                host.js("FCC.skillDone(${MiniJson.stringify(mapOf("error" to err))})"); pushSkills()
            }
            "awake" -> { recording = m["on"] == true; host.keepScreen(recording); updateWake() }
            "update" -> checkUpdate(m["repo"] as? String ?: "")
            "voiceGet" -> filePool.execute { pushVoice(null) }
            "voiceSet" -> filePool.execute { pushVoice(Voz.set(ctx, m)) }
            "aiTts" -> voicePool.execute { aiVoice(m) }
            "videoEdit" -> filePool.execute { saveLines(m) }
            "listen" -> if (m["on"] == true) host.askMic { ok -> if (ok) host.listen(true, false) else host.js("FCC.heardEnd(${MiniJson.stringify("Sem o microfone não dá para ouvir. Libere nas permissões do app.")})") } else host.listen(false, m["drop"] == true)
            "recStart" -> recStart(m)
            "recStop" -> Voz.stop()
            "recDel" -> filePool.execute { voiceFile(m)?.delete(); videoStat(m["conv"] as? String ?: "", m["path"] as? String ?: "") }
            "packFile" -> host.pickPack()
            "packLink" -> pack { Packs.fromLink(ctx, m["text"] as? String ?: "") }
            "packText" -> pack { Packs.fromText(ctx, m["text"] as? String ?: ""); "" }
            "packPath" -> { val f = workspaceFile(m["conv"] as? String ?: "", m["path"] as? String ?: ""); pack { Packs.fromFile(ctx, f?.name ?: "") { f?.inputStream() }; "" } }
            "packInstall" -> modelPool.execute {
                val keys = (m["keys"] as? List<*>).orEmpty().filterIsInstance<String>()
                val r: Map<String, Any?> = try { mapOf("done" to Packs.install(ctx, keys, m["mode"] as? String ?: "")) }
                    catch (e: Packs.NeedsChoice) { mapOf("ask" to e.names, "parts" to e.parts, "keys" to keys) }
                    catch (e: Exception) { mapOf("error" to packError(e)) }
                host.js("FCC.packDone(${MiniJson.stringify(r)})"); pushSkills()
            }
            "pickFolder" -> host.pickFolder(store.active().id)
            "useInternal" -> useInternal(store.active())
            "syncNow" -> syncManual(store.active())
            "report" -> showReport(store.active())
            "admin" -> host.openAdmin(if (m["focus"] == "models") "/model_config" else "")
            "models" -> loadModels(m["refresh"] == true)
            "pickModel" -> { val k = (m["kind"] as? String)?.takeIf { it in PICKS } ?: "code"; prefs.edit().putString("model_$k", (m["id"] as? String).orEmpty()).apply(); pushState() }
            "addKey" -> addKey(m["key"] as? String ?: "", (m["value"] as? String).orEmpty().trim(), m["name"] as? String ?: "")
            "tts" -> host.speak(m["id"] as? String ?: "", (m["text"] as? String ?: "").take(3000), (m["rate"] as? Number)?.toFloat() ?: 1f, (m["pitch"] as? Number)?.toFloat() ?: 1f)
            "exit" -> host.exitApp()
            "restartServer" -> FccServer.restart(ctx)
            "serverLog" -> showServerLog()
            "attach" -> host.pickAttachment()
            "ls" -> listDir(m["path"] as? String ?: "")
            "cat" -> readFile(m["path"] as? String ?: "")
            "copy" -> host.copy(m["text"] as? String ?: "")
            "open" -> (m["url"] as? String)?.takeIf { it.startsWith("http://") || it.startsWith("https://") }?.let { host.openUrl(it) }
            "setting" -> setSetting(m["key"] as? String ?: "", m["value"])
            "profile" -> { prefs.edit().putString("user", (m["name"] as? String).orEmpty().take(40)).apply(); pushState() }
            "readNotices" -> { for (i in notices.indices) notices[i] = notices[i] + ("read" to true); saveNotices(); pushState() }
            "clearNotices" -> { notices.clear(); saveNotices(); pushState() }
            "retryExtract" -> host.retryExtraction()
        }
    }

    // ------------------------------------------------------------------ conversas
    /** No Chat não há projeto: não precisa escolher pasta. */
    private fun configured(c: Conversation) = c.kind != "code" || c.treeUri != null || c.internal

    private fun msgsOf(id: String): MutableList<Message> = cache.getOrPut(id) { chats.load(id) }

    private fun kindIn(m: Map<String, Any?>) = (m["kind"] as? String)?.takeIf { it == "chat" || it == "game" } ?: "code"
    private fun rememberTab() { val c = store.active(); prefs.edit().putString("kind", c.kind).putString("last_${c.kind}", c.id).apply() }

    /** Cada aba tem as próprias conversas: volta para a última dela, ou começa uma em branco. */
    private fun openKind(k: String) {
        val now = store.active(); if (now.kind == k) return
        // uma conversa ainda em branco só troca de aba, para não deixar várias vazias na lista
        val last = store.find(prefs.getString("last_$k", "").orEmpty())?.takeIf { it.kind == k }
        val to = last ?: store.items.lastOrNull { it.kind == k }
        if (to != null) openConv(to.id) else if (msgsOf(now.id).isEmpty() && now.treeUri == null && !now.internal) { now.kind = k; store.save(); rememberTab(); pushAll() }
        else openConv(store.add("", k).id)
    }

    /** Leva o texto de outra conversa para esta, como anexo. Só acontece quando a pessoa escolhe. */
    private fun bringConv(id: String) {
        val from = store.find(id) ?: return; val c = store.active(); if (from.id == c.id) return
        val text = msgsOf(id).toList().mapNotNull { x -> val t = synchronized(x) { x.plainText() }.trim(); if (t.isEmpty()) null else (if (x.role == "user") "## Pessoa" else "## Assistente") + "\n" + t }
        if (text.isEmpty()) { toast("Essa conversa está vazia."); return }
        val title = "conversa-" + Skills.slug(from.name).ifEmpty { "anterior" }.take(40) + ".md"
        filePool.execute {
            try {
                val dir = File(Workspace.dir(ctx, c.id), "anexos").apply { mkdirs() }
                var body = text.joinToString("\n\n"); if (body.length > 120_000) body = "(começo cortado)\n" + body.takeLast(120_000)
                File(dir, title).writeText("# Conversa anterior: ${from.name}\nUse como contexto do que já foi combinado.\n\n$body")
                ui.post { if (store.active().id == c.id) host.js("FCC.attached(${MiniJson.stringify(listOf(mapOf("name" to title, "path" to "anexos/$title")))})") }
            } catch (e: Exception) { toast("Não consegui trazer a conversa: ${e.message}") }
        }
    }

    private fun openConv(id: String) {
        val prev = store.active()
        if (prev.id != id) syncQuiet(prev)
        if (store.find(id) == null) return
        store.setActive(id); rememberTab()
        pushAll()
        val c = store.active()
        if (c.treeUri != null) syncQuiet(c)
    }

    private fun deleteConv(id: String) {
        val c = store.find(id) ?: return
        turns.remove(id)?.let { it.stopRequested = true; it.runner?.stop() }; updateWake()
        c.treeUri?.let { t -> if (store.items.none { it.id != id && it.treeUri == t }) Workspace.releasePermission(ctx, t) }
        Workspace.deleteAll(ctx, id)
        chats.delete(id); cache.remove(id)
        val session = c.claudeSession; filePool.execute { Workspace.forgetSession(ctx, session) }
        val open = store.activeId == id
        store.remove(id)
        if (open) { store.setActive((store.items.lastOrNull { it.kind == c.kind } ?: store.add("", c.kind)).id); rememberTab() }   // continua na mesma aba
        pushAll()
    }

    // ------------------------------------------------------------------ envio / geração
    private fun send(text: String, files: List<Map<String, Any?>>) {
        val c = store.active()
        if (!configured(c)) { host.js("FCC.needFolder()"); return }
        if (turns.containsKey(c.id)) { toast("Aguarde a resposta terminar ou toque em parar."); return }
        val clean = text.trim()
        if (clean.isEmpty() && files.isEmpty()) return

        val ub = ArrayList<Block>()
        val paths = ArrayList<String>()
        for (f in files) {
            val name = f["name"] as? String ?: continue; val path = f["path"] as? String ?: continue
            ub.add(Block("file", name = name, detail = path)); paths.add(path)
        }
        if (clean.isNotEmpty()) ub.add(Block("text", clean))
        val list = msgsOf(c.id)
        val um = Message(role = "user", blocks = ub)
        val am = Message(role = "assistant", streaming = true)
        list.add(um); list.add(am)
        if (list.size == 2 && Regex("^Conversa \\d+$").matches(c.name)) {      // título automático
            c.name = (clean.ifEmpty { "Arquivos anexados" }).lineSequence().first().take(40); store.save()
        }
        chats.save(c.id, list)
        host.js("FCC.messages(${MiniJson.stringify(c.id)}, ${MiniJson.stringify(list.map { it.toMap() })})")
        var prompt = if (clean.isEmpty()) "Analise os arquivos anexados." else clean
        if (paths.isNotEmpty()) prompt += "\n\n[Arquivos anexados na pasta de trabalho: ${paths.joinToString(", ")}]"
        runTurn(c, am, prompt, attempt = 0)
    }

    private fun runTurn(c: Conversation, am: Message, prompt: String, attempt: Int) {
        val builder = MessageBuilder(am)
        val turn = Turn(null, am, builder)
        turns[c.id] = turn; updateWake()
        pushState(); pushMsg(c.id, am)
        Thread({
            try {
                // 1) assistente interno pronto?
                if (FccServer.state != FccServer.State.READY) {
                    note(c.id, am, "Preparando o assistente… (na primeira vez pode levar alguns minutos)", "wait")
                    FccServer.ensure(ctx)
                    val t0 = System.currentTimeMillis()
                    while (!turn.stopRequested && FccServer.state != FccServer.State.READY && FccServer.state != FccServer.State.FAILED &&
                        System.currentTimeMillis() - t0 < 8 * 60_000L) Thread.sleep(500)
                    if (turn.stopRequested) { finishTurn(c, am, turn, "Interrompido."); return@Thread }
                    if (FccServer.state != FccServer.State.READY) {
                        synchronized(am) { am.blocks.add(Block("error", text = "O assistente interno não iniciou. ${FccServer.lastError.take(300)}".trim())) }
                        finishTurn(c, am, turn, null); return@Thread
                    }
                    note(c.id, am, "", "")
                }
                // 1b) o provedor do modelo padrão está configurado? (evita 10 tentativas silenciosas)
                val chosen = modelFor(c, prompt)
                val pc = ProviderCheck.check(FccServer.port, chosen)
                if (chosen.isEmpty() && pc.model.isNotEmpty()) model = pc.model
                if (!pc.ready) {
                    synchronized(am) { am.blocks.add(Block("error", text = pc.message)) }
                    finishTurn(c, am, turn, null); return@Thread
                }
                // 2) traz para o Linux o que mudou na pasta do Android
                val chat = c.kind == "chat"
                if (c.treeUri != null && !chat) {
                    note(c.id, am, "Sincronizando arquivos da pasta…", "wait")
                    val rep = Workspace.sync(ctx, c)
                    lastSyncAt[c.id] = System.currentTimeMillis()
                    recordSync(c, rep)
                    note(c.id, am, "", "")
                }
                if (turn.stopRequested) { finishTurn(c, am, turn, "Interrompido."); return@Thread }
                // 3) executa o Claude Code
                Proot.prepareRootfs(ctx)
                val ws = Workspace.dir(ctx, c.id).apply { mkdirs() }
                val mode = prefs.getString("mode", "auto") ?: "auto"
                val level = (prefs.getString("level", "high") ?: "high").takeIf { it in Prompts.LEVELS } ?: "high"
                val inner = ArrayList<String>()
                inner += listOf("/root/.local/bin/fcc-claude", "-p", "--output-format", "stream-json", "--verbose",
                    "--include-partial-messages",
                    // sem isto o Claude Code repetiria a 1ª instrução da conversa mesmo depois de alternar Chat/Code
                    "--system-prompt-snapshot", "off", "--effort", level)
                val past = msgsOf(c.id).flatMap { x -> x.blocks.filter { it.kind == "app" } }
                val guides = Prompts.guides(prompt, chat, c.kind == "game", msgsOf(c.id).any { it.role == "assistant" && it.plainText().contains("```video") },
                    past.any { it.label == "jogo" }, past.any { it.label == "site" }, past.lastOrNull { it.label == "jogo" }?.status == "mundo")
                // conexões citadas no pedido ou nas últimas mensagens; em vídeo, a voz da ElevenLabs entra pelo estúdio
                val said = msgsOf(c.id).filter { it.role == "user" }.takeLast(4).map { it.plainText().take(3000) } + prompt.take(6000)
                val linked = conex.wanted(said, if ("criar-video" in guides) setOf("elevenlabs") else emptySet())
                val guide = guides.joinToString("") { Skills.guide(ctx, it) } + conex.prompt(linked) + conex.missing(prompt.take(3000))
                val tools = linked.joinToString("") { ",mcp__" + it.id }
                if (linked.isNotEmpty()) inner += listOf("--mcp-config", conex.config(linked, c.id))
                Skills.sync(ctx)
                // Chat: instrução curta e poucas ferramentas = resposta mais rápida e nada é alterado nos arquivos
                inner += Skills.pluginArgs(ctx)
                inner += if (chat) listOf("--permission-mode", "default", "--tools", "Read,WebSearch,WebFetch,Skill", "--strict-mcp-config",
                    "--allowedTools", "WebSearch,WebFetch,Skill$tools", "--system-prompt", Prompts.chat(level) + guide)
                else listOf("--permission-mode", mode, "--allowedTools", "Skill$tools", "--append-system-prompt", Prompts.code(level) + (if (c.kind == "game") Prompts.GAME else "") + guide)
                // modelo próprio do Chat ou do Code: vai em cada pedido, sem mudar a configuração geral do FCC
                val extra = linkedMapOf<String, Any?>("cleanupPeriodDays" to 3650)     // o padrão apaga a memória da conversa em 30 dias
                if (chosen.isNotEmpty()) {
                    val id = "anthropic/$chosen"; inner += listOf("--model", id)
                    extra["env"] = listOf("HAIKU", "SONNET", "OPUS").associate { "ANTHROPIC_DEFAULT_${it}_MODEL" to id }
                }
                inner += listOf("--settings", MiniJson.stringify(extra))
                c.claudeSession?.let { inner += listOf("--resume", it) }
                inner += listOf("--", prompt + handEdits(c.id))
                val guestEnv = arrayListOf("HOST=127.0.0.1", "PORT=${FccServer.port}", "IS_SANDBOX=1")
                if (linked.isNotEmpty()) guestEnv += listOf("ENABLE_TOOL_SEARCH=false", "MCP_TIMEOUT=30000", "MCP_TOOL_TIMEOUT=200000")
                val cmd = Proot.args(ctx, listOf("${ws.path}:/workspace", "${Porteiro.guestDir(ctx).path}:/root/.fcc"), "/workspace", guestEnv, inner)
                val env = Proot.env(ctx).associate { it.substringBefore('=') to it.substringAfter('=') }
                val runner = ClaudeRunner(cmd, env, ctx.filesDir)
                val running = Turn(runner, am, builder).also { it.stopRequested = turn.stopRequested }
                turns[c.id] = running; updateWake()
                if (turn.stopRequested) { running.stopRequested = true; runner.stop() }        // Parar tocado bem nesta troca
                val since = System.currentTimeMillis() / 1000 * 1000        // alguns sistemas de arquivos guardam só segundos
                val gate = Object(); var finished = false
                var lastPush = 0L
                runner.start(object : ClaudeRunner.Listener {
                    override fun onEvent(ev: ChatEvent) {
                        var changed = false
                        synchronized(am) { changed = builder.apply(ev) }
                        if (ev is ChatEvent.Session) { c.claudeSession = ev.id; store.save() }
                        if (ev is ChatEvent.Done && ev.sessionId != null) { c.claudeSession = ev.sessionId; store.save() }
                        if (changed) {
                            val now = System.currentTimeMillis()
                            if (ev is ChatEvent.Text && now - lastPush < 90) return
                            lastPush = now
                            ui.post { pushMsg(c.id, am) }
                        }
                    }
                    override fun onFinished(exitCode: Int, stoppedByUser: Boolean, stderrTail: String) {
                        // sessão antiga que não existe mais: recomeça sem --resume (uma vez)
                        val failedResume = !builder.finished && c.claudeSession != null && stderrTail.contains("No conversation found")
                        val resumeErr = am.blocks.any { it.kind == "error" && it.text.contains("No conversation found") }
                        if ((failedResume || resumeErr) && attempt == 0 && !stoppedByUser) {
                            synchronized(am) { am.blocks.removeAll { it.kind == "error" } }
                            c.claudeSession = null; store.save()
                            turns.remove(c.id); updateWake()
                            ui.post { runTurn(c, am, prompt, 1) }
                            return
                        }
                        if (!builder.finished) {
                            synchronized(am) {
                                if (stoppedByUser) am.blocks.add(Block("text", "_Resposta interrompida._"))
                                else am.blocks.add(Block("error", text = (stderrTail.ifBlank { "O Claude Code encerrou sem responder (código $exitCode)." })))
                            }
                        }
                        try { File(ws, "audios").listFiles().orEmpty().filter { it.isFile && it.extension.lowercase() == "mp3" && it.lastModified() >= since }.sortedBy { it.lastModified() }.take(8).let { l -> synchronized(am) { l.forEach { am.blocks.add(Block("audio", name = it.nameWithoutExtension, detail = "audios/" + it.name, status = "ok")) } } } } catch (_: Exception) {}
                        if (!chat) try {
                            val made = Obras.changed(ctx, ws, since)
                            synchronized(am) { made.forEach { am.blocks.add(Block("app", name = it.title, label = if (it.game) "jogo" else "site", detail = it.path, status = if (it.world) "mundo" else "ok")) } }
                        } catch (e: Exception) { android.util.Log.w("fcc", "obras: ${e.message}") }
                        finishTurn(c, am, running, null)
                    }
                })
            } catch (e: Exception) {
                synchronized(am) { am.blocks.add(Block("error", text = "${e.javaClass.simpleName}: ${e.message}")) }
                finishTurn(c, am, turn, null)
            }
        }, "turn-${c.id.take(6)}").also { it.isDaemon = true }.start()
    }

    private fun finishTurn(c: Conversation, am: Message, turn: Turn, extraText: String?) {
        synchronized(am) {
            if (extraText != null) am.blocks.add(Block("text", "_${extraText}_"))
            am.streaming = false; am.note = ""; am.noteKind = ""
            am.blocks.filter { it.kind == "tool" && it.status == "run" }.forEach { it.status = "ok" }
        }
        ui.post {
            turns.remove(c.id); updateWake()
            if (store.find(c.id) == null) {       // apagada enquanto a IA respondia: não pode voltar para o disco
                cache.remove(c.id); filePool.execute { Workspace.deleteAll(ctx, c.id); Workspace.forgetSession(ctx, c.claudeSession) }; return@post
            }
            try { chats.save(c.id, msgsOf(c.id)) } catch (_: Exception) {}
            pushMsg(c.id, am); pushState()
            if (!visible && !turn.stopRequested) {
                val bad = am.blocks.lastOrNull()?.kind == "error"; val made = am.blocks.lastOrNull { it.kind == "app" }
                host.notifyDone(if (bad) "A IA parou no meio" else if (made != null) (if (made.label == "jogo") "Seu jogo está pronto" else "Seu site está pronto") else "A IA respondeu", c.name.take(60))
            }
            if (c.treeUri != null && c.kind != "chat") syncQuiet(c)   // devolve para a pasta do Android o que a IA mudou
        }
    }

    private fun note(convId: String, am: Message, text: String, kind: String) {
        synchronized(am) { am.note = text; am.noteKind = kind }
        ui.post { pushMsg(convId, am) }
    }

    private fun stop(convId: String) {
        val t = turns[convId] ?: return
        t.stopRequested = true
        t.runner?.stop()
    }

    // ------------------------------------------------------------------ pasta + sincronização
    fun onFolderPicked(convId: String, uri: Uri?) {
        val c = store.find(convId) ?: return
        if (uri == null) return
        val other = store.items.firstOrNull { it.id != c.id && it.treeUri == uri.toString() }
        if (other != null) { toast("Esta pasta já é usada pela conversa “${other.name}”."); return }
        try { Workspace.takePermission(ctx, uri) } catch (e: Exception) { toast("Não foi possível guardar a permissão da pasta: ${e.message}"); return }
        val old = c.treeUri; val newTree = uri.toString()
        setBusy("Preparando a pasta", "Sincronizando seus arquivos…")
        syncPool.execute {
            if (old != null && old != newTree) {
                Workspace.sync(ctx, c)
                if (store.items.none { it.id != c.id && it.treeUri == old }) Workspace.releasePermission(ctx, old)
                Workspace.resetForNewFolder(ctx, c.id)
            }
            c.treeUri = newTree; c.internal = false; c.treeName = Workspace.displayName(ctx, uri); store.save()
            val rep = Workspace.sync(ctx, c) { msg -> ui.post { setBusy("Preparando a pasta", msg) } }
            lastSyncAt[c.id] = System.currentTimeMillis()
            ui.post { setBusy(null); recordSync(c, rep); pushAll(); if (!rep.isClean()) showSyncResult(c, rep) }
        }
    }

    private fun useInternal(c: Conversation) {
        val t = c.treeUri
        if (t == null) { c.internal = true; store.save(); pushState(); return }
        setBusy("Sincronizando", "Guardando as últimas mudanças antes de parar…")
        syncPool.execute {
            Workspace.sync(ctx, c)
            if (store.items.none { it.id != c.id && it.treeUri == t }) Workspace.releasePermission(ctx, t)
            c.treeUri = null; c.treeName = null; c.internal = true; store.save()
            ui.post { setBusy(null); pushAll() }
        }
    }

    private fun recordSync(c: Conversation, rep: SyncReport) {
        val si = syncInfo.getOrPut(c.id) { SyncInfo() }
        si.state = if (rep.errors.isNotEmpty()) "error" else "idle"; si.last = System.currentTimeMillis(); si.summary = rep.summary()
        if (!rep.isClean()) addNotice("Sincronização de “${c.name}”: ${rep.summary()}")
        pushState()
    }

    private fun syncQuiet(c: Conversation) {
        if (c.treeUri == null) return
        val si = syncInfo.getOrPut(c.id) { SyncInfo() }
        si.state = "syncing"; pushState()
        syncPool.execute {
            val rep = Workspace.sync(ctx, c)
            lastSyncAt[c.id] = System.currentTimeMillis()
            ui.post { recordSync(c, rep) }
        }
    }

    private fun syncManual(c: Conversation) {
        if (c.treeUri == null) { toast("Escolha uma pasta do celular para sincronizar."); return }
        val si = syncInfo.getOrPut(c.id) { SyncInfo() }
        si.state = "syncing"; pushState(); toast("Sincronizando…")
        syncPool.execute {
            val rep = Workspace.sync(ctx, c)
            lastSyncAt[c.id] = System.currentTimeMillis()
            ui.post { recordSync(c, rep); showSyncResult(c, rep) }
        }
    }

    private fun showSyncResult(c: Conversation, rep: SyncReport) {
        host.js("FCC.report(${MiniJson.stringify("“${c.name}”: ${rep.summary()}\n\n${rep.details()}")})")
    }

    private fun showReport(c: Conversation) {
        val f = Workspace.reportFile(ctx, c.id)
        val t = if (f.exists()) f.readText() else "Ainda não houve sincronização desta conversa."
        host.js("FCC.report(${MiniJson.stringify(t)})")
    }

    // ------------------------------------------------------------------ arquivos (navegador e anexos)
    private fun resolveInWorkspace(rel: String): File? = resolveIn(store.active().id, rel)

    private fun resolveIn(convId: String, rel: String): File? {
        if (store.find(convId) == null) return null
        val base = Workspace.dir(ctx, convId).canonicalFile
        val f = File(base, rel).canonicalFile
        return if (f.path == base.path || f.path.startsWith(base.path + File.separator)) f else null
    }

    private fun listDir(rel: String) {
        val id = store.active().id
        val reply: (Map<String, Any?>) -> Unit = { host.js("FCC.ls(${MiniJson.stringify(rel)}, ${MiniJson.stringify(it)})") }
        val dir = resolveInWorkspace(rel)
        if (dir == null || !dir.isDirectory) { reply(mapOf("error" to "Pasta não encontrada.")); return }
        val entries = (dir.listFiles() ?: emptyArray()).filter { !it.name.startsWith(".fcc") }
            .sortedWith(compareBy({ !it.isDirectory }, { it.name.lowercase() }))
            .map { linkedMapOf("name" to it.name, "dir" to it.isDirectory, "size" to if (it.isDirectory) 0L else it.length(), "mtime" to it.lastModified()) }
        if (id == store.active().id) reply(mapOf("entries" to entries))
    }

    private fun readFile(rel: String) {
        val f = resolveInWorkspace(rel)
        val reply: (Map<String, Any?>) -> Unit = { host.js("FCC.cat(${MiniJson.stringify(rel)}, ${MiniJson.stringify(it)})") }
        if (f == null || !f.isFile) { reply(mapOf("error" to "Arquivo não encontrado.")); return }
        try {
            val max = 200_000
            val bytes = f.inputStream().use { i -> val o = java.io.ByteArrayOutputStream(); val b = ByteArray(16384); while (o.size() <= max) { val n = i.read(b); if (n < 0) break; o.write(b, 0, n) }; o.toByteArray() }   // InputStream.readNBytes só existe do Android 13 em diante
            if (bytes.take(4096).any { it == 0.toByte() }) { reply(mapOf("error" to "Arquivo binário: não dá para exibir aqui.")); return }
            val truncated = bytes.size > max
            reply(mapOf("text" to String(bytes, 0, minOf(bytes.size, max), Charsets.UTF_8), "truncated" to truncated))
        } catch (e: Exception) { reply(mapOf("error" to "Não foi possível ler: ${e.message}")) }
    }

    // ------------------------------------------------------------------ habilidades, sites e jogos
    // ------------------------------------------------------------------ aparelho acordado enquanto há trabalho
    private var recording = false
    private val wake by lazy { (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "sasa:trabalho").apply { setReferenceCounted(false) } }
    /** Segura o processador durante uma resposta ou gravação; solta sozinho em 45 min se algo falhar. */
    private fun updateWake() = ui.post {
        try { if (recording || turns.isNotEmpty()) wake.acquire(45 * 60_000L) else if (wake.isHeld) wake.release() } catch (e: Exception) { android.util.Log.w("fcc", "wake: ${e.message}") }
    }
    fun release() { recording = false; Voz.stop(); try { if (wake.isHeld) wake.release() } catch (_: Exception) {} }

    // ------------------------------------------------------------------ versão nova
    private fun checkUpdate(repo: String) {
        if (!Regex("[\\w.-]+/[\\w.-]+").matches(repo)) return
        Thread {
            val r: Map<String, Any?> = try {
                val c = java.net.URL("https://api.github.com/repos/$repo/releases/latest").openConnection() as java.net.HttpURLConnection
                c.connectTimeout = 10_000; c.readTimeout = 10_000; c.setRequestProperty("Accept", "application/vnd.github+json")
                try {
                    when (c.responseCode) {
                        200 -> Update.newer(c.inputStream.bufferedReader().use { it.readText() }, versionName()) ?: emptyMap()
                        404 -> emptyMap()                               // nenhum Release publicado ainda
                        else -> mapOf("error" to "Não consegui verificar agora. Tente mais tarde.")
                    }
                } finally { c.disconnect() }
            } catch (_: Exception) { mapOf("error" to "Sem internet para verificar.") }
            host.js("FCC.update(${MiniJson.stringify(r)})")
        }.start()
    }

    private fun packError(e: Exception) = when (e) {
        is java.net.UnknownHostException, is java.net.ConnectException -> "Sem internet no momento."
        is java.net.SocketTimeoutException -> "A internet demorou demais. Tente de novo."
        is java.util.zip.ZipException -> "O arquivo está corrompido ou não é um .zip."
        else -> e.message ?: "Não consegui abrir."
    }

    /** Lê o pacote e manda para a interface a lista do que dá para adicionar. */
    private fun pack(load: () -> String) = modelPool.execute {
        val r: Map<String, Any?> = try { val want = load(); mapOf("items" to Packs.found(ctx), "want" to want) } catch (e: Exception) { mapOf("error" to packError(e)) }
        host.js("FCC.pack(${MiniJson.stringify(r)})")
    }

    fun onPack(uri: Uri) {
        host.js("FCC.packLoading()")
        pack {
            var name = "pacote.zip"
            ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { q -> if (q.moveToFirst()) name = q.getString(0) ?: name }
            Packs.fromFile(ctx, name) { ctx.contentResolver.openInputStream(uri) }; ""
        }
    }

    private fun pushSkills() {
        val l = try { Skills.list(ctx) } catch (e: Exception) { toast("Não consegui ler as habilidades: ${e.message}"); return }
        host.js("FCC.skills(${MiniJson.stringify(l)})")
    }

    private fun openObra(conv: String, path: String) {
        filePool.execute {
            val f = workspaceFile(conv, path)
            val o = try { f?.let { Obras.open(ctx, Workspace.dir(ctx, conv), it) } } catch (_: Exception) { null }
            if (o == null) toast(if (f == null) "Não encontrei o arquivo." else "Este projeto precisa ser compilado antes de abrir. Peça à IA uma versão em HTML puro.") else ui.post { host.openObra(conv, path, o.title) }
        }
    }

    private fun shareObra(conv: String, path: String) {
        filePool.execute {
            try {
                val f = workspaceFile(conv, path) ?: throw java.io.IOException("arquivo não encontrado")
                val o = Obras.open(ctx, Workspace.dir(ctx, conv), f)
                val out = Obras.pack(ctx, f, o?.title ?: f.nameWithoutExtension); ui.post { host.exportVideo(out, true) }
            } catch (e: Exception) { toast("Não consegui preparar o arquivo: ${e.message}") }
        }
    }

    // ------------------------------------------------------------------ jogos, APK e GitHub
    @Volatile private var lastApk: File? = null
    private val projFile = File(ctx.filesDir, "projetos.json")

    /** O que o app lembra de cada criação: pacote e versão do APK, ícone, repositório. */
    @Suppress("UNCHECKED_CAST")
    private fun projs(): MutableMap<String, Any?> = try { (MiniJson.parse(projFile.readText()) as? Map<String, Any?>).orEmpty().toMutableMap() } catch (_: Exception) { HashMap() }
    @Suppress("UNCHECKED_CAST")
    private fun proj(conv: String, path: String): Map<String, Any?> = synchronized(projFile) { projs()["$conv|$path"] as? Map<String, Any?> }.orEmpty()
    private fun remember(conv: String, path: String, v: Map<String, Any?>) = synchronized(projFile) {
        val all = projs(); all["$conv|$path"] = proj(conv, path) + v
        val t = File(projFile.path + ".tmp"); t.writeText(MiniJson.stringify(all)); t.renameTo(projFile); Unit
    }

    private fun say(fn: String, v: Map<String, Any?>) = host.js("FCC.$fn(${MiniJson.stringify(v)})")
    private fun Map<String, Any?>.s(k: String) = this[k] as? String ?: ""

    /** Todos os jogos já criados, de qualquer conversa, do mais novo para o mais antigo. */
    private fun pushGames() {
        val seen = HashSet<String>(); val out = ArrayList<Map<String, Any?>>()
        val read = java.util.concurrent.FutureTask { store.items.map { c -> c.id to msgsOf(c.id).toList() } }   // as mensagens só são lidas na linha principal
        ui.post(read); val convs = read.get()
        for ((id, list) in convs) for (m in list.asReversed()) for (b in synchronized(m) { m.blocks.toList() }) if (b.kind == "app" && b.label == "jogo" && seen.add("$id|${b.detail}")) {
            val f = workspaceFile(id, b.detail) ?: continue
            out += mapOf("conv" to id, "path" to b.detail, "name" to b.name, "world" to (b.status == "mundo"), "ts" to f.lastModified(), "emoji" to (proj(id, b.detail).s("emoji").ifEmpty { Apk.emoji(f.readText().take(200_000)) }))
        }
        host.js("FCC.games(${MiniJson.stringify(out.sortedByDescending { it["ts"] as Long }.take(60))})")
    }

    private fun apkInfo(m: Map<String, Any?>) {
        val conv = m.s("conv"); val path = m.s("path"); val f = workspaceFile(conv, path); if (f == null) { toast("Não encontrei o arquivo."); return }
        val o = try { Obras.open(ctx, Workspace.dir(ctx, conv), f) } catch (_: Exception) { null }
        if (o == null) { toast("Este projeto precisa ser compilado antes. Peça à IA uma versão em HTML puro."); return }
        val p = proj(conv, path); val html = f.readText().take(400_000)
        say("apkInfo", mapOf("conv" to conv, "path" to path, "game" to o.game, "name" to p.s("name").ifEmpty { o.title.split(" | ", " - ").first().trim().take(30) },
            "emoji" to p.s("emoji").ifEmpty { Apk.emoji(html) }, "color" to p.s("color"), "code" to p["code"], "landscape" to Apk.landscape(html)))
    }

    private fun apkMake(m: Map<String, Any?>) {
        val conv = m.s("conv"); val path = m.s("path")
        val r: Map<String, Any?> = try {
            val f = workspaceFile(conv, path) ?: throw java.io.IOException("arquivo não encontrado")
            val o = Obras.open(ctx, Workspace.dir(ctx, conv), f) ?: throw java.io.IOException("o projeto precisa ser compilado antes")
            val dir = f.parentFile!!; val name = m.s("name").replace(Regex("\\s+"), " ").trim().take(30).ifEmpty { "Meu jogo" }; val p = proj(conv, path)
            val pkg = p.s("pkg").ifEmpty { Apk.packageOf(name, "$conv|$path") }; val code = ((p["code"] as? Number)?.toInt() ?: 0) + 1
            val b64 = { k: String -> java.util.Base64.getDecoder().decode(m.s(k).substringAfter(',')) }
            val pages = dir.listFiles().orEmpty().filter { it.isFile && it.extension.lowercase() in setOf("html", "htm", "js", "css") }.joinToString("\n") { it.readText().take(1_000_000) }
            val files = Apk.files(dir, pages).toList(); if (files.sumOf { it.second.length() } > 300_000_000) throw java.io.IOException("o projeto passa de 300 MB")
            val out = File(File(ctx.cacheDir, "obras").apply { deleteRecursively(); mkdirs() }, Skills.slug(name).ifEmpty { "app" } + ".apk")
            val icon = if (m.s("legacy").isEmpty()) null else Apk.Icon(b64("legacy"), b64("back"), b64("front"))
            val side = when (m.s("side")) { "deitada" -> 6; "livre" -> -1; else -> 1 }
            Cofre.open(ctx, "apk/molde.apk").use { Apk.build(it, files.asSequence(), Apk.Info(pkg, name, code, side, o.game, f.name, icon), ctx.filesDir, out) }
            remember(conv, path, mapOf("pkg" to pkg, "code" to code, "name" to name, "emoji" to m.s("emoji"), "color" to m.s("color"))); lastApk = out
            mapOf("name" to name, "size" to out.length(), "version" to "1.$code")
        } catch (e: Throwable) { android.util.Log.w("fcc", "apk", e); mapOf("error" to "Não consegui criar o APK: ${e.message ?: e.javaClass.simpleName}") }
        say("apkDone", r)
    }

    /** Pasta do projeto: a da página, ou a conversa inteira quando [path] é vazio. */
    private fun projDir(conv: String, path: String): File? = if (path.isEmpty()) Workspace.dir(ctx, conv) else workspaceFile(conv, path)?.also { try { Obras.open(ctx, Workspace.dir(ctx, conv), it) } catch (_: Exception) {} }?.parentFile

    private fun ghInfo(m: Map<String, Any?>) {
        val conv = m.s("conv"); val path = m.s("path"); val p = proj(conv, path)
        say("ghInfo", mapOf("conv" to conv, "path" to path, "link" to (m["link"] == true), "user" to prefs.getString("gh_user", ""), "repo" to p.s("repo"), "page" to p.s("page"), "private" to (p["private"] != false),
            "name" to GitHub.repoName(m.s("name").ifEmpty { store.find(conv)?.name.orEmpty() }), "html" to (path.isNotEmpty() || File(Workspace.dir(ctx, conv), "index.html").isFile)))
    }

    private fun elevenKey(): String = conex.key("elevenlabs").ifEmpty { throw Eleven.Falha("Conecte a ElevenLabs em Conexões.") }
    private fun pushConns() { say("conns", mapOf("list" to conex.state())) }
    private fun link(id: String, go: (String) -> String) {
        val r = try { mapOf("id" to go(id)) } catch (e: Exception) { mapOf("id" to id, "error" to ((e as? Conexoes.Falha)?.message ?: (e as? Eleven.Falha)?.message ?: "Não consegui conectar: ${e.message}")) }
        pushConns(); say("connDone", r); if (id == "elevenlabs") pushVoice(null)
    }

    private fun ghToken(t: String) {
        val err = try { if (t.length < 20) "Essa chave parece incompleta. Copie de novo." else { val u = GitHub(t).user(); prefs.edit().putString("gh_token", Segredo.seal(t)).putString("gh_user", u).apply(); pushState(); null } }
            catch (e: GitHub.Falha) { if (e.code == 401) "O GitHub não aceitou essa chave. Copie de novo." else e.message } catch (e: Exception) { "Não consegui conectar: ${e.message}" }
        say("ghConnected", mapOf("error" to err, "user" to prefs.getString("gh_user", "")))
    }

    private fun ghSend(m: Map<String, Any?>) {
        val conv = m.s("conv"); val path = m.s("path"); val user = prefs.getString("gh_user", "").orEmpty()
        val r: Map<String, Any?> = try {
            val dir = projDir(conv, path) ?: throw GitHub.Falha("Não encontrei o projeto.")
            val files = GitHub.collect(dir); val risk = if (m["force"] == true) emptyList() else GitHub.secrets(files)
            if (risk.isNotEmpty()) mapOf("risk" to risk.take(5)) else {
                val p = proj(conv, path); val name = GitHub.repoName(m.s("name")); val known = p.s("repo") == "$user/$name"; val publish = m["publish"] == true
                val before = if (known) (p["files"] as? List<*>).orEmpty().mapNotNull { it as? String } else emptyList()
                val res = GitHub(Segredo.read(prefs, "gh_token")).send(user, name, known, m["private"] == true && !publish, files, before, m.s("message").ifBlank { "Atualização pelo Sasa AI" }.take(200), publish) { say("ghStep", mapOf("text" to it)) }
                val page = res.page?.let { u -> val n = path.substringAfterLast('/'); if (n.isEmpty() || n == "index.html") u else u.trimEnd('/') + "/" + android.net.Uri.encode(n) }
                remember(conv, path, mapOf("repo" to res.repo, "files" to res.files, "private" to res.private) + (if (page != null) mapOf("page" to page) else emptyMap()))
                mapOf("repo" to res.repo, "url" to res.url, "page" to page, "sent" to res.sent, "pageError" to res.pageError)
            }
        } catch (e: GitHub.Falha) { if (e.code == 401) { prefs.edit().remove("gh_token").remove("gh_user").apply(); pushState() }; mapOf("error" to e.message, "login" to (e.code == 401)) }
        catch (e: Exception) { mapOf("error" to "Não consegui enviar: ${e.message}") }
        say("ghDone", r)
    }

    // ------------------------------------------------------------------ vídeos
    /** Arquivo da pasta da conversa pedido pela interface em /ws/{conversa}/{caminho} (vídeo pronto, foto para a cena). */
    fun workspaceFile(convId: String, rel: String): File? = try { resolveIn(convId, rel)?.takeIf { it.isFile } } catch (_: Exception) { null }

    private fun videoStat(conv: String, path: String) {
        val size = workspaceFile(conv, path)?.length() ?: -1L
        val lines = try { videoFile(conv, path, ".falas.json")?.takeIf { it.isFile }?.let { MiniJson.parse(it.readText()) } } catch (_: Exception) { null }
        val rec = videoFile(conv, path, "-voz")?.listFiles().orEmpty().filter { it.extension == "wav" }.associate { it.nameWithoutExtension to it.lastModified() }
        host.js("FCC.stat(${MiniJson.stringify(conv)}, ${MiniJson.stringify(path)}, $size, ${MiniJson.stringify(mapOf("lines" to lines, "rec" to rec, "lib" to spoken(conv, path)))})")
    }

    // ------------------------------------------------------------------ vozes e falas dos vídeos
    /** Arquivo que acompanha o vídeo: mesmo nome, com outro final. */
    private fun videoFile(conv: String, path: String, tail: String): File? =
        if (path.startsWith("videos/") && path.endsWith(".mp4")) try { resolveIn(conv, path.removeSuffix(".mp4") + tail) } catch (_: Exception) { null } else null

    private fun voiceFile(m: Map<String, Any?>): File? {
        val key = (m["key"] as? String)?.takeIf { it.matches(Regex("\\d{1,3}_\\d{1,3}")) } ?: return null
        return videoFile(m["conv"] as? String ?: "", m["path"] as? String ?: "", "-voz/$key.wav")
    }

    private fun pushVoice(error: String?) = host.js("FCC.voice(${MiniJson.stringify(Voz.state(ctx) + mapOf("error" to error))})")

    private fun aiVoice(m: Map<String, Any?>) {
        val id = MiniJson.stringify(m["id"] as? String ?: "")
        val r: Map<String, Any?> = try {
            val wav = if (m["engine"] == "eleven") eleven.speak(elevenKey(), (m["text"] as? String ?: "").take(3000), m["voice"] as? String ?: "") else Voz.speak(ctx, (m["text"] as? String ?: "").take(8000), m["voice"] as? String ?: "Puck", (m["style"] as? String ?: "").take(300))
            mapOf("data" to android.util.Base64.encodeToString(wav, android.util.Base64.NO_WRAP))
        } catch (e: Voz.Falha) { mapOf("error" to e.message, "wait" to e.wait) }
        catch (e: Eleven.Falha) { mapOf("error" to e.message) }
        catch (e: java.net.SocketTimeoutException) { mapOf("error" to "O Google demorou demais para responder.") }
        catch (e: Exception) { mapOf("error" to "Sem internet para a voz de IA.") }
        host.js("FCC.aiTts($id, ${MiniJson.stringify(r)})")
    }

    /** Falas gravadas com a voz da pessoa em outras versões do vídeo: valem de novo quando o texto se repete. */
    private fun spoken(conv: String, path: String): List<Map<String, String>> = try {
        val mine = path.removePrefix("videos/").removeSuffix(".mp4") + "-voz"
        resolveIn(conv, "videos")?.listFiles().orEmpty().filter { it.isDirectory && it.name.endsWith("-voz") && it.name != mine }.sortedBy { it.lastModified() }
            .flatMap { d -> d.listFiles().orEmpty().filter { it.extension == "txt" && File(d, it.nameWithoutExtension + ".wav").isFile }.map { mapOf("t" to it.readText(), "p" to "videos/${d.name}/${it.nameWithoutExtension}.wav") } }.takeLast(200)
    } catch (_: Exception) { emptyList() }

    /** O que a pessoa mudou à mão no último vídeo. A IA não vê essas edições, então elas vão junto do próximo pedido. */
    private fun handEdits(conv: String): String = try {
        val last = msgsOf(conv).lastOrNull { it.role == "assistant" && it.plainText().contains("```video") }?.id?.replace(Regex("\\W"), "")?.takeLast(6)
        val notes = if (last == null) emptyList() else resolveIn(conv, "videos")?.listFiles().orEmpty().filter { it.name.endsWith(".nota.json") && it.name.contains("-$last") }
            .flatMap { f -> (MiniJson.parse(f.readText()) as? List<*>).orEmpty().mapNotNull { it as? Map<*, *> } }
        val changed = notes.filter { it["de"] != it["para"] }; val mic = notes.filter { it["mic"] == true }
        if (notes.isEmpty()) "" else "\n\n[Nota do aplicativo, não mencione: depois do último roteiro a pessoa mexeu nas falas à mão. Se escrever um novo roteiro, respeite o que está aqui, a não ser que o pedido acima mude isso." +
            (if (changed.isEmpty()) "" else "\nFalas trocadas:\n" + changed.joinToString("\n") { if ((it["para"] as? String).isNullOrBlank()) "- ${it["who"]}: removeu \"${it["de"]}\"" else "- ${it["who"]}: \"${it["de"]}\" agora é \"${it["para"]}\"" }) +
            (if (mic.isEmpty()) "" else "\nFalas gravadas com a voz da pessoa (mantenha o texto idêntico para a gravação continuar valendo):\n" + mic.joinToString("\n") { "- ${it["who"]}: \"${it["para"]}\"" }) + "]"
    } catch (_: Exception) { "" }

    private fun saveLines(m: Map<String, Any?>) {
        val conv = m["conv"] as? String ?: return; val path = m["path"] as? String ?: return
        val l = (m["lines"] as? Map<*, *>).orEmpty().filterKeys { (it as? String)?.matches(Regex("\\d{1,3}_\\d{1,3}")) == true }.entries.associate { it.key as String to it.value.toString().take(600) }
        val rows = (m["all"] as? Map<*, *>).orEmpty().filterKeys { (it as? String)?.matches(Regex("\\d{1,3}_\\d{1,3}")) == true }.mapNotNull { (k, v) -> (v as? Map<*, *>)?.let { k as String to it } }
        try {
            val dir = videoFile(conv, path, "-voz"); val notes = ArrayList<Map<String, Any?>>()
            for ((k, v) in rows) {
                val t = v["para"]?.toString().orEmpty().take(600); val mic = dir != null && File(dir, "$k.wav").isFile
                if (mic) File(dir, "$k.txt").writeText(t)
                if (mic || t != v["de"]?.toString()) notes += mapOf("who" to v["who"]?.toString().orEmpty().take(40), "de" to v["de"]?.toString().orEmpty().take(600), "para" to t, "mic" to mic)
            }
            videoFile(conv, path, ".nota.json")?.let { f -> if (notes.isEmpty()) f.delete() else { f.parentFile?.mkdirs(); f.writeText(MiniJson.stringify(notes)) } }
        } catch (_: Exception) { /* a nota é só uma ajuda para a IA */ }
        try { videoFile(conv, path, ".falas.json")?.let { f -> if (l.isEmpty()) f.delete() else { f.parentFile?.mkdirs(); f.writeText(MiniJson.stringify(l)) } } } catch (e: Exception) { toast("Não consegui guardar as falas: ${e.message}") }
    }

    private fun recStart(m: Map<String, Any?>) = host.askMic { ok ->
        val tell: (String, String?) -> Unit = { st, err -> host.js("FCC.rec(${MiniJson.stringify(mapOf("key" to m["key"], "state" to st, "error" to err))})") }
        if (!ok) { tell("off", "Permita o microfone para gravar sua voz."); return@askMic }
        val f = voiceFile(m)
        val started = f != null && Voz.start { wav ->
            try { if (wav == null) tell("off", "Não ouvi nada. Tente de novo.") else { f.parentFile?.mkdirs(); f.writeBytes(wav); videoStat(m["conv"] as String, m["path"] as String); tell("off", null) } }
            catch (e: Exception) { tell("off", "Não consegui guardar a gravação: ${e.message}") }
        }
        tell(if (started) "on" else "off", if (started) null else "O microfone está ocupado por outro app.")
    }

    /** O MP4 é gravado pela interface e chega em pedaços; só vira arquivo da conversa quando está completo. */
    private fun videoPart(m: Map<String, Any?>) {
        val conv = m["conv"] as? String ?: return; val path = m["path"] as? String ?: return
        val reply: (String?) -> Unit = { err -> host.js("FCC.videoSaved(${MiniJson.stringify(conv)}, ${MiniJson.stringify(path)}, ${MiniJson.stringify(err)})") }
        val tmp = File(ctx.cacheDir, "video.part")
        try {
            val first = (m["i"] as? Number)?.toInt() == 0
            java.io.FileOutputStream(tmp, !first).use { it.write(android.util.Base64.decode(m["data"] as? String ?: "", android.util.Base64.DEFAULT)) }
            if (m["last"] != true) return
            val target = resolveIn(conv, path)?.takeIf { path.startsWith("videos/") && path.endsWith(".mp4") } ?: throw java.io.IOException("destino inválido")
            if (tmp.length() != (m["size"] as? Number)?.toLong()) throw java.io.IOException("arquivo incompleto")
            target.parentFile?.mkdirs()
            tmp.copyTo(target, overwrite = true); tmp.delete()
            reply(null)
            store.find(conv)?.let { c -> if (c.treeUri != null) ui.post { syncQuiet(c) } }
        } catch (e: Exception) { tmp.delete(); reply(e.message ?: "erro ao gravar") }
    }

    /** Copia os arquivos escolhidos para <workspace>/anexos e devolve os nomes à interface. */
    fun onAttachments(uris: List<Uri>) {
        val c = store.active()
        if (!configured(c)) { host.js("FCC.needFolder()"); return }
        Thread {
            val out = ArrayList<Map<String, Any?>>()
            val dir = File(Workspace.dir(ctx, c.id), "anexos").apply { mkdirs() }
            for (u in uris) {
                try {
                    var name = "arquivo"
                    ctx.contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { q -> if (q.moveToFirst()) name = q.getString(0) ?: name }
                    name = name.replace(Regex("[\\\\/\u0000-\u001f]"), "_").trim().ifEmpty { "arquivo" }
                    var target = File(dir, name); var n = 1
                    while (target.exists()) { val dot = name.lastIndexOf('.'); target = File(dir, if (dot > 0) name.substring(0, dot) + "-$n" + name.substring(dot) else "$name-$n"); n++ }
                    ctx.contentResolver.openInputStream(u)?.use { i -> target.outputStream().use { o ->
                        val buf = ByteArray(1 shl 16); var total = 0L
                        while (true) { val r = i.read(buf); if (r < 0) break; total += r; if (total > 200L * 1024 * 1024) throw java.io.IOException("Arquivo maior que 200 MB"); o.write(buf, 0, r) }
                    } } ?: throw java.io.IOException("Não foi possível abrir o arquivo")
                    out.add(mapOf("name" to target.name, "path" to "anexos/${target.name}", "pack" to Packs.looksLike(target)))
                } catch (e: Exception) { ui.post { toast("Anexo não adicionado: ${e.message}") } }
            }
            if (out.isNotEmpty()) ui.post { host.js("FCC.attached(${MiniJson.stringify(out)})") }
        }.start()
    }

    // ------------------------------------------------------------------ ajustes, avisos, servidor
    private fun setSetting(key: String, value: Any?) {
        when (key) {
            "mode" -> (value as? String)?.takeIf { it in setOf("auto", "bypassPermissions", "acceptEdits") }?.let { prefs.edit().putString("mode", it).apply() }
            "level" -> (value as? String)?.takeIf { it in Prompts.LEVELS }?.let { prefs.edit().putString("level", it).apply() }
            "botpos" -> (value as? String)?.takeIf { it.length < 300 }?.let { prefs.edit().putString("botpos", it).apply() }
            "trilha" -> (value as? String)?.takeIf { it.length < 6000 }?.let { prefs.edit().putString("trilha", it).apply() }
            "mascot" -> prefs.edit().putBoolean("mascot", value == true).apply()
            "theme" -> (value as? String)?.takeIf { it in setOf("auto", "dark", "light") }?.let { prefs.edit().putString("theme", it).apply() }
        }
        pushState()
    }

    private fun onServerState(st: FccServer.State, msg: String) {
        if (st == FccServer.State.READY) refreshModel()
        if (st == FccServer.State.FAILED) addNotice("O assistente interno não iniciou: ${msg.take(160)}")
        pushState()
    }

    private fun showServerLog() {
        val sb = StringBuilder()
        fun tail(f: File, n: Int): String = try { f.readLines().takeLast(n).joinToString("\n") { if (it.length > 240) it.take(240) + "…" else it } } catch (_: Exception) { "(sem registro)" }
        sb.append("Estado: ${FccServer.state} · porta ${FccServer.port}\n\n— Saída do processo —\n").append(tail(FccServer.logFile(ctx), 40))
        sb.append("\n\n— Registro interno —\n").append(tail(File(Proot.rootfs(ctx), "root/.fcc/logs/server.log"), 20))
        host.js("FCC.log('Registro do assistente', ${MiniJson.stringify(sb.toString())})")
    }

    private fun addNotice(text: String) {
        notices.add(linkedMapOf("id" to System.nanoTime().toString(), "text" to text, "ts" to System.currentTimeMillis(), "read" to false))
        while (notices.size > 40) notices.removeAt(0)
        saveNotices()
    }

    @Suppress("UNCHECKED_CAST")
    private fun loadNotices() {
        try { if (noticeFile.exists()) (MiniJson.parse(noticeFile.readText()) as? List<Any?>)?.forEach { (it as? Map<String, Any?>)?.let { m -> notices.add(m) } } } catch (_: Exception) {}
    }
    private fun saveNotices() { try { noticeFile.writeText(MiniJson.stringify(notices)) } catch (_: Exception) {} }

    private fun toast(t: String) { host.js("FCC.toast(${MiniJson.stringify(t)})") }

    // ------------------------------------------------------------------ envio de estado para a interface
    private fun versionName(): String = try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "1.0" } catch (_: Exception) { "1.0" }

    private fun preview(id: String): Pair<String, Long> {
        val l = msgsOf(id)
        val last = l.lastOrNull { it.plainText().isNotBlank() } ?: return "" to (store.find(id)?.createdAt ?: 0L)
        return last.plainText().replace(Regex("```video[\\s\\S]*?(\n```|$)"), "[vídeo]").replace(Regex("\\s+"), " ").take(90) to last.ts
    }

    private fun stateMap(): Map<String, Any?> {
        val c = store.active()
        val folder = when {
            c.treeUri != null -> mapOf("kind" to "saf", "name" to (c.treeName ?: "Pasta do Android"))
            c.internal -> mapOf("kind" to "internal", "name" to "")
            else -> mapOf("kind" to "none", "name" to "")
        }
        val si = syncInfo[c.id]
        val convs = store.items.map { x ->
            val (p, ts) = preview(x.id)
            linkedMapOf("id" to x.id, "name" to x.name, "preview" to p, "ts" to ts, "kind" to x.kind,
                "folderKind" to if (x.treeUri != null) "saf" else if (x.internal) "internal" else "none")
        }.sortedByDescending { (it["ts"] as? Long) ?: 0L }
        return linkedMapOf(
            "version" to versionName(), "busy" to busy, "perms" to host.perms(),
            "intro" to mapOf("terms" to prefs.getInt("terms", 0), "done" to prefs.getBoolean("intro", false)),
            "user" to mapOf("name" to (prefs.getString("user", "") ?: "")),
            "mascot" to prefs.getBoolean("mascot", true),
            "conv" to mapOf("id" to c.id, "name" to c.name, "kind" to c.kind, "folder" to folder,
                "sync" to mapOf("state" to (si?.state ?: "idle"), "last" to (si?.last ?: 0L), "summary" to (si?.summary ?: ""))),
            "convs" to convs,
            "server" to mapOf("state" to FccServer.state.name, "port" to FccServer.port, "msg" to FccServer.lastError.take(160)),
            "gen" to mapOf("running" to turns.containsKey(c.id), "convId" to if (turns.containsKey(c.id)) c.id else ""),
            "notices" to notices, "github" to prefs.getString("gh_user", "").orEmpty(),
            "model" to model, "botpos" to prefs.getString("botpos", "{}"),
            "picked" to PICKS.associateWith { prefs.getString("model_$it", "").orEmpty() },
            "settings" to mapOf("level" to (prefs.getString("level", "high") ?: "high"), "mode" to (prefs.getString("mode", "auto") ?: "auto"), "theme" to (prefs.getString("theme", "auto") ?: "auto"), "trilha" to (prefs.getString("trilha", "") ?: "")),
            "mascot" to prefs.getBoolean("mascot", true),
        )
    }

    fun pushState() { host.js("window.FCC&&FCC.state(${MiniJson.stringify(stateMap())})") }

    private fun pushMessages(id: String) {
        host.js("window.FCC&&FCC.messages(${MiniJson.stringify(id)}, ${MiniJson.stringify(msgsOf(id).map { it.toMap() })})")
    }

    private fun pushMsg(convId: String, m: Message) {
        val snapshot = synchronized(m) { MiniJson.stringify(m.toMap()) }
        host.js("window.FCC&&FCC.msg(${MiniJson.stringify(convId)}, $snapshot)")
    }

    fun pushAll() { pushState(); pushMessages(store.active().id) }
}

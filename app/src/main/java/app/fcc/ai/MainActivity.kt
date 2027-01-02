package app.fcc.ai

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.termux.terminal.TerminalColors
import com.termux.terminal.TerminalSession
import com.termux.terminal.TerminalSessionClient
import com.termux.view.TerminalView
import com.termux.view.TerminalViewClient
import java.util.Properties

/**
 * Hospeda a interface (WebView com HTML/CSS/JS dos assets) e conecta-a ao ChatController.
 * O terminal NÃO faz parte da experiência normal: fica numa tela técnica opcional (Configurações → Avançado).
 */
class MainActivity : Activity(), TerminalViewClient, TerminalSessionClient, Rootfs.Listener, ChatController.Host {

    companion object {
        /** Tela aberta no momento; o serviço usa para encerrar. */
        @Volatile var live: MainActivity? = null
        private const val REQ_TREE = 41
        private const val REQ_FILE = 42
        private const val REQ_SAVE = 43
        private const val REQ_PACK = 44
        private const val REQ_MIC = 45
        private const val REQ_NOTIF = 46
        private const val DONE_ID = 1002
        private const val UI_URL = "https://appassets.androidplatform.net/assets/ui/index.html"
        private val TEXT_TYPES = mapOf("html" to "text/html", "htm" to "text/html", "css" to "text/css", "js" to "text/javascript", "mjs" to "text/javascript", "json" to "application/json", "svg" to "image/svg+xml", "txt" to "text/plain")
        private val UI_TYPES = mapOf("webp" to "image/webp", "png" to "image/png", "jpg" to "image/jpeg", "woff2" to "font/woff2", "ttf" to "font/ttf", "wasm" to "application/wasm", "md" to "text/plain")
        private const val UI_HOST = "appassets.androidplatform.net"
    }

    private enum class DiagMode { SHELL, DOCTOR, LOG, FCC }

    private val ui = Handler(Looper.getMainLooper())
    private lateinit var frame: FrameLayout
    private lateinit var web: WebView
    private lateinit var controller: ChatController
    private var fake = false         // cópia assinada por outra pessoa
    private var pickingFor: String? = null
    private var installer: android.content.BroadcastReceiver? = null
    private val installAction = "app.fcc.ai.INSTALOU." + java.util.UUID.randomUUID()    // sorteado: no Android 12 e anteriores outro app poderia imitar o aviso
    private var savingVideo: Pair<java.io.File, Boolean>? = null
    private val exported = HashMap<String, Uri>()

    // painel de provedores (Admin do FCC)
    private var adminOverlay: LinearLayout? = null
    private var adminWeb: WebView? = null
    private var adminBar: LinearLayout? = null
    private var adminUrl = ""
    private var adminView = ""
    private var tts: android.speech.tts.TextToSpeech? = null
    private var ttsReady: Boolean? = null
    private val ttsQueue = ArrayList<() -> Unit>()
    private var adminOk = false

    // sites e jogos criados pela IA (WebView separado, sem a ponte do app)
    private var obraOverlay: LinearLayout? = null
    private var obraWeb: WebView? = null
    private var obraAt = "" to ""
    private val fiscal: String by lazy { Cofre.open(this, "obra/teste.js").bufferedReader().use { it.readText() } }
    private val popups = mutableListOf<WebView>()
    private var lastExternalUrl = ""
    private var lastExternalAt = 0L

    // terminal técnico (opcional)
    private var termOverlay: LinearLayout? = null
    private var terminalView: TerminalView? = null
    private var termSession: TerminalSession? = null
    private var fontPx = 0

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    // ================================================================ ciclo de vida
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        fontPx = dp(13)
        frame = FrameLayout(this).apply { fitsSystemWindows = true; setBackgroundColor(Color.parseColor("#0A0B0F")) }
        setContentView(frame)
        live = this
        try { Cofre.load(this) } catch (_: Cofre.Alterado) { warnFake(); return }
        controller = ChatController(this, this)
        setupWeb()
        try { startForegroundService(Intent(this, KeepAliveService::class.java)) } catch (_: Exception) {}
        if (Rootfs.isReady(this)) controller.start() else beginExtraction()
    }

    /** Cópia modificada e assinada por outra pessoa: não abre, e mostra onde baixar a original. */
    private fun warnFake() {
        fake = true
        android.app.AlertDialog.Builder(this).setCancelable(false).setTitle("Cópia alterada")
            .setMessage("Este aplicativo foi modificado por outra pessoa e pode não ser seguro. Desinstale e baixe o Sasa AI original.")
            .setPositiveButton("Baixar o original") { _, _ -> try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/sasafada/sasa-ai/releases/latest"))) } catch (_: Exception) {}; finish() }
            .setNegativeButton("Sair") { _, _ -> finish() }.show()
    }

    override fun onResume() {
        super.onResume()
        if (fake) return
        adminWeb?.onResume(); obraWeb?.onResume()
        getSystemService(android.app.NotificationManager::class.java).cancel(DONE_ID)
        controller.onForeground()
        controller.pushState()   // a pessoa pode ter mudado uma permissão fora do app
    }

    /** Tema, idioma ou tamanho da letra mudaram no Android: a tela continua a mesma e a resposta em andamento não se perde. */
    override fun onConfigurationChanged(c: Configuration) { super.onConfigurationChanged(c); if (!fake) controller.pushState() }

    override fun onPause() { adminWeb?.onPause(); obraWeb?.onPause(); super.onPause() }

    override fun onStop() { if (fake) { super.onStop(); return }; listen(false, false); controller.onBackground(); super.onStop() }

    override fun onDestroy() {
        if (live === this) live = null
        if (fake) { super.onDestroy(); return }
        popups.forEach { try { it.destroy() } catch (_: Exception) {} }
        popups.clear()
        installer?.let { try { unregisterReceiver(it) } catch (_: Exception) {} }
        controller.release()
        Rootfs.detach(this)
        adminWeb?.destroy(); obraWeb?.destroy()
        tts?.shutdown(); ear?.destroy(); ear = null
        termSession?.finishIfRunning()
        if (isFinishing && live == null) {       // se o app já foi reaberto, o assistente é da tela nova
            controller.shutdown()
            FccServer.stop()
            stopService(Intent(this, KeepAliveService::class.java))
        }
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        when {
            termOverlay?.visibility == View.VISIBLE -> closeTerminal()
            obraOverlay != null -> closeObra()
            adminOverlay?.visibility == View.VISIBLE -> adminWeb?.evaluateJavascript("window.__skinBack?__skinBack():false") { r -> if (r != "true") closeAdmin() }
            else -> web.evaluateJavascript("window.FCC?FCC.back():false") { r ->
                // Sai para a tela inicial do Android sem encerrar: finish() desligaria o assistente e a resposta em andamento.
                if (r != "true") moveTaskToBack(true)
            }
        }
    }

    override fun perms(): Map<String, Boolean> = mapOf(
        "notif" to getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled(),
        "power" to getSystemService(android.os.PowerManager::class.java).isIgnoringBatteryOptimizations(packageName))

    /** Pedidas na introdução, uma de cada vez e só quando a pessoa toca em Permitir. */
    override fun askPerm(k: String) {
        try {
            if (k == "power") {
                try { startActivity(Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))) }
                catch (_: Exception) { startActivity(Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
                return
            }
            val p = "android.permission.POST_NOTIFICATIONS"; val sp = getSharedPreferences("fcc", Context.MODE_PRIVATE)
            // depois de duas recusas o Android não mostra mais a pergunta: aí o caminho é a tela de ajustes
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED && (!sp.getBoolean("asked_notif", false) || shouldShowRequestPermissionRationale(p))) {
                sp.edit().putBoolean("asked_notif", true).apply(); requestPermissions(arrayOf(p), REQ_NOTIF)
            } else startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName))
        } catch (e: Exception) { Toast.makeText(this, "Não consegui abrir os ajustes: ${e.message}", Toast.LENGTH_LONG).show() }
    }

    /** Encerra de verdade: o onDestroy desliga o assistente e o serviço. */
    override fun exitApp() { try { startService(Intent(this, KeepAliveService::class.java).setAction(KeepAliveService.SAIR)) } catch (_: Exception) { finishAndRemoveTask() } }
    /** Saída pela notificação: com o app em segundo plano, o Android pode demorar a chamar o onDestroy, então para tudo já. */
    fun quit() { if (!fake) controller.shutdown(); finishAndRemoveTask() }

    /** Aviso de que a IA terminou, só quando o app não está na tela. */
    override fun notifyDone(title: String, text: String) {
        val nm = getSystemService(android.app.NotificationManager::class.java)
        if (!nm.areNotificationsEnabled()) return
        nm.createNotificationChannel(android.app.NotificationChannel("sasa_pronto", "Quando a IA termina", android.app.NotificationManager.IMPORTANCE_DEFAULT))
        val open = android.app.PendingIntent.getActivity(this, 1, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK),
            android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
        nm.notify(DONE_ID, android.app.Notification.Builder(this, "sasa_pronto").setSmallIcon(R.drawable.ic_aviso).setContentTitle(title).setContentText(text).setAutoCancel(true).setContentIntent(open).build())
    }

    // ================================================================ interface (WebView com os assets)
    private inner class Bridge {
        @JavascriptInterface
        fun post(json: String) { ui.post { controller.onMessage(json) } }
    }

    private fun setupWeb() {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", object : WebViewAssetLoader.PathHandler { override fun handle(path: String) = uiFile(path) })
            .build()
        web = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0A0B0F"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = false
            settings.allowFileAccess = false          // a interface vem só dos assets, por https interno
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    if (request.url.host == UI_HOST && request.url.path?.startsWith("/ws/") == true) workspaceResponse(request.url)
                    else loader.shouldInterceptRequest(request.url)
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val u = request.url
                    if (u.host == UI_HOST) return u.toString().substringBefore('#') != UI_URL      // um arquivo criado pela IA (/ws/…) nunca pode tomar o lugar da interface
                    if (u.scheme == "http" || u.scheme == "https") openExternal(u)   // nunca navega para fora da interface
                    return true
                }
                override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean { recreate(); return true }   // sem isto o Android fecha o app inteiro
            }
            addJavascriptInterface(Bridge(), "AndroidBridge")
        }
        frame.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        web.loadUrl(UI_URL)
    }

    /** Arquivos da interface, que vêm do cofre (ver Cofre.kt). */
    private fun uiFile(path: String): WebResourceResponse = try {
        val ext = path.substringAfterLast('.', "").lowercase()
        val type = TEXT_TYPES[ext] ?: UI_TYPES[ext] ?: "application/octet-stream"
        WebResourceResponse(type, if (ext in TEXT_TYPES) "utf-8" else null, Cofre.open(this, path))
    } catch (_: java.io.IOException) { WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream()) }

    /** Entrega à interface um arquivo da pasta da conversa: /ws/{conversa}/{caminho}. */
    private fun workspaceResponse(u: Uri): WebResourceResponse {
        val seg = u.pathSegments                                  // já decodificados: ws, conversa, pastas…, arquivo
        val f = if (seg.size >= 3) controller.workspaceFile(seg[1], seg.drop(2).joinToString("/")) else null
        // se um dia abrir como página, abre sem script e sem acesso à ponte com o Android
        return fileResponse(f).apply { responseHeaders = responseHeaders.orEmpty() + mapOf("Content-Security-Policy" to "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", "X-Content-Type-Options" to "nosniff") }
    }

    private fun fileResponse(f: java.io.File?): WebResourceResponse {
        if (f == null) return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())
        val ext = f.extension.lowercase()
        val type = TEXT_TYPES[ext] ?: android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        return WebResourceResponse(type, if (ext in TEXT_TYPES) "utf-8" else null, 200, "OK", mapOf("Cache-Control" to "no-store"), f.inputStream())
    }

    // ================================================================ ChatController.Host
    /** Salva o MP4 na galeria (Filmes/Sasa AI) e sites ou jogos em Downloads/Sasa AI. Android 9 ou anterior: o usuário escolhe onde. */
    override fun exportVideo(file: java.io.File, share: Boolean) {
        val key = "${file.path}:${file.lastModified()}"
        val mime = when (file.extension.lowercase()) { "html" -> "text/html"; "zip" -> "application/zip"; "apk" -> "application/vnd.android.package-archive"; "mp3" -> "audio/mpeg"; else -> "video/mp4" }; val video = mime == "video/mp4"
        exported[key]?.let { u -> if (share) { shareVideo(u, mime); return } }
        if (Build.VERSION.SDK_INT < 29) {
            savingVideo = file to share
            val i = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, file.name)
            try { startActivityForResult(i, REQ_SAVE) } catch (_: Exception) { Toast.makeText(this, "Este aparelho não tem seletor de arquivos.", Toast.LENGTH_LONG).show() }
            return
        }
        Thread {
            var uri: Uri? = null
            try {
                val v = android.content.ContentValues().apply {
                    put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, file.name)
                    put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, if (video) "Movies/Sasa AI" else "Download/Sasa AI")
                    put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1)
                }
                uri = contentResolver.insert(if (video) android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI else android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: throw java.io.IOException("o Android recusou o arquivo")
                copyTo(file, uri)
                v.clear(); v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0)
                contentResolver.update(uri, v, null, null)
                val done: Uri = uri
                ui.post { exported[key] = done; if (share) shareVideo(done, mime) else Toast.makeText(this, if (video) "Salvo na galeria, em Filmes/Sasa AI" else "Salvo em Downloads/Sasa AI", Toast.LENGTH_LONG).show() }
            } catch (e: Exception) {
                uri?.let { try { contentResolver.delete(it, null, null) } catch (_: Exception) {} }
                ui.post { Toast.makeText(this, "Não foi possível salvar: ${e.message}", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }

    /** Narração: a voz do próprio Android grava um WAV, que a interface mistura no vídeo. Sem voz, responde null. */
    override fun speak(id: String, text: String, rate: Float, pitch: Float) {
        fun reply(b64: String?) = js("FCC.tts(${MiniJson.stringify(id)}, ${MiniJson.stringify(b64)})")
        val work: () -> Unit = work@{
            val t = tts
            if (ttsReady != true || t == null || text.isBlank()) { reply(null); return@work }
            val f = java.io.File(cacheDir, "tts-$id.wav")
            t.setSpeechRate(rate.coerceIn(0.6f, 1.6f)); t.setPitch(pitch.coerceIn(0.5f, 2f))
            if (t.synthesizeToFile(text, Bundle(), f, id) != android.speech.tts.TextToSpeech.SUCCESS) reply(null)
        }
        when (ttsReady) {
            null -> {
                ttsQueue.add(work)
                if (tts == null) tts = android.speech.tts.TextToSpeech(this) { st -> ui.post { startTts(st == android.speech.tts.TextToSpeech.SUCCESS) } }
            }
            else -> work()
        }
    }

    private fun startTts(ok: Boolean) {
        val t = tts
        var ready = false
        if (ok && t != null) {
            val lang = t.setLanguage(java.util.Locale("pt", "BR"))
            // a melhor voz brasileira instalada no aparelho
            try { t.voices?.filter { v -> v.locale.language.startsWith("p") && v.locale.country.take(2).equals("BR", true) && !v.isNetworkConnectionRequired && v.features?.contains("notInstalled") != true }?.maxByOrNull { v -> v.quality }?.let { v -> if (v.quality > (t.voice?.quality ?: 0)) t.voice = v } } catch (_: Exception) {}
            ready = lang >= android.speech.tts.TextToSpeech.LANG_AVAILABLE
            t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String) {}
                override fun onDone(id: String) = finish(id, true)
                @Deprecated("Deprecated in Java") override fun onError(id: String) = finish(id, false)
                private fun finish(id: String, good: Boolean) {
                    val f = java.io.File(cacheDir, "tts-$id.wav")
                    val b64 = if (good && f.length() > 44) android.util.Base64.encodeToString(f.readBytes(), android.util.Base64.NO_WRAP) else null
                    f.delete()
                    js("FCC.tts(${MiniJson.stringify(id)}, ${MiniJson.stringify(b64)})")
                }
            })
        }
        ttsReady = ready
        ttsQueue.forEach { it() }; ttsQueue.clear()
    }

    private fun copyTo(file: java.io.File, uri: Uri) {
        val out = contentResolver.openOutputStream(uri) ?: throw java.io.IOException("sem acesso ao destino")
        out.use { o -> file.inputStream().use { it.copyTo(o) } }
    }

    /** Instala o APK criado pelo app. O próprio Android mostra a confirmação e pede a permissão na primeira vez. */
    override fun installApk(file: java.io.File) {
        val action = installAction
        if (installer == null) {
            installer = object : android.content.BroadcastReceiver() {
                @Suppress("DEPRECATION")
                override fun onReceive(c: Context, i: Intent) {
                    val st = i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -99); val msg = i.getStringExtra(android.content.pm.PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()
                    when (st) {
                        android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION -> try { i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.let { startActivity(it) } } catch (e: Exception) { Toast.makeText(this@MainActivity, "Não consegui abrir o instalador: ${e.message}", Toast.LENGTH_LONG).show() }
                        android.content.pm.PackageInstaller.STATUS_SUCCESS -> js("FCC.apkInstalled()")
                        android.content.pm.PackageInstaller.STATUS_FAILURE_ABORTED -> {}
                        android.content.pm.PackageInstaller.STATUS_FAILURE_CONFLICT -> Toast.makeText(this@MainActivity, "Já existe uma versão com outra assinatura. Desinstale a antiga e tente de novo.", Toast.LENGTH_LONG).show()
                        else -> Toast.makeText(this@MainActivity, "O Android não instalou: ${msg.take(120)}", Toast.LENGTH_LONG).show()
                    }
                }
            }
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(installer, android.content.IntentFilter(action), Context.RECEIVER_NOT_EXPORTED) else @Suppress("UnspecifiedRegisterReceiverFlag") registerReceiver(installer, android.content.IntentFilter(action))
        }
        Thread {
            try {
                val pi = packageManager.packageInstaller
                val id = pi.createSession(android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL))
                pi.openSession(id).use { s ->
                    s.openWrite("app", 0, file.length()).use { o -> file.inputStream().use { it.copyTo(o) }; s.fsync(o) }
                    val flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) android.app.PendingIntent.FLAG_MUTABLE else 0)
                    s.commit(android.app.PendingIntent.getBroadcast(this, id, Intent(action).setPackage(packageName), flags).intentSender)
                }
            } catch (e: Exception) { ui.post { Toast.makeText(this, "Não consegui instalar: ${e.message}", Toast.LENGTH_LONG).show() } }
        }.start()
    }

    private fun shareVideo(uri: Uri, mime: String = "video/mp4") {
        val i = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        i.clipData = ClipData.newRawUri("video", uri)
        try { startActivity(Intent.createChooser(i, "Compartilhar")) } catch (_: Exception) { Toast.makeText(this, "Nenhum app para compartilhar.", Toast.LENGTH_LONG).show() }
    }

    override fun js(code: String) {
        if (Looper.myLooper() == Looper.getMainLooper()) web.evaluateJavascript(code, null)
        else ui.post { web.evaluateJavascript(code, null) }
    }

    override fun pickFolder(convId: String) {
        pickingFor = convId
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        try { startActivityForResult(i, REQ_TREE) }
        catch (_: Exception) { Toast.makeText(this, "Este aparelho não tem seletor de pastas.", Toast.LENGTH_LONG).show() }
    }

    override fun pickAttachment() {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        try { startActivityForResult(i, REQ_FILE) }
        catch (_: Exception) { Toast.makeText(this, "Este aparelho não tem seletor de arquivos.", Toast.LENGTH_LONG).show() }
    }

    override fun keepScreen(on: Boolean) {
        ui.post { if (on) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    // ---- falar em vez de digitar (serviço de voz do próprio Android)
    private var ear: android.speech.SpeechRecognizer? = null
    private var hearing = false      // a pessoa ainda quer ser ouvida
    private var earRun = 0           // avisos de uma escuta antiga são ignorados

    private fun earEnd(err: String?) { hearing = false; earRun++; ear?.destroy(); ear = null; js("FCC.heardEnd(${MiniJson.stringify(err)})") }

    override fun listen(on: Boolean, drop: Boolean) {
        if (!on) {
            hearing = false
            if (drop) { earRun++; ear?.destroy(); ear = null } else ear?.stopListening()   // ainda entrega o último trecho
            return
        }
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { earEnd("Este celular não tem serviço de voz. Use o microfone do teclado."); return }
        ear?.destroy(); ear = null; hearing = true; hear(++earRun)
    }

    private fun hear(run: Int) {
        val i = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, java.util.Locale.getDefault().toLanguageTag())
            .putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
        if (Build.VERSION.SDK_INT >= 33) i.putExtra(android.speech.RecognizerIntent.EXTRA_ENABLE_FORMATTING, android.speech.RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
        fun text(b: Bundle?) = b?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
        try {
            val r = ear ?: android.speech.SpeechRecognizer.createSpeechRecognizer(this).also { ear = it }
            r.setRecognitionListener(object : android.speech.RecognitionListener {
                override fun onPartialResults(b: Bundle?) { val t = text(b); if (run == earRun && t.isNotBlank()) js("FCC.heard(${MiniJson.stringify(t)}, false)") }
                override fun onResults(b: Bundle?) {
                    if (run != earRun) return
                    val t = text(b); if (t.isNotBlank()) js("FCC.heard(${MiniJson.stringify(t)}, true)")
                    // uma pausa na fala não encerra: continua ouvindo até a pessoa parar ou ficar em silêncio
                    if (hearing && t.isNotBlank()) ui.post { if (run == earRun && hearing) hear(run) else if (run == earRun) earEnd(null) } else earEnd(null)
                }
                override fun onError(code: Int) {
                    if (run != earRun) return
                    earEnd(when (code) {
                        android.speech.SpeechRecognizer.ERROR_NO_MATCH, android.speech.SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> null
                        android.speech.SpeechRecognizer.ERROR_CLIENT -> if (hearing) "O serviço de voz parou. Toque no microfone de novo." else null
                        android.speech.SpeechRecognizer.ERROR_NETWORK, android.speech.SpeechRecognizer.ERROR_NETWORK_TIMEOUT, android.speech.SpeechRecognizer.ERROR_SERVER -> "Sem internet para transcrever. Confira a conexão."
                        android.speech.SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Libere o microfone para o app do Google, nas configurações do Android."
                        android.speech.SpeechRecognizer.ERROR_AUDIO -> "O microfone está ocupado por outro app."
                        12, 13 -> "O serviço de voz não tem o seu idioma instalado."
                        else -> "O serviço de voz falhou ($code). Toque no microfone de novo."
                    })
                }
                override fun onReadyForSpeech(b: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, b: Bundle?) {}
            })
            r.startListening(i)
        } catch (e: Exception) { earEnd("Não consegui usar o microfone: ${e.message}") }
    }

    private var micDone: ((Boolean) -> Unit)? = null
    override fun askMic(done: (Boolean) -> Unit) {
        if (checkSelfPermission("android.permission.RECORD_AUDIO") == android.content.pm.PackageManager.PERMISSION_GRANTED) { done(true); return }
        micDone = done; requestPermissions(arrayOf("android.permission.RECORD_AUDIO"), REQ_MIC)
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == REQ_NOTIF) controller.pushState()
        if (code == REQ_MIC) { val d = micDone; micDone = null; d?.invoke(results.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED) }
    }

    override fun pickPack() {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
        try { startActivityForResult(i, REQ_PACK) }
        catch (_: Exception) { Toast.makeText(this, "Este aparelho não tem seletor de arquivos.", Toast.LENGTH_LONG).show() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return
        when (requestCode) {
            REQ_TREE -> { val id = pickingFor; pickingFor = null; if (id != null) controller.onFolderPicked(id, data.data) }
            REQ_SAVE -> {
                val (f, share) = savingVideo ?: return; savingVideo = null
                val u = data.data ?: return
                Thread {
                    val err = try { copyTo(f, u); null } catch (e: Exception) { e.message ?: "erro" }
                    ui.post { if (err != null) Toast.makeText(this, "Não foi possível salvar: $err", Toast.LENGTH_LONG).show() else if (share) shareVideo(u, contentResolver.getType(u) ?: "video/mp4") else Toast.makeText(this, "Arquivo salvo", Toast.LENGTH_LONG).show() }
                }.start()
            }
            REQ_PACK -> data.data?.let { controller.onPack(it) }
            REQ_FILE -> {
                val uris = ArrayList<Uri>()
                data.data?.let { uris.add(it) }
                data.clipData?.let { cd -> for (k in 0 until cd.itemCount) cd.getItemAt(k).uri?.let { uris.add(it) } }
                if (uris.isNotEmpty()) controller.onAttachments(uris)
            }
        }
    }

    override fun copy(text: String) {
        (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Sasa AI", text))
    }

    override fun openUrl(url: String) { openExternal(Uri.parse(url)) }

    override fun retryExtraction() { controller.setBusy("Preparando o app", "Tentando novamente…", -1.0); Rootfs.retry(this) }

    /** Abre a página oficial de login em Chrome Custom Tabs (ou no navegador padrão, se não houver). */
    private fun openExternal(uri: Uri) {
        val now = System.currentTimeMillis()
        if (uri.toString() == lastExternalUrl && now - lastExternalAt < 3000) return
        lastExternalUrl = uri.toString(); lastExternalAt = now
        // perfil do Instagram: abre no aplicativo dele quando existe
        if (uri.host?.endsWith("instagram.com") == true) try { startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (_: Exception) {}
        try { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, uri) }
        catch (_: Exception) {
            try { startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            catch (_: Exception) { Toast.makeText(this, "Nenhum navegador encontrado.", Toast.LENGTH_LONG).show() }
        }
    }

    // ================================================================ preparo do Linux (1º uso)
    private fun beginExtraction() {
        controller.setBusy("Preparando o app", "Extraindo o ambiente da IA (só na primeira vez)…", -1.0)
        Rootfs.attach(this, this)
    }

    override fun onProgress(fraction: Float, doneBytes: Long, totalBytes: Long) {
        ui.post { controller.setBusy("Preparando o app", "Extraindo o ambiente da IA (só na primeira vez)\n${doneBytes / 1048576} MB de ${totalBytes / 1048576} MB", fraction.toDouble()) }
    }

    override fun onFinished(error: Throwable?) {
        ui.post {
            if (error == null) controller.start()
            else controller.setBusy("Não foi possível preparar o app", "${error.javaClass.simpleName}: ${error.message}", null, true)
        }
    }

    // ================================================================ painel de provedores (Admin do FCC)
    private fun isLocalHost(u: Uri) = u.host == "127.0.0.1" || u.host == "localhost"

    private fun routePopup(view: WebView, uri: Uri): Boolean {
        val scheme = uri.scheme ?: return false
        if (scheme != "http" && scheme != "https") return false
        openExternal(uri)
        view.stopLoading()
        ui.post { popups.remove(view); try { view.destroy() } catch (_: Exception) {} }
        return true
    }

    // ================================================================ sites e jogos criados pela IA
    /**
     * Abre a pasta da conversa em https://{prefixo}-{conversa}.fcc.invalid. Endereço próprio por conversa: o conteúdo
     * criado não enxerga a interface, a ponte com o Android nem o servidor local (portas são recusadas).
     */
    private fun newObraWeb(conv: String, testing: Boolean, onDone: ((WebView) -> Unit)?): WebView {
        val host = (if (testing) "teste-" else "obra-") + conv.lowercase() + ".fcc.invalid"
        return WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = true        // o teste automático fica mudo
            val early = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            if (early) WebViewCompat.addDocumentStartJavaScript(this, fiscal, setOf("https://$host"))
            webViewClient = object : WebViewClient() {
                private var done = false
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    val u = request.url
                    if (u.host == host) {
                        val rel = u.pathSegments.joinToString("/").let { if (u.path.isNullOrEmpty() || u.path!!.endsWith("/")) "$it/index.html".trimStart('/') else it }
                        if (rel.endsWith("favicon.ico")) return WebResourceResponse("image/x-icon", null, 204, "No Content", emptyMap(), "".byteInputStream())
                        return fileResponse(controller.workspaceFile(conv, rel))
                    }
                    val ok = u.scheme == "data" || u.scheme == "blob" || (u.scheme == "https" && u.port == -1)
                    return if (ok) null else WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), "".byteInputStream())
                }
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == host) return false
                    if (!testing && request.isForMainFrame && request.hasGesture() && request.url.scheme in setOf("http", "https", "tel", "mailto", "sms", "whatsapp", "geo")) openExternal(request.url)
                    return true
                }
                override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) { if (!early) view.evaluateJavascript(fiscal, null) }
                override fun onPageFinished(view: WebView, url: String?) { if (!done) { done = true; onDone?.invoke(view) } }
                override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                    if (!testing) { closeObra(); Toast.makeText(this@MainActivity, "Ficou pesado demais para este aparelho e precisou fechar.", Toast.LENGTH_LONG).show() }
                    else { (view.parent as? android.view.ViewGroup)?.removeView(view); view.destroy() }
                    return true
                }
            }
            if (testing) webChromeClient = object : WebChromeClient() {
                override fun onJsAlert(view: WebView, url: String?, message: String?, result: JsResult): Boolean { result.confirm(); return true }
                override fun onJsConfirm(view: WebView, url: String?, message: String?, result: JsResult): Boolean { result.cancel(); return true }
                override fun onJsPrompt(view: WebView, url: String?, message: String?, value: String?, result: android.webkit.JsPromptResult): Boolean { result.cancel(); return true }
            } else webChromeClient = WebChromeClient()
        }
    }

    private fun obraUrl(conv: String, path: String, testing: Boolean) =
        Uri.Builder().scheme("https").authority((if (testing) "teste-" else "obra-") + conv.lowercase() + ".fcc.invalid").apply { path.split('/').forEach { appendPath(it) } }.build().toString()

    private fun readErrors(raw: String?): List<Any?> = try { (MiniJson.parse(MiniJson.parse(raw ?: "") as? String ?: "[]") as? List<Any?>).orEmpty() } catch (_: Exception) { emptyList() }

    override fun openObra(conv: String, path: String, title: String) {
        closeObra()
        val light = isLight(); val bg = Color.parseColor(if (light) "#FBFBFD" else "#17161C"); val fg = Color.parseColor(if (light) "#1D1B26" else "#F0EFF5")
        val ov = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; isClickable = true; setBackgroundColor(bg) }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        fun item(label: String, size: Float, desc: String, onClick: () -> Unit) = TextView(this).apply {
            text = label; gravity = Gravity.CENTER; contentDescription = desc; setTextColor(fg); setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            setPadding(dp(12), 0, dp(12), 0); minWidth = dp(48); setOnClickListener { onClick() }
        }
        val w = newObraWeb(conv, false, null)
        bar.addView(item("\u2190", 22f, "Voltar") { closeObra() }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
        bar.addView(TextView(this).apply { text = title; setTextColor(fg); setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL) }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        bar.addView(item("Recarregar", 14f, "Recarregar") { w.loadUrl(obraUrl(conv, path, false)) }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
        bar.addView(item("Enviar", 14f, "Compartilhar") { js("FCC.shareApp(${MiniJson.stringify(conv)}, ${MiniJson.stringify(path)})") }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
        ov.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        ov.addView(w, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        frame.addView(ov, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        obraOverlay = ov; obraWeb = w; obraAt = conv to path
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(frame.windowToken, 0)
        w.requestFocus(); w.loadUrl(obraUrl(conv, path, false))
    }

    private fun closeObra() {
        val ov = obraOverlay ?: return; val w = obraWeb; val (conv, path) = obraAt
        obraOverlay = null; obraWeb = null
        frame.removeView(ov)
        w?.evaluateJavascript("window.__fiscal?JSON.stringify(__fiscal.erros):'[]'") { r ->
            val e = readErrors(r); if (e.isNotEmpty()) js("FCC.appTested(${MiniJson.stringify(conv)}, ${MiniJson.stringify(path)}, ${MiniJson.stringify(e)}, false)")
        }
        ui.postDelayed({ w?.destroy() }, 400)
    }

    /** Abre a criação escondida atrás da interface, usa por alguns segundos e devolve os erros encontrados. */
    override fun testObra(conv: String, path: String) {
        var over = false
        lateinit var w: WebView
        fun finish(errors: List<Any?>?) {
            if (over) return; over = true
            js("FCC.appTested(${MiniJson.stringify(conv)}, ${MiniJson.stringify(path)}, ${MiniJson.stringify(errors)}, true)")
            frame.removeView(w); w.destroy()
        }
        w = newObraWeb(conv, true) { v ->
            ui.postDelayed({
                if (!over) v.evaluateJavascript("window.__fiscal?__fiscal.comecar():''") { kind ->
                    ui.postDelayed({ if (!over) v.evaluateJavascript("window.__fiscal?__fiscal.resultado():'[]'") { r -> finish(readErrors(r)) } }, if (kind?.contains("jogo") == true) 5200L else 1900L)
                }
            }, 900)
        }
        frame.addView(w, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        w.loadUrl(obraUrl(conv, path, true))
        ui.postDelayed({ finish(null) }, 20_000)
    }

    override fun openAdmin(view: String) {
        adminView = view
        if (adminOverlay == null) {
            val ov = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; isClickable = true }
            val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(4), dp(4), dp(4), 0) }
            fun item(label: String, size: Float, desc: String, onClick: () -> Unit) = TextView(this).apply {
                text = label; gravity = Gravity.CENTER; contentDescription = desc
                setTextSize(TypedValue.COMPLEX_UNIT_SP, size); setPadding(dp(12), 0, dp(12), 0); minWidth = dp(48)
                setOnClickListener { onClick() }
            }
            bar.addView(item("\u2190", 22f, "Voltar") { closeAdmin() }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
            bar.addView(TextView(this).apply { text = "Provedores e chaves"; setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f); typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL) },
                LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            bar.addView(item("Atualizar", 14f, "Atualizar painel") { loadAdmin() }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
            ov.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            adminBar = bar
            val w = WebView(this).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                // O painel abre o login OAuth com window.open(); cada janela vira um WebView invisível
                // cuja URL http(s) é encaminhada ao navegador (Custom Tabs). Sem isto: tela branca.
                settings.setSupportMultipleWindows(true)
                settings.javaScriptCanOpenWindowsAutomatically = true
                CookieManager.getInstance().setAcceptCookie(true)
                CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                        val u = request.url
                        return if (u.scheme?.startsWith("http") == true && !isLocalHost(u)) { openExternal(u); true } else false
                    }
                    override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean { dropAdmin(); return true }
                    override fun onPageCommitVisible(view: WebView, url: String?) { view.evaluateJavascript(adminSkin, null) }
                    override fun onPageFinished(view: WebView, url: String?) { if (url?.contains("/admin") == true) view.evaluateJavascript(adminSkin, null) }
                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                        if (!request.isForMainFrame) return
                        adminOk = false
                        val (bg, fg) = if (isLight()) "#fbfbfd" to "#1d1b26" else "#17161c" to "#f0eff5"
                        view.loadDataWithBaseURL(null,
                            "<html><meta name='viewport' content='width=device-width'><body style='background:$bg;color:$fg;font-family:sans-serif;padding:16px'><h3>O assistente ainda está iniciando</h3>" +
                                "<p>Aguarde alguns instantes e toque em Atualizar.</p></body></html>",
                            "text/html", "utf-8", null)
                    }
                }
                webChromeClient = object : WebChromeClient() {
                    override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                        val child = WebView(view.context)
                        child.settings.javaScriptEnabled = true
                        child.webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean = routePopup(v, request.url)
                            override fun onPageStarted(v: WebView, url: String?, favicon: Bitmap?) { if (url != null) routePopup(v, Uri.parse(url)) }
                        }
                        popups.add(child)
                        val transport = resultMsg.obj as WebView.WebViewTransport
                        transport.webView = child
                        resultMsg.sendToTarget()
                        return true
                    }
                    override fun onCloseWindow(window: WebView) { popups.remove(window); ui.post { try { window.destroy() } catch (_: Exception) {} } }
                    override fun onJsConfirm(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
                        AlertDialog.Builder(this@MainActivity).setMessage(message)
                            .setPositiveButton("OK") { _, _ -> result.confirm() }
                            .setNegativeButton("Cancelar") { _, _ -> result.cancel() }
                            .setOnCancelListener { result.cancel() }.show()
                        return true
                    }
                    override fun onJsAlert(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
                        AlertDialog.Builder(this@MainActivity).setMessage(message)
                            .setPositiveButton("OK") { _, _ -> result.confirm() }
                            .setOnCancelListener { result.confirm() }.show()
                        return true
                    }
                }
            }
            // Entra antes da página desenhar (sem piscar o visual original). WebView antigo: onPageCommitVisible aplica.
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
                WebViewCompat.addDocumentStartJavaScript(w, adminSkin, (8082..8090).map { "http://127.0.0.1:$it" }.toSet())
            ov.addView(w, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            frame.addView(ov, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            adminOverlay = ov; adminWeb = w
        }
        val bg = Color.parseColor(if (isLight()) "#FBFBFD" else "#17161C")
        val fg = Color.parseColor(if (isLight()) "#1D1B26" else "#F0EFF5")
        adminOverlay?.setBackgroundColor(bg); adminWeb?.setBackgroundColor(bg)
        adminBar?.let { b -> for (i in 0 until b.childCount) (b.getChildAt(i) as? TextView)?.setTextColor(fg) }
        // Recarregar é lento no celular: reabre a página já carregada se nada mudou.
        if (!adminOk || adminUrl != adminTarget()) loadAdmin()
        adminOverlay?.visibility = View.VISIBLE
    }

    private fun adminTarget() = "http://127.0.0.1:${FccServer.port}/admin$adminView?t=${if (isLight()) "light" else "dark"}"

    private fun loadAdmin() {
        adminUrl = adminTarget(); adminOk = true; val url = adminUrl
        CookieManager.getInstance().setCookie("http://127.0.0.1:${FccServer.port}", Porteiro.cookie()) { ui.post { adminWeb?.loadUrl(url) } }
    }

    private fun isLight(): Boolean = when (getSharedPreferences("fcc", Context.MODE_PRIVATE).getString("theme", "auto")) {
        "light" -> true
        "dark" -> false
        else -> resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_NO
    }

    /** Aparência e português do painel (assets/admin). Só altera a página exibida, não o servidor. */
    private val adminSkin: String by lazy {
        fun read(n: String) = Cofre.open(this, "admin/$n").bufferedReader().use { it.readText() }
        "window.__skinCss=${MiniJson.stringify(read("skin.css"))};${read("skin.js")}"
    }

    private fun dropAdmin() { val ov = adminOverlay; val w = adminWeb; adminOverlay = null; adminWeb = null; adminBar = null; adminOk = false; if (ov != null) frame.removeView(ov); w?.destroy() }

    private fun closeAdmin() {
        adminOverlay?.visibility = View.GONE
        controller.refreshModel(); js("window.FCC&&FCC.adminClosed&&FCC.adminClosed()")
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(frame.windowToken, 0)
    }

    private fun pill(text: String, color: Int, onClick: () -> Unit) = TextView(this).apply {
        this.text = text; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        setPadding(dp(16), dp(9), dp(16), dp(9))
        background = GradientDrawable().apply { setColor(color); cornerRadius = dp(20).toFloat() }
        setOnClickListener { onClick() }
    }

    // ================================================================ terminal técnico (opcional, fora da experiência normal)
    /** Sem entrada na interface: o usuário não tem acesso ao terminal. */
    @Suppress("unused")
    private fun openTerminal() {
        if (termOverlay == null) {
            val p = Properties()
            p["background"] = "#0A0B0F"; p["foreground"] = "#F5F6FA"; p["cursor"] = "#6C5CE7"
            TerminalColors.COLOR_SCHEME.updateWith(p)
            val ov = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.parseColor("#0A0B0F")); isClickable = true }
            val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(12), dp(8), dp(8), dp(8)) }
            bar.addView(TextView(this).apply { text = "Terminal (diagnóstico)"; setTextColor(Color.parseColor("#F5F6FA")); setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f); typeface = Typeface.DEFAULT_BOLD },
                LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            bar.addView(pill("Fechar", Color.parseColor("#6C5CE7")) { closeTerminal() })
            ov.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

            val tv = TerminalView(this, null).apply {
                isFocusable = true; isFocusableInTouchMode = true
                setTerminalViewClient(this@MainActivity)
                setTextSize(fontPx)
                setTypeface(try { Typeface.createFromAsset(assets, "fonts/mono.ttf") } catch (_: Exception) { Typeface.MONOSPACE })
                keepScreenOn = true
            }
            terminalView = tv
            ov.addView(tv, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f).apply { setMargins(dp(8), 0, dp(8), 0) })

            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(8), dp(6), dp(8), dp(6)) }
            fun chip(t: String, onClick: () -> Unit) {
                row.addView(TextView(this).apply {
                    text = t; setTextColor(Color.parseColor("#F5F6FA")); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f); gravity = Gravity.CENTER
                    setPadding(dp(13), dp(8), dp(13), dp(8))
                    background = GradientDrawable().apply { setColor(Color.parseColor("#232634")); cornerRadius = dp(14).toFloat() }
                    setOnClickListener { onClick() }
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { rightMargin = dp(6) })
            }
            chip("Shell") { startDiag(DiagMode.SHELL) }
            chip("Diagnóstico") { startDiag(DiagMode.DOCTOR) }
            chip("Log") { startDiag(DiagMode.LOG) }
            chip("FCC (TUI)") { startDiag(DiagMode.FCC) }
            chip("Esc") { termSession?.write("\u001b") }
            chip("Tab") { termSession?.write("\t") }
            chip("↑") { termSession?.write("\u001b[A") }
            chip("↓") { termSession?.write("\u001b[B") }
            chip("←") { termSession?.write("\u001b[D") }
            chip("→") { termSession?.write("\u001b[C") }
            chip("Ctrl+C") { termSession?.write("\u0003") }
            ov.addView(HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(row) }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            frame.addView(ov, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            termOverlay = ov
        }
        termOverlay?.visibility = View.VISIBLE
        startDiag(DiagMode.SHELL)
    }

    private fun closeTerminal() {
        termOverlay?.visibility = View.GONE
        termSession?.finishIfRunning(); termSession = null
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(frame.windowToken, 0)
    }

    private fun startDiag(mode: DiagMode) {
        val old = termSession
        val s = try {
            Proot.prepareRootfs(this)
            val c = controller.store.active()
            val ws = Workspace.dir(this, c.id).apply { mkdirs() }
            val command = when (mode) {
                DiagMode.SHELL -> "exec bash -l"
                DiagMode.DOCTOR -> "fcc-doctor; echo; echo '[Enter para abrir um shell]'; read; exec bash -l"
                DiagMode.LOG -> "fcc-ctl status; echo; fcc-ctl logs 80; echo; exec bash -l"
                DiagMode.FCC -> "exec /usr/local/bin/fcc-app-launch"
            }
            val args = Proot.args(this, listOf("${ws.path}:/workspace"), "/workspace", listOf("IS_SANDBOX=1"), listOf("/bin/bash", "-lc", command))
            TerminalSession(Proot.binary(this), filesDir.path, args.toTypedArray(), Proot.env(this), 4000, this)
        } catch (e: Exception) { Toast.makeText(this, "Não foi possível abrir o terminal: ${e.message}", Toast.LENGTH_LONG).show(); return }
        termSession = s
        old?.finishIfRunning()
        terminalView?.attachSession(s)
        terminalView?.requestFocus()
    }

    // ================================================================ TerminalSessionClient (usado só no terminal técnico)
    override fun onTextChanged(changedSession: TerminalSession) { terminalView?.onScreenUpdated() }
    override fun onTitleChanged(changedSession: TerminalSession) {}
    override fun onSessionFinished(finishedSession: TerminalSession) {}
    override fun onCopyTextToClipboard(session: TerminalSession, text: String) { copy(text) }
    override fun onPasteTextFromClipboard(session: TerminalSession?) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val t = cm.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString() ?: return
        termSession?.emulator?.paste(t)
    }
    override fun onBell(session: TerminalSession) {}
    override fun onColorsChanged(session: TerminalSession) {}
    override fun onTerminalCursorStateChange(state: Boolean) {}
    override fun getTerminalCursorStyle(): Int? = null
    override fun onSingleTapUp(e: MotionEvent) {
        val tv = terminalView ?: return
        tv.requestFocus()
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(tv, 0)
    }
    override fun shouldBackButtonBeMappedToEscape() = false
    override fun shouldEnforceCharBasedInput() = true
    override fun shouldUseCtrlSpaceWorkaround() = false
    override fun onKeyDown(keyCode: Int, e: KeyEvent, session: TerminalSession) = false
    override fun onKeyUp(keyCode: Int, e: KeyEvent) = false
    override fun onLongPress(event: MotionEvent) = false
    override fun readControlKey() = false
    override fun readAltKey() = false
    override fun readShiftKey() = false
    override fun readFnKey() = false
    override fun onCodePoint(codePoint: Int, ctrlDown: Boolean, session: TerminalSession): Boolean = false

    // ================================================================ TerminalViewClient
    override fun onScale(scale: Float): Float {
        if (scale < 0.9f || scale > 1.1f) {
            fontPx = (fontPx + dp(if (scale > 1f) 1 else -1)).coerceIn(dp(8), dp(26)); terminalView?.setTextSize(fontPx); return 1f
        }
        return scale
    }
    override fun isTerminalViewSelected() = true
    override fun onEmulatorSet() {}
    override fun copyModeChanged(copyMode: Boolean) {}
    override fun logError(tag: String, message: String) { android.util.Log.e(tag, message) }
    override fun logWarn(tag: String, message: String) { android.util.Log.w(tag, message) }
    override fun logInfo(tag: String, message: String) { android.util.Log.i(tag, message) }
    override fun logDebug(tag: String, message: String) { android.util.Log.d(tag, message) }
    override fun logVerbose(tag: String, message: String) { android.util.Log.v(tag, message) }
    override fun logStackTraceWithMessage(tag: String, message: String, e: Exception) { android.util.Log.e(tag, message, e) }
    override fun logStackTrace(tag: String, e: Exception) { android.util.Log.e(tag, "error", e) }
}
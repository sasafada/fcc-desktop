package app.fcc.ai

import android.content.Context
import java.io.File
import java.net.InetSocketAddress
import java.net.Socket

/**
 * UM único FCC Server para o app inteiro (as conversas só se conectam a ele).
 *  - reaproveita um servidor já saudável, se provar que é o nosso (ver Porteiro.kt);
 *  - escolhe porta livre entre 8082 e 8090 e só escuta em 127.0.0.1;
 *  - vigia o processo e o reinicia se cair (com limite de tentativas);
 *  - encerra apenas o processo que ELE mesmo iniciou (sem pkill).
 */
object FccServer {
    enum class State { STOPPED, STARTING, READY, FAILED }

    @Volatile var state = State.STOPPED; private set
    @Volatile var port = 8082; private set
    @Volatile var lastError = ""; private set
    @Volatile var listener: ((State, String) -> Unit)? = null

    private const val BASE = 8082
    private const val SPAN = 8
    private const val STARTUP_TIMEOUT_MS = 7 * 60 * 1000L

    private var worker: Thread? = null
    @Volatile private var process: Process? = null
    @Volatile private var wanted = false
    private val lock = Any()

    fun logFile(ctx: Context) = File(Proot.tmpDir(ctx), "fcc-server.log")

    fun ensure(ctx: Context) {
        val app = ctx.applicationContext
        synchronized(lock) {
            if (worker?.isAlive == true) return
            wanted = true
            worker = Thread({ supervise(app) }, "fcc-server-supervisor").also { it.isDaemon = true; it.start() }
        }
    }

    /** Reinicia somente o servidor iniciado por este app. */
    fun restart(ctx: Context) {
        val old = worker; val p = process
        stop()
        Thread {
            // espera o vigia antigo sair: com ele ainda vivo, ensure() não faria nada e o servidor ficaria desligado
            try { old?.join(15_000); p?.waitFor(6, java.util.concurrent.TimeUnit.SECONDS) } catch (_: InterruptedException) {}
            ensure(ctx)
        }.start()
    }

    fun stop() {
        wanted = false
        worker?.interrupt()
        val p = process
        process = null
        if (p != null) {
            p.destroy()                                   // SIGTERM (encerramento limpo)
            Thread {
                try { if (!p.waitFor(4, java.util.concurrent.TimeUnit.SECONDS)) p.destroyForcibly() } catch (_: Exception) {}
            }.start()
        }
        set(State.STOPPED, "")
    }

    // ------------------------------------------------------------------ supervisão
    private fun supervise(ctx: Context) {
        try { Porteiro.prepare(ctx) } catch (e: Exception) { lastError = "Não foi possível preparar o servidor: ${e.message}"; set(State.FAILED, lastError); return }
        var failures = 0
        var windowStart = System.currentTimeMillis()
        while (wanted) {
            set(State.STARTING, "procurando servidor FCC…")
            val existing = findHealthy()
            if (existing != null) {                       // reutiliza instância saudável
                port = existing; publish(ctx); set(State.READY, "pronto na porta $existing")
                waitWhileHealthy(null)
                if (!wanted) return
                continue
            }
            val free = (BASE..BASE + SPAN).firstOrNull { !portInUse(it) }
            if (free == null) { lastError = "Nenhuma porta livre entre $BASE e ${BASE + SPAN}."; set(State.FAILED, lastError); return }

            val proc = try { launch(ctx, free) } catch (e: Exception) {
                lastError = "Não foi possível iniciar o servidor: ${e.message}"; set(State.FAILED, lastError); return
            }
            if (!wanted) { proc.destroy(); return }
            process = proc
            set(State.STARTING, "iniciando na porta $free…")
            val t0 = System.currentTimeMillis()
            var ok = false
            while (wanted && System.currentTimeMillis() - t0 < STARTUP_TIMEOUT_MS) {
                if (health(free)) { ok = true; break }
                if (!proc.isAlive) break
                sleep(1000)
            }
            if (!wanted) { proc.destroy(); return }
            if (ok) {
                port = free; publish(ctx); set(State.READY, "pronto na porta $free")
                waitWhileHealthy(proc)
                if (!wanted) return
                set(State.STARTING, "o servidor parou — reiniciando…")
            } else {
                lastError = tail(logFile(ctx), 12).ifBlank { "o servidor não respondeu a tempo" }
                if (proc.isAlive) proc.destroy()
            }
            // limite: 3 falhas seguidas em 10 minutos → desiste e mostra o log
            val now = System.currentTimeMillis()
            if (now - windowStart > 10 * 60 * 1000L) { failures = 0; windowStart = now }
            failures++
            if (failures >= 3) { set(State.FAILED, lastError.ifBlank { "o servidor caiu 3 vezes seguidas" }); return }
            sleep(2000L * failures)
        }
    }

    /** Fica aqui enquanto o servidor estiver saudável; sai quando cair (ou quando o app pedir parada). */
    private fun waitWhileHealthy(owned: Process?) {
        var bad = 0
        while (wanted) {
            sleep(5000)
            val alive = owned?.isAlive ?: true
            if (alive && health(port)) bad = 0 else bad++
            if (bad >= 3 || (owned != null && !alive)) return
        }
    }

    private fun launch(ctx: Context, p: Int): Process {
        Proot.prepareRootfs(ctx)
        val log = logFile(ctx)
        if (log.exists() && log.length() > 1_000_000) log.delete()
        val cmd = Proot.args(ctx, emptyList(), "/root", listOf("HOST=127.0.0.1", "PORT=$p"),
            listOf("/bin/sh", "-c", "for p in /root/.local/share/uv/tools/*/bin/python; do [ -x \"\$p\" ] && exec \"\$p\" /usr/local/bin/sasa-servidor; done; echo 'FCC não encontrado'; exit 127"))
        val pb = ProcessBuilder(cmd)
        pb.environment().putAll(Proot.env(ctx).associate { it.substringBefore('=') to it.substringAfter('=') })
        pb.redirectErrorStream(true)
        pb.redirectOutput(ProcessBuilder.Redirect.appendTo(log))
        return pb.start()
    }

    // ------------------------------------------------------------------ utilidades
    private fun set(s: State, msg: String) { state = s; listener?.invoke(s, msg) }
    private fun sleep(ms: Long) { try { Thread.sleep(ms) } catch (_: InterruptedException) {} }
    private fun publish(ctx: Context) { try { File(Proot.tmpDir(ctx), "fcc-port").writeText(port.toString()) } catch (_: Exception) {} }
    private fun findHealthy(): Int? = (BASE..BASE + SPAN).firstOrNull { health(it) }

    private fun health(p: Int): Boolean = Porteiro.mine(p)

    private fun portInUse(p: Int): Boolean = try {
        Socket().use { it.connect(InetSocketAddress("127.0.0.1", p), 300); true }
    } catch (_: Exception) { false }

    private fun tail(f: File, n: Int): String = try {
        f.readLines().takeLast(n).joinToString("\n") { if (it.length > 200) it.take(200) + "…" else it }
    } catch (_: Exception) { "" }
}

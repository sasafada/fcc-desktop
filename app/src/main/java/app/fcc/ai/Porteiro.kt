package app.fcc.ai

import android.content.Context
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Senhas do servidor local (ver assets/sasa-servidor.py). "dono" é do app e abre tudo; "ia" vai para o Claude Code e só
 * gera respostas. O Claude Code enxerga, no lugar de ~/.fcc, uma pasta sem as chaves dos provedores.
 */
object Porteiro {
    @Volatile private var dono = ""
    @Volatile private var ia = ""
    private fun rnd(n: Int) = ByteArray(n).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    private val GOOD = Regex("[0-9a-f]{48}")

    /** Lê ou cria as senhas. Chamar antes de ligar o servidor ou de falar com ele. */
    @Synchronized fun prepare(ctx: Context) {
        val f = File(Proot.rootfs(ctx), "root/.fcc/sasa.json")
        @Suppress("UNCHECKED_CAST") val j = try { MiniJson.parse(f.readText()) as? Map<String, Any?> } catch (_: Exception) { null }
        val d = j?.get("dono") as? String ?: ""; val i = j?.get("ia") as? String ?: ""
        if (GOOD.matches(d) && GOOD.matches(i)) { dono = d; ia = i } else {
            dono = rnd(24); ia = rnd(24); f.parentFile?.mkdirs()
            write(f, MiniJson.stringify(mapOf("dono" to dono, "ia" to ia)))
        }
    }

    private fun write(f: File, text: String) { val t = File(f.path + ".tmp"); t.writeText(text); try { android.system.Os.chmod(t.path, 0x180) } catch (_: Exception) {}; if (!t.renameTo(f)) throw java.io.IOException("não consegui gravar ${f.name}") }

    /** Pasta que o Claude Code vê como ~/.fcc: só a senha dele. */
    @Synchronized fun guestDir(ctx: Context): File {
        if (ia.isEmpty()) prepare(ctx)
        val d = File(ctx.filesDir, "fcc-ia").apply { mkdirs() }; val env = File(d, ".env"); val line = "ANTHROPIC_AUTH_TOKEN=$ia"
        if (!env.isFile || line !in env.readText().lines()) write(env, "FCC_CONFIG_SCHEMA=3\n$line\n")
        return d
    }

    fun open(port: Int, path: String): HttpURLConnection =
        (URL("http://127.0.0.1:$port$path").openConnection(java.net.Proxy.NO_PROXY) as HttpURLConnection).apply { setRequestProperty("X-Sasa-Chave", dono); instanceFollowRedirects = false }

    /** Cookie do painel de provedores. */
    fun cookie(): String = "sasa=$dono; Path=/; HttpOnly; SameSite=Strict"

    /** É mesmo o nosso servidor nessa porta? Outro programa não sabe responder ao desafio (e a senha não é enviada). */
    fun mine(port: Int): Boolean = try {
        val n = rnd(16); val c = URL("http://127.0.0.1:$port/health").openConnection(java.net.Proxy.NO_PROXY) as HttpURLConnection
        try { c.connectTimeout = 1500; c.readTimeout = 3000; c.instanceFollowRedirects = false; c.setRequestProperty("X-Sasa-Desafio", n); c.responseCode == 200 && dono.isNotEmpty() && c.getHeaderField("X-Sasa-Prova") == proof(dono, n) } finally { c.disconnect() }
    } catch (_: Exception) { false }

    internal fun proof(key: String, n: String): String = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key.toByteArray(), "HmacSHA256")); doFinal(n.toByteArray()) }.joinToString("") { "%02x".format(it) }
}

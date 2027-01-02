package app.fcc.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Serviço em primeiro plano que apenas mantém o app vivo (extração e sessão do Claude Code).
 * NÃO inicia nenhum servidor: o fcc-claude já sobe o FCC Server sozinho dentro da sessão.
 */
class KeepAliveService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == SAIR) { sair(); return START_NOT_STICKY }
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "App em funcionamento", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val sair = PendingIntent.getService(this, 1, Intent(this, KeepAliveService::class.java).setAction(SAIR), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle(getString(R.string.app_name))
            .setContentText("Ligado em segundo plano. Toque para abrir")
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "Sair", sair).build())
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(ID, n)
        }
        return START_NOT_STICKY
    }

    /** "Sair" na notificação: para a resposta em andamento, o assistente e o serviço, e fecha o processo. */
    private fun sair() {
        val a = MainActivity.live
        try { a?.quit() } catch (e: Exception) { android.util.Log.w("fcc", "sair: ${e.message}") }
        FccServer.stop()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        // dá tempo de salvar e de o Linux encerrar; se a pessoa reabriu o app nesse meio-tempo, não mexe
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ val now = MainActivity.live; if (now == null || now === a) android.os.Process.killProcess(android.os.Process.myPid()) }, 5000)
    }

    companion object {
        const val SAIR = "app.fcc.ai.SAIR"
        private const val CHANNEL = "fcc_keepalive"
        private const val ID = 1001
    }
}

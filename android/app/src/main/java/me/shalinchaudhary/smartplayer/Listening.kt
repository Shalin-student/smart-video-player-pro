package me.shalinchaudhary.smartplayer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.session.MediaSession
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

/**
 * Keeps the sound of a lecture going while the screen is off. Android wants a message for that, with the buttons for pause and
 * the next lecture. It is only there while the student has this switched on.
 */
class Listening : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Android closes an app that starts this and then shows no message, so it comes first in every case
        message?.let {
            ServiceCompat.startForeground(this, ID, it, if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0)
        }
        isUp = true
        if (!isWanted) stop()
        else if (!isPlaying) ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH)
        return START_NOT_STICKY
    }

    private fun stop() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        isUp = false
        super.onDestroy()
    }

    companion object {
        private const val ID = 1
        private const val CHANNEL = "lecture"
        private var message: Notification? = null
        private var isPlaying = false
        private var isWanted = false
        private var isUp = false
        private var last = ""

        fun show(context: Context, session: MediaSession.Token, title: String, playlist: String, playing: Boolean) {
            val what = "$title|$playlist|$playing"
            if (what == last) return
            last = what
            isPlaying = playing
            isWanted = true
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "Lecture that is playing", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) }
            )
            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE
            )
            message = Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.small_icon)
                .setContentTitle(title)
                .setContentText(playlist)
                .setContentIntent(open)
                .setOngoing(playing)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setStyle(Notification.MediaStyle().setMediaSession(session))
                .build()
            try {
                context.startForegroundService(Intent(context, Listening::class.java))
            } catch (_: IllegalStateException) {
                // Android does not allow it right now, because the app is in the background. The sound goes on for a while anyway
            }
        }

        fun end(context: Context) {
            if (!isWanted) return
            isWanted = false
            last = ""
            // If it is just starting, it ends itself
            if (isUp) context.stopService(Intent(context, Listening::class.java))
            context.getSystemService(NotificationManager::class.java).cancel(ID)
        }
    }
}

package me.shalinchaudhary.smartplayer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.media.session.MediaSession
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

private const val ID = 1
private const val CHANNEL = "lecture"

/**
 * Keeps the sound of a lecture going while the screen is off. Android wants a message for that, with the buttons for pause and
 * the next lecture. It is only there while the student has this switched on.
 */
class Listening : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        running = this
        isStarting = false
        intent?.action?.let { onKey(it) }
        refresh()
        return START_NOT_STICKY
    }

    private fun refresh() {
        // Android closes an app that starts this and then shows no message. So the message comes first, in every case
        message?.let {
            try {
                ServiceCompat.startForeground(this, ID, it, if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0)
            } catch (_: IllegalStateException) {
                // Android does not allow it right now, because the app is in the background. The sound goes on for a while anyway
            }
        }
        if (!isWanted) {
            running = null
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            clear(this)
            stopSelf()
        } else if (!isPlaying) ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH)
    }

    override fun onDestroy() {
        if (running == this) running = null
        super.onDestroy()
    }

    companion object {
        private var running: Listening? = null
        /** Android was asked to start it, and has not done so yet. */
        private var isStarting = false
        private var message: Notification? = null
        private var isPlaying = false
        private var isWanted = false
        private var last = ""

        /** The student has pressed a button of the message. */
        var onKey: (String) -> Unit = {}

        private fun key(context: Context, icon: Int, name: Int, key: String): Notification.Action {
            val press = Intent(context, Listening::class.java).setAction(key)
            val intent = PendingIntent.getService(context, 0, press, PendingIntent.FLAG_IMMUTABLE)
            return Notification.Action.Builder(Icon.createWithResource(context, icon), context.getString(name), intent).build()
        }

        fun show(context: Context, session: MediaSession.Token, title: String, playlist: String, playing: Boolean, picture: Bitmap?) {
            val what = "$title|$playlist|$playing|${picture != null}"
            if (what == last) return
            last = what
            isPlaying = playing
            isWanted = true
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, context.getString(R.string.playing), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) }
            )
            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE
            )
            message = Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.small_icon)
                .setContentTitle(title)
                .setContentText(playlist)
                .setLargeIcon(picture)
                .setContentIntent(open)
                .setOngoing(playing)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                // Newer phones make their own buttons
                .addAction(key(context, R.drawable.key_previous, R.string.previous, "previous"))
                .addAction(
                    if (playing) key(context, R.drawable.key_pause, R.string.pause, "pause") else key(context, R.drawable.key_play, R.string.play, "play")
                )
                .addAction(key(context, R.drawable.key_next, R.string.next, "next"))
                .setStyle(Notification.MediaStyle().setMediaSession(session).setShowActionsInCompactView(0, 1, 2))
                .build()
            val now = running
            if (now != null) now.refresh()
            else if (!isStarting) start(context)
        }

        private fun start(context: Context) {
            try {
                context.startForegroundService(Intent(context, Listening::class.java))
                isStarting = true
            } catch (_: IllegalStateException) {
                // See above
            }
        }

        fun end() {
            isWanted = false
            last = ""
            // If it is only just starting, it ends itself
            running?.refresh()
        }

        /** Also takes away what an earlier start of the app has left behind. */
        fun clear(context: Context) = context.getSystemService(NotificationManager::class.java).cancel(ID)
    }
}

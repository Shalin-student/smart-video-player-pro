package me.shalinchaudhary.smartplayer

import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Rect
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.util.Rational
import android.util.Size
import android.view.View
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.concurrent.Executors

/** What the page says about the open lecture. */
private class Now(
    val title: String = "",
    val playlist: String = "",
    val isPlaying: Boolean = false,
    /** A file of the student. YouTube does not allow its videos in a small window or with the screen off. */
    val isOwn: Boolean = false,
    val time: Double = 0.0,
    val length: Double = 0.0,
    val speed: Double = 1.0,
    val width: Int = 16,
    val height: Int = 9,
    /** Where the picture is on the page: left, top, right, bottom. */
    val place: List<Double> = emptyList(),
    /** The address of the file on this phone. */
    val file: String = "",
)

/** Connects the lecture with the rest of the phone: headphones, the lock screen, the small window, and sound with the screen off. */
class Playing(private val activity: MainActivity, private val page: Page, private val screen: Screen, private val bridge: Bridge) {
    private val session = MediaSession(activity, "lecture")
    private val background = Executors.newSingleThreadExecutor()
    private var now = Now()

    /** Two wishes of the student, from the settings of the app. */
    private var wantsWindow = true
    private var wantsSound = false

    private val onUnplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = press("pause")
    }

    init {
        session.setCallback(object : MediaSession.Callback() {
            override fun onPlay() = press("play")
            override fun onPause() = press("pause")
            override fun onStop() = press("pause")
            override fun onSkipToNext() = press("next")
            override fun onSkipToPrevious() = press("previous")
            override fun onFastForward() = press("forward")
            override fun onRewind() = press("back")
            override fun onSeekTo(position: Long) = bridge.send("media", JSONObject().put("key", "seek").put("time", position / 1000.0))
        })
        Listening.onKey = ::press
        Listening.clear(activity)
        ContextCompat.registerReceiver(
            activity, onUnplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    private fun press(key: String) = bridge.send("media", JSONObject().put("key", key))

    fun wish(window: Boolean, sound: Boolean) {
        wantsWindow = window
        wantsSound = sound
        update()
    }

    fun tell(details: JSONObject) {
        now = Now(
            title = details.optString("title"),
            playlist = details.optString("playlist"),
            isPlaying = details.optBoolean("playing"),
            isOwn = details.optBoolean("own"),
            time = details.optDouble("time", 0.0),
            length = details.optDouble("length", 0.0),
            speed = details.optDouble("speed", 1.0),
            width = details.optInt("width").takeIf { it > 0 } ?: 16,
            height = details.optInt("height").takeIf { it > 0 } ?: 9,
            place = details.optJSONArray("place")?.let { all -> List(all.length()) { all.getDouble(it) } }.orEmpty(),
            file = details.optString("file"),
        )
        if (pictureOf != now.file) findPicture(now.file)
        update()
    }

    /** One frame of the lecture, for the lock screen. */
    private var picture: Bitmap? = null
    private var pictureOf = ""

    private fun findPicture(file: String) {
        pictureOf = file
        picture = null
        if (file.isEmpty()) return
        background.execute {
            val found = runCatching { page.videos?.frame(addressIn(file), Size(640, 360)) }.getOrNull() ?: return@execute
            activity.runOnUiThread {
                if (pictureOf != file) return@runOnUiThread
                picture = found
                update()
            }
        }
    }

    private fun update() {
        screen.stayOn(now.isPlaying)
        session.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, now.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, now.playlist)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, (now.length * 1000).toLong())
                .putBitmap(MediaMetadata.METADATA_KEY_ART, picture)
                .build()
        )
        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(
                    PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
                        PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or
                        PlaybackState.ACTION_FAST_FORWARD or PlaybackState.ACTION_REWIND or PlaybackState.ACTION_SEEK_TO
                )
                .setState(
                    if (now.isPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                    (now.time * 1000).toLong(),
                    if (now.isPlaying) now.speed.toFloat() else 0f
                )
                .build()
        )
        session.isActive = now.title.isNotEmpty()
        page.staysAwake = now.isPlaying && now.isOwn && wantsSound
        if (wantsSound && now.isOwn && now.title.isNotEmpty()) Listening.show(activity, session.sessionToken, now.title, now.playlist, now.isPlaying, picture)
        else Listening.end()
        activity.setPictureInPictureParams(window())
    }

    /* ---------- The small window over other apps ---------- */

    private val mayShrink get() = wantsWindow && now.isOwn && now.isPlaying

    private fun window(): PictureInPictureParams {
        // Android allows windows from 1:2.39 to 2.39:1
        val shape = (now.width.toDouble() / now.height).coerceIn(0.42, 2.38)
        val params = PictureInPictureParams.Builder().setAspectRatio(Rational((shape * 1000).toInt(), 1000))
        if (Build.VERSION.SDK_INT >= 31) params.setAutoEnterEnabled(mayShrink).setSeamlessResizeEnabled(true)
        // The small window grows out of the picture
        val (left, top) = IntArray(2).also(page::getLocationInWindow)
        val one = activity.resources.displayMetrics.density
        now.place.takeIf { it.size == 4 }?.map { (it * one).toInt() }?.let { (x, y, right, bottom) ->
            params.setSourceRectHint(Rect(left + x, top + y, left + right, top + bottom))
        }
        return params.build()
    }

    fun shrink(): Boolean = now.isOwn && activity.enterPictureInPictureMode(window())

    /** The student goes to his home screen. Newer phones do this by themselves. */
    fun onLeave() {
        if (mayShrink && Build.VERSION.SDK_INT < 31) shrink()
    }

    fun onSmall(on: Boolean, isClosed: Boolean) {
        screen.small(on)
        bridge.send("small", on)
        // He closed the small window: then he does not want to hear the lecture either
        if (isClosed) press("pause")
        update()
    }

    /** Nobody sees the app any more, also not in a small window. */
    fun onHidden() {
        if (!page.staysAwake) press("pause")
        bridge.send("hidden")
    }

    fun end() {
        activity.unregisterReceiver(onUnplugged)
        Listening.end()
        background.shutdown()
        session.release()
        page.visibility = View.GONE
    }
}

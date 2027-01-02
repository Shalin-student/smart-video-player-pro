package me.shalinchaudhary.smartplayer

import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

/** Fullscreen, the bars of Android around the page, brightness and volume. [frame] holds the page. */
class Screen(private val activity: Activity, private val frame: View, private val bridge: Bridge) {
    private val window = activity.window
    private val bars = WindowCompat.getInsetsController(window, frame)
    private val audio = activity.getSystemService(AudioManager::class.java)
    private val edges = Edges()
    private var isFull = false
    private var isSmall = false
    private var room = Insets.NONE

    init {
        activity.volumeControlStream = AudioManager.STREAM_MUSIC
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        frame.background = edges
        ViewCompat.setOnApplyWindowInsetsListener(frame) { _, insets ->
            val around = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            room = when {
                isSmall -> Insets.NONE
                // The picture goes to the edge of the glass. Only the buttons stay away from the camera
                isFull -> insets.getInsets(WindowInsetsCompat.Type.displayCutout())
                // On its side, the colours of the page go below the camera and the buttons of the phone
                else -> Insets.of(around.left, 0, around.right, 0)
            }
            tellEdges()
            if (isFull || isSmall) frame.setPadding(0, 0, 0, if (isFull) keyboard.bottom else 0)
            else frame.setPadding(0, around.top, 0, max(around.bottom, keyboard.bottom))
            frame.invalidate()
            WindowInsetsCompat.CONSUMED
        }
    }

    /** Tells the page where it may not put anything that has to be read or tapped. */
    fun tellEdges() {
        val one = activity.resources.displayMetrics.density
        bridge.send(
            "edges",
            JSONObject().put("top", room.top / one).put("right", room.right / one).put("bottom", room.bottom / one).put("left", room.left / one)
        )
    }

    /** The colours behind the clock of the phone and behind its buttons. */
    fun paint(above: Int, below: Int) {
        edges.above.color = above
        edges.below.color = below
        bars.isAppearanceLightStatusBars = needsDarkSigns(above)
        bars.isAppearanceLightNavigationBars = needsDarkSigns(below)
        frame.invalidate()
    }

    private fun needsDarkSigns(colour: Int) = ColorUtils.calculateLuminance(colour) > 0.25

    fun fill(on: Boolean, isWide: Boolean) {
        isFull = on
        if (on) bars.hide(WindowInsetsCompat.Type.systemBars()) else bars.show(WindowInsetsCompat.Type.systemBars())
        activity.requestedOrientation =
            if (on && isWide) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        ViewCompat.requestApplyInsets(frame)
    }

    /** The small window that stays over other apps. */
    fun small(on: Boolean) {
        isSmall = on
        ViewCompat.requestApplyInsets(frame)
    }

    /** Nobody touches the screen during a lecture. */
    fun stayOn(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    /** From 0 to 1. It only counts while this app is open. Less than zero: as in the settings of the phone. */
    var brightness: Float
        get() {
            val own = window.attributes.screenBrightness
            return if (own >= 0) own else Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128) / 255f
        }
        set(value) {
            window.attributes = window.attributes.apply { screenBrightness = if (value < 0) -1f else value.coerceIn(0.01f, 1f) }
        }

    /** The volume of the phone, from 0 to 1. */
    var volume: Float
        get() = audio.getStreamVolume(AudioManager.STREAM_MUSIC).toFloat() / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        set(value) {
            val steps = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, (value.coerceIn(0f, 1f) * steps).roundToInt(), 0)
        }

    /** How many steps the volume of this phone has. */
    val volumeSteps get() = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)

    init {
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
    }

    /** One colour behind the clock, and one everywhere else around the page. */
    private inner class Edges : Drawable() {
        val above = Paint()
        val below = Paint()

        override fun draw(canvas: Canvas) {
            val line = frame.paddingTop.toFloat()
            canvas.drawRect(0f, 0f, bounds.width().toFloat(), line, above)
            canvas.drawRect(0f, line, bounds.width().toFloat(), bounds.height().toFloat(), below)
        }

        override fun setAlpha(alpha: Int) = Unit
        override fun setColorFilter(filter: ColorFilter?) = Unit

        @Deprecated("Android still asks for it")
        override fun getOpacity() = PixelFormat.OPAQUE
    }
}

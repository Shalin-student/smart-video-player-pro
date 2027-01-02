package me.shalinchaudhary.smartplayer

import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.net.toUri
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import org.json.JSONObject

/** The only screen of the app. It holds the page, and connects it with the functions of the phone. */
class MainActivity : ComponentActivity() {
    private lateinit var page: Page
    private lateinit var bridge: Bridge
    private lateinit var playing: Playing
    private var isDrawn = false
    /** A link that another app has sent here, until the page asks for it. */
    private var shared: String? = null

    private var onFiles: ((List<Uri>) -> Unit)? = null
    private val fileWindow = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { files ->
        onFiles?.invoke(files)
        onFiles = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // The logo stays until the page has drawn something
        installSplashScreen().setKeepOnScreenCondition { !isDrawn }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))

        page = Page(this)
        bridge = Bridge(page)
        val frame = FrameLayout(this).apply { addView(page, MATCH_PARENT, MATCH_PARENT) }
        setContentView(frame)
        val screen = Screen(this, frame, bridge)
        val videos = Videos(this)
        val saving = Saving(this)
        playing = Playing(this, page, screen, bridge)
        page.videos = videos
        page.chooseFiles = { type, done ->
            onFiles?.invoke(emptyList())
            onFiles = done
            fileWindow.launch(type)
        }

        bridge.on("start") { details, answer ->
            isDrawn = true
            playing.wish(details.optBoolean("window", true), details.optBoolean("sound"))
            answer(JSONObject().put("version", BuildConfig.VERSION_NAME).put("volumeSteps", screen.volumeSteps).put("shared", shared ?: JSONObject.NULL))
            shared = null
        }

        bridge.on("access") { _, answer -> answer(videos.access()) }
        bridge.on("askForLibrary") { _, answer -> videos.askForLibrary(answer) }
        bridge.on("mayRead") { details, answer -> answer(videos.mayRead(details.getString("uri"))) }
        bridge.on("askToRead") { details, answer -> videos.askToRead(details.getString("uri"), answer) }
        bridge.on("chooseFolder") { _, answer -> videos.chooseFolder(answer) }
        bridge.on("chooseVideos") { _, answer -> videos.chooseVideos(answer) }
        bridge.onSlow("list") { videos.list(it.getString("uri")) }
        bridge.onSlow("library") { videos.library() }
        bridge.onSlow("look") { videos.look(it.getString("uri")) }

        bridge.on("paint") { details, _ ->
            screen.paint(Color.parseColor(details.getString("above")), Color.parseColor(details.getString("below")))
        }
        bridge.on("fill") { details, _ -> screen.fill(details.getBoolean("on"), details.optBoolean("wide")) }
        bridge.on("brightness") { details, answer ->
            if (details.has("value")) screen.brightness = details.getDouble("value").toFloat()
            answer(screen.brightness.toDouble())
        }
        bridge.on("volume") { details, answer ->
            if (details.has("value")) screen.volume = details.getDouble("value").toFloat()
            answer(screen.volume.toDouble())
        }

        bridge.on("now") { details, _ -> playing.tell(details) }
        bridge.on("wish") { details, _ -> playing.wish(details.getBoolean("window"), details.getBoolean("sound")) }
        bridge.on("shrink") { _, answer -> answer(playing.shrink()) }

        bridge.on("saveBegin") { details, answer -> saving.begin(details, answer) }
        bridge.onSlow("savePart") { saving.part(it) }
        bridge.onSlow("saveEnd") { saving.end(it) }
        bridge.on("open") { details, answer -> answer(saving.open(details)) }
        bridge.on("share") { details, _ -> saving.shareText(details.getString("text")) }
        bridge.on("leave") { _, _ -> moveTaskToBack(true) }
        bridge.on("settings") { _, _ ->
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:$packageName".toUri()))
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = bridge.send("back")
        })
        addOnPictureInPictureModeChangedListener { info ->
            val isClosed = !info.isInPictureInPictureMode && !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
            playing.onSmall(info.isInPictureInPictureMode, isClosed)
        }

        receive(intent)
        page.loadUrl(savedInstanceState?.getString("address") ?: "$HOME/#home")
    }

    /** Another app has shared a link, for example YouTube. */
    private fun receive(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        shared = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
        intent.action = null
        if (isDrawn) {
            bridge.send("shared", shared)
            shared = null
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onSaveInstanceState(state: Bundle) {
        super.onSaveInstanceState(state)
        // After Android has closed the app in the background, it opens at the same place
        state.putString("address", page.url)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        playing.onLeave()
    }

    override fun onStop() {
        super.onStop()
        playing.onHidden()
    }

    override fun onDestroy() {
        playing.end()
        page.destroy()
        super.onDestroy()
    }

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        page.requestLayout()
    }
}

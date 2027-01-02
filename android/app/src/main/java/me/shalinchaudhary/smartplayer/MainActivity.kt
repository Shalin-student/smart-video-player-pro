package me.shalinchaudhary.smartplayer

import android.Manifest
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.IntentCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.net.toUri
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread

/** The part of Android that shows web pages has its own updates. Before this version, it does not know all that the app needs. */
private const val OLDEST_WEB = 111

/** The only screen of the app. It holds the page, and connects it with the functions of the phone. */
class MainActivity : ComponentActivity() {
    private lateinit var page: Page
    private lateinit var bridge: Bridge
    private lateinit var playing: Playing
    private var isDrawn = false
    /** A link that another app has sent here, until the page asks for it. */
    private var shared: String? = null
    /** The same for videos that were opened with this app. */
    private var opened = emptyList<Uri>()
    private lateinit var videos: Videos

    private var onFiles: ((List<Uri>) -> Unit)? = null
    private val fileWindow = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { files ->
        onFiles?.invoke(files)
        onFiles = null
    }

    private var onNotify: Answer? = null
    private val askToNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { isAllowed ->
        onNotify?.invoke(isAllowed)
        onNotify = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // The logo stays until the page has drawn something
        installSplashScreen().setKeepOnScreenCondition { !isDrawn }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        if (!isWebNew()) return

        page = Page(this)
        // Something is wrong when the page does not answer. Then the student should see it, and not the logo for ever
        page.postDelayed({ isDrawn = true }, 10_000)
        bridge = Bridge(page)
        val frame = FrameLayout(this).apply { addView(page, MATCH_PARENT, MATCH_PARENT) }
        setContentView(frame)
        val screen = Screen(this, frame, bridge)
        videos = Videos(this)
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
            answer(
                JSONObject().put("version", BuildConfig.VERSION_NAME).put("code", BuildConfig.VERSION_CODE).put("fromStore", isFromStore())
                    .put("volumeSteps", screen.volumeSteps).put("shared", shared ?: JSONObject.NULL)
            )
            shared = null
            screen.tellEdges()
            tellOpened()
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
        bridge.onSlow("keepBegin") { page.safe.begin(it.getString("name")) }
        bridge.onSlow("keepPart") { page.safe.part(it.getString("text")) }
        bridge.onSlow("keepEnd") { page.safe.end() }
        bridge.onSlow("keepNothing") { page.safe.empty(it.getString("name")) }
        bridge.on("open") { details, answer -> answer(saving.open(details)) }
        bridge.on("share") { details, _ -> saving.shareText(details.getString("text")) }
        bridge.on("copy") { details, answer ->
            getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, details.getString("text")))
            answer(null)
        }
        bridge.onSlow("remind") { Reminder.keep(this, it) }
        bridge.on("askToNotify") { _, answer ->
            if (Reminder.isAllowed(this)) answer(true)
            else {
                onNotify = answer
                askToNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        bridge.onSlow("shortcuts") { showShortcuts(it.getJSONArray("list")) }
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

        val place = placeIn(intent)
        if (place == null) receive(intent)
        page.loadUrl(savedInstanceState?.getString("address") ?: "$HOME/${place ?: "#home"}")
    }

    private fun isWebNew(): Boolean {
        val web = WebViewCompat.getCurrentWebViewPackage(this)
        if ((web?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0) >= OLDEST_WEB) return true
        isDrawn = true
        val update = Intent(Intent.ACTION_VIEW, "market://details?id=${web?.packageName ?: "com.google.android.webview"}".toUri())
        AlertDialog.Builder(this)
            .setTitle(R.string.old_web)
            .setMessage(R.string.old_web_text)
            .setPositiveButton(R.string.update) { _, _ -> runCatching { startActivity(update) } }
            .setOnDismissListener { finish() }
            .show()
        return false
    }

    /** The Play Store also brings the next versions. Otherwise, the page looks for them (src/phone/newer.ts). */
    private fun isFromStore() = runCatching {
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT >= 30) packageManager.getInstallSourceInfo(packageName).installingPackageName
        else packageManager.getInstallerPackageName(packageName)
    }.getOrNull() == "com.android.vending"

    /** False when [isWebNew] has stopped the start. */
    private val isRunning get() = ::playing.isInitialized

    /** A long press on the icon of the app shows the last courses. */
    private fun showShortcuts(courses: JSONArray) {
        val shortcuts = List(courses.length()) { i ->
            val (name, place) = courses.getJSONObject(i).run { getString("name") to getString("place") }
            ShortcutInfoCompat.Builder(this, place)
                .setShortLabel(name)
                .setIcon(IconCompat.createWithResource(this, R.drawable.shortcut))
                .setIntent(Intent(Intent.ACTION_VIEW, "$HOME/$place".toUri(), this, MainActivity::class.java))
                .build()
        }
        ShortcutManagerCompat.setDynamicShortcuts(this, shortcuts)
    }

    /** Where a shortcut leads to, for example #player/… */
    private fun placeIn(intent: Intent?) =
        intent?.data?.takeIf { it.toString().startsWith("$HOME/#") }?.let { "#" + it.encodedFragment }

    /** Another app has shared a link, for example YouTube, or a file manager has opened a video with this app. */
    private fun receive(intent: Intent?) {
        val files = when (intent?.action) {
            Intent.ACTION_VIEW -> listOfNotNull(intent.data)
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> return
        }.filter { it.scheme == "content" }
        if (files.isNotEmpty()) opened = files else shared = intent.getStringExtra(Intent.EXTRA_TEXT)
        // Not once more when the phone is turned
        intent.action = null
        if (!isDrawn) return
        shared?.let { bridge.send("shared", it) }
        shared = null
        tellOpened()
    }

    private fun tellOpened() {
        val files = opened.ifEmpty { return }
        opened = emptyList()
        thread { bridge.send("opened", JSONArray(files.mapNotNull { runCatching { videos.adopt(it) }.getOrNull() })) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (!isRunning) return
        placeIn(intent)?.let { bridge.send("go", it) } ?: receive(intent)
    }

    override fun onStart() {
        super.onStart()
        Reminder.clear(this)
    }

    override fun onSaveInstanceState(state: Bundle) {
        super.onSaveInstanceState(state)
        // After Android has closed the app in the background, it opens at the same place
        if (isRunning) state.putString("address", page.url)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (isRunning) playing.onLeave()
    }

    override fun onStop() {
        super.onStop()
        if (isRunning) playing.onHidden()
    }

    override fun onDestroy() {
        if (isRunning) {
            playing.end()
            page.destroy()
        }
        super.onDestroy()
    }

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        if (isRunning) page.requestLayout()
    }
}

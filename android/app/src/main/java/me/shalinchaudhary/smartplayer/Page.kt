package me.shalinchaudhary.smartplayer

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.FileNotFoundException

/** The address of the page inside of this app. Nothing is loaded from there: every request is answered by [Page.answer]. */
private const val HOST = "app.shalinchaudhary.me"
const val HOME = "https://$HOST"

/** Shows the web app, which lies inside of this app, and gives it the videos of the phone. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class Page(private val activity: MainActivity) : WebView(activity) {
    /** While a lecture goes on with the screen off, the page must not notice that nobody sees it. */
    var staysAwake = false

    /** Gives the page one of the student's videos. */
    var videos: Videos? = null

    val safe = Safe(activity)

    /** Opens the window of Android for choosing files of this type. */
    var chooseFiles: ((String, (List<Uri>) -> Unit) -> Unit)? = null

    init {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            setSupportZoom(false)
            // Large letters stay larger, but only as far as the buttons have room for them
            textZoom = (100 * resources.configuration.fontScale.coerceIn(1f, 1.15f)).toInt()
        }
        overScrollMode = OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        setWebContentsDebuggingEnabled(BuildConfig.IS_OPEN)
        webViewClient = Client()
        webChromeClient = Chrome()
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(if (staysAwake) View.VISIBLE else visibility)
    }

    private fun answer(request: WebResourceRequest): WebResourceResponse {
        val path = request.url.encodedPath.orEmpty()
        return try {
            when {
                path.startsWith("/~file/") -> videos!!.open(addressIn(path), request.requestHeaders["Range"])
                path.startsWith("/~picture/") -> videos!!.picture(addressIn(path))
                path.startsWith("/~safe/") -> WebResourceResponse("application/json", "utf-8", safe.open(path.substringAfterLast('/')))
                else -> ownFile(if (path == "/") "/index.html" else Uri.decode(path))
            }
        } catch (_: Exception) {
            missing()
        }
    }

    private fun ownFile(path: String) =
        WebResourceResponse(typeOf(path), if (typeOf(path).startsWith("text/")) "utf-8" else null, activity.assets.open("web$path"))

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
            if (request.url.host == HOST) answer(request) else null

        /** Another website opens in the browser of the phone. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == HOST || !request.isForMainFrame) return false
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
            } catch (_: ActivityNotFoundException) {
                // There is no app for this link
            }
            return true
        }

        /** Android took the memory of the page away, or the page crashed. The app starts again instead of closing. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            activity.recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, wanted: FileChooserParams): Boolean {
            val choose = chooseFiles ?: return false
            // Pictures and videos are found by their kind. Android often does not know what a backup or captions are, so there all files are shown
            val type = wanted.acceptTypes.singleOrNull { it.endsWith("/*") } ?: "*/*"
            val most = if (wanted.mode == FileChooserParams.MODE_OPEN_MULTIPLE) Int.MAX_VALUE else 1
            choose(type) { files -> done.onReceiveValue(files.take(most).toTypedArray().ifEmpty { null }) }
            return true
        }

        /** Without this, Android shows a grey play button before the first picture of a video is there. */
        override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    }
}

private val TYPES = mapOf(
    "html" to "text/html",
    "js" to "text/javascript",
    "css" to "text/css",
    "json" to "application/json",
    "svg" to "image/svg+xml",
    "png" to "image/png",
    "webp" to "image/webp",
    "jpg" to "image/jpeg",
    "woff2" to "font/woff2",
    "txt" to "text/plain",
)

private fun typeOf(path: String) = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"

/** `/~file/<address>/<name>`: the address is written in letters that are allowed everywhere. */
fun addressIn(path: String): Uri {
    val code = path.split('/').getOrNull(2) ?: throw FileNotFoundException(path)
    val address = Uri.parse(String(android.util.Base64.decode(code, android.util.Base64.URL_SAFE), Charsets.UTF_8))
    // Only videos that Android hands out by itself. Never a file of this app
    if (address.scheme != "content" || address.authority.orEmpty().startsWith(BuildConfig.APPLICATION_ID)) throw SecurityException(path)
    return address
}

fun missing() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

package me.shalinchaudhary.smartplayer

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONObject
import java.util.concurrent.Executors

/** The answer to one question of the page. It may come later, from any thread. */
typealias Answer = (Any?) -> Unit

/**
 * The page and Android talk in short messages (the other half is src/phone/bridge.ts).
 * Only the page of this app can send them: not another website, and not a page inside of it, like the player of YouTube.
 */
class Bridge(page: WebView) : WebViewCompat.WebMessageListener {
    private class Job(val isSlow: Boolean, val run: (JSONObject, Answer) -> Unit)

    private val main = Handler(Looper.getMainLooper())
    private val background = Executors.newCachedThreadPool()
    private val jobs = HashMap<String, Job>()
    private var port: JavaScriptReplyProxy? = null

    init {
        WebViewCompat.addWebMessageListener(page, "phonePort", setOf(HOME), this)
    }

    /** What Android does when the page says [what]. */
    fun on(what: String, run: (JSONObject, Answer) -> Unit) {
        jobs[what] = Job(false, run)
    }

    /** The same for work that takes a while, for example looking through a folder. It runs apart from the screen. */
    fun onSlow(what: String, run: (JSONObject) -> Any?) {
        jobs[what] = Job(true) { details, answer -> answer(run(details)) }
    }

    /** Tells the page something that it did not ask for, for example that somebody pressed Back. */
    fun send(event: String, data: Any? = null) {
        val message = JSONObject().put("event", event).put("data", data ?: JSONObject.NULL).toString()
        main.post { port?.postMessage(message) }
    }

    override fun onPostMessage(view: WebView, message: WebMessageCompat, origin: Uri, isMainFrame: Boolean, reply: JavaScriptReplyProxy) {
        if (!isMainFrame) return
        port = reply
        val details = JSONObject(message.data ?: return)
        val id = details.optInt("id")
        val answer: Answer = { value ->
            if (id != 0) {
                val text = JSONObject().put("id", id).put("value", value ?: JSONObject.NULL).toString()
                main.post { reply.postMessage(text) }
            }
        }
        val fail = { error: Exception ->
            if (id != 0) {
                val text = JSONObject().put("id", id).put("error", error.message ?: error.javaClass.simpleName).toString()
                main.post { reply.postMessage(text) }
            }
        }
        val job = jobs[details.getString("what")]
            ?: return fail(IllegalArgumentException("This version of the app cannot do that yet."))
        val run = {
            try {
                job.run(details, answer)
            } catch (error: Exception) {
                fail(error)
            }
        }
        if (job.isSlow) background.execute(run) else run()
    }
}

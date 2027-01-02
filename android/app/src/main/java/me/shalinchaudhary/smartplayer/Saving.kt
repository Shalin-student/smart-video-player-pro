package me.shalinchaudhary.smartplayer

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

private const val FOLDER = "Smart Video Player Pro"

/** Saves what the student makes (notebooks, pictures, backups) in his downloads, and hands it to other apps. */
class Saving(private val activity: ComponentActivity) {
    private class Open(val uri: Uri, val type: String, val stream: OutputStream, val isForOthers: Boolean)

    private val files = ConcurrentHashMap<Int, Open>()
    private val last = AtomicInteger()
    private val resolver = activity.contentResolver

    private var onPlace: ((Uri?) -> Unit)? = null
    private val placeWindow = activity.registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        onPlace?.invoke(uri)
        onPlace = null
    }

    /** Begins a file. It comes in parts, because one message must not be too large. Answers null when the student does not want it. */
    fun begin(details: JSONObject, answer: Answer) {
        val name = details.getString("name").replace(Regex("""[\\/:*?"<>|]"""), "_")
        val type = details.optString("type").ifEmpty { "application/octet-stream" }
        fun add(uri: Uri, isForOthers: Boolean) {
            val id = last.incrementAndGet()
            files[id] = Open(uri, type, resolver.openOutputStream(uri) ?: throw IOException("This place cannot be written."), isForOthers)
            answer(id)
        }
        if (details.optBoolean("share")) {
            val folder = File(activity.cacheDir, "shared").apply { deleteRecursively(); mkdirs() }
            add(FileProvider.getUriForFile(activity, "${BuildConfig.APPLICATION_ID}.files", File(folder, name)), true)
        } else if (Build.VERSION.SDK_INT >= 29) {
            val about = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, type)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            add(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about) ?: throw IOException("The phone could not save it."), false)
        } else {
            // Older phones ask where it should go
            onPlace = { uri -> if (uri == null) answer(null) else runCatching { add(uri, false) }.onFailure { answer(null) } }
            placeWindow.launch(name)
        }
    }

    fun part(details: JSONObject): Any? {
        files.getValue(details.getInt("file")).stream.write(Base64.decode(details.getString("part"), Base64.DEFAULT))
        return null
    }

    fun end(details: JSONObject): Any? {
        val file = files.remove(details.getInt("file")) ?: throw IOException("This file was not begun.")
        file.stream.close()
        if (file.isForOthers) {
            val send = Intent(Intent.ACTION_SEND).setType(file.type).putExtra(Intent.EXTRA_STREAM, file.uri)
                .putExtra(Intent.EXTRA_TEXT, details.optString("text")).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            send.clipData = ClipData.newRawUri(null, file.uri)
            activity.runOnUiThread { activity.startActivity(Intent.createChooser(send, null)) }
            return null
        }
        if (Build.VERSION.SDK_INT >= 29) resolver.update(file.uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        return JSONObject().put("uri", file.uri.toString()).put("type", file.type)
    }

    /** Opens a saved file in the app that the student likes for it. False when he has none. */
    fun open(details: JSONObject): Boolean = try {
        val show = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(details.getString("uri")), details.getString("type"))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        activity.startActivity(show)
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    fun shareText(text: String) {
        activity.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
    }
}

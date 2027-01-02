package me.shalinchaudhary.smartplayer

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.Process
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.MediaStore
import android.provider.MediaStore.Video.Media
import android.provider.OpenableColumns
import android.util.Size
import android.webkit.WebResourceResponse
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.io.InputStream
import kotlin.math.min

/** A folder of the video library of the phone. Every other folder has an address of Android. */
private const val LIBRARY = "library:"
private const val DEEPEST = 8
private val WANTED = Regex(""".+\.(mp4|webm|ogv|ogg|mkv|mov|m4v|avi|3gp|srt|vtt)""", RegexOption.IGNORE_CASE)

/** The videos of the student. They are only read, and only where they are: nothing is copied, changed or sent anywhere. */
class Videos(private val activity: ComponentActivity) {
    private val resolver = activity.contentResolver

    /* ---------- May the app read this? ---------- */

    private val permission =
        if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_VIDEO else Manifest.permission.READ_EXTERNAL_STORAGE
    private var onPermission: (() -> Unit)? = null
    private val askPermission = activity.registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        onPermission?.invoke()
        onPermission = null
    }

    private fun has(name: String) = activity.checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED

    /** Which videos of the phone may be seen? On newer phones, the student can also allow only some of them. */
    fun access() = when {
        has(permission) -> "all"
        Build.VERSION.SDK_INT >= 34 && has(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> "some"
        else -> "none"
    }

    fun askForLibrary(answer: Answer) {
        onPermission = { answer(access()) }
        askPermission.launch(
            if (Build.VERSION.SDK_INT >= 34) arrayOf(permission, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) else arrayOf(permission)
        )
    }

    private fun isOfLibrary(uri: String) = uri.startsWith(LIBRARY) || Uri.parse(uri).authority == MediaStore.AUTHORITY

    fun mayRead(uri: String): String {
        val address = Uri.parse(uri)
        val isAllowed = (isOfLibrary(uri) && access() != "none") || isRemembered(address) || isLent(address)
        return if (isAllowed) "granted" else "prompt"
    }

    /** Another app has opened this video with ours. Android allows it until ours is closed. */
    private fun isLent(uri: Uri) =
        activity.checkUriPermission(uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) == PackageManager.PERMISSION_GRANTED

    /** Android remembers a chosen folder, also after the phone was switched off. */
    private fun isRemembered(uri: Uri): Boolean {
        val place =
            if (DocumentsContract.isTreeUri(uri)) DocumentsContract.buildTreeDocumentUri(uri.authority, DocumentsContract.getTreeDocumentId(uri))
            else uri
        return resolver.persistedUriPermissions.any { it.isReadPermission && (it.uri == place || it.uri == uri) }
    }

    fun askToRead(uri: String, answer: Answer) {
        val look: Answer = { answer(if (mayRead(uri) == "granted") "granted" else "denied") }
        when {
            mayRead(uri) == "granted" -> answer("granted")
            isOfLibrary(uri) -> askForLibrary(look)
            // Android has forgotten this folder. The window opens right there, and one tap allows it again
            DocumentsContract.isTreeUri(Uri.parse(uri)) -> chooseFolder(Uri.parse(uri), look)
            else -> answer("denied")
        }
    }

    /* ---------- Choosing ---------- */

    private var onFolder: ((Uri?) -> Unit)? = null
    private val folderWindow = activity.registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        uri?.let(::remember)
        onFolder?.invoke(uri)
        onFolder = null
    }
    private var onVideos: ((List<Uri>) -> Unit)? = null
    private val videoWindow = activity.registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        uris.forEach(::remember)
        onVideos?.invoke(uris)
        onVideos = null
    }

    private fun remember(uri: Uri) {
        try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) {
            // Some apps hand out a file only until this app is closed
        }
    }

    private fun chooseFolder(start: Uri?, done: (Uri?) -> Unit) {
        onFolder = done
        folderWindow.launch(start)
    }

    fun chooseFolder(answer: Answer) = chooseFolder(null) { uri ->
        answer(uri?.let { JSONObject().put("uri", it.toString()).put("name", nameOfFolder(it)) })
    }

    fun chooseVideos(answer: Answer) {
        onVideos = { uris -> answer(if (uris.isEmpty()) null else JSONArray(uris.mapNotNull { runCatching { look(it.toString()) }.getOrNull() })) }
        videoWindow.launch(arrayOf("video/*"))
    }

    private fun nameOfFolder(tree: Uri): String {
        val folder = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        return resolver.query(folder, arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "My lectures"
    }

    /* ---------- What is there? ---------- */

    /** Every video and every caption file of a folder, with its path inside of the folder. */
    fun list(uri: String): JSONArray {
        if (uri.startsWith(LIBRARY)) return library(uri.removePrefix(LIBRARY))
        val files = JSONArray()
        val tree = Uri.parse(uri)
        walk(tree, DocumentsContract.getTreeDocumentId(tree), "", files, 0)
        return files
    }

    private fun walk(tree: Uri, folder: String, path: String, files: JSONArray, depth: Int) {
        val columns = arrayOf(
            Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME,
            Document.COLUMN_MIME_TYPE,
            Document.COLUMN_SIZE,
            Document.COLUMN_LAST_MODIFIED,
        )
        val folders = ArrayList<Pair<String, String>>()
        resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, folder), columns, null, null, null)?.use { row ->
            while (row.moveToNext()) {
                val id = row.getString(0)
                val name = row.getString(1) ?: continue
                if (name.startsWith(".")) continue
                if (row.getString(2) == Document.MIME_TYPE_DIR) folders.add(id to name)
                else if (WANTED.matches(name)) {
                    files.put(
                        file(DocumentsContract.buildDocumentUriUsingTree(tree, id), name, path + name, row.number(3), row.number(4), row.getString(2))
                    )
                }
            }
        }
        if (depth < DEEPEST) for ((id, name) in folders) walk(tree, id, "$path$name/", files, depth + 1)
    }

    /** All videos that Android knows, or only the ones below one folder. With a star at its end, not the ones in the folders inside. */
    fun library(place: String = ""): JSONArray {
        if (access() == "none") throw SecurityException("The app may not see your videos yet.")
        val below = place.removeSuffix("*")
        val onlyHere = place.endsWith('*')
        val files = JSONArray()
        val hasPaths = Build.VERSION.SDK_INT >= 29
        val table = if (hasPaths) Media.getContentUri(MediaStore.VOLUME_EXTERNAL) else Media.EXTERNAL_CONTENT_URI
        @Suppress("DEPRECATION", "InlinedApi")
        val path = if (hasPaths) Media.RELATIVE_PATH else Media.DATA
        @Suppress("InlinedApi")
        val columns = arrayOf(Media._ID, Media.DISPLAY_NAME, path, Media.SIZE, Media.DATE_MODIFIED, Media.MIME_TYPE, Media.DURATION)
        resolver.query(table, columns, null, null, null)?.use { row ->
            while (row.moveToNext()) {
                val name = row.getString(1) ?: continue
                // Older phones only know the whole path: /storage/emulated/0/Movies/Maths/01.mp4
                val folder = if (hasPaths) row.getString(2).orEmpty()
                else row.getString(2).orEmpty().replace(Regex("^/storage/(emulated/\\d+|[^/]+)/"), "").substringBeforeLast('/', "").let { if (it.isEmpty()) "" else "$it/" }
                if (if (onlyHere) folder != below else !folder.startsWith(below)) continue
                val uri = Uri.withAppendedPath(table, row.getString(0))
                files.put(
                    file(uri, name, folder.removePrefix(below) + name, row.number(3), row.number(4) * 1000, row.getString(5))
                        .put("seconds", row.number(6) / 1000.0)
                )
            }
        }
        return files
    }

    /** One file as it is right now. Fails when it was deleted or its card was taken out. */
    fun look(uri: String): JSONObject {
        val address = Uri.parse(uri)
        val ofLibrary = isOfLibrary(uri)
        // Every app that hands out files knows a name and a size
        @Suppress("InlinedApi")
        val columns = when {
            ofLibrary -> arrayOf(Media.DISPLAY_NAME, Media.SIZE, Media.DATE_MODIFIED, Media.DURATION)
            DocumentsContract.isDocumentUri(activity, address) -> arrayOf(Document.COLUMN_DISPLAY_NAME, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)
            else -> arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        }
        resolver.query(address, columns, null, null, null)?.use { row ->
            if (!row.moveToFirst()) return@use
            val name = row.getString(0) ?: return@use
            val found = file(address, name, name, row.number(1), row.number(2) * (if (ofLibrary) 1000 else 1), resolver.getType(address))
            return if (ofLibrary) found.put("seconds", row.number(3) / 1000.0) else found
        }
        throw FileNotFoundException("This file is not there any more.")
    }

    /**
     * A video that another app has opened with ours. It is only lent, so the next start of the app would not find it any more.
     * The same video in the library of the phone is better.
     */
    fun adopt(uri: Uri): JSONObject {
        val lent = look(uri.toString())
        if (isOfLibrary(uri.toString()) || access() == "none") return lent
        val table = if (Build.VERSION.SDK_INT >= 29) Media.getContentUri(MediaStore.VOLUME_EXTERNAL) else Media.EXTERNAL_CONTENT_URI
        val same = arrayOf(lent.getString("name"), lent.getString("size"))
        val id = resolver.query(table, arrayOf(Media._ID), "${Media.DISPLAY_NAME} = ? AND ${Media.SIZE} = ?", same, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: return lent
        return look(Uri.withAppendedPath(table, id).toString())
    }

    private fun Cursor.number(column: Int) = if (column >= columnCount || isNull(column)) 0L else getLong(column)

    private fun file(uri: Uri, name: String, path: String, size: Long, modified: Long, type: String?) = JSONObject()
        .put("uri", uri.toString())
        .put("name", name)
        .put("path", path)
        .put("size", size)
        .put("modified", modified)
        .put("type", type.orEmpty())

    /* ---------- Reading ---------- */

    /** The bytes of a file, or a part of them. `range` is what the player asks for, for example "bytes=1000-". */
    fun open(uri: Uri, range: String?): WebResourceResponse {
        val file = resolver.openFileDescriptor(uri, "r") ?: return missing()
        val size = file.statSize
        val type = resolver.getType(uri) ?: "video/mp4"
        val asked = range?.let { Regex("""bytes=(\d+)-(\d*)""").matchEntire(it) }
        if (size < 0 || asked == null) {
            val headers = if (size < 0) emptyMap() else mapOf("Content-Length" to "$size", "Accept-Ranges" to "bytes")
            return WebResourceResponse(type, null, 200, "OK", headers, ParcelFileDescriptor.AutoCloseInputStream(file))
        }
        val from = asked.groupValues[1].toLong()
        val to = min(asked.groupValues[2].toLongOrNull() ?: Long.MAX_VALUE, size - 1)
        if (from > to) {
            file.close()
            return WebResourceResponse("text/plain", null, 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$size"), null)
        }
        val headers = mapOf("Content-Length" to "${to - from + 1}", "Content-Range" to "bytes $from-$to/$size", "Accept-Ranges" to "bytes")
        return WebResourceResponse(type, null, 206, "Partial Content", headers, PartOfFile(file, from, to + 1))
    }

    /** One frame of a video, from the small pictures that Android keeps. */
    fun frame(uri: Uri, size: Size): Bitmap? = if (Build.VERSION.SDK_INT >= 29) resolver.loadThumbnail(uri, size, null) else oldPicture(uri)

    /** The same for the page, in the list of folders. */
    fun picture(uri: Uri): WebResourceResponse {
        val picture = frame(uri, Size(320, 180)) ?: return missing()
        val bytes = ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
        val headers = mapOf("Cache-Control" to "max-age=86400")
        return WebResourceResponse("image/jpeg", null, 200, "OK", headers, ByteArrayInputStream(bytes))
    }

    @Suppress("DEPRECATION")
    private fun oldPicture(uri: Uri): Bitmap? {
        val id = uri.lastPathSegment?.toLongOrNull() ?: return null
        return MediaStore.Video.Thumbnails.getThumbnail(resolver, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
    }
}

/**
 * A part of a file. WebView skips to the beginning of the part by itself, as if it had got the whole file. Here we are already
 * there, so this first skip only counts as done. If a later WebView stops skipping, the bytes are still the right ones.
 */
private class PartOfFile(file: ParcelFileDescriptor, from: Long, private val end: Long) : InputStream() {
    private val input = ParcelFileDescriptor.AutoCloseInputStream(file).apply { channel.position(from) }
    private val source = BufferedInputStream(input, 1 shl 16)
    private var at = from
    private var alreadySkipped = from
    private var isMeasured = false

    /**
     * First, WebView compares this with the range that it has asked for, and zero means: unknown. After that, it only wants to know
     * how much it can read at once.
     */
    override fun available(): Int = if (isMeasured) atMost(end - at) else 0.also { isMeasured = true }

    /** WebView counts in numbers up to 2 GB, and skips again until it is there. */
    override fun skip(count: Long): Long {
        if (alreadySkipped == 0L) return 0
        val done = atMost(min(count, alreadySkipped)).toLong()
        alreadySkipped -= done
        return done
    }

    override fun read(): Int {
        val one = ByteArray(1)
        return if (read(one, 0, 1) == 1) one[0].toInt() and 0xff else -1
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (at >= end) return -1
        val count = source.read(buffer, offset, atMost(min(length.toLong(), end - at)))
        if (count > 0) at += count
        return count
    }

    override fun close() = source.close()

    private fun atMost(count: Long) = min(count, Int.MAX_VALUE.toLong()).toInt()
}

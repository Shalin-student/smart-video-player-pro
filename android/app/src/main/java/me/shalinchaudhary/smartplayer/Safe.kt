package me.shalinchaudhary.smartplayer

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream

private val NAMES = setOf("library", "note", "drafts")

/**
 * A second copy of the student's library, as a normal file of this app. When a phone is almost full, WebView may delete what a page
 * has stored. And the notebooks that he is still writing. The page fills these files (src/phone/safe.ts). An old copy stays until the
 * new one is complete.
 */
class Safe(private val context: Context) {
    private var file: AtomicFile? = null
    private var stream: FileOutputStream? = null

    private fun fileOf(name: String): AtomicFile {
        require(name in NAMES)
        return AtomicFile(File(context.filesDir, "$name.json"))
    }

    fun begin(name: String) {
        stream?.let { file?.failWrite(it) }
        stream = null
        file = fileOf(name).also { stream = it.startWrite() }
    }

    fun part(text: String) = stream!!.write(text.toByteArray())

    fun end() {
        stream?.let { file?.finishWrite(it) }
        stream = null
    }

    fun open(name: String): InputStream = fileOf(name).openRead()

    fun empty(name: String) = fileOf(name).delete()
}

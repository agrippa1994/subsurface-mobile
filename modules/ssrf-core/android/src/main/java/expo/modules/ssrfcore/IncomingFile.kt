// AI-generated (Claude)
package expo.modules.ssrfcore

import java.io.File
import java.io.InputStream
import java.util.UUID

// Keep the extension for format detection, but isolate deliveries with identical names.
internal fun copyIncomingFile(cache: File, displayName: String, open: () -> InputStream): File {
  val name = File(displayName).name.ifEmpty { "incoming" }
  require(name != "." && name != "..") { "Invalid incoming filename" }
  val root = File(cache, "incoming")
  root.mkdirs()
  val dir = File(root, UUID.randomUUID().toString())
  check(dir.mkdir()) { "Cannot create incoming directory" }
  val target = File(dir, name)
  try {
    open().use { stream -> target.outputStream().use { stream.copyTo(it) } }
    return target
  } catch (error: Exception) {
    target.delete()
    dir.delete()
    throw error
  }
}

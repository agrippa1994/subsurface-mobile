// AI-generated (Claude)
package expo.modules.gitsync

import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.SecureRandom

// The Android counterpart of ios/GitSyncModule.swift.
class GitSyncModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GitSync")

    // Every git method goes through here; adding one is a C++ and a TypeScript change only
    // (cpp/git-sync-call.h). They go over the network or the disk, and Expo runs an
    // AsyncFunction off the JS thread.
    AsyncFunction("call") { method: String, argsJson: String ->
      nativeCall(repositoryPath().toByteArray(), method.toByteArray(), argsJson.toByteArray())
        .toString(Charsets.UTF_8)
    }

    AsyncFunction("generateKeyPair") {
      // Ed25519, what `ssh-keygen` defaults to and every git host accepts. The
      // OpenSSH key file is assembled in TypeScript (src/models/git/ssh-key.ts);
      // only the randomness has to be native.
      val pair = nativeGenerateEd25519() ?: throw IllegalStateException("Could not generate an SSH key")
      mapOf(
        "seed" to Base64.encodeToString(pair, 0, 32, Base64.NO_WRAP),
        "publicKey" to Base64.encodeToString(pair, 32, 32, Base64.NO_WRAP),
        "checkInt" to (SecureRandom().nextInt().toLong() and 0xFFFFFFFFL).toDouble(),
      )
    }
  }

  // Private app storage, out of anything a file manager shows - the
  // counterpart of Application Support on iOS.
  private fun repositoryPath(): String {
    val context = appContext.reactContext ?: throw IllegalStateException("No Android context")
    return File(context.filesDir, "git-sync/logbook.git").absolutePath
  }

  companion object {
    init {
      System.loadLibrary("gitsync")
    }

    @JvmStatic external fun nativeCall(repository: ByteArray, method: ByteArray, argsJson: ByteArray): ByteArray
    @JvmStatic external fun nativeGenerateEd25519(): ByteArray?
  }
}

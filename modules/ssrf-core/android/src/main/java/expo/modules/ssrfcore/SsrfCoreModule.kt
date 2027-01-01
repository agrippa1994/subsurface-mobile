// AI-generated (Claude)
package expo.modules.ssrfcore

import android.net.Uri
import android.provider.OpenableColumns
import android.system.Os
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The Android counterpart of ios/SsrfCoreModule.swift: the native side of the dive
// computer download. The logbook itself is in TypeScript (src/core).
class SsrfCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SsrfCore")

    // Each is one JSON object, see dc/call.h, sent from a thread of its own.
    Events("onCoreEvent")

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      val module = this@SsrfCoreModule
      eventSink = { json -> module.sendEvent("onCoreEvent", mapOf("json" to json)) }
      if (driver == null) {
        driver = SsrfGattDriver(context.applicationContext)
        nativeInstallGattDriver(driver!!)
      }
    }

    // The JavaScript that would answer the download is going, e.g. for a reload.
    OnDestroy {
      nativeCall("downloadCancel", "{}")
      nativeCall("scanStop", "{}")
    }

    // All of it goes through this one function, on the JS thread. It never waits for the
    // radio, see dc/call.h. Adding a method is a C++ and a TypeScript change only.
    Function("dcCall") { method: String, argsJson: String ->
      nativeCall(method, argsJson)
    }

    // rename(2): the logbook is the old file or the new one at any moment, whatever happens.
    Function("replaceFile") { from: String, to: String ->
      Os.rename(from, to)
    }

    // Android only. A file opened with the app arrives as a content:// URL,
    // which is no file to read; this copies it into the cache under the
    // name the sending app gave it (the extension is how the importer picks a
    // format) and returns the plain path. expo-file-system cannot do this: it
    // names a content:// file after the last URL segment, often a bare id.
    AsyncFunction("copyContentUri") { uri: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("No Android context")
      val source = Uri.parse(uri)
      val resolver = context.contentResolver
      val displayName = resolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null
      }
      copyIncomingFile(context.cacheDir, displayName ?: source.lastPathSegment ?: "incoming") {
        resolver.openInputStream(source) ?: throw IllegalStateException("Cannot read $uri")
      }.absolutePath
    }
  }

  companion object {
    @Volatile
    private var eventSink: ((String) -> Unit)? = null

    private var driver: SsrfGattDriver? = null

    // Called from C++, on whatever thread an event is sent from.
    @JvmStatic
    fun onCoreEvent(json: String) {
      eventSink?.invoke(json)
    }

    init {
      System.loadLibrary("ssrfcore")
    }

    @JvmStatic external fun nativeCall(method: String, argsJson: String): String

    @JvmStatic external fun nativeInstallGattDriver(driver: SsrfGattDriver)
    @JvmStatic external fun nativeBleAdapterState(state: Int)
    @JvmStatic external fun nativeBleDeviceFound(address: String, name: String, rssi: Int)
    @JvmStatic external fun nativeBleConnected(error: String)
    @JvmStatic external fun nativeBleServices(lines: String, error: String)
    @JvmStatic external fun nativeBleNotifyEnabled(characteristic: String, error: String)
    @JvmStatic external fun nativeBleWriteComplete(characteristic: String, error: String)
    @JvmStatic external fun nativeBleReadComplete(characteristic: String, value: ByteArray, error: String)
    @JvmStatic external fun nativeBleValueChanged(characteristic: String, value: ByteArray)
    @JvmStatic external fun nativeBleDisconnected(error: String)
  }
}

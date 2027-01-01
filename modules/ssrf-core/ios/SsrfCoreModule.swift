// AI-generated (Claude)
import ExpoModulesCore

// The native side of the dive computer download. The logbook itself is in TypeScript
// (src/core); what is here reaches the Bluetooth radio and libdivecomputer.
public class SsrfCoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SsrfCore")

    // Each is one JSON object, see dc/call.h, sent from a thread of its own.
    Events("onCoreEvent")

    OnCreate {
      SsrfCoreBridge.setEventSink { [weak self] json in
        self?.sendEvent("onCoreEvent", ["json": json])
      }
    }

    // The JavaScript that would answer the download is going, e.g. for a reload.
    OnDestroy {
      _ = SsrfCoreBridge.call("downloadCancel", argsJson: "{}")
      _ = SsrfCoreBridge.call("scanStop", argsJson: "{}")
    }

    // All of it goes through this one function, on the JS thread. It never waits for the
    // radio, see dc/call.h. Adding a method is a C++ and a TypeScript change only.
    Function("dcCall") { (method: String, argsJson: String) -> String in
      SsrfCoreBridge.call(method, argsJson: argsJson)
    }

    // rename(2): the logbook is the old file or the new one at any moment, whatever happens.
    Function("replaceFile") { (from: String, to: String) in
      if rename(from, to) != 0 {
        throw Exception(name: "ReplaceFile", description: String(cString: strerror(errno)))
      }
    }
  }
}

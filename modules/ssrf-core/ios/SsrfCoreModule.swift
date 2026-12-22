// AI-generated (Claude)
import ExpoModulesCore

// Expo Modules synchronous functions are dispatched over JSI, so the calls
// below run C++ on the JS thread with no bridge serialization.
public class SsrfCoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SsrfCore")

    // Download progress and scan results. The core pushes them from its own
    // threads; each is one JSON object, parsed in src/index.ts.
    Events("onCoreEvent")

    OnCreate {
      SsrfCoreBridge.setEventSink { [weak self] json in
        self?.sendEvent("onCoreEvent", ["json": json])
      }
    }

    // The entire core API goes through this one function; adding a method is a
    // C++ and a TypeScript change only, never a native-glue change.
    Function("call") { (method: String, argsJson: String) -> String in
      SsrfCoreBridge.call(method, argsJson: argsJson)
    }

    // The same for what takes long: parsing a file, or the whole log again. The core
    // locks itself, so a call above waits for one here. On a thread of its own, since the
    // half megabyte of stack a dispatch queue gives is little for libxslt.
    AsyncFunction("callAsync") { (method: String, argsJson: String, promise: Promise) in
      let thread = Thread {
        promise.resolve(SsrfCoreBridge.call(method, argsJson: argsJson))
      }
      thread.name = "ssrf-core"
      thread.stackSize = 4 << 20
      thread.qualityOfService = .userInitiated
      thread.start()
    }
  }
}

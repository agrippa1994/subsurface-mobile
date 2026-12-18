// AI-generated (Claude)
import ExpoModulesCore
import PhotosUI

public class DivePhotosModule: Module {
  private let library = DivePhotos()

  public func definition() -> ModuleDefinition {
    Name("DivePhotos")

    AsyncFunction("access") { (request: Bool, promise: Promise) in
      let report: (PHAuthorizationStatus) -> Void = { status in
        switch status {
        case .authorized: promise.resolve("full")
        case .limited: promise.resolve("limited")
        case .notDetermined: promise.resolve("unknown")
        default: promise.resolve("denied")
        }
      }
      if request {
        PHPhotoLibrary.requestAuthorization(for: .readWrite, handler: report)
      } else {
        report(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      }
    }

    AsyncFunction("manage") { (promise: Promise) in
      guard let host = self.appContext?.utilities?.currentViewController() else {
        promise.reject("NO_VIEW", "No presenter")
        return
      }
      PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: host) { _ in promise.resolve() }
    }.runOnQueue(.main)

    AsyncFunction("pick") { (single: Bool, promise: Promise) in
      guard let host = self.appContext?.utilities?.currentViewController() else {
        promise.reject("NO_VIEW", "No presenter")
        return
      }
      self.library.pick(host, single: single) { ids in
        self.library.lookup(ids, start: nil, end: nil) { items in
          if items.count != ids.count {
            promise.reject("LIMITED", "Asset outside authorized selection")
          } else {
            promise.resolve(items)
          }
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("lookup") { (ids: [String], promise: Promise) in
      self.library.lookup(ids, start: nil, end: nil) { promise.resolve($0) }
    }
    AsyncFunction("matches") { (start: Double, end: Double, promise: Promise) in
      self.library.lookup([], start: start, end: end) { promise.resolve($0) }
    }
    AsyncFunction("resolveCloudIDs") { (ids: [String], promise: Promise) in
      self.library.resolveCloudIDs(ids) { promise.resolve($0) }
    }
    AsyncFunction("resolve") { (id: String, cloud: Bool, promise: Promise) in
      self.library.resolve(id, cloud: cloud) { promise.resolve($0) }
    }
    AsyncFunction("thumbnail") { (id: String, promise: Promise) in
      self.library.display(id, host: nil) { promise.resolve($0) }
    }
    AsyncFunction("open") { (id: String, promise: Promise) in
      guard let host = self.appContext?.utilities?.currentViewController() else {
        promise.reject("NO_VIEW", "No presenter")
        return
      }
      self.library.display(id, host: host) { promise.resolve($0 != nil) }
    }.runOnQueue(.main)
  }
}

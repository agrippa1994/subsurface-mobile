// AI-generated (Claude)
import AVKit
import PhotosUI

// Only identifiers cross the persistence boundary. This cache can be discarded
// at any time. All mapping and library queries run on one background queue.
final class DivePhotos: NSObject, PHPickerViewControllerDelegate {
  private let queue = DispatchQueue(label: "subsurface.photos", qos: .userInitiated)
  private var cache = [String: String]()
  private var selection: (([String]) -> Void)?

  func pick(_ host: UIViewController, single: Bool, done: @escaping ([String]) -> Void) {
    guard selection == nil else { done([]); return }
    selection = done
    var config = PHPickerConfiguration(photoLibrary: .shared())
    config.filter = .any(of: [.images, .videos])
    config.selectionLimit = single ? 1 : 0
    let picker = PHPickerViewController(configuration: config)
    picker.delegate = self
    host.present(picker, animated: true)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    let callback = selection
    selection = nil
    picker.dismiss(animated: true) { callback?(results.compactMap(\.assetIdentifier)) }
  }

  func lookup(_ ids: [String], start: Double?, end: Double?, done: @escaping ([[String: Any]]) -> Void) {
    queue.async {
      let assets: PHFetchResult<PHAsset>
      if let start, let end {
        let options = PHFetchOptions()
        options.predicate = NSPredicate(format: "creationDate >= %@ AND creationDate <= %@ AND (mediaType == 1 OR mediaType == 2)",
          NSDate(timeIntervalSince1970: start), NSDate(timeIntervalSince1970: end))
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
        assets = PHAsset.fetchAssets(with: options)
      } else {
        assets = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
      }
      var items = [PHAsset]()
      assets.enumerateObjects { asset, _, _ in items.append(asset) }
      let mappings = PHPhotoLibrary.shared().cloudIdentifierMappings(forLocalIdentifiers: items.map(\.localIdentifier))
      done(items.map { asset in
        let local = asset.localIdentifier
        var info = self.describe(asset)
        if let cloud = try? mappings[local]?.get() {
          self.cache[cloud.stringValue] = local
          info["cloud"] = cloud.stringValue
        }
        return info
      })
    }
  }

  private func describe(_ asset: PHAsset) -> [String: Any] {
    var info: [String: Any] = ["local": asset.localIdentifier, "duration": asset.duration,
                               "video": asset.mediaType == .video]
    if let date = asset.creationDate { info["time"] = date.timeIntervalSince1970 }
    return info
  }

  private func asset(_ id: String) -> PHAsset? {
    PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject
  }

  func resolveCloudIDs(_ ids: [String], done: @escaping ([String]) -> Void) {
    queue.async {
      let keys = ids.map { PHCloudIdentifier(stringValue: $0) }
      let mappings = PHPhotoLibrary.shared().localIdentifierMappings(for: keys)
      let locals = keys.compactMap { key -> String? in
        if let local = try? mappings[key]?.get() {
          self.cache[key.stringValue] = local
          return local
        }
        return self.cache[key.stringValue]
      }
      var visible = [String]()
      PHAsset.fetchAssets(withLocalIdentifiers: locals, options: nil).enumerateObjects { asset, _, _ in
        visible.append(asset.localIdentifier)
      }
      done(visible)
    }
  }

  func resolve(_ id: String, cloud: Bool, done: @escaping ([String: Any]?) -> Void) {
    queue.async {
      if !cloud { done(self.asset(id).map(self.describe)); return }
      if let local = self.cache[id], let asset = self.asset(local) {
        done(self.describe(asset))
        return
      }
      let key = PHCloudIdentifier(stringValue: id)
      guard let local = try? PHPhotoLibrary.shared().localIdentifierMappings(for: [key])[key]?.get(),
            let asset = self.asset(local) else { done(nil); return }
      self.cache[id] = local
      done(self.describe(asset))
    }
  }

  // Network access is reserved for an explicit full-screen request.
  func display(_ local: String, host: UIViewController?, done: @escaping (String?) -> Void) {
    guard let asset = asset(local) else { done(nil); return }
    if let host, asset.mediaType == .video {
      let options = PHVideoRequestOptions()
      options.isNetworkAccessAllowed = true
      PHImageManager.default().requestPlayerItem(forVideo: asset, options: options) { item, _ in
        DispatchQueue.main.async {
          guard let item else { done(nil); return }
          let player = AVPlayerViewController()
          player.player = AVPlayer(playerItem: item)
          player.modalPresentationStyle = .fullScreen
          host.present(player, animated: true) { player.player?.play() }
          done("ok")
        }
      }
      return
    }
    let options = PHImageRequestOptions()
    options.isNetworkAccessAllowed = host != nil
    options.deliveryMode = host == nil ? .fastFormat : .highQualityFormat
    let side = host == nil ? 240 : 2560
    PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: side, height: side),
      contentMode: .aspectFit, options: options) { image, _ in
      guard let image else { done(nil); return }
      guard let host else { done(image.jpegData(compressionQuality: 0.8)?.base64EncodedString()); return }
      DispatchQueue.main.async {
        let viewer = PhotoViewer()
        viewer.modalPresentationStyle = .fullScreen
        viewer.image.image = image
        host.present(viewer, animated: true)
        done("ok")
      }
    }
  }
}

private final class PhotoViewer: UIViewController {
  let image = UIImageView()
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    image.contentMode = .scaleAspectFit
    image.frame = view.bounds
    image.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(image)
    let close = UIButton(type: .close)
    close.addTarget(self, action: #selector(finish), for: .touchUpInside)
    close.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(close)
    NSLayoutConstraint.activate([
      close.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
      close.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16)
    ])
  }
  @objc private func finish() { dismiss(animated: true) }
}

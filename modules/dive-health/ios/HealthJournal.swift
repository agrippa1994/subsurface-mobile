// AI-generated (Claude)
import Foundation
import CryptoKit

/// One atomic file per dive. A failed read must never look like a first sync.
struct HealthJournal {
  var baseDirectory: URL? = nil
  private let files = FileManager.default
  private func directory(_ scope: String) throws -> URL {
    let root = try baseDirectory ?? files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let name = SHA256.hash(data: Data(scope.utf8)).map { String(format: "%02x", $0) }.joined()
    let url = root.appendingPathComponent("DiveHealth").appendingPathComponent(name)
    try files.createDirectory(at: url, withIntermediateDirectories: true)
    return url
  }

  func history(_ scope: String) throws -> String {
    let url = try directory("log:" + scope)
    var entries: [String] = []
    for file in try files.contentsOfDirectory(at: url, includingPropertiesForKeys: nil) where file.pathExtension == "json" {
      let key = try JSONEncoder().encode(file.deletingPathExtension().lastPathComponent)
      entries.append(String(decoding: key, as: UTF8.self) + ":" + (try String(contentsOf: file, encoding: .utf8)))
    }
    return "{" + entries.joined(separator: ",") + "}"
  }

  func checkpoint(_ scope: String, _ key: String, _ json: String) throws {
    guard key.hasPrefix("subsurface:"), !key.contains("/") else { throw CocoaError(.fileWriteInvalidFileName) }
    let file = try directory("log:" + scope).appendingPathComponent(key + ".json")
    if json.isEmpty {
      if files.fileExists(atPath: file.path) { try files.removeItem(at: file) }
    } else {
      try Data(json.utf8).write(to: file, options: .atomic)
    }
  }

  struct Pending: Codable {
    let identifier: String
    let previous: UUID?
    var verified: UUID?
  }

  func pending() throws -> Pending? {
    let url = try directory("transaction").appendingPathComponent("pending")
    do { return try JSONDecoder().decode(Pending.self, from: Data(contentsOf: url)) }
    catch CocoaError.fileReadNoSuchFile { return nil }
  }

  func record(_ pending: Pending?) throws {
    let url = try directory("transaction").appendingPathComponent("pending")
    if let pending {
      try JSONEncoder().encode(pending).write(to: url, options: .atomic)
    } else {
      try files.removeItem(at: url)
    }
  }
}

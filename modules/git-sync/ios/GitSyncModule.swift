// AI-generated (Claude)
import CryptoKit
import ExpoModulesCore

public class GitSyncModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GitSync")

    // Every git method goes through here; adding one is a C++ and a TypeScript change only
    // (cpp/git-sync-call.h). They go over the network or the disk, and Expo runs an
    // AsyncFunction off the JS thread.
    AsyncFunction("call") { (method: String, argsJson: String) -> String in
      GitSyncBridge.call(method, argsJson: argsJson)
    }

    AsyncFunction("generateKeyPair") { () -> [String: Any] in
      // Ed25519, what `ssh-keygen` defaults to and every git host accepts. The
      // OpenSSH key file is assembled in TypeScript (src/models/git/ssh-key.ts),
      // which keeps the format testable; only the randomness has to be native.
      let key = Curve25519.Signing.PrivateKey()
      return [
        "seed": key.rawRepresentation.base64EncodedString(),
        "publicKey": key.publicKey.rawRepresentation.base64EncodedString(),
        "checkInt": Int(UInt32.random(in: 0...UInt32.max)),
      ]
    }
  }
}

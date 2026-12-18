// AI-generated (Claude)
import ExpoModulesCore
import Foundation

// The Expo face of HealthDiveStore. Dives cross as JSON, like everything that
// crosses to modules/ssrf-core: the shape is declared once, in
// src/models/health-sync.ts, and decoded here.
public class DiveHealthModule: Module {
  private let dives = HealthDiveStore()

  public func definition() -> ModuleDefinition {
    Name("DiveHealth")

    Function("isAvailable") {
      HealthDiveStore.isAvailable
    }

    Function("canWrite") {
      self.dives.canWrite
    }

    Function("components") { self.dives.components }
    Function("history") { (scope: String) throws -> String in
      try self.dives.journal.history(scope)
    }
    Function("checkpoint") { (scope: String, key: String, json: String) throws in
      try self.dives.journal.checkpoint(scope, key, json)
    }
    AsyncFunction("recover") { () async throws in
      try await self.dives.recover()
    }

    AsyncFunction("requestAuthorization") { () async throws -> Bool in
      try await self.dives.requestAuthorization()
    }

    AsyncFunction("listDives") { () async throws -> String in
      let listing = try await self.dives.list()
      return String(decoding: try JSONEncoder().encode(listing), as: UTF8.self)
    }

    AsyncFunction("saveDive") { (json: String) async throws -> String in
      let dive = try JSONDecoder().decode(HealthDivePayload.self, from: Data(json.utf8))
      return try await self.dives.save(dive)
    }

    AsyncFunction("deleteDive") { (uuid: String) async throws in
      try await self.dives.delete(uuid: uuid)
    }
  }
}

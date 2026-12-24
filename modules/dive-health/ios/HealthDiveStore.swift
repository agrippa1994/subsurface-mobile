// AI-generated (Claude)
import CoreLocation
import Foundation
import HealthKit

// The HealthKit half of the Apple Health sync. What a dive becomes - which
// samples, which metadata, which device - is decided in TypeScript
// (src/models/health-sync.ts), where it is tested; this file only writes what it
// is handed, and reads back the diving workouts that are already there.
//
// Free of Expo on purpose, so it type-checks against the plain iOS SDK.

/// The parts of a workout beside the workout itself, one bit each: `HealthPart` in
/// src/types.ts.
enum HealthPart {
  static let depth = 1
  static let waterTemperature = 2
  static let heartRate = 4
  static let route = 8
}

struct HealthPointPayload: Decodable {
  let sec: Double
  let value: Double
}

struct HealthQuantityPayload: Decodable {
  let key: String
  let value: Double
  let unit: String
}

struct HealthDevicePayload: Decodable {
  let name: String
  let manufacturer: String?
  let model: String
  let firmware: String?
  let serial: String?
}

struct HealthEventPayload: Decodable {
  let sec: Double
  let name: String
}

struct HealthLocationPayload: Decodable {
  let latitude: Double
  let longitude: Double
}

enum HealthMetadataValue: Decodable {
  case string(String)
  case number(Double)

  init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()
    if let number = try? container.decode(Double.self) {
      self = .number(number)
    } else {
      self = .string(try container.decode(String.self))
    }
  }

  var value: Any {
    switch self {
    case .string(let text): return text
    case .number(let number): return NSNumber(value: number)
    }
  }
}

struct HealthDivePayload: Decodable {
  let key: String
  let components: Int
  let hash: String
  let previous: SyncedWorkoutRecord?
  let startMs: Double
  let endMs: Double
  let timezoneOffsetSec: Int?
  let salinity: String?
  let airTempC: Double?
  let location: HealthLocationPayload?
  let device: HealthDevicePayload?
  let depth: [HealthPointPayload]
  let waterTemperature: [HealthPointPayload]
  let heartRate: [HealthPointPayload]
  let events: [HealthEventPayload]
  let metadata: [String: HealthMetadataValue]
  let quantities: [HealthQuantityPayload]
}

struct SyncedWorkoutRecord: Codable {
  let uuid: String
  let key: String
  let components: Int
  let hash: String
  /// HKMetadataKeySyncVersion: when it was written. Settles duplicates the same way on every device.
  let version: Double
}

struct ForeignWorkoutRecord: Encodable {
  let startMs: Double
  let endMs: Double
  let source: String
}

struct HealthDiveListing: Encodable {
  let synced: [SyncedWorkoutRecord]
  let foreign: [ForeignWorkoutRecord]
}

enum HealthDiveError: LocalizedError {
  case unavailable
  case notAuthorized
  case noWorkout
  case conflict

  var errorDescription: String? {
    switch self {
    case .unavailable: return "Apple Health is not available on this device."
    case .notAuthorized: return "Subsurface may not write workouts to Apple Health."
    case .conflict: return "The Health workout changed during sync."
    case .noWorkout: return "Apple Health did not save the workout."
    }
  }
}

final class HealthDiveStore {
  /// The hash of what was written, compared on the next sync.
  static let hashKey = "SubsurfaceSyncHash"

  let journal = HealthJournal()
  private static let logicalKey = "SubsurfaceDiveKey"
  private static let componentKey = "SubsurfaceComponents"

  var components: Int {
    (mayShare(depthType) ? HealthPart.depth : 0)
      | (mayShare(temperatureType) ? HealthPart.waterTemperature : 0)
      | (mayShare(heartRateType) ? HealthPart.heartRate : 0)
      | (mayShare(routeType) ? HealthPart.route : 0)
  }

  private let store = HKHealthStore()

  private let workoutType = HKObjectType.workoutType()
  private let depthType = HKQuantityType(.underwaterDepth)
  private let temperatureType = HKQuantityType(.waterTemperature)
  private let heartRateType = HKQuantityType(.heartRate)
  private let routeType = HKSeriesType.workoutRoute()

  static var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

  private var shareTypes: Set<HKSampleType> {
    [workoutType, depthType, temperatureType, heartRateType, routeType]
  }

  /// Workouts are read to find the dives other apps (the Apple Watch's Depth app)
  /// already recorded. Without read access HealthKit still returns this app's own.
  private var readTypes: Set<HKObjectType> {
    [workoutType, depthType, temperatureType]
  }

  /// Whether the app may write workouts, the one permission a sync cannot do without.
  var canWrite: Bool {
    Self.isAvailable && store.authorizationStatus(for: workoutType) == .sharingAuthorized
  }

  private func mayShare(_ type: HKObjectType) -> Bool {
    store.authorizationStatus(for: type) == .sharingAuthorized
  }

  /// Shows the system sheet the first time; afterwards it returns at once, and the
  /// diver changes their mind in the Health app.
  func requestAuthorization() async throws -> Bool {
    guard Self.isAvailable else { throw HealthDiveError.unavailable }
    try await store.requestAuthorization(toShare: shareTypes, read: readTypes)
    return canWrite
  }

  /// Every underwater diving workout in Health: the ones this app wrote, by their
  /// sync key and hash, and the time spans of the ones other apps wrote.
  func list() async throws -> HealthDiveListing {
    guard Self.isAvailable else { throw HealthDiveError.unavailable }
    let descriptor = HKSampleQueryDescriptor(
      predicates: [.workout(HKQuery.predicateForWorkouts(with: .underwaterDiving))],
      sortDescriptors: [SortDescriptor(\.startDate)]
    )
    let workouts = try await descriptor.result(for: store)
    let ownBundle = HKSource.default().bundleIdentifier
    var synced: [SyncedWorkoutRecord] = []
    var foreign: [ForeignWorkoutRecord] = []
    for workout in workouts {
      let source = workout.sourceRevision.source
      if source.bundleIdentifier == ownBundle {
        guard let key = (workout.metadata?[Self.logicalKey] ?? workout.metadata?[HKMetadataKeySyncIdentifier]) as? String,
              key.hasPrefix("subsurface:") else { continue }
        let components = (workout.metadata?[Self.componentKey] as? NSNumber)?.intValue ?? 0
        let hash = workout.metadata?[Self.hashKey] as? String ?? ""
        let version = (workout.metadata?[HKMetadataKeySyncVersion] as? NSNumber)?.doubleValue ?? 0
        synced.append(SyncedWorkoutRecord(uuid: workout.uuid.uuidString, key: key, components: components, hash: hash, version: version))
      } else {
        foreign.append(
          ForeignWorkoutRecord(
            startMs: workout.startDate.timeIntervalSince1970 * 1000,
            endMs: workout.endDate.timeIntervalSince1970 * 1000,
            source: source.name
          ))
      }
    }
    return HealthDiveListing(synced: synced, foreign: foreign)
  }

  /// Removes a workout this app wrote, and the samples and route written with it.
  /// A workout that is already gone is not an error.
  func delete(uuid: String) async throws {
    guard let id = UUID(uuidString: uuid) else { return }
    let descriptor = HKSampleQueryDescriptor(
      predicates: [.workout(HKQuery.predicateForObject(with: id))],
      sortDescriptors: []
    )
    guard let workout = try await descriptor.result(for: store).first else { return }
    guard workout.sourceRevision.source.bundleIdentifier == HKSource.default().bundleIdentifier else {
      throw HealthDiveError.notAuthorized
    }
    let mask = (workout.metadata?[Self.componentKey] as? NSNumber)?.intValue ?? 0
    guard mask & ~components == 0 else { throw HealthDiveError.notAuthorized }
    let associated = HKQuery.predicateForObjects(from: workout)
    for type in [depthType, temperatureType, heartRateType, routeType] as [HKSampleType] where mayShare(type) {
      try await deleteObjects(of: type, predicate: associated)
    }
    try await store.delete(workout)
  }

  private func deleteObjects(of type: HKSampleType, predicate: NSPredicate) async throws {
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      store.deleteObjects(of: type, predicate: predicate) { _, _, error in
        if let error {
          continuation.resume(throwing: error)
        } else {
          continuation.resume()
        }
      }
    }
  }

  /// Before verification roll back only the staged copy. After verification
  /// finish retiring the previous UUID. Both operations tolerate a restart.
  func recover() async throws {
    guard let pending = try journal.pending() else { return }
    let descriptor = HKSampleQueryDescriptor(
      predicates: [.workout(HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier,
        allowedValues: [pending.identifier]))], sortDescriptors: [])
    let staged = try await descriptor.result(for: store).first
    if let verified = pending.verified {
      guard staged?.uuid == verified else { throw HealthDiveError.noWorkout }
      if let old = pending.previous { try await delete(uuid: old.uuidString) }
    } else if let staged {
      try await delete(uuid: staged.uuid.uuidString)
    }
    try journal.record(nil)
  }

  func save(_ dive: HealthDivePayload) async throws -> String {
    guard canWrite, dive.components & ~components == 0 else { throw HealthDiveError.notAuthorized }
    try await recover()
    // Query only this identity, including legacy workouts, immediately before saving.
    let keys = Array(Set([dive.key, dive.previous?.key ?? dive.key]))
    let match = NSCompoundPredicate(orPredicateWithSubpredicates:
      [Self.logicalKey, HKMetadataKeySyncIdentifier].map {
        HKQuery.predicateForObjects(withMetadataKey: $0, allowedValues: keys)
      })
    let request = HKSampleQueryDescriptor(predicates: [.workout(match)], sortDescriptors: [])
    let existing = try await request.result(for: store).filter {
      $0.sourceRevision.source.bundleIdentifier == HKSource.default().bundleIdentifier
    }
    guard existing.map(\.uuid.uuidString) == [dive.previous?.uuid].compactMap({ $0 }) else {
      throw HealthDiveError.conflict
    }
    let identifier = dive.key + ":stage:" + UUID().uuidString
    var pending = HealthJournal.Pending(identifier: identifier, previous: dive.previous.flatMap { UUID(uuidString: $0.uuid) })
    let version = max(Int(Date().timeIntervalSince1970 * 1000), Int(dive.previous?.version ?? 0) + 1)
    try journal.record(pending)
    let workout = try await build(dive, identifier, NSNumber(value: version))
    let check = HKSampleQueryDescriptor(predicates: [.workout(HKQuery.predicateForObject(with: workout.uuid))], sortDescriptors: [])
    guard let saved = try await check.result(for: store).first,
          saved.metadata?[Self.hashKey] as? String == dive.hash else { throw HealthDiveError.noWorkout }
    pending.verified = workout.uuid
    try journal.record(pending)
    try await recover()
    let result = SyncedWorkoutRecord(uuid: workout.uuid.uuidString, key: dive.key, components: dive.components,
                                     hash: dive.hash, version: Double(version))
    return String(decoding: try JSONEncoder().encode(result), as: UTF8.self)
  }

  private func build(_ dive: HealthDivePayload, _ identifier: String, _ syncVersion: NSNumber) async throws -> HKWorkout {
    let start = Date(timeIntervalSince1970: dive.startMs / 1000)
    let end = Date(timeIntervalSince1970: max(dive.endMs, dive.startMs + 1000) / 1000)
    let device = dive.device.map {
      HKDevice(
        name: $0.name,
        manufacturer: $0.manufacturer,
        model: $0.model,
        hardwareVersion: nil,
        firmwareVersion: $0.firmware,
        softwareVersion: nil,
        localIdentifier: $0.serial,
        udiDeviceIdentifier: nil
      )
    }

    let configuration = HKWorkoutConfiguration()
    configuration.activityType = .underwaterDiving
    configuration.locationType = .outdoor
    let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: device)
    try await builder.beginCollection(at: start)

    func at(_ sec: Double) -> Date {
      min(max(start.addingTimeInterval(sec), start), end)
    }

    // Salinity is what Apple's own depth samples carry it on.
    var waterMetadata: [String: Any] = [:]
    switch dive.salinity {
    case "salt": waterMetadata[HKMetadataKeyWaterSalinity] = NSNumber(value: HKWaterSalinity.saltWater.rawValue)
    case "fresh": waterMetadata[HKMetadataKeyWaterSalinity] = NSNumber(value: HKWaterSalinity.freshWater.rawValue)
    default: break
    }

    var samples: [HKSample] = []
    func series(_ points: [HealthPointPayload], _ name: String, _ part: Int, _ type: HKQuantityType, _ unit: HKUnit, _ base: [String: Any]) {
      guard dive.components & part != 0 else { return }
      for (index, point) in points.enumerated() {
        let time = at(point.sec)
        var metadata = base
        metadata[HKMetadataKeySyncIdentifier] = "\(identifier):\(name):\(index)"
        metadata[HKMetadataKeySyncVersion] = syncVersion
        samples.append(
          HKQuantitySample(
            type: type,
            quantity: HKQuantity(unit: unit, doubleValue: point.value),
            start: time,
            end: time,
            device: device,
            metadata: metadata
          ))
      }
    }
    series(dive.depth, "depth", HealthPart.depth, depthType, .meter(), waterMetadata)
    series(dive.waterTemperature, "temperature", HealthPart.waterTemperature, temperatureType, .degreeCelsius(), waterMetadata)
    series(dive.heartRate, "heartRate", HealthPart.heartRate, heartRateType, HKUnit.count().unitDivided(by: .minute()), [:])
    if !samples.isEmpty {
      try await builder.addSamples(samples)
    }

    if !dive.events.isEmpty {
      let events = dive.events.map { event in
        HKWorkoutEvent(
          type: .marker,
          dateInterval: DateInterval(start: at(event.sec), duration: 0),
          metadata: ["SubsurfaceEvent": event.name]
        )
      }
      try await builder.addWorkoutEvents(events)
    }

    var metadata: [String: Any] = [
      HKMetadataKeySyncIdentifier: identifier,
      Self.logicalKey: dive.key,
      Self.componentKey: NSNumber(value: dive.components),
      HKMetadataKeySyncVersion: syncVersion,
      Self.hashKey: dive.hash,
      HKMetadataKeyIndoorWorkout: NSNumber(value: false),
    ]
    if let airTempC = dive.airTempC {
      metadata[HKMetadataKeyWeatherTemperature] = HKQuantity(unit: .degreeCelsius(), doubleValue: airTempC)
    }
    if let offset = dive.timezoneOffsetSec, let zone = TimeZone(secondsFromGMT: offset) {
      metadata[HKMetadataKeyTimeZone] = zone.identifier
    }
    for (key, value) in dive.metadata {
      metadata[key] = value.value
    }
    for quantity in dive.quantities {
      metadata[quantity.key] = HKQuantity(unit: HKUnit(from: quantity.unit), doubleValue: quantity.value)
    }
    try await builder.addMetadata(metadata)

    try await builder.endCollection(at: end)
    guard let workout = try await builder.finishWorkout() else { throw HealthDiveError.noWorkout }

    // The dive site as the workout's route: Fitness and Health then show the dive
    // on a map. A dive site is one place, so the route is that place at the
    // start and at the end.
    if let location = dive.location, dive.components & HealthPart.route != 0 {
      let coordinate = CLLocationCoordinate2D(latitude: location.latitude, longitude: location.longitude)
      guard CLLocationCoordinate2DIsValid(coordinate) else { throw HealthDiveError.noWorkout }
      let route = HKWorkoutRouteBuilder(healthStore: store, device: device)
      let points = [start, end].map {
        CLLocation(
          coordinate: coordinate,
          altitude: 0,
          horizontalAccuracy: 10,
          verticalAccuracy: -1,
          timestamp: $0
        )
      }
      do {
        try await route.insertRouteData(points)
        _ = try await route.finishRoute(with: workout, metadata: nil)
      } catch {
        route.discard()
        throw error
      }
    }
    return workout
  }
}

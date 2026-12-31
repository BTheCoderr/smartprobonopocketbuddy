import Foundation

/// The message format between Watch and iPhone.
/// Reader: src/features/watch/contract.ts. Both are tested against watch-tests/contract.json.
enum WatchContract {
  static let version = 1
  static let payloadKey = "pocketbuddy.capture"
  static let ackKey = "pocketbuddy.ack"

  struct Payload: Codable, Equatable {
    var v: Int
    var id: String
    var kind: String
    var capturedAt: String
    var timeZone: String
    var note: String
    var place: PlacePayload?
    var voice: VoicePayload?
  }
  struct PlacePayload: Codable, Equatable {
    var latitude: Double
    var longitude: Double
    var accuracy: Double
    var recordedAt: String
  }
  struct VoicePayload: Codable, Equatable {
    var seconds: Double
    var bytes: Int
  }

  static func timestamp(_ date: Date) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.string(from: date)
  }

  static func encode(_ capture: Capture) throws -> String {
    let payload = Payload(
      v: version,
      id: capture.id.uuidString.lowercased(),
      kind: capture.kind.rawValue,
      capturedAt: timestamp(capture.capturedAt),
      timeZone: capture.timeZone,
      note: capture.note,
      place: capture.place.map {
        PlacePayload(latitude: $0.latitude, longitude: $0.longitude, accuracy: $0.accuracy,
                     recordedAt: timestamp($0.recordedAt))
      },
      voice: capture.voice.map { VoicePayload(seconds: $0.duration, bytes: $0.bytes) }
    )
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    return String(decoding: try encoder.encode(payload), as: UTF8.self)
  }

  static func acknowledgedIDs(in message: [String: Any]) -> Set<UUID> {
    Set((message[ackKey] as? [String] ?? []).compactMap(UUID.init(uuidString:)))
  }
}

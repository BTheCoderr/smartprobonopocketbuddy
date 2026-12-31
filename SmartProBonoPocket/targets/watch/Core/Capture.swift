import Foundation

/// Raw values match INCIDENT_TYPES in src/features/incidents/model.ts.
enum CaptureKind: String, Codable, CaseIterable, Identifiable {
  case other
  case trafficStop = "traffic_stop"
  case accident
  case familyExchange = "family_exchange"
  case workplace

  var id: String { rawValue }

  var title: String {
    switch self {
    case .other: return "Moment"
    case .trafficStop: return "Traffic Stop"
    case .accident: return "Accident"
    case .familyExchange: return "Family Exchange"
    case .workplace: return "Workplace"
    }
  }

  var symbol: String {
    switch self {
    case .other: return "bookmark.fill"
    case .trafficStop: return "car.fill"
    case .accident: return "exclamationmark.triangle.fill"
    case .familyExchange: return "figure.2.and.child.holdinghands"
    case .workplace: return "briefcase.fill"
    }
  }
}

struct Place: Codable, Equatable {
  var latitude: Double
  var longitude: Double
  var accuracy: Double
  var recordedAt: Date
}

struct VoiceNote: Codable, Equatable {
  var fileName: String
  var duration: TimeInterval
  var bytes: Int
}

/// How far a capture has verifiably travelled. Never report more than is known.
enum Delivery: Codable, Equatable {
  /// Still being completed on the Watch.
  case open
  /// Final and stored on the Watch, not yet handed to the system for transfer.
  case saved
  /// Handed to WatchConnectivity. It may arrive much later.
  case queued(at: Date)
  /// The iPhone confirmed it wrote the capture to its own storage.
  case onPhone(at: Date)
}

struct Capture: Codable, Equatable, Identifiable {
  static let noteLimit = 2000

  let id: UUID
  var kind: CaptureKind
  let capturedAt: Date
  let timeZone: String
  var note: String
  var place: Place?
  var voice: VoiceNote?
  var delivery: Delivery

  init(id: UUID = UUID(), kind: CaptureKind = .other, capturedAt: Date = Date(),
       timeZone: String = TimeZone.current.identifier, note: String = "",
       place: Place? = nil, voice: VoiceNote? = nil, delivery: Delivery = .open) {
    self.id = id
    self.kind = kind
    self.capturedAt = capturedAt
    self.timeZone = timeZone
    self.note = note
    self.place = place
    self.voice = voice
    self.delivery = delivery
  }

  var isOpen: Bool { delivery == .open }
  var isOnPhone: Bool { if case .onPhone = delivery { return true } else { return false } }
}

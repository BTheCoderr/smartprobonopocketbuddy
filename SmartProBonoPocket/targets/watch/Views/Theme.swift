import SwiftUI

enum Theme {
  static let teal = Color(red: 0.345, green: 0.804, blue: 0.733)
  static let recording = Color(red: 1.0, green: 0.27, blue: 0.23)
  static let due = Color(red: 1.0, green: 0.70, blue: 0.25)
  static let surface = Color(red: 0.11, green: 0.133, blue: 0.149)
  static let ink = Color(red: 0.02, green: 0.125, blue: 0.11)
}

/// One sentence per state, and never more than is known.
extension Delivery {
  var label: String {
    switch self {
    case .open, .saved: return "Saved on Watch"
    case .queued: return "Waiting for iPhone"
    case .onPhone: return "On iPhone"
    }
  }
  var symbol: String {
    switch self {
    case .open, .saved: return "applewatch"
    case .queued: return "arrow.up.circle"
    case .onPhone: return "checkmark.circle.fill"
    }
  }
}

func clockText(_ seconds: TimeInterval) -> String {
  Duration.seconds(Int(seconds)).formatted(.time(pattern: seconds >= 3600 ? .hourMinuteSecond : .minuteSecond))
}

func spokenDuration(_ seconds: TimeInterval) -> String {
  Duration.seconds(Int(seconds)).formatted(.units(allowed: [.hours, .minutes, .seconds], width: .wide))
}

import SwiftUI

/// Hollow on the Watch, teal outline while waiting, solid once the iPhone confirms.
struct DeliveryDot: View {
  let delivery: Delivery
  var body: some View {
    Group {
      switch delivery {
      case .open, .saved: Circle().strokeBorder(.secondary, lineWidth: 1.5)
      case .queued: Circle().strokeBorder(Theme.teal, lineWidth: 1.5)
      case .onPhone: Circle().fill(Theme.teal)
      }
    }
    .frame(width: 9, height: 9)
    .accessibilityHidden(true)
  }
}

struct HistoryView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    if model.captures.isEmpty && model.unreadable == 0 {
      DialScreen {
        Dial(count: 96, tick: 6, width: 1.5, progress: 0)
      } center: {
        VStack(spacing: 3) {
          Text("No records").font(.headline).multilineTextAlignment(.center)
          Text("Moments you mark appear here")
            .font(.caption2)
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
        }
        .minimumScaleFactor(0.6)
      }
    } else {
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 0) {
          ForEach(model.captures) { capture in
            NavigationLink(value: AppModel.Route.capture(capture.id)) { row(capture) }
              .buttonStyle(PressScale())
            Divider()
          }
          if model.unreadable > 0 {
            Text("\(model.unreadable) record\(model.unreadable == 1 ? "" : "s") couldn’t be read. Nothing was deleted.")
              .font(.footnote)
              .foregroundStyle(.secondary)
              .padding(.vertical, 8)
          }
        }
        .padding(.horizontal, 6)
      }
      .navigationTitle("Records")
    }
  }

  private func row(_ capture: Capture) -> some View {
    HStack(spacing: 8) {
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 6) {
          Text(when(capture.capturedAt)).font(.system(.title3, weight: .medium)).monospacedDigit()
          if capture.voice != nil { Image(systemName: "waveform").font(.footnote).foregroundStyle(.secondary) }
        }
        Text("\(capture.kind.title) · \(short(capture.delivery))").font(.footnote).foregroundStyle(.secondary)
      }
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      Spacer(minLength: 0)
      DeliveryDot(delivery: capture.delivery)
    }
    .padding(.vertical, 9)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
  }

  private func short(_ delivery: Delivery) -> String {
    switch delivery {
    case .open, .saved: return "On Watch"
    case .queued: return "Waiting"
    case .onPhone: return "On iPhone"
    }
  }

  private func when(_ date: Date) -> String {
    Calendar.current.isDateInToday(date)
      ? date.formatted(date: .omitted, time: .shortened)
      : date.formatted(.dateTime.month().day().hour().minute())
  }
}

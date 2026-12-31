import SwiftUI

struct CheckInView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    if let checkIn = model.checkIn { RunningCheckIn(checkIn: checkIn) } else { CheckInSetup() }
  }
}

/// Sits between the two corner buttons on both check-in screens. It must always be true.
private struct ReminderNote: View {
  @Environment(AppModel.self) private var model
  var body: some View {
    GeometryReader { space in
      Text(model.remindersAllowed ? "Reminds\nonly you" : "Notifications\noff")
        .font(.system(size: 12))
        .foregroundStyle(model.remindersAllowed ? Color.secondary : Theme.due)
        .multilineTextAlignment(.center)
        .lineLimit(2)
        .minimumScaleFactor(0.7)
        .frame(width: space.size.width - 112)
        .position(x: space.size.width / 2, y: space.size.height - 25)
        .accessibilityLabel(model.remindersAllowed
          ? "Reminds only you. No one else is contacted."
          : "Notifications are off, so your Watch can’t remind you.")
    }
    .ignoresSafeArea()
    .allowsHitTesting(false)
  }
}

private struct CheckInSetup: View {
  @Environment(AppModel.self) private var model
  /// Position in `CheckIn.choices`, turned with the Digital Crown or the buttons.
  @State private var position = 2.0

  private var last: Int { CheckIn.choices.count - 1 }
  private var index: Int { min(max(Int(position.rounded()), 0), last) }
  private var minutes: Int { CheckIn.choices[index] }

  var body: some View {
    DialScreen(scale: 0.72, middle: 0.49) {
      Dial(progress: Double(min(minutes, 60)) / 60)
    } center: {
      DialButton(title: "\(minutes) min", detail: "Start") {
        Task { await model.startCheckIn(minutes: minutes) }
      }
      .accessibilityLabel("Start \(minutes) minute check-in")
    }
    .overlay { ReminderNote() }
    .focusable()
    .digitalCrownRotation($position, from: 0, through: Double(last), by: 1, sensitivity: .low,
                          isContinuous: false, isHapticFeedbackEnabled: true)
    .toolbar {
      ToolbarItemGroup(placement: .bottomBar) {
        Button { position = Double(index - 1) } label: { Image(systemName: "minus").foregroundStyle(.white) }
          .disabled(index == 0)
          .accessibilityLabel("Less time")
        Spacer()
        Button { position = Double(index + 1) } label: { Image(systemName: "plus").foregroundStyle(.white) }
          .disabled(index == last)
          .accessibilityLabel("More time")
      }
    }
  }
}

private struct RunningCheckIn: View {
  @Environment(AppModel.self) private var model
  let checkIn: CheckIn

  var body: some View {
    TimelineView(.periodic(from: checkIn.startedAt, by: 1)) { context in
      let due = checkIn.isDue(at: context.date)
      let total = checkIn.endsAt.timeIntervalSince(checkIn.startedAt)
      let left = max(0, checkIn.endsAt.timeIntervalSince(context.date))
      DialScreen(scale: 0.72, middle: 0.49) {
        Dial(color: due ? Theme.due : Theme.teal, progress: due ? 1 : left / total)
      } center: {
        VStack(spacing: 1) {
          if due {
            Text("Time’s up").font(.system(.title3, weight: .semibold)).lineLimit(1).padding(.horizontal, 6)
            Text("No one was\ncontacted")
              .font(.caption2)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
              .lineLimit(2)
              .padding(.horizontal, 10)
          } else {
            Text(timerInterval: checkIn.startedAt...checkIn.endsAt, countsDown: true)
              .font(.system(size: 36, weight: .medium))
              .monospacedDigit()
              .tracking(-1)
              .lineLimit(1)
              .multilineTextAlignment(.center)
            Text("until \(checkIn.endsAt.formatted(date: .omitted, time: .shortened))")
              .font(.caption2)
              .foregroundStyle(.secondary)
              .lineLimit(1)
              .padding(.horizontal, 8)
          }
        }
        .minimumScaleFactor(0.5)
        .accessibilityElement(children: .combine)
      }
      .overlay { if !due { ReminderNote() } }
    }
    .toolbar {
      ToolbarItemGroup(placement: .bottomBar) {
        Button { model.extendCheckIn() } label: {
          Image(systemName: "goforward.\(CheckIn.extensionMinutes)").foregroundStyle(.white)
        }
        .accessibilityLabel("Add \(CheckIn.extensionMinutes) minutes")
        Spacer()
        Button { model.endCheckIn() } label: {
          Image(systemName: "checkmark").foregroundStyle(Theme.ink)
        }
        .tint(Theme.teal)
        .accessibilityLabel("I’m OK, end check-in")
      }
    }
  }
}

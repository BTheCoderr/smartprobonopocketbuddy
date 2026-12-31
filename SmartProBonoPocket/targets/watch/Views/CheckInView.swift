import SwiftUI

struct CheckInView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    Group {
      if let checkIn = model.checkIn { RunningCheckIn(checkIn: checkIn) } else { CheckInSetup() }
    }
    .navigationTitle("Check-In")
  }
}

private struct CheckInSetup: View {
  @Environment(AppModel.self) private var model
  @State private var minutes = 30

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Picker("Remind me in", selection: $minutes) {
          ForEach(CheckIn.choices, id: \.self) { Text(spokenDuration(TimeInterval($0 * 60))).tag($0) }
        }
        .pickerStyle(.wheel)
        .frame(height: 78)
        Button { Task { await model.startCheckIn(minutes: minutes) } } label: {
          Text("Start").frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
          .tint(Theme.teal)
        .foregroundStyle(.black)
        Text("Reminds only you. No one else is contacted.")
          .font(.footnote)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
    }
  }
}

private struct RunningCheckIn: View {
  @Environment(AppModel.self) private var model
  let checkIn: CheckIn

  var body: some View {
    TimelineView(.everyMinute) { _ in
      TimelineView(.explicit([checkIn.endsAt])) { _ in content(due: checkIn.isDue(at: .now)) }
    }
  }

  private func content(due: Bool) -> some View {
    ScrollView {
      VStack(spacing: 8) {
        VStack(spacing: 0) {
          if due {
            Text("Time’s up")
              .font(.system(.title, design: .rounded, weight: .semibold))
              .foregroundStyle(Theme.due)
          } else {
            Text(timerInterval: checkIn.startedAt...checkIn.endsAt, countsDown: true)
              .font(.system(size: 44, weight: .medium, design: .rounded))
              .monospacedDigit()
              .minimumScaleFactor(0.5)
              .lineLimit(1)
              .multilineTextAlignment(.center)
          }
          Text(due ? "No one was contacted." : "Until \(checkIn.endsAt.formatted(date: .omitted, time: .shortened))")
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        Button { model.endCheckIn() } label: { Text("I’m OK").frame(maxWidth: .infinity) }
          .buttonStyle(.borderedProminent)
          .tint(Theme.teal)
          .foregroundStyle(.black)
        Button { model.extendCheckIn() } label: {
          Text("Add \(CheckIn.extensionMinutes) Minutes").frame(maxWidth: .infinity)
        }
        Text(model.remindersAllowed
             ? "Reminds only you. No one else is contacted."
             : "Notifications are off, so your Watch can’t remind you. Keep this screen open or allow them in Settings.")
          .font(.footnote)
          .foregroundStyle(model.remindersAllowed ? Color.secondary : Theme.due)
          .multilineTextAlignment(.center)
      }
    }
  }
}

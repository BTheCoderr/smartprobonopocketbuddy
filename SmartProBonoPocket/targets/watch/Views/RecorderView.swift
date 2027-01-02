import SwiftUI

struct RecorderView: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  @AppStorage("recordingNoticeAccepted") private var accepted = false

  var body: some View {
    if model.recorder.isRecording {
      ActiveRecording(recorder: model.recorder)
    } else if accepted {
      ready
    } else {
      notice
    }
  }

  private var notice: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 10) {
        Text("Before you record").font(.headline)
        Text("Some places require everyone’s consent. You are responsible for following the law where you are.")
        Text("Recording starts only when you tap, and this screen shows it the whole time.")
          .foregroundStyle(.secondary)
        Button("I Understand") { accepted = true }
          .buttonStyle(.borderedProminent)
          .tint(Theme.teal)
          .foregroundStyle(Theme.ink)
          .padding(.top, 4)
      }
      .font(.footnote)
      .padding(.horizontal, 4)
    }
  }

  private var ready: some View {
    DialScreen(scale: 0.76) {
      Dial(count: 72, tick: 6, width: 1.5, progress: 0)
    } center: {
      DialButton(title: "Record", tint: Theme.recording) { Task { await model.startRecording() } }
        .accessibilityLabel("Start recording")
    }
  }
}

private struct ActiveRecording: View {
  @Environment(\.isLuminanceReduced) private var dimmed
  let recorder: VoiceRecorder

  var body: some View {
    ZStack(alignment: .topLeading) {
      DialScreen(scale: 0.86) {
        // Each tick is a real level from the microphone, written clockwise.
        Dial(count: recorder.levels.count, color: Theme.recording, width: 2.2,
             levels: dimmed ? recorder.levels.map { _ in 0 } : recorder.levels)
      } center: {
        Button { recorder.stop() } label: {
          VStack(spacing: 6) {
            if let start = recorder.startedAt {
              Text(start, style: .timer)
                .font(.system(size: 40, weight: .medium))
                .monospacedDigit()
                .tracking(-1)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
                .multilineTextAlignment(.center)
            }
            RoundedRectangle(cornerRadius: 8, style: .continuous)
              .fill(Theme.recording)
              .frame(width: 30, height: 30)
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .contentShape(Circle())
        }
        .buttonStyle(PressScale())
        .accessibilityLabel("Stop and save recording")
      }
      Label("Recording", systemImage: "circle.fill")
        .labelStyle(RecordingLabel())
        .padding(.leading, 20)
        .padding(.top, 20)
        .ignoresSafeArea()
    }
    .toolbar(.hidden, for: .navigationBar)
    .interactiveDismissDisabled()
  }
}

private struct RecordingLabel: LabelStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 5) {
      configuration.icon.font(.system(size: 8))
      configuration.title.font(.system(size: 14, weight: .semibold))
    }
    .foregroundStyle(Theme.recording)
  }
}

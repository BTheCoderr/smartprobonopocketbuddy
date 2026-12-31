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
          .foregroundStyle(.black)
          .padding(.top, 4)
      }
      .font(.footnote)
      .padding(.horizontal, 4)
    }
  }

  private var ready: some View {
    VStack(spacing: 8) {
      Button { Task { await model.startRecording() } } label: {
        ZStack {
          Circle().strokeBorder(.white.opacity(0.9), lineWidth: 4)
          Circle().fill(Theme.recording).padding(9)
        }
        .aspectRatio(1, contentMode: .fit)
        .contentShape(Circle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Start recording")
      Text("Tap to record").font(.footnote).foregroundStyle(.secondary)
    }
    .padding(.bottom, 4)
  }
}

private struct ActiveRecording: View {
  @Environment(\.isLuminanceReduced) private var dimmed
  let recorder: VoiceRecorder

  var body: some View {
    VStack(spacing: 6) {
      Label("Recording", systemImage: "record.circle.fill")
        .font(.headline)
        .foregroundStyle(Theme.recording)
      if let start = recorder.startedAt {
        Text(start, style: .timer)
          .font(.system(size: 44, weight: .medium, design: .rounded))
          .monospacedDigit()
          .minimumScaleFactor(0.5)
          .lineLimit(1)
          .frame(maxWidth: .infinity)
          .multilineTextAlignment(.center)
      }
      LevelMeter(level: dimmed ? 0 : recorder.level)
        .frame(height: 18)
        .accessibilityHidden(true)
      Spacer(minLength: 0)
      Button { recorder.stop() } label: {
        Label("Stop", systemImage: "stop.fill").frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .tint(Theme.recording)
      .accessibilityLabel("Stop and save recording")
    }
    .toolbar(.hidden, for: .navigationBar)
    .interactiveDismissDisabled()
  }
}

private struct LevelMeter: View {
  let level: Double
  private let shape: [Double] = [0.35, 0.6, 0.85, 1, 0.75, 0.95, 0.7, 0.5, 0.3]

  var body: some View {
    HStack(spacing: 4) {
      ForEach(shape.indices, id: \.self) { index in
        Capsule()
          .fill(Theme.recording.opacity(0.85))
          .frame(width: 4, height: max(4, 18 * level * shape[index]))
      }
    }
    .animation(.linear(duration: 0.12), value: level)
  }
}

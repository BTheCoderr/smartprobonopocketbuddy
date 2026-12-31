import SwiftUI

struct RootView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    @Bindable var model = model
    NavigationStack(path: $model.path) {
      HomeView()
        .navigationDestination(for: AppModel.Route.self) { route in
          switch route {
          case .capture(let id): CaptureView(id: id)
          case .history: HistoryView()
          case .checkIn: CheckInView()
          }
        }
    }
    .fullScreenCover(isPresented: $model.showsRecorder) {
      RecorderView()
        .presentationBackground(.black)
        #if DEBUG
        .modifier(DemoTextSize())
        #endif
    }
    .alert(model.alert ?? "", isPresented: Binding(
      get: { model.alert != nil }, set: { if !$0 { model.alert = nil } })) {
      Button("OK", role: .cancel) {}
    }
  }
}

struct HomeView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    MarkButton { model.markMoment() }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          Button { model.path = [.history] } label: { Image(systemName: "list.bullet").foregroundStyle(.white) }
            .accessibilityLabel("Records")
        }
        ToolbarItemGroup(placement: .bottomBar) {
          Button { model.showsRecorder = true } label: { Image(systemName: "mic.fill").foregroundStyle(.white) }
            .accessibilityLabel("Record audio")
          Spacer()
          Button { model.path = [.checkIn] } label: {
            Image(systemName: "timer").foregroundStyle(model.checkIn == nil ? Color.white : Theme.teal)
          }
          .accessibilityLabel(model.checkIn == nil ? "Check-in timer" : "Check-in timer, running")
        }
      }
  }
}

/// The one thing the app is for: a single large target, usable without looking closely.
private struct MarkButton: View {
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      ZStack {
        Circle().fill(Theme.teal)
        VStack(spacing: 2) {
          Image(systemName: "bookmark.fill").font(.title2)
          Text("Mark").font(.headline)
        }
        .foregroundStyle(.black)
      }
      .aspectRatio(1, contentMode: .fit)
      .contentShape(Circle())
    }
    .buttonStyle(PressScale())
    .accessibilityLabel("Mark a moment")
    .accessibilityHint("Saves the current time")
  }
}

private struct PressScale: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed && !reduceMotion ? 0.94 : 1)
      .opacity(configuration.isPressed ? 0.8 : 1)
      .animation(reduceMotion ? nil : .spring(duration: 0.25), value: configuration.isPressed)
  }
}

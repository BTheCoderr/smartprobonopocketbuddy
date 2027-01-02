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
          case .kind(let id): KindView(id: id)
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
    let today = model.today
    DialScreen {
      // One day, midnight at the top. Each record sits at the time it was made.
      TimelineView(.everyMinute) { context in
        Dial(count: 96, color: .white.opacity(0.5), tick: 6, width: 1.5,
             progress: dayFraction(context.date), marks: today.map { dayFraction($0.capturedAt) })
      }
    } center: {
      DialButton(title: "Mark", detail: today.isEmpty ? nil : "\(today.count) today") { model.markMoment() }
        .accessibilityLabel("Mark a moment")
        .accessibilityValue(today.isEmpty ? "None today" : "\(today.count) today")
        .accessibilityHint("Saves the current time")
    }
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

private func dayFraction(_ date: Date) -> Double {
  let parts = Calendar.current.dateComponents([.hour, .minute], from: date)
  return (Double(parts.hour ?? 0) * 60 + Double(parts.minute ?? 0)) / 1440
}

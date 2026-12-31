import SwiftUI

struct HistoryView: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    List {
      ForEach(model.captures) { capture in
        NavigationLink(value: AppModel.Route.capture(capture.id)) { row(capture) }
      }
      if model.unreadable > 0 {
        Text("\(model.unreadable) record\(model.unreadable == 1 ? "" : "s") couldn’t be read. Nothing was deleted.")
          .font(.footnote)
          .foregroundStyle(.secondary)
          .listRowBackground(Color.clear)
      }
    }
    .overlay {
      if model.captures.isEmpty && model.unreadable == 0 {
        ContentUnavailableView("No Records", systemImage: "bookmark", description: Text("Moments you mark appear here."))
      }
    }
    .navigationTitle("Records")
  }

  private func row(_ capture: Capture) -> some View {
    HStack(spacing: 8) {
      Image(systemName: capture.voice == nil ? capture.kind.symbol : "waveform")
        .foregroundStyle(Theme.teal)
        .frame(width: 24)
      VStack(alignment: .leading, spacing: 1) {
        Text(capture.kind.title).lineLimit(1)
        Text(when(capture.capturedAt)).font(.footnote).foregroundStyle(.secondary)
      }
      Spacer(minLength: 0)
      Image(systemName: capture.delivery.symbol)
        .font(.footnote)
        .foregroundStyle(capture.isOnPhone ? Theme.teal : .secondary)
        .accessibilityLabel(capture.delivery.label)
    }
    .accessibilityElement(children: .combine)
  }

  private func when(_ date: Date) -> String {
    Calendar.current.isDateInToday(date)
      ? date.formatted(date: .omitted, time: .shortened)
      : date.formatted(.dateTime.month().day().hour().minute())
  }
}

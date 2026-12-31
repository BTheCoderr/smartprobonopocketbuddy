import SwiftUI

struct CaptureView: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let id: UUID
  @State private var findingPlace = false
  @State private var confirmsDelete = false

  var body: some View {
    if let capture = model.capture(id) {
      ScrollView {
        VStack(spacing: 14) {
          header(capture)
          if capture.isOpen { actions(capture) }
          details(capture)
          Button("Delete", role: .destructive) { confirmsDelete = true }
            .padding(.top, 6)
          if capture.isOnPhone {
            Text("Leaves this Watch after 7 days. The iPhone copy stays.")
              .font(.footnote)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
          }
        }
        .padding(.horizontal, 4)
      }
      .toolbar {
        if capture.isOpen {
          ToolbarItem(placement: .confirmationAction) {
            Button { model.finish(id) } label: { Image(systemName: "checkmark").foregroundStyle(Theme.ink) }
              .tint(Theme.teal)
              .accessibilityLabel("Done")
          }
        }
      }
      .confirmationDialog("Delete this record?", isPresented: $confirmsDelete, titleVisibility: .visible) {
        Button("Delete", role: .destructive) {
          model.delete(capture)
          dismiss()
        }
      } message: {
        Text(capture.isOpen || capture.delivery == .saved
             ? "It will be gone for good."
             : "A copy already sent to your iPhone is not deleted.")
      }
    } else {
      ContentUnavailableView("Record Deleted", systemImage: "trash")
    }
  }

  private func header(_ capture: Capture) -> some View {
    VStack(spacing: 2) {
      if !Calendar.current.isDateInToday(capture.capturedAt) {
        Text(capture.capturedAt, format: .dateTime.weekday().month().day()).foregroundStyle(.secondary)
      }
      Text(capture.capturedAt, format: .dateTime.hour().minute())
        .font(.system(size: 46, weight: .medium))
        .monospacedDigit()
        .tracking(-1)
        .minimumScaleFactor(0.6)
        .lineLimit(1)
      HStack(spacing: 6) {
        DeliveryDot(delivery: capture.delivery)
        Text(capture.delivery.label).lineLimit(1).minimumScaleFactor(0.7)
      }
      .font(.footnote)
      .foregroundStyle(Theme.teal)
    }
    .accessibilityElement(children: .combine)
  }

  private func actions(_ capture: Capture) -> some View {
    ActionLayout {
      NavigationLink(value: AppModel.Route.kind(id)) {
        ActionLabel(title: capture.kind == .other ? "Type" : capture.kind.title,
                    symbol: capture.kind == .other ? "tag" : capture.kind.symbol, isSet: capture.kind != .other)
      }
      TextFieldLink(prompt: Text("What did you observe?")) {
        ActionLabel(title: "Note", symbol: "text.alignleft", isSet: !capture.note.isEmpty)
      } onSubmit: { text in
        model.update(id) { $0.note = text.trimmingCharacters(in: .whitespacesAndNewlines) }
      }
      Button {
        findingPlace = true
        Task {
          await model.addPlace(to: id)
          findingPlace = false
        }
      } label: {
        ActionLabel(title: findingPlace ? "Finding…" : "Location", symbol: "location", isSet: capture.place != nil)
      }
      .disabled(findingPlace || capture.place != nil)
    }
    .buttonStyle(PressScale())
  }

  @ViewBuilder private func details(_ capture: Capture) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      if !capture.isOpen { Label(capture.kind.title, systemImage: capture.kind.symbol) }
      if let voice = capture.voice {
        Label { Text(clockText(voice.duration)).monospacedDigit() } icon: { Image(systemName: "waveform") }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel("Voice recording, \(spokenDuration(voice.duration))")
      }
      if !capture.note.isEmpty { Text(capture.note) }
      if let place = capture.place {
        Label("Within \(Int(place.accuracy.rounded(.up))) m", systemImage: "location.fill")
          .accessibilityLabel("Location added, accurate to \(Int(place.accuracy.rounded(.up))) meters")
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Three across, or full-width rows at accessibility text sizes.
private struct ActionLayout<Content: View>: View {
  @Environment(\.dynamicTypeSize) private var size
  @ViewBuilder var content: Content
  var body: some View {
    if size.isAccessibilitySize { VStack(spacing: 6) { content } } else { HStack(alignment: .top, spacing: 6) { content } }
  }
}

private struct ActionLabel: View {
  @Environment(\.dynamicTypeSize) private var size
  let title: String
  let symbol: String
  let isSet: Bool

  var body: some View {
    let icon = Image(systemName: symbol)
      .font(.system(size: 19, weight: .medium))
      .foregroundStyle(isSet ? Theme.ink : .white)
      .frame(width: 50, height: 50)
      .background(isSet ? Theme.teal : Theme.surface, in: Circle())
    Group {
      if size.isAccessibilitySize {
        HStack(spacing: 10) {
          icon
          Text(title).lineLimit(1).minimumScaleFactor(0.7)
          Spacer(minLength: 0)
        }
      } else {
        VStack(spacing: 4) {
          icon
          Text(title).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
      }
    }
    .contentShape(Rectangle())
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(title)
    .accessibilityValue(isSet ? "Added" : "")
  }
}

struct KindView: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let id: UUID

  var body: some View {
    List(CaptureKind.allCases) { kind in
      Button {
        model.update(id) { $0.kind = kind }
        dismiss()
      } label: {
        HStack {
          Label(kind.title, systemImage: kind.symbol)
          Spacer(minLength: 0)
          if model.capture(id)?.kind == kind { Image(systemName: "checkmark").foregroundStyle(Theme.teal) }
        }
      }
      .accessibilityAddTraits(model.capture(id)?.kind == kind ? .isSelected : [])
    }
    .navigationTitle("Type")
  }
}

import SwiftUI

struct CaptureView: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let id: UUID
  @State private var findingPlace = false
  @State private var confirmsDelete = false

  var body: some View {
    if let capture = model.capture(id) {
      List {
        Section {
          VStack(alignment: .leading, spacing: 2) {
            Text(capture.capturedAt, format: .dateTime.hour().minute())
              .font(.system(.largeTitle, design: .rounded, weight: .semibold))
              .monospacedDigit()
              .minimumScaleFactor(0.6)
              .lineLimit(1)
            if !Calendar.current.isDateInToday(capture.capturedAt) {
              Text(capture.capturedAt, format: .dateTime.weekday().month().day()).foregroundStyle(.secondary)
            }
            HStack(spacing: 5) {
              Image(systemName: capture.delivery.symbol)
              Text(capture.delivery.label).lineLimit(1).minimumScaleFactor(0.7)
            }
            .font(.footnote)
            .foregroundStyle(Theme.teal)
          }
          .accessibilityElement(children: .combine)
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 4, trailing: 4))
        }
        if capture.isOpen { editor(capture) } else { summary(capture) }
        Section {
          Button("Delete", role: .destructive) { confirmsDelete = true }
        } footer: {
          if capture.isOnPhone { Text("Leaves this Watch after 7 days. The iPhone copy stays.") }
        }
      }
      .toolbar {
        if capture.isOpen {
          ToolbarItem(placement: .confirmationAction) {
            Button { model.finish(id) } label: { Image(systemName: "checkmark").foregroundStyle(.black) }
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

  @ViewBuilder private func editor(_ capture: Capture) -> some View {
    Section {
      if let voice = capture.voice { VoiceRow(voice: voice) }
      Picker(selection: Binding(get: { capture.kind }, set: { kind in model.update(id) { $0.kind = kind } })) {
        ForEach(CaptureKind.allCases) { Label($0.title, systemImage: $0.symbol).tag($0) }
      } label: {
        Text("Type")
      }
      .pickerStyle(.navigationLink)
      TextFieldLink(prompt: Text("What did you observe?")) {
        if capture.note.isEmpty {
          Label("Add Note", systemImage: "text.bubble")
        } else {
          Text(capture.note).lineLimit(3)
        }
      } onSubmit: { text in
        model.update(id) { $0.note = text.trimmingCharacters(in: .whitespacesAndNewlines) }
      }
      if let place = capture.place {
        PlaceRow(place: place)
      } else {
        Button {
          findingPlace = true
          Task {
            await model.addPlace(to: id)
            findingPlace = false
          }
        } label: {
          Label(findingPlace ? "Finding…" : "Add Location", systemImage: "location")
        }
        .disabled(findingPlace)
      }
    }
  }

  @ViewBuilder private func summary(_ capture: Capture) -> some View {
    Section {
      Label(capture.kind.title, systemImage: capture.kind.symbol)
      if let voice = capture.voice { VoiceRow(voice: voice) }
      if !capture.note.isEmpty { Text(capture.note) }
      if let place = capture.place { PlaceRow(place: place) }
    }
  }
}

private struct VoiceRow: View {
  let voice: VoiceNote
  var body: some View {
    Label { Text(clockText(voice.duration)).monospacedDigit() } icon: { Image(systemName: "waveform") }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Voice recording, \(spokenDuration(voice.duration))")
  }
}

private struct PlaceRow: View {
  let place: Place
  var body: some View {
    Label("Within \(Int(place.accuracy.rounded(.up))) m", systemImage: "location.fill")
      .accessibilityLabel("Location added, accurate to \(Int(place.accuracy.rounded(.up))) meters")
  }
}

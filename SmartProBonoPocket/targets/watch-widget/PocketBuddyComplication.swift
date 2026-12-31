import SwiftUI
import WidgetKit

/// Opens the app. It shows no record counts or activity, because a watch face is public.
@main
struct PocketBuddyComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "PocketBuddyLauncher", provider: Provider()) { _ in
      ComplicationView().containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName("PocketBuddy")
    .description("Open PocketBuddy to mark a moment.")
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular])
  }
}

private struct Entry: TimelineEntry { let date: Date }

private struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(Entry(date: .now)) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [Entry(date: .now)], policy: .never))
  }
}

private struct ComplicationView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryInline:
      Label("PocketBuddy", systemImage: "bookmark.fill")
    case .accessoryRectangular:
      HStack(spacing: 8) {
        Image(systemName: "bookmark.fill").font(.title3).widgetAccentable()
        VStack(alignment: .leading) {
          Text("PocketBuddy").font(.headline)
          Text("Mark a moment").font(.caption).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
      }
    default:
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "bookmark.fill").font(.title3).widgetAccentable()
      }
      .accessibilityLabel("PocketBuddy")
    }
  }
}

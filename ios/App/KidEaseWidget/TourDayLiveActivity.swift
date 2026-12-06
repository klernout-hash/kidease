import ActivityKit
import SwiftUI
import WidgetKit

// Extension-side schema. The existing Capacitor bridge uses the same fields.
@available(iOS 16.2, *)
struct TourDayAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date
        var end: Date
        var timeZone: String
        var centreName: String
        var directionsPath: String
        var messagePath: String
        var locale: String

        var title: String { locale == "fr" ? "Visite aujourd’hui" : "Tour today" }
        var time: String {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: locale == "fr" ? "fr_CA" : "en_CA")
            formatter.timeZone = TimeZone(identifier: timeZone)
            formatter.timeStyle = .short
            return formatter.string(from: start)
        }

        func url(_ path: String) -> URL {
            URL(string: "https://www.kidease.ca" + path) ?? URL(string: "https://www.kidease.ca/parent?tab=tours")!
        }
    }
}

@available(iOS 16.2, *)
struct TourDayLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TourDayAttributes.self) { context in
            if !context.isStale {
                VStack(alignment: .leading, spacing: 6) {
                    Text(context.state.title).font(.headline)
                    Text(context.state.time).font(.subheadline)
                    if !context.state.centreName.isEmpty {
                        Text(context.state.centreName).privacySensitive()
                    }
                    actions(context.state)
                }
                .padding()
            }
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    if !context.isStale { Text(context.state.title).font(.headline) }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if !context.isStale { actions(context.state) }
                }
            } compactLeading: {
                if !context.isStale { Image(systemName: "calendar") }
            } compactTrailing: {
                if !context.isStale { Text(context.state.time) }
            } minimal: {
                if !context.isStale { Image(systemName: "calendar") }
            }
        }
    }

    private func actions(_ state: TourDayAttributes.ContentState) -> some View {
        HStack(spacing: 16) {
            Link(state.locale == "fr" ? "Itinéraire" : "Directions", destination: state.url(state.directionsPath))
            Link("Message", destination: state.url(state.messagePath))
        }
        .frame(minHeight: 44)
    }
}

@main
struct KidEaseWidgetBundle: WidgetBundle {
    var body: some Widget {
        KidEaseHomeWidget()
        if #available(iOS 16.2, *) { TourDayLiveActivity() }
    }
}

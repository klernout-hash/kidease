import WidgetKit
import SwiftUI

struct KidEaseWidgetEntry: TimelineEntry {
    let date: Date
    var tourAt: Date? = nil
    var centreName: String? = nil
    var savedCentres: Int? = nil
    var openSpotAlerts: Int? = nil
    var french = Locale.current.languageCode == "fr"
}

struct KidEaseWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> KidEaseWidgetEntry {
        KidEaseWidgetEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (KidEaseWidgetEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : load())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<KidEaseWidgetEntry>) -> Void) {
        let entry = load()
        var entries = [entry]
        if let tour = entry.tourAt {

            let after = KidEaseWidgetEntry(date: tour, savedCentres: entry.savedCentres,
                                       openSpotAlerts: entry.openSpotAlerts, french: entry.french)
            entries.append(after)
        }
        completion(Timeline(entries: entries, policy: .after(Date().addingTimeInterval(3600))))
    }

    private func load() -> KidEaseWidgetEntry {
        let value = UserDefaults(suiteName: "group.ca.kidease.app")?.dictionary(forKey: "kidease.homeWidget")
        let now = Date()
        var entry = KidEaseWidgetEntry(date: now)
        let tour = value?["nextTour"] as? [String: String]
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let iso = tour?["startAt"], let time = formatter.date(from: iso), time > now,
           let centre = tour?["centreName"], !centre.isEmpty {
            entry.tourAt = time
            entry.centreName = centre
        }
        entry.savedCentres = value?["savedCentres"] as? Int
        entry.openSpotAlerts = value?["openSpotAlerts"] as? Int
        if let locale = value?["locale"] as? String { entry.french = locale == "fr" }
        return entry
    }
}

struct KidEaseHomeWidgetView: View {
    var entry: KidEaseWidgetEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("KidEase").font(.headline)
            if let time = entry.tourAt {
                Text(time, format: .dateTime.month(.abbreviated).day().hour().minute())
                    .font(.subheadline)
                if let centre = entry.centreName {
                    Text(centre).font(.subheadline).lineLimit(1).privacySensitive()
                }
            }
            if let saved = entry.savedCentres, saved > 0 {
                Text(entry.french ? "Garderies enregistrées · \(saved)" : "Saved centres · \(saved)").font(.caption)
            }
            if let spots = entry.openSpotAlerts, spots > 0 {
                Text(entry.french ? "Alertes de places · \(spots)" : "Open-spot alerts · \(spots)").font(.caption)
            }
            if entry.tourAt == nil && entry.savedCentres == nil && entry.openSpotAlerts == nil {
                Text(entry.french ? "Chercher un service de garde agréé" : "Search licensed childcare")
                    .font(.subheadline)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding()
        .widgetURL(URL(string: "https://www.kidease.ca" + (entry.tourAt != nil
            ? "/parent?tab=tours" : (entry.french ? "/fr/search" : "/search"))))
    }
}

struct KidEaseHomeWidget: Widget {
    let kind = "KidEaseHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KidEaseWidgetProvider()) { entry in
            if #available(iOS 17.0, *) {
                KidEaseHomeWidgetView(entry: entry).containerBackground(.background, for: .widget)
            } else {
                KidEaseHomeWidgetView(entry: entry)
            }
        }
        .configurationDisplayName("KidEase")
        .description("Search licensed childcare")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

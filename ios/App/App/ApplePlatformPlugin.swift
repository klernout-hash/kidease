import ActivityKit
import Capacitor
import UIKit
import WidgetKit

/// Home-screen shortcuts, a widget snapshot, and a local Live Activity.
/// The website calls these only when the matching FEATURE_APPLE_* flag is on.
/// Nothing here runs at launch.
@objc(ApplePlatformPlugin)
public class ApplePlatformPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ApplePlatformPlugin"
    public let jsName = "ApplePlatform"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "applyShortcuts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncHomeSurfaces", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endLiveActivity", returnType: CAPPluginReturnPromise),
    ]

    private static let widgetKey = "kidease.homeWidget"
    private static let appGroup = "group.ca.kidease.app"

    @objc func applyShortcuts(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let rows = call.options["items"] as? [JSObject] ?? []
            var items: [UIApplicationShortcutItem] = []
            for row in rows.prefix(3) {
                guard let type = row["type"] as? String, Self.allowed(type),
                      let title = row["title"] as? String, !title.isEmpty,
                      let path = row["path"] as? String, path.hasPrefix("/") else { continue }
                let subtitle = row["subtitle"] as? String ?? ""
                items.append(UIApplicationShortcutItem(
                    type: type,
                    localizedTitle: String(title.prefix(40)),
                    localizedSubtitle: String(subtitle.prefix(40)),
                    icon: UIApplicationShortcutIcon(systemImageName: Self.icon(for: type)),
                    userInfo: ["path": path as NSString]
                ))
            }
            UIApplication.shared.shortcutItems = items
            call.resolve()
        }
    }

    @objc func writeWidget(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let line = call.getString("line") ?? ""
        let path = call.getString("path") ?? ""
        guard title == "KidEase", path == "/search", !line.isEmpty, line.count <= 120 else {
            call.reject("widget-snapshot-rejected")
            return
        }
        let payload: [String: String] = ["title": title, "line": line, "path": path]
        UserDefaults.standard.set(payload, forKey: Self.widgetKey)
        UserDefaults(suiteName: Self.appGroup)?.set(payload, forKey: Self.widgetKey)
        call.resolve()
    }

    @objc func syncHomeSurfaces(_ call: CAPPluginCall) {
        let snapshot = call.getObject("snapshot") ?? [:]
        let card = call.getObject("card")
        let locale = call.getString("locale") == "fr" ? "fr" : "en"
        let defaults = UserDefaults(suiteName: Self.appGroup)
        if snapshot.isEmpty {
            defaults?.removeObject(forKey: Self.widgetKey)
        } else {
            var stored = snapshot
            stored["locale"] = locale
            defaults?.set(stored, forKey: Self.widgetKey)
        }
        UserDefaults.standard.removeObject(forKey: Self.widgetKey)
        WidgetCenter.shared.reloadTimelines(ofKind: "KidEaseHomeWidget")
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task { @MainActor in
            await self.syncTourActivity(card, locale: locale)
            call.resolve()
        }
    }

    @available(iOS 16.2, *)
    @MainActor private func syncTourActivity(_ card: JSObject?, locale: String) async {
        let activities = Activity<TourDayAttributes>.activities
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true,
              ActivityAuthorizationInfo().areActivitiesEnabled,
              let card,
              let startISO = card["startAt"] as? String, let start = formatter.date(from: startISO),
              let endISO = card["endAt"] as? String, let end = formatter.date(from: endISO),
              end > start, end > Date(),
              let zone = card["timeZone"] as? String, let timeZone = TimeZone(identifier: zone),
              let directions = card["directionsPath"] as? String, directions.hasPrefix("/daycare/"),
              let message = card["messagePath"] as? String, message == "/inbox" || message.hasPrefix("/inbox/") else {
            for activity in activities { await activity.end(nil, dismissalPolicy: .immediate) }
            return
        }

        let state = TourDayAttributes.ContentState(
            start: start, end: end, timeZone: zone,
            centreName: card["centreName"] as? String ?? "",
            directionsPath: directions, messagePath: message, locale: locale
        )
        if activities.contains(where: { $0.content.state == state }) { return }
        for activity in activities { await activity.end(nil, dismissalPolicy: .immediate) }

        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let morning = calendar.date(bySettingHour: 8, minute: 0, second: 0, of: start) ?? start
        let showAt = min(start, morning)
        let content = ActivityContent(state: state, staleDate: end)
        do {
            let activity: Activity<TourDayAttributes>
            if showAt > Date() {
                #if compiler(>=6.2)
                guard #available(iOS 26.0, *) else { return }
                let title: LocalizedStringResource = locale == "fr" ? "Visite aujourd’hui" : "Tour today"
                let alert = AlertConfiguration(title: title, body: "", sound: .default)
                activity = try Activity.request(attributes: TourDayAttributes(), content: content,
                                                pushType: nil, style: .standard,
                                                alertConfiguration: alert, startDate: showAt)
                #else
                return
                #endif
            } else {
                activity = try Activity.request(attributes: TourDayAttributes(), content: content, pushType: nil)
            }
            Task {
                let seconds = max(0, end.timeIntervalSinceNow)
                try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        } catch {
            // ActivityKit can reject when the user or OS limits local activities.
        }
    }

    @objc func startLiveActivity(_ call: CAPPluginCall) {
        guard Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true else {
            call.reject("needs-info-plist")
            return
        }
        guard #available(iOS 16.2, *) else {
            call.reject("needs-ios-16-2")
            return
        }
        let child = call.getString("childName") ?? ""
        let kind = call.getString("kind") ?? ""
        let time = call.getString("timeLabel") ?? ""
        let centre = call.getString("centreName") ?? ""
        let title = call.getString("title") ?? ""
        guard !child.isEmpty, kind == "pickup" || kind == "dropoff", !time.isEmpty, !title.isEmpty else {
            call.reject("live-activity-rejected")
            return
        }
        let attributes = PickupAttributes(childName: child, kind: kind)
        let state = PickupAttributes.ContentState(timeLabel: time, centreName: centre, title: title)
        Task {
            do {
                _ = try Activity.request(attributes: attributes, content: .init(state: state, staleDate: nil), pushType: nil)
                call.resolve(["started": true])
            } catch {
                call.reject("live-activity-failed")
            }
        }
    }

    @objc func endLiveActivity(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task {
            for activity in Activity<PickupAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve()
        }
    }

    static func allowed(_ type: String) -> Bool {
        type == "ca.kidease.shortcut.search" || type == "ca.kidease.shortcut.parent" || type == "ca.kidease.shortcut.help"
    }

    static func icon(for type: String) -> String {
        if type.hasSuffix(".search") { return "magnifyingglass" }
        if type.hasSuffix(".parent") { return "heart" }
        return "questionmark.circle"
    }

    /// Opens a KidEase shortcut path. Other shortcut types are ignored.
    static func path(for shortcut: UIApplicationShortcutItem?) -> String? {
        guard let shortcut, allowed(shortcut.type) else { return nil }
        if let path = shortcut.userInfo?["path"] as? String, path.hasPrefix("/"), !path.hasPrefix("//") {
            return path
        }
        if shortcut.type.hasSuffix(".search") { return "/search" }
        if shortcut.type.hasSuffix(".parent") { return "/parent" }
        if shortcut.type.hasSuffix(".help") { return "/help" }
        return nil
    }
}

struct PickupAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var timeLabel: String
        var centreName: String
        var title: String
    }

    var childName: String
    var kind: String
}


// Keep this definition in sync with the standalone Widget Extension source.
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
    }
}

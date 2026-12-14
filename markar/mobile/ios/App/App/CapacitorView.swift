import SwiftUI
import Capacitor
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MrcarBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Registers the app's own plugin(s) once the bridge exists.
class MrcarBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ExternalLinksPlugin())
        bridge?.registerPluginInstance(LiveActivityPlugin())
        bridge?.registerPluginInstance(AppIconPlugin())
        bridge?.registerPluginInstance(ShortcutsPlugin())
    }
}

/// The app shows the mrcar server inside the WebView (every host is allowed so payment pages stay in the app).
/// Maps, navigation and chat links must still open their own apps, so those hosts go to the system instead.
/// Same rules as the Android ExternalLinksPlugin.
@objc(ExternalLinksPlugin)
public class ExternalLinksPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ExternalLinksPlugin"
    public let jsName = "ExternalLinks"
    public let pluginMethods: [CAPPluginMethod] = []

    private static let externalHosts: Set<String> = [
        "google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl",
        "waze.com", "ul.waze.com",
        "wa.me", "api.whatsapp.com", "whatsapp.com",
        "apps.apple.com", "t.me", "facebook.com", "instagram.com", "tiktok.com",
    ]

    override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else { return nil }
        // tel:, mailto:, waze:, comgooglemaps: … are handed to the system by Capacitor itself
        guard scheme == "http" || scheme == "https" else { return nil }
        var host = (url.host ?? "").lowercased()
        if host.hasPrefix("www.") { host = String(host.dropFirst(4)) }
        guard ExternalLinksPlugin.externalHosts.contains(host) else { return nil }
        // google.com is external only for Maps links
        if host == "google.com" && !url.path.hasPrefix("/maps") { return nil }
        DispatchQueue.main.async { UIApplication.shared.open(url, options: [:], completionHandler: nil) }
        return true
    }
}

/// Lets the customer pick one of the app's alternate home-screen icons (Settings → «أيقونة التطبيق»).
/// The icons ship inside the app (AppIcon-<Name> sets in Assets.xcassets, listed in the build setting
/// ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES); the web page only chooses among them.
@objc(AppIconPlugin)
public class AppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppIconPlugin"
    public let jsName = "AppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
    ]

    @objc func get(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            call.resolve(["supported": app.supportsAlternateIcons, "name": app.alternateIconName ?? "default"])
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let raw = call.getString("name") ?? "default"
        let name: String? = (raw == "default" || raw.isEmpty) ? nil : raw
        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.supportsAlternateIcons else { call.reject("unsupported"); return }
            if app.alternateIconName == name { call.resolve(["name": raw]); return }
            app.setAlternateIconName(name) { error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["name": raw]) }
            }
        }
    }
}

// MARK: - Shortcuts (Spotlight, Siri, the Shortcuts app, home-screen long-press)

/// The page a shortcut asked for, kept until the web app takes it (it may not have loaded yet on a cold start).
final class MrcarShortcutCenter {
    static let shared = MrcarShortcutCenter()
    static let didRequest = Notification.Name("MrcarShortcutRequested")
    /// Home-screen quick action type → page. Only these pages can be opened this way.
    static let quickActions: [String: String] = [
        "iq.mrcar.order": "/order",
        "iq.mrcar.book": "/order?when=later",
        "iq.mrcar.gift": "/gifts",
        "iq.mrcar.orders": "/orders",
    ]
    private let lock = NSLock()
    private var pending: String?

    func open(_ path: String) {
        lock.lock(); pending = path; lock.unlock()
        NotificationCenter.default.post(name: Self.didRequest, object: nil)
    }

    @discardableResult
    func open(_ item: UIApplicationShortcutItem) -> Bool {
        guard let path = Self.quickActions[item.type] else { return false }
        open(path)
        return true
    }

    func take() -> String? {
        lock.lock(); defer { pending = nil; lock.unlock() }
        return pending
    }
}

/// Hands the requested page to the web app: `consume()` on start and resume, plus an "open" event while it runs.
@objc(ShortcutsPlugin)
public class ShortcutsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShortcutsPlugin"
    public let jsName = "Shortcuts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "consume", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(requested), name: MrcarShortcutCenter.didRequest, object: nil)
    }

    @objc private func requested() {
        DispatchQueue.main.async { self.notifyListeners("open", data: [:]) }
    }

    @objc func consume(_ call: CAPPluginCall) {
        if let path = MrcarShortcutCenter.shared.take() { call.resolve(["path": path]) } else { call.resolve([:]) }
    }
}

#if MRCAR_CUSTOMER
import AppIntents

// The customer app's shortcuts: shown as tiles under «مركار» in Spotlight, and in Siri and the Shortcuts app.
// Each one opens the app on its page. (The captain build is compiled without MRCAR_CUSTOMER, so it has none.)

@available(iOS 16.0, *)
struct OrderWashIntent: AppIntent {
    static let title: LocalizedStringResource = "اطلب غسلة"
    static let description: IntentDescription? = IntentDescription("يفتح مركار على طلب غسلة الآن.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/order"); return .result() }
}

@available(iOS 16.0, *)
struct BookWashIntent: AppIntent {
    static let title: LocalizedStringResource = "احجز موعد غسيل"
    static let description: IntentDescription? = IntentDescription("يفتح مركار على حجز غسلة بيوم وساعة تختارها.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/order?when=later"); return .result() }
}

@available(iOS 16.0, *)
struct SendGiftIntent: AppIntent {
    static let title: LocalizedStringResource = "أرسل هدية"
    static let description: IntentDescription? = IntentDescription("يفتح مركار على إهداء غسلة أو رصيد أو اشتراك.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/gifts"); return .result() }
}

@available(iOS 16.0, *)
struct TrackOrderIntent: AppIntent {
    static let title: LocalizedStringResource = "تابع طلبي"
    static let description: IntentDescription? = IntentDescription("يفتح طلباتك حتى تتابع الكابتن.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/orders"); return .result() }
}

@available(iOS 16.0, *)
struct WalletIntent: AppIntent {
    static let title: LocalizedStringResource = "محفظتي"
    static let description: IntentDescription? = IntentDescription("يفتح محفظة مركار ورصيدك.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/wallet"); return .result() }
}

@available(iOS 16.0, *)
struct PlansIntent: AppIntent {
    static let title: LocalizedStringResource = "الاشتراكات"
    static let description: IntentDescription? = IntentDescription("يفتح اشتراكات الغسيل الشهرية.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/subscriptions"); return .result() }
}

@available(iOS 16.0, *)
struct LoyaltyIntent: AppIntent {
    static let title: LocalizedStringResource = "نقاطي ومكافآتي"
    static let description: IntentDescription? = IntentDescription("يفتح بطاقة الأختام ونقاطك.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { MrcarShortcutCenter.shared.open("/loyalty"); return .result() }
}

@available(iOS 16.0, *)
struct MrcarAppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OrderWashIntent(), phrases: [
            "اطلب غسلة من \(.applicationName)",
            "اغسل سيارتي ويا \(.applicationName)",
            "Order a car wash in \(.applicationName)",
        ], shortTitle: "اطلب غسلة", systemImageName: "car.fill")
        AppShortcut(intent: BookWashIntent(), phrases: [
            "احجز غسلة من \(.applicationName)",
            "Book a car wash in \(.applicationName)",
        ], shortTitle: "احجز موعد", systemImageName: "calendar.badge.clock")
        AppShortcut(intent: SendGiftIntent(), phrases: [
            "أرسل هدية من \(.applicationName)",
            "Send a gift with \(.applicationName)",
        ], shortTitle: "أرسل هدية", systemImageName: "gift.fill")
        AppShortcut(intent: TrackOrderIntent(), phrases: [
            "تابع طلبي ب\(.applicationName)",
            "Track my \(.applicationName) order",
        ], shortTitle: "تابع طلبي", systemImageName: "mappin.and.ellipse")
        AppShortcut(intent: WalletIntent(), phrases: [
            "محفظتي ب\(.applicationName)",
            "Open my \(.applicationName) wallet",
        ], shortTitle: "محفظتي", systemImageName: "creditcard.fill")
        AppShortcut(intent: PlansIntent(), phrases: [
            "اشتراكات \(.applicationName)",
            "\(.applicationName) plans",
        ], shortTitle: "الاشتراكات", systemImageName: "star.circle.fill")
        AppShortcut(intent: LoyaltyIntent(), phrases: [
            "نقاطي ب\(.applicationName)",
            "My \(.applicationName) rewards",
        ], shortTitle: "نقاطي", systemImageName: "seal.fill")
    }
}
#endif

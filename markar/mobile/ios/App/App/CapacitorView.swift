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
    private var urlObservation: NSKeyValueObservation?
    private let outsideBar = OutsidePageBar()
    private var appInsetBehavior: UIScrollView.ContentInsetAdjustmentBehavior = .never

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ExternalLinksPlugin())
        bridge?.registerPluginInstance(LiveActivityPlugin())
        bridge?.registerPluginInstance(AppIconPlugin())
        bridge?.registerPluginInstance(ShortcutsPlugin())

        // Payment pages (Wayl, Al Qaseh…) open inside the WebView and have no way back to the app.
        // While the WebView shows a page outside the app's own server, a bar with «رجوع» sits on top.
        guard let webView = webView else { return }
        outsideBar.onBack = { [weak self] in self?.backToApp() }
        outsideBar.isHidden = true
        outsideBar.translatesAutoresizingMaskIntoConstraints = false
        webView.addSubview(outsideBar)
        NSLayoutConstraint.activate([
            outsideBar.topAnchor.constraint(equalTo: webView.topAnchor),
            outsideBar.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
            outsideBar.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
            // While the bar shows, the screen's safe area grows by the bar's height (below), so it ends exactly there.
            outsideBar.bottomAnchor.constraint(equalTo: webView.safeAreaLayoutGuide.topAnchor),
        ])
        urlObservation = webView.observe(\.url, options: [.initial, .new]) { [weak self] wv, _ in
            DispatchQueue.main.async { self?.updateOutsideBar(wv) }
        }
    }

    /// The mrcar server's host: the shell starts on capacitor://localhost and moves to the server (baked into
    /// flavor.js), so the first web page the WebView shows is the app's own; later hosts are outside pages.
    private var appHost: String?

    private func isAppPage(_ url: URL?) -> Bool {
        guard let url = url, let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return true }
        guard let host = url.host?.lowercased(), let app = appHost else { return true }
        return host == app || host == "www." + app || "www." + host == app
    }

    private func updateOutsideBar(_ wv: WKWebView) {
        if appHost == nil, let url = wv.url, let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" {
            appHost = url.host?.lowercased()
        }
        let outside = !isAppPage(wv.url)
        if outside { outsideBar.setHost(wv.url?.host) }
        guard outside == outsideBar.isHidden else { return }
        outsideBar.isHidden = !outside
        wv.bringSubviewToFront(outsideBar)
        // The outside page is laid out below the status bar and the bar, like a browser's; swipe-back works there too.
        if outside { appInsetBehavior = wv.scrollView.contentInsetAdjustmentBehavior }
        wv.scrollView.contentInsetAdjustmentBehavior = outside ? .always : appInsetBehavior
        additionalSafeAreaInsets.top = outside ? OutsidePageBar.height : 0
        wv.allowsBackForwardNavigationGestures = outside
    }

    /// Back to the last app page the WebView showed (the page that opened the payment), else the app's start.
    private func backToApp() {
        guard let wv = webView else { return }
        if let item = wv.backForwardList.backList.reversed().first(where: { isAppPage($0.url) }) {
            wv.go(to: item)
        } else if let url = bridge?.config.serverURL {
            wv.load(URLRequest(url: url))
        }
    }
}

/// The bar shown over pages outside the app: «رجوع» back to the app, a lock and the site's name.
final class OutsidePageBar: UIView {
    static let height: CGFloat = 48
    var onBack: (() -> Void)?
    private let hostLabel = UILabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        semanticContentAttribute = .forceRightToLeft

        let line = UIView()
        line.backgroundColor = .separator
        line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)

        var cfg = UIButton.Configuration.plain()
        cfg.title = "رجوع"
        cfg.image = UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .semibold))
        cfg.imagePlacement = .leading
        cfg.imagePadding = 4
        cfg.baseForegroundColor = .label
        cfg.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 14)
        let back = UIButton(configuration: cfg)
        back.semanticContentAttribute = .forceRightToLeft
        back.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        back.addAction(UIAction { [weak self] _ in self?.onBack?() }, for: .touchUpInside)
        back.accessibilityLabel = "رجوع إلى مركار"
        back.translatesAutoresizingMaskIntoConstraints = false
        addSubview(back)

        let lock = UIImageView(image: UIImage(systemName: "lock.fill"))
        lock.tintColor = .systemGreen
        lock.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold)
        let title = UILabel()
        title.text = "الدفع الآمن"
        title.font = .systemFont(ofSize: 15, weight: .bold)
        title.textColor = .label
        let top = UIStackView(arrangedSubviews: [title, lock])
        top.spacing = 5
        top.alignment = .center
        top.semanticContentAttribute = .forceRightToLeft
        hostLabel.font = .systemFont(ofSize: 11)
        hostLabel.textColor = .secondaryLabel
        hostLabel.textAlignment = .center
        let titles = UIStackView(arrangedSubviews: [top, hostLabel])
        titles.axis = .vertical
        titles.alignment = .center
        titles.spacing = 1
        titles.translatesAutoresizingMaskIntoConstraints = false
        addSubview(titles)

        NSLayoutConstraint.activate([
            line.leadingAnchor.constraint(equalTo: leadingAnchor),
            line.trailingAnchor.constraint(equalTo: trailingAnchor),
            line.bottomAnchor.constraint(equalTo: bottomAnchor),
            line.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
            back.rightAnchor.constraint(equalTo: rightAnchor, constant: -4),
            back.centerYAnchor.constraint(equalTo: bottomAnchor, constant: -OutsidePageBar.height / 2),
            titles.centerXAnchor.constraint(equalTo: centerXAnchor),
            titles.centerYAnchor.constraint(equalTo: back.centerYAnchor),
            titles.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, multiplier: 0.5),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func setHost(_ host: String?) {
        var h = (host ?? "").lowercased()
        if h.hasPrefix("www.") { h = String(h.dropFirst(4)) }
        hostLabel.text = h
        hostLabel.isHidden = h.isEmpty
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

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

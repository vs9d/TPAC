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

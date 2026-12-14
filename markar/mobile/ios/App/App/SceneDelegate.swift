import UIKit

// SwiftUI owns the window, and a scene delegate that implements scene(_:openURLContexts:) would take URL
// delivery away from App.swift's .onOpenURL, so this only handles what SwiftUI does not surface:
// the home-screen long-press quick actions (customer app; the items are listed in Info.plist at build time).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let item = connectionOptions.shortcutItem { MrcarShortcutCenter.shared.open(item) }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(MrcarShortcutCenter.shared.open(shortcutItem))
    }
}

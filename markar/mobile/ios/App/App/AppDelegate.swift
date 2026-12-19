import UIKit
import Capacitor

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        installNotificationSounds()
        // Live Activity tokens go to the server from here too, so a card the server started while the app was closed
        // (push-to-start) can be updated right away, before the web app runs.
        LiveActivityCenter.shared.start()
        return true
    }

    // Push notifications: hand the APNs device token to the Capacitor PushNotifications plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    /// Order alert tones ship in public/sounds; iOS plays a notification's custom sound from Library/Sounds,
    /// so they are copied there once (and refreshed when the app is updated).
    private func installNotificationSounds() {
        let fm = FileManager.default
        guard let src = Bundle.main.resourceURL?.appendingPathComponent("public/sounds"),
              let lib = fm.urls(for: .libraryDirectory, in: .userDomainMask).first else { return }
        let dst = lib.appendingPathComponent("Sounds", isDirectory: true)
        try? fm.createDirectory(at: dst, withIntermediateDirectories: true)
        for name in (try? fm.contentsOfDirectory(atPath: src.path)) ?? [] where name.hasSuffix(".wav") {
            let to = dst.appendingPathComponent(name)
            try? fm.removeItem(at: to)
            try? fm.copyItem(at: src.appendingPathComponent(name), to: to)
        }
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

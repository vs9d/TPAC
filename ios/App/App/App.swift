import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // the store sits inside the safe area (below the status bar / notch, above the home bar);
            // the strips around it take the page colour, light or dark like the phone
            ZStack {
                Color(UIColor { $0.userInterfaceStyle == .dark
                    ? UIColor(red: 0.059, green: 0.082, blue: 0.075, alpha: 1)
                    : UIColor(red: 0.984, green: 0.980, blue: 0.969, alpha: 1) })
                    .ignoresSafeArea()
                CapacitorView()
                    .ignoresSafeArea(.keyboard)
            }
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}

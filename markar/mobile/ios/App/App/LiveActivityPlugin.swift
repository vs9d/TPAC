import Foundation
import UIKit
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Sends the order Live Activity's APNs tokens straight to the mrcar server, so the server can keep the lock screen
/// card current (and start it when a captain accepts) even while the app is closed and its web view is not running.
/// Authenticated with a per-phone key the web app gets from the server after sign-in (`configure`).
final class LiveActivityCenter {
    static let shared = LiveActivityCenter()
    private let defaults = UserDefaults.standard
    private var watched = Set<String>()
    private var started = false
    private let lock = NSLock()

    var url: String { defaults.string(forKey: "mrcar.la.url") ?? "" }
    var key: String { defaults.string(forKey: "mrcar.la.key") ?? "" }

    func configure(url: String, key: String) {
        defaults.set(url, forKey: "mrcar.la.url")
        defaults.set(key, forKey: "mrcar.la.key")
        // tokens seen before sign-in are sent again now
        if let t = defaults.string(forKey: "mrcar.la.start") { post(kind: "start", token: t, orderId: nil) }
        if #available(iOS 16.2, *) {
            lock.lock(); watched.removeAll(); lock.unlock()
            for a in Activity<OrderAttributes>.activities { watch(a) }
        }
    }

    /// Called at launch (also background launches caused by a remote start) and when the plugin loads.
    func start() {
        lock.lock(); let first = !started; started = true; lock.unlock()
        guard first else { return }
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<OrderAttributes>.activities { watch(a) }
        Task { for await a in Activity<OrderAttributes>.activityUpdates { self.watch(a) } }
        if #available(iOS 17.2, *) {
            Task {
                for await data in Activity<OrderAttributes>.pushToStartTokenUpdates {
                    let token = data.map { String(format: "%02x", $0) }.joined()
                    self.defaults.set(token, forKey: "mrcar.la.start")
                    self.post(kind: "start", token: token, orderId: nil)
                }
            }
        }
    }

    @available(iOS 16.2, *)
    func watch(_ a: Activity<OrderAttributes>) {
        lock.lock(); let isNew = watched.insert(a.id).inserted; lock.unlock()
        guard isNew else { return }
        let orderId = a.attributes.orderId
        Task {
            for await data in a.pushTokenUpdates {
                self.post(kind: "activity", token: data.map { String(format: "%02x", $0) }.joined(), orderId: orderId)
            }
        }
    }

    func post(kind: String, token: String, orderId: String?) {
        guard !url.isEmpty, !key.isEmpty, let u = URL(string: url.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/api/live-activity/token") else { return }
        var req = URLRequest(url: u)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body: [String: String] = ["key": key, "kind": kind, "token": token]
        if let o = orderId { body["orderId"] = o }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        // a background task so the request finishes even if iOS woke the app only briefly
        var bg: UIBackgroundTaskIdentifier = .invalid
        bg = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(bg) }
        URLSession.shared.dataTask(with: req) { _, _, _ in UIApplication.shared.endBackgroundTask(bg) }.resume()
    }
}

/// The web app's handle on the order Live Activity (lock screen + Dynamic Island).
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        LiveActivityCenter.shared.start()
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        var push17 = false
        if #available(iOS 17.2, *) { push17 = true }
        if #available(iOS 16.2, *) {
            let declared = Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool ?? false
            call.resolve(["available": declared && ActivityAuthorizationInfo().areActivitiesEnabled, "pushToStart": declared && push17,
                          "configured": !LiveActivityCenter.shared.key.isEmpty])
        } else {
            call.resolve(["available": false, "pushToStart": false, "configured": false])
        }
    }

    /// { url, key }: where and how to send tokens (empty strings to sign out).
    @objc func configure(_ call: CAPPluginCall) {
        LiveActivityCenter.shared.configure(url: call.getString("url") ?? "", key: call.getString("key") ?? "")
        call.resolve()
    }

    @objc func list(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["orderIds": Activity<OrderAttributes>.activities.map { $0.attributes.orderId as JSValue }])
        } else {
            call.resolve(["orderIds": [JSValue]()])
        }
    }

    /// { orderId, code, service, state }: starts the order's activity, or updates it if one is already showing.
    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve(["started": false]) }
        guard let orderId = call.getString("orderId"), let st = call.getObject("state"), let state = Self.state(st) else {
            return call.reject("orderId and state are required")
        }
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(30 * 60))
        let code = call.getString("code") ?? ""
        let service = call.getString("service") ?? ""
        Task {
            if let a = Activity<OrderAttributes>.activities.first(where: { $0.attributes.orderId == orderId }) {
                await a.update(content)
                LiveActivityCenter.shared.watch(a)
                call.resolve(["started": true, "updated": true])
                return
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["started": false]); return }
            do {
                let a = try Activity.request(attributes: OrderAttributes(orderId: orderId, code: code, service: service),
                                             content: content, pushType: .token)
                LiveActivityCenter.shared.watch(a)
                call.resolve(["started": true])
            } catch {
                call.reject("could not start: \(error.localizedDescription)")
            }
        }
    }

    /// { orderId?, keep?: [orderId], state?, dismissAfterMinutes? }: ends one order's activity, or all but `keep`.
    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        let orderId = call.getString("orderId")
        let keep = Set(call.getArray("keep", String.self) ?? [])
        let final = call.getObject("state").flatMap { Self.state($0) }
        let minutes = call.getDouble("dismissAfterMinutes") ?? 0
        Task {
            for a in Activity<OrderAttributes>.activities {
                let id = a.attributes.orderId
                if let orderId = orderId { if id != orderId { continue } } else if keep.contains(id) { continue }
                let policy: ActivityUIDismissalPolicy = minutes > 0 ? .after(Date().addingTimeInterval(minutes * 60)) : .immediate
                await a.end(final.map { ActivityContent(state: $0, staleDate: nil) }, dismissalPolicy: policy)
            }
            call.resolve()
        }
    }

    @available(iOS 16.1, *)
    private static func state(_ o: JSObject) -> OrderAttributes.ContentState? {
        guard let status = o["status"] as? String else { return nil }
        func num(_ k: String) -> Double? {
            if let n = o[k] as? NSNumber { return n.doubleValue }
            if let d = o[k] as? Double { return d }
            if let i = o[k] as? Int { return Double(i) }
            return nil
        }
        return OrderAttributes.ContentState(
            status: status,
            step: Int(num("step") ?? 1),
            title: o["title"] as? String ?? "",
            subtitle: o["subtitle"] as? String ?? "",
            etaAt: num("etaAt"),
            distanceM: num("distanceM").map { Int($0) },
            captainName: o["captainName"] as? String,
            progress: num("progress"))
    }
}

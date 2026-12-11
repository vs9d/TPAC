import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// One mrcar order shown live on the lock screen and in the Dynamic Island.
/// Shared by the app (which starts the activity) and the widget extension (which draws it).
/// The server updates `ContentState` over APNs, so its JSON keys must match these property names exactly.
@available(iOS 16.1, *)
public struct OrderAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// Order status: accepted, en_route, arrived, washing, completed, closed, cancelled.
        public var status: String
        /// 1…5 = confirmed, on the way, arrived, washing, done.
        public var step: Int
        public var title: String
        public var subtitle: String
        /// When the captain should arrive, in seconds since 1970 (nil when not driving).
        public var etaAt: Double?
        public var distanceM: Int?
        public var captainName: String?
        /// How far along the line the bike is, 0 (just accepted) … 1 (done). Falls back to `step` when missing.
        public var progress: Double?

        public init(status: String, step: Int, title: String, subtitle: String, etaAt: Double? = nil, distanceM: Int? = nil,
                    captainName: String? = nil, progress: Double? = nil) {
            self.status = status; self.step = step; self.title = title; self.subtitle = subtitle
            self.etaAt = etaAt; self.distanceM = distanceM; self.captainName = captainName; self.progress = progress
        }
    }

    public var orderId: String
    public var code: String
    public var service: String

    public init(orderId: String, code: String, service: String) {
        self.orderId = orderId; self.code = code; self.service = service
    }
}
#endif

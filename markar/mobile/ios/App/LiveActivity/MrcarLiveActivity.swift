import ActivityKit
import SwiftUI
import WidgetKit

@main
struct MrcarWidgets: WidgetBundle {
    var body: some Widget {
        OrderLiveActivity()
    }
}

private let sun = Color(red: 254 / 255, green: 202 / 255, blue: 2 / 255)
private let ink = Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255)

@available(iOS 16.2, *)
struct OrderLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: OrderAttributes.self) { ctx in
            LockScreenView(attrs: ctx.attributes, state: ctx.state)
                .environment(\.layoutDirection, .rightToLeft)
                .activityBackgroundTint(ink)
                .activitySystemActionForegroundColor(sun)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Logo(size: 34).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    EtaBadge(state: ctx.state, big: true).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 2) {
                        Text(ctx.state.title).font(.system(size: 15, weight: .bold)).foregroundColor(.white).lineLimit(1)
                        Text(ctx.state.subtitle).font(.system(size: 12)).foregroundColor(.white.opacity(0.7)).lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    TrackLine(state: ctx.state, bikeWidth: 32).padding(.top, 6).padding(.horizontal, 4)
                }
            } compactLeading: {
                Bike(width: 30)
            } compactTrailing: {
                EtaBadge(state: ctx.state, big: false)
            } minimal: {
                Bike(width: 24)
            }
            .keylineTint(sun)
        }
    }
}

/// The mrcar mark: the bundled logo, or a yellow car badge if the image is missing.
struct Logo: View {
    var size: CGFloat
    var body: some View {
        if let img = UIImage(named: "mrcar-logo") {
            Image(uiImage: img).resizable().scaledToFit().frame(width: size, height: size)
                .clipShape(RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
        } else {
            ZStack {
                RoundedRectangle(cornerRadius: size * 0.24, style: .continuous).fill(sun)
                Image(systemName: "car.fill").font(.system(size: size * 0.5, weight: .bold)).foregroundColor(ink)
            }.frame(width: size, height: size)
        }
    }
}

@available(iOS 16.2, *)
struct EtaBadge: View {
    let state: OrderAttributes.ContentState
    let big: Bool
    var body: some View {
        if let eta = state.etaAt, state.status == "accepted" || state.status == "en_route" {
            let end = Date(timeIntervalSince1970: eta)
            if end > Date() {
                Text(timerInterval: Date()...end, countsDown: true, showsHours: false)
                    .font(.system(size: big ? 20 : 14, weight: .heavy).monospacedDigit())
                    .foregroundColor(sun)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: big ? 80 : 52)
            } else {
                Image(systemName: "location.fill").foregroundColor(sun)
            }
        } else {
            Image(systemName: icon(for: state.status)).font(.system(size: big ? 20 : 14, weight: .bold)).foregroundColor(sun)
        }
    }
}

func icon(for status: String) -> String {
    switch status {
    case "arrived": return "mappin.and.ellipse"
    case "washing": return "sparkles"
    case "completed", "closed": return "checkmark.seal.fill"
    case "cancelled": return "xmark.circle.fill"
    case "en_route": return "car.fill"
    default: return "checkmark.circle.fill"
    }
}

/// The small mrcar bike (yellow/teal with the mrcar box), facing the way it drives.
struct Bike: View {
    var width: CGFloat
    var body: some View {
        if let img = UIImage(named: "mrcar-bike") {
            Image(uiImage: img).resizable().scaledToFit().frame(width: width, height: width * 2 / 3)
        } else {
            Image(systemName: "bicycle").font(.system(size: width * 0.5, weight: .bold)).foregroundColor(sun).frame(width: width, height: width * 2 / 3)
        }
    }
}

/// One line from the captain's start (right) to the customer (left), with the bike riding along it.
@available(iOS 16.2, *)
struct TrackLine: View {
    let state: OrderAttributes.ContentState
    var bikeWidth: CGFloat = 36

    private var progress: Double {
        if let p = state.progress { return min(max(p, 0), 1) }
        switch state.step { case 1: return 0.06; case 2: return 0.35; case 3: return 0.8; case 4: return 0.9; case 5: return 1; default: return 0 }
    }

    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let bh = bikeWidth * 2 / 3
            let pin: CGFloat = 18
            let lineY = bh - 3
            let room = max(0, w - bikeWidth - pin - 2)
            let bikeX = pin + 2 + CGFloat(1 - progress) * room
            let cancelled = state.status == "cancelled"
            ZStack(alignment: .topLeading) {
                Capsule().fill(Color.white.opacity(0.18))
                    .frame(width: max(0, w - pin / 2), height: 4).offset(x: pin / 2, y: lineY)
                Capsule().fill(cancelled ? Color.white.opacity(0.35) : sun)
                    .frame(width: max(0, w - (bikeX + bikeWidth / 2)), height: 4).offset(x: bikeX + bikeWidth / 2, y: lineY)
                Image(systemName: "mappin.circle.fill").font(.system(size: pin))
                    .foregroundColor(progress >= 1 ? sun : .white.opacity(0.7))
                    .frame(width: pin, height: pin).offset(x: 0, y: lineY + 2 - pin / 2)
                Bike(width: bikeWidth).opacity(cancelled ? 0.4 : 1).offset(x: bikeX, y: 0)
            }
        }
        .frame(height: bikeWidth * 2 / 3 + 6)
        .environment(\.layoutDirection, .leftToRight)
    }
}

@available(iOS 16.2, *)
struct LockScreenView: View {
    let attrs: OrderAttributes
    let state: OrderAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 10) {
                Logo(size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.title).font(.system(size: 17, weight: .bold)).foregroundColor(.white).lineLimit(1)
                    Text(state.subtitle).font(.system(size: 13)).foregroundColor(.white.opacity(0.72)).lineLimit(1)
                }
                Spacer(minLength: 6)
                EtaBadge(state: state, big: true)
            }
            TrackLine(state: state)
            HStack {
                Text(attrs.service).font(.system(size: 11)).foregroundColor(.white.opacity(0.55)).lineLimit(1)
                Spacer()
                Text("مركار · \(attrs.code)").font(.system(size: 11, weight: .semibold)).foregroundColor(sun.opacity(0.9))
            }
        }
        .padding(16)
    }
}

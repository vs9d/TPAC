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
private let steps = ["تأكيد", "بالطريق", "وصل", "غسيل", "تم"]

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
                    StepsBar(step: ctx.state.step, cancelled: ctx.state.status == "cancelled")
                        .environment(\.layoutDirection, .rightToLeft)
                        .padding(.top, 6)
                }
            } compactLeading: {
                Logo(size: 22)
            } compactTrailing: {
                EtaBadge(state: ctx.state, big: false)
            } minimal: {
                Logo(size: 22)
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

struct StepsBar: View {
    let step: Int
    let cancelled: Bool
    var body: some View {
        VStack(spacing: 5) {
            HStack(spacing: 4) {
                ForEach(0..<steps.count, id: \.self) { i in
                    Capsule().fill(cancelled ? Color.red.opacity(0.7) : (i < step ? sun : Color.white.opacity(0.18)))
                        .frame(height: 5)
                }
            }
            HStack(spacing: 4) {
                ForEach(0..<steps.count, id: \.self) { i in
                    Text(steps[i]).font(.system(size: 10, weight: i + 1 == step ? .bold : .regular))
                        .foregroundColor(i < step ? .white : .white.opacity(0.45))
                        .frame(maxWidth: .infinity)
                }
            }
        }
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
            StepsBar(step: state.step, cancelled: state.status == "cancelled")
            HStack {
                Text(attrs.service).font(.system(size: 11)).foregroundColor(.white.opacity(0.55)).lineLimit(1)
                Spacer()
                Text("مركار · \(attrs.code)").font(.system(size: 11, weight: .semibold)).foregroundColor(sun.opacity(0.9))
            }
        }
        .padding(16)
    }
}

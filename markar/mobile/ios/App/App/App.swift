// The app starts from AppDelegate (@main) and SceneDelegate, with UIKit only.
// It used to be a SwiftUI App struct, but an app built with Xcode 26 that uses SwiftUI that way links
// SwiftUICore, which only exists on iOS 18 and later, so it crashed at launch on iOS 16 and 17.

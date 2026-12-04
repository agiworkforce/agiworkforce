import Foundation
import React
import UIKit

// Reports how far a header must move its leading and trailing items to clear
// the close, minimise and resize controls iPadOS 26 draws in the corner of a
// resizable window. UIKit measures this as the safe area adapted to the
// window's corners; the plain safe area is already applied by the app, so only
// the difference is returned. Zero before iOS 26 and whenever the window shows
// no controls (full screen, iPhone).
@objc(AGIWindowControls)
final class AGIWindowControls: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(getInsets:reject:)
  func getInsets(
    _ resolve: @escaping RCTPromiseResolveBlock,
    reject _: @escaping RCTPromiseRejectBlock
  ) {
    // Views and their layout regions may only be read on the main thread.
    DispatchQueue.main.async {
      resolve(Self.currentInsets())
    }
  }

  private static let zero: [String: Double] = ["top": 0, "leading": 0, "trailing": 0]

  private static func keyWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let active = scenes.filter { $0.activationState == .foregroundActive }
    for scene in active + scenes {
      if let window = scene.windows.first(where: { $0.isKeyWindow }) ?? scene.windows.first {
        return window
      }
    }
    return nil
  }

  private static func currentInsets() -> [String: Double] {
    guard #available(iOS 26.0, *) else { return zero }
    guard let view = keyWindow()?.rootViewController?.view else { return zero }
    // Only iPad windows carry these controls; an iPhone's corner-adapted region
    // is not something a header should move for.
    guard view.traitCollection.userInterfaceIdiom == .pad else { return zero }

    let adapted = view.directionalEdgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
    let safe = view.safeAreaInsets
    let rightToLeft = view.effectiveUserInterfaceLayoutDirection == .rightToLeft
    let safeLeading = rightToLeft ? safe.right : safe.left
    let safeTrailing = rightToLeft ? safe.left : safe.right

    return [
      "top": Double(max(0, adapted.top - safe.top)),
      "leading": Double(max(0, adapted.leading - safeLeading)),
      "trailing": Double(max(0, adapted.trailing - safeTrailing)),
    ]
  }
}

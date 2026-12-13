import Foundation
import React
import UIKit

// Hardware-keyboard commands: New Chat (Command-N), Send Message (Return) and
// Escape, which stops a streaming reply or closes the drawer or sheet on top.
//
// They live in the main menu, built by the app delegate, for two reasons. The
// app delegate ends every responder chain, so the commands still fire when no
// view is first responder. And from iPadOS 26 the menu bar is where iPad lists
// an app's shortcuts (iPadOS 18 and earlier show the same commands in the
// Command-hold overlay).
//
// JavaScript owns every decision it can make: whether a new chat can start,
// what Escape would do now, the localized titles, and what Return does in the
// composer. Native code decides only what has to be known when the key goes
// down, because a command that runs swallows the key: Return and Escape are
// declined while an input method is composing text (marked text), and Return
// is declined outside the chat composer, so the text view inserts a new line
// or submits its own field as before. New Chat, and Escape when it would stop
// the reply, are declined while a modal is presented over the app. The
// software keyboard never produces key commands, so touch typing is unchanged.
@objc(AGIKeyCommands)
final class AGIKeyCommands: RCTEventEmitter {
  static let eventName = "AGIKeyCommands.command"

  enum Command: String {
    case newChat
    case send
    case escape
  }

  // All state below is read and written on the main thread only.
  private static weak var observer: AGIKeyCommands?
  private static var titles: [String: String] = [:]
  private static var newChatEnabled = false
  private static var escapeAction: String?
  private static var composerIdentifier: String?
  private static weak var probedFirstResponder: UIResponder?

  private static let ownActions: Set<Selector> = [
    #selector(AppDelegate.agiKeyCommandNewChat(_:)),
    #selector(AppDelegate.agiKeyCommandSend(_:)),
    #selector(AppDelegate.agiKeyCommandEscape(_:)),
  ]
  private static let menuIdentifier = UIMenu.Identifier("com.agiworkforce.app.menu.chat")
  private static let replyMenuIdentifier = UIMenu.Identifier("com.agiworkforce.app.menu.reply")

  override static func requiresMainQueueSetup() -> Bool { false }

  override func supportedEvents() -> [String]! { [Self.eventName] }

  override func startObserving() {
    DispatchQueue.main.async { Self.observer = self }
  }

  override func stopObserving() {
    DispatchQueue.main.async {
      if Self.observer === self { Self.observer = nil }
    }
  }

  @objc(update:)
  func update(_ state: NSDictionary) {
    let titles = (state["titles"] as? [String: String]) ?? [:]
    let newChat = (state["newChat"] as? Bool) ?? false
    let escape = state["escape"] as? String
    let composer = state["composer"] as? String
    DispatchQueue.main.async {
      // The instance JavaScript updates is the one it listens to.
      Self.observer = self
      let titlesChanged = titles != Self.titles
      Self.titles = titles
      Self.newChatEnabled = newChat
      Self.escapeAction = escape
      Self.composerIdentifier = composer
      if titlesChanged {
        UIMenuSystem.main.setNeedsRebuild()
      } else {
        UIMenuSystem.main.setNeedsRevalidate()
      }
    }
  }

  // MARK: - Main menu

  static func buildMenu(with builder: UIMenuBuilder) {
    guard builder.system == .main else { return }
    guard
      let newChatTitle = titles[Command.newChat.rawValue],
      let sendTitle = titles[Command.send.rawValue],
      let stopTitle = titles["stop"]
    else {
      // JavaScript has not sent the localized titles yet; update(_:) rebuilds.
      return
    }

    let newChat = UIKeyCommand(
      title: newChatTitle,
      action: #selector(AppDelegate.agiKeyCommandNewChat(_:)),
      input: "n",
      modifierFlags: .command
    )
    newChat.discoverabilityTitle = newChatTitle

    let send = UIKeyCommand(
      title: sendTitle,
      action: #selector(AppDelegate.agiKeyCommandSend(_:)),
      input: "\r",
      modifierFlags: []
    )
    send.discoverabilityTitle = sendTitle
    // Return in a text view is text input, which the system otherwise handles
    // before any key command. Shift-Return carries a modifier, never matches,
    // and still inserts a new line.
    send.wantsPriorityOverSystemBehavior = true

    let escape = UIKeyCommand(
      title: stopTitle,
      action: #selector(AppDelegate.agiKeyCommandEscape(_:)),
      input: UIKeyCommand.inputEscape,
      modifierFlags: []
    )
    escape.discoverabilityTitle = stopTitle
    escape.wantsPriorityOverSystemBehavior = true

    let newChatGroup = UIMenu(
      title: "", identifier: menuIdentifier, options: .displayInline, children: [newChat])
    let replyGroup = UIMenu(
      title: "", identifier: replyMenuIdentifier, options: .displayInline, children: [send, escape])

    if builder.menu(for: .file) != nil {
      builder.insertChild(newChatGroup, atStartOfMenu: .file)
      builder.insertChild(replyGroup, atEndOfMenu: .file)
    } else {
      builder.replaceChildren(ofMenu: .root) { $0 + [newChatGroup, replyGroup] }
    }
  }

  static func validate(_ command: UICommand) {
    guard command.action == #selector(AppDelegate.agiKeyCommandEscape(_:)) else { return }
    let key = escapeAction == "close" ? "close" : "stop"
    if let title = titles[key] {
      command.title = title
      command.discoverabilityTitle = title
    }
  }

  // nil when the action is not one of ours. With no JavaScript listening, a
  // claimed key would do nothing, so every key keeps its system behaviour.
  static func canPerform(_ action: Selector) -> Bool? {
    guard ownActions.contains(action) else { return nil }
    guard observer != nil else { return false }
    switch action {
    case #selector(AppDelegate.agiKeyCommandNewChat(_:)):
      return newChatEnabled && !isPresentingOverApp()
    case #selector(AppDelegate.agiKeyCommandSend(_:)):
      guard let composerIdentifier else { return false }
      let responder = currentFirstResponder()
      return !isComposing(responder) && isInside(responder, identifier: composerIdentifier)
    case #selector(AppDelegate.agiKeyCommandEscape(_:)):
      guard let action = escapeAction, !isComposing(currentFirstResponder()) else { return false }
      // A modal JavaScript registered no Escape for covers the chat, so Escape
      // must not stop the reply underneath it.
      return action == "close" || !isPresentingOverApp()
    default:
      return nil
    }
  }

  static func perform(_ command: Command) {
    guard let observer else { return }
    var body: [String: Any] = ["command": command.rawValue]
    // The text change React Native reports for the last keystroke can reach
    // JavaScript after this event, so Return carries what the composer holds
    // now and JavaScript acts once its own copy has caught up.
    if command == .send, let input = currentFirstResponder() as? UITextInput,
      let all = input.textRange(from: input.beginningOfDocument, to: input.endOfDocument)
    {
      body["text"] = input.text(in: all) ?? ""
    }
    observer.sendEvent(withName: eventName, body: body)
  }

  // MARK: - First responder

  // With no target, UIKit delivers an action to the first responder, so the
  // probe learns which object that is without walking the view hierarchy.
  private static func currentFirstResponder() -> UIResponder? {
    probedFirstResponder = nil
    UIApplication.shared.sendAction(
      #selector(UIResponder.agiKeyCommandsReportFirstResponder(_:)), to: nil, from: nil, for: nil)
    defer { probedFirstResponder = nil }
    return probedFirstResponder
  }

  fileprivate static func reportFirstResponder(_ responder: UIResponder) {
    probedFirstResponder = responder
  }

  private static func isComposing(_ responder: UIResponder?) -> Bool {
    guard let input = responder as? UITextInput else { return false }
    return input.markedTextRange != nil
  }

  // A React Native Modal, a modal route or a system sheet is presented over
  // the app; New Chat would navigate underneath it.
  private static func isPresentingOverApp() -> Bool {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard
      let root = scenes.flatMap({ $0.windows }).first(where: { $0.isKeyWindow })?
        .rootViewController
    else { return false }
    return hasPresentation(root)
  }

  private static func hasPresentation(_ controller: UIViewController) -> Bool {
    if controller.presentedViewController != nil { return true }
    return controller.children.contains(where: hasPresentation)
  }

  // React Native sets a component's testID as the accessibility identifier of
  // its host view or of the text view inside it.
  private static func isInside(_ responder: UIResponder?, identifier: String) -> Bool {
    var view = responder as? UIView
    while let current = view {
      if current.accessibilityIdentifier == identifier { return true }
      view = current.superview
    }
    return false
  }
}

extension UIResponder {
  @objc fileprivate func agiKeyCommandsReportFirstResponder(_ sender: Any?) {
    AGIKeyCommands.reportFirstResponder(self)
  }
}

extension AppDelegate {
  override func buildMenu(with builder: UIMenuBuilder) {
    super.buildMenu(with: builder)
    AGIKeyCommands.buildMenu(with: builder)
  }

  override func validate(_ command: UICommand) {
    super.validate(command)
    AGIKeyCommands.validate(command)
  }

  override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
    if let decision = AGIKeyCommands.canPerform(action) { return decision }
    return super.canPerformAction(action, withSender: sender)
  }

  @objc func agiKeyCommandNewChat(_ sender: Any?) {
    AGIKeyCommands.perform(.newChat)
  }

  @objc func agiKeyCommandSend(_ sender: Any?) {
    AGIKeyCommands.perform(.send)
  }

  @objc func agiKeyCommandEscape(_ sender: Any?) {
    AGIKeyCommands.perform(.escape)
  }
}

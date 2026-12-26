// The part of AGI Quick Write that only macOS can do: notice a held key, read the
// focused text field, put text there, and quiet other audio while someone speaks.
//
// It reads one JSON request per line on stdin and writes one JSON reply per line
// on stdout, matched by "id". Between replies it writes events, which carry
// "event" and no "id".
//
// What a person types never leaves this process. The tap reports which of the
// watched modifier keys are held, that some other key or a mouse button was
// pressed while one was held, and Escape while the app asked for it. It names no
// other key and keeps none.
//
// It decides nothing. Which app may be typed into, and whether a window may be
// read, is settled in the app before a request reaches here. Two rules are held
// here as well because only this process can see them: a field macOS marks as
// secure is never read or typed into, and text read from a window skips every
// secure field in it.

import AppKit
import ApplicationServices
import Carbon
import CoreAudio
import Foundation
import AVFoundation
import Speech

struct Failure: Error {
  let code: String
  let message: String
}

// MARK: - Replies

let outputLock = NSLock()

func send(_ payload: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: payload, options: []) else { return }
  outputLock.lock()
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data([0x0A]))
  outputLock.unlock()
}

// MARK: - Keys

/// Marks events this process makes, so its own tap lets them through unread.
let ownEventMark: Int64 = 0x4147_4951

struct WatchedKey {
  let name: String
  let code: Int64
  let deviceFlag: UInt64
}

/// The right-hand modifiers have their own key codes and device flags; the
/// ordinary flags cannot tell Right Command from Left Command.
let watchableKeys: [WatchedKey] = [
  WatchedKey(name: "right-command", code: 54, deviceFlag: 0x10),
  WatchedKey(name: "right-option", code: 61, deviceFlag: 0x40),
  WatchedKey(name: "right-control", code: 62, deviceFlag: 0x2000),
  WatchedKey(name: "right-shift", code: 60, deviceFlag: 0x04),
  WatchedKey(name: "fn", code: 63, deviceFlag: UInt64(CGEventFlags.maskSecondaryFn.rawValue)),
]

let escapeKeyCode: Int64 = 53

final class KeyWatch {
  private var tap: CFMachPort?
  private var watched: [WatchedKey] = []
  private var held: [String] = []
  private var escapeWanted = false
  private var optionStripped = false

  var isListening: Bool {
    guard let tap else { return false }
    return CGEvent.tapIsEnabled(tap: tap)
  }

  func watch(_ names: [String]) throws {
    watched = watchableKeys.filter { names.contains($0.name) }
    held = []
    if watched.isEmpty {
      stop()
      return
    }
    try start()
  }

  func wantEscape(_ wanted: Bool) { escapeWanted = wanted }

  /// While the typing field is open and its key is still down, letters arrive
  /// with Option held and would come out as accents.
  func stripOption(_ stripped: Bool) { optionStripped = stripped }

  private func start() throws {
    if let tap {
      CGEvent.tapEnable(tap: tap, enable: true)
      return
    }
    let types: [CGEventType] = [
      .flagsChanged, .keyDown, .leftMouseDown, .rightMouseDown, .otherMouseDown,
    ]
    let mask = types.reduce(CGEventMask(0)) { $0 | (CGEventMask(1) << $1.rawValue) }
    guard
      let made = CGEvent.tapCreate(
        tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap,
        eventsOfInterest: mask,
        callback: { _, type, event, info in
          guard let info else { return Unmanaged.passUnretained(event) }
          let watch = Unmanaged<KeyWatch>.fromOpaque(info).takeUnretainedValue()
          return watch.handle(type, event)
        }, userInfo: Unmanaged.passUnretained(self).toOpaque())
    else {
      throw Failure(
        code: "permission", message: "macOS did not let this app notice a held key.")
    }
    tap = made
    CFRunLoopAddSource(
      CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, made, 0), .commonModes)
    CGEvent.tapEnable(tap: made, enable: true)
  }

  private func stop() {
    guard let tap else { return }
    CGEvent.tapEnable(tap: tap, enable: false)
    CFMachPortInvalidate(tap)
    self.tap = nil
  }

  private func handle(_ type: CGEventType, _ event: CGEvent) -> Unmanaged<CGEvent>? {
    let unchanged = Unmanaged.passUnretained(event)
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
      if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
      // A release may have been missed while the tap was off.
      if !held.isEmpty {
        held = []
        send(["event": "keys", "held": []])
      }
      return unchanged
    }
    if event.getIntegerValueField(.eventSourceUserData) == ownEventMark { return unchanged }

    switch type {
    case .flagsChanged:
      let code = event.getIntegerValueField(.keyboardEventKeycode)
      let flags = event.flags.rawValue
      if watched.contains(where: { $0.code == code }) {
        let now = watched.filter { flags & $0.deviceFlag != 0 }.map(\.name)
        if now != held {
          held = now
          send(["event": "keys", "held": now])
        }
      } else if !held.isEmpty {
        send(["event": "other"])
      }
    case .keyDown:
      let code = event.getIntegerValueField(.keyboardEventKeycode)
      if escapeWanted && code == escapeKeyCode {
        send(["event": "escape"])
        return nil
      }
      if !held.isEmpty {
        if optionStripped {
          event.flags.remove(.maskAlternate)
          event.flags = CGEventFlags(rawValue: event.flags.rawValue & ~UInt64(0x60))
          return Unmanaged.passUnretained(event)
        }
        send(["event": "other"])
      }
    case .leftMouseDown, .rightMouseDown, .otherMouseDown:
      if !held.isEmpty && !optionStripped { send(["event": "other"]) }
    default:
      break
    }
    return unchanged
  }
}

let keyWatch = KeyWatch()

// MARK: - The focused field

func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func text(_ element: AXUIElement, _ name: String) -> String? {
  attribute(element, name) as? String
}

func element(_ parent: AXUIElement, _ name: String) -> AXUIElement? {
  guard let value = attribute(parent, name), CFGetTypeID(value) == AXUIElementGetTypeID() else {
    return nil
  }
  return (value as! AXUIElement)
}

func isSecure(_ field: AXUIElement) -> Bool {
  text(field, kAXSubroleAttribute as String) == (kAXSecureTextFieldSubrole as String)
}

func isSettable(_ field: AXUIElement, _ name: String) -> Bool {
  var settable = DarwinBoolean(false)
  return AXUIElementIsAttributeSettable(field, name as CFString, &settable) == .success
    && settable.boolValue
}

let textRoles: Set<String> = [
  kAXTextFieldRole as String, kAXTextAreaRole as String, kAXComboBoxRole as String,
]

/// "yes" and "no" are what the app said. "unknown" is an app that answers
/// nothing about its focus, which is common and is not the same as "no".
func editability(_ field: AXUIElement?) -> String {
  guard let field, let role = text(field, kAXRoleAttribute as String) else { return "unknown" }
  if textRoles.contains(role) {
    // A read-only text view still has a text role; only its value says so.
    return isSettable(field, kAXValueAttribute as String)
      || isSettable(field, kAXSelectedTextAttribute as String)
      || isSettable(field, kAXSelectedTextRangeAttribute as String) ? "yes" : "no"
  }
  if element(field, "AXHighestEditableAncestor") != nil || element(field, "AXEditableAncestor") != nil
  {
    return "yes"
  }
  if isSettable(field, kAXSelectedTextAttribute as String) { return "yes" }
  return "no"
}

/// Terminals drawn by a web view (Visual Studio Code, Hyper and others) use
/// xterm.js, whose input carries this class.
func isWebTerminal(_ field: AXUIElement) -> Bool {
  let classes = attribute(field, "AXDOMClassList") as? [String] ?? []
  return classes.contains { $0.hasPrefix("xterm") }
}

let shellNames: Set<String> = [
  "sh", "bash", "zsh", "fish", "nu", "tcsh", "csh", "ksh", "dash", "pwsh", "elvish", "xonsh",
  "login",
]

/// Whether this app started a shell on a terminal of its own, which is what a
/// terminal emulator does whatever it is called. A web field is left out: an
/// editor with a terminal pane also starts shells, and its text fields are not
/// the pane.
func startedShell(_ pid: Int32) -> Bool {
  var name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL]
  var size = 0
  guard sysctl(&name, 3, nil, &size, nil, 0) == 0, size > 0 else { return false }
  let capacity = size / MemoryLayout<kinfo_proc>.stride + 64
  var processes = [kinfo_proc](repeating: kinfo_proc(), count: capacity)
  size = capacity * MemoryLayout<kinfo_proc>.stride
  guard sysctl(&name, 3, &processes, &size, nil, 0) == 0 else { return false }
  let count = size / MemoryLayout<kinfo_proc>.stride
  return processes.prefix(count).contains { entry in
    guard entry.kp_eproc.e_ppid == pid, entry.kp_eproc.e_tdev != -1 else { return false }
    var command = entry.kp_proc.p_comm
    let called = withUnsafePointer(to: &command) {
      $0.withMemoryRebound(to: CChar.self, capacity: Int(MAXCOMLEN) + 1) { String(cString: $0) }
    }
    return shellNames.contains(called.hasPrefix("-") ? String(called.dropFirst()) : called)
  }
}

func isTerminalField(_ field: AXUIElement?, _ pid: Int32) -> Bool {
  guard let field else { return startedShell(pid) }
  if isWebTerminal(field) { return true }
  if attribute(field, "AXDOMClassList") != nil || attribute(field, "AXDOMIdentifier") != nil {
    return false
  }
  return startedShell(pid)
}

func secureInputOwner() -> Int32? {
  guard let session = CGSessionCopyCurrentDictionary() as? [String: Any],
    let owner = session["kCGSSessionSecureInputPID"] as? NSNumber
  else {
    return nil
  }
  return owner.int32Value
}

/// Electron and Chromium build their accessibility tree only when something
/// asks. These two attributes are how each is asked.
func wakeAccessibility(_ app: AXUIElement) {
  AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
}

func focusedField(_ app: AXUIElement) -> AXUIElement? {
  if let field = element(app, kAXFocusedUIElementAttribute as String) { return field }
  wakeAccessibility(app)
  Thread.sleep(forTimeInterval: 0.12)
  return element(app, kAXFocusedUIElementAttribute as String)
}

func webAddress(from field: AXUIElement?, window: AXUIElement?) -> String? {
  var current = field
  var steps = 0
  while let here = current, steps < 60 {
    if text(here, kAXRoleAttribute as String) == "AXWebArea" {
      if let url = attribute(here, kAXURLAttribute as String) as? URL { return url.absoluteString }
      if let url = text(here, kAXURLAttribute as String) { return url }
    }
    current = element(here, kAXParentAttribute as String)
    steps += 1
  }
  guard let window else { return nil }
  return text(window, kAXDocumentAttribute as String)
}

let maximumSelection = 20_000

func frontApplication() -> NSRunningApplication? {
  NSWorkspace.shared.frontmostApplication
}

/// Answered from what macOS already holds, without asking the app anything.
func frontReading() -> [String: Any] {
  guard let front = frontApplication() else { return [:] }
  var reading: [String: Any] = [
    "app": front.localizedName ?? "", "pid": Int(front.processIdentifier),
  ]
  if let bundle = front.bundleIdentifier { reading["bundleId"] = bundle }
  let secure = IsSecureEventInputEnabled()
  let holder = secure ? secureInputOwner() : nil
  reading["secure"] = secure && (holder == nil || holder == front.processIdentifier)
  return reading
}

func focusReading() throws -> [String: Any] {
  guard let front = frontApplication() else {
    throw Failure(code: "no-front-app", message: "No app is in front.")
  }
  let pid = front.processIdentifier
  var reading: [String: Any] = [
    "app": front.localizedName ?? "", "pid": Int(pid),
  ]
  if let bundle = front.bundleIdentifier { reading["bundleId"] = bundle }
  let holder = IsSecureEventInputEnabled() ? secureInputOwner() : nil
  let secureEntry = IsSecureEventInputEnabled() && (holder == nil || holder == pid)

  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 0.6)
  let field = focusedField(app)
  if let field { AXUIElementSetMessagingTimeout(field, 0.6) }
  let window = element(app, kAXFocusedWindowAttribute as String)
  let secure = secureEntry || (field.map(isSecure) ?? false)
  reading["secure"] = secure
  reading["editable"] = secure ? "no" : editability(field)
  reading["terminal"] = isTerminalField(field, pid)
  if let title = window.flatMap({ text($0, kAXTitleAttribute as String) }) {
    reading["window"] = String(title.prefix(300))
  }
  if let address = webAddress(from: field, window: window) { reading["address"] = address }
  if !secure, let field, let selected = text(field, kAXSelectedTextAttribute as String),
    !selected.isEmpty
  {
    reading["selection"] = String(selected.prefix(maximumSelection))
    reading["selectionCut"] = selected.count > maximumSelection
  }
  return reading
}

/// The words a person can see in the focused window. Bounded in characters,
/// elements and time, because some apps expose tens of thousands of elements.
func windowText(maximum: Int) throws -> [String: Any] {
  guard let front = frontApplication() else {
    throw Failure(code: "no-front-app", message: "No app is in front.")
  }
  let app = AXUIElementCreateApplication(front.processIdentifier)
  AXUIElementSetMessagingTimeout(app, 0.4)
  if element(app, kAXFocusedUIElementAttribute as String) == nil { wakeAccessibility(app) }
  guard let window = element(app, kAXFocusedWindowAttribute as String) else {
    throw Failure(code: "no-window", message: "This app does not share its window's text.")
  }
  let deadline = Date().addingTimeInterval(1.5)
  var queue: [AXUIElement] = [window]
  var next = 0
  var seen = Set<String>()
  var lines: [String] = []
  var length = 0
  while next < queue.count, next < 6_000, length < maximum, Date() < deadline {
    let here = queue[next]
    next += 1
    if isSecure(here) { continue }
    let role = text(here, kAXRoleAttribute as String) ?? ""
    if role == (kAXMenuBarRole as String) || role == (kAXScrollBarRole as String) { continue }
    if role == (kAXStaticTextRole as String) || textRoles.contains(role) {
      if let value = text(here, kAXValueAttribute as String) {
        let line = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if !line.isEmpty && seen.insert(line).inserted {
          let kept = String(line.prefix(maximum - length))
          lines.append(kept)
          length += kept.count + 1
        }
      }
      if role != (kAXTextAreaRole as String) { continue }
    }
    if let children = attribute(here, kAXVisibleChildrenAttribute as String) as? [AXUIElement],
      !children.isEmpty
    {
      queue.append(contentsOf: children)
    } else if let children = attribute(here, kAXChildrenAttribute as String) as? [AXUIElement] {
      queue.append(contentsOf: children)
    }
  }
  return [
    "pid": Int(front.processIdentifier), "text": lines.joined(separator: "\n"),
    "cut": next < queue.count,
  ]
}

// MARK: - Putting text in

func source() throws -> CGEventSource {
  guard let made = CGEventSource(stateID: .privateState) else {
    throw Failure(code: "permission", message: "macOS did not let this app type.")
  }
  made.userData = ownEventMark
  return made
}

func requireFront(_ pid: Int32) throws {
  guard let front = frontApplication(), front.processIdentifier == pid else {
    throw Failure(code: "focus-moved", message: "Another app came to the front.")
  }
  let holder = IsSecureEventInputEnabled() ? secureInputOwner() : nil
  if IsSecureEventInputEnabled() && (holder == nil || holder == pid) {
    throw Failure(code: "secure", message: "A password is being asked for.")
  }
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 0.4)
  if let field = element(app, kAXFocusedUIElementAttribute as String), isSecure(field) {
    throw Failure(code: "secure", message: "A password is being asked for.")
  }
}

func postKey(_ code: CGKeyCode, flags: CGEventFlags) throws {
  let made = try source()
  guard let down = CGEvent(keyboardEventSource: made, virtualKey: code, keyDown: true),
    let up = CGEvent(keyboardEventSource: made, virtualKey: code, keyDown: false)
  else {
    throw Failure(code: "failed", message: "macOS did not make the keystroke.")
  }
  down.flags = flags
  up.flags = flags
  down.post(tap: .cgSessionEventTap)
  Thread.sleep(forTimeInterval: 0.02)
  up.post(tap: .cgSessionEventTap)
}

func typeLine(_ line: String, into pid: Int32) throws {
  let made = try source()
  let units = Array(line.utf16)
  var index = 0
  var sinceCheck = 0
  while index < units.count {
    var end = min(index + 16, units.count)
    // Never split a surrogate pair: half of one is not a character.
    if end < units.count && UTF16.isLeadSurrogate(units[end - 1]) { end -= 1 }
    let chunk = Array(units[index..<end])
    guard let down = CGEvent(keyboardEventSource: made, virtualKey: 0, keyDown: true),
      let up = CGEvent(keyboardEventSource: made, virtualKey: 0, keyDown: false)
    else {
      throw Failure(code: "failed", message: "macOS did not make the keystroke.")
    }
    down.flags = []
    up.flags = []
    down.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
    up.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
    down.post(tap: .cgSessionEventTap)
    up.post(tap: .cgSessionEventTap)
    Thread.sleep(forTimeInterval: 0.008)
    index = end
    sinceCheck += 1
    if sinceCheck == 4 {
      sinceCheck = 0
      guard frontApplication()?.processIdentifier == pid else {
        throw Failure(code: "focus-moved", message: "Another app came to the front.")
      }
    }
  }
}

typealias HeldItem = [(type: NSPasteboard.PasteboardType, data: Data)]

let clipboardLock = NSLock()
var clipboardHeld: (items: [HeldItem], change: Int)? = nil

/// Clipboard managers leave alone an item marked this way.
let transientTypes = [
  NSPasteboard.PasteboardType("org.nspasteboard.TransientType"),
  NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"),
]

func holdClipboard() -> [HeldItem] {
  (NSPasteboard.general.pasteboardItems ?? []).map { item in
    item.types.compactMap { type in item.data(forType: type).map { (type: type, data: $0) } }
  }
}

func giveClipboardBack() {
  clipboardLock.lock()
  defer { clipboardLock.unlock() }
  guard let held = clipboardHeld else { return }
  clipboardHeld = nil
  let board = NSPasteboard.general
  // Someone copied something since: theirs is newer than what was held.
  guard board.changeCount == held.change else { return }
  board.clearContents()
  let items: [NSPasteboardItem] = held.items.filter { !$0.isEmpty }.map { entries in
    let item = NSPasteboardItem()
    for entry in entries { item.setData(entry.data, forType: entry.type) }
    return item
  }
  if !items.isEmpty { board.writeObjects(items) }
}

func pasteText(_ value: String) throws {
  let held = holdClipboard()
  let board = NSPasteboard.general
  board.clearContents()
  let item = NSPasteboardItem()
  item.setString(value, forType: .string)
  for type in transientTypes { item.setData(Data(), forType: type) }
  guard board.writeObjects([item]) else {
    throw Failure(code: "failed", message: "The text could not be handed to the app.")
  }
  clipboardLock.lock()
  clipboardHeld = (items: held, change: board.changeCount)
  clipboardLock.unlock()
  defer { giveClipboardBack() }
  try postKey(9, flags: .maskCommand)
  // The app reads the clipboard when it handles the paste, not when it is sent.
  Thread.sleep(forTimeInterval: 0.35)
}

/// For an app that answers nothing about its selection. The clipboard is put
/// back, and an item a password manager hid is never handed on.
func copySelection(from pid: Int32) throws -> [String: Any] {
  try requireFront(pid)
  let held = holdClipboard()
  let board = NSPasteboard.general
  board.clearContents()
  let emptied = board.changeCount
  try postKey(8, flags: .maskCommand)
  let deadline = Date().addingTimeInterval(0.5)
  while board.changeCount == emptied, Date() < deadline { Thread.sleep(forTimeInterval: 0.02) }
  var found: String? = nil
  let types = board.pasteboardItems?.flatMap(\.types) ?? []
  if board.changeCount != emptied, !types.contains(transientTypes[1]) {
    found = board.string(forType: .string)
  }
  clipboardLock.lock()
  clipboardHeld = (items: held, change: board.changeCount)
  clipboardLock.unlock()
  giveClipboardBack()
  guard let found, !found.isEmpty else { return [:] }
  return [
    "selection": String(found.prefix(maximumSelection)),
    "selectionCut": found.count > maximumSelection,
  ]
}

let longestTypedText = 160

func insert(_ value: String, into pid: Int32) throws -> [String: Any] {
  try requireFront(pid)
  // A typed line break is the Return key, which sends a chat message or submits
  // a form. Pasting puts the break in the text instead.
  if value.contains("\n") || value.utf16.count > longestTypedText {
    try pasteText(value)
    return ["how": "pasted"]
  }
  try typeLine(value, into: pid)
  return ["how": "typed"]
}

// MARK: - Other audio

func audioDevice(_ selector: AudioObjectPropertySelector) -> AudioDeviceID? {
  var address = AudioObjectPropertyAddress(
    mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  var device = AudioDeviceID(0)
  var size = UInt32(MemoryLayout<AudioDeviceID>.size)
  let status = AudioObjectGetPropertyData(
    AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &device)
  return status == noErr && device != 0 ? device : nil
}

func audioFlag(
  _ device: AudioDeviceID, _ selector: AudioObjectPropertySelector,
  _ scope: AudioObjectPropertyScope
) -> UInt32? {
  var address = AudioObjectPropertyAddress(
    mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  guard AudioObjectHasProperty(device, &address) else { return nil }
  var value = UInt32(0)
  var size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(device, &address, 0, nil, &size, &value) == noErr ? value : nil
}

func setMute(_ device: AudioDeviceID, _ muted: Bool) -> Bool {
  var address = AudioObjectPropertyAddress(
    mSelector: kAudioDevicePropertyMute, mScope: kAudioDevicePropertyScopeOutput,
    mElement: kAudioObjectPropertyElementMain)
  var settable = DarwinBoolean(false)
  guard AudioObjectHasProperty(device, &address),
    AudioObjectIsPropertySettable(device, &address, &settable) == noErr, settable.boolValue
  else { return false }
  var value = UInt32(muted ? 1 : 0)
  return AudioObjectSetPropertyData(
    device, &address, 0, nil, UInt32(MemoryLayout<UInt32>.size), &value) == noErr
}

let muteLock = NSLock()
var mutedDevice: AudioDeviceID? = nil

/// A microphone already in use means a call or a recording, and muting it would
/// cut off the person at the other end.
func muteOthers() -> [String: Any] {
  muteLock.lock()
  defer { muteLock.unlock() }
  if mutedDevice != nil { return ["muted": true] }
  if let input = audioDevice(kAudioHardwarePropertyDefaultInputDevice),
    audioFlag(input, kAudioDevicePropertyDeviceIsRunningSomewhere, kAudioObjectPropertyScopeGlobal)
      == 1
  {
    return ["muted": false, "why": "microphone-in-use"]
  }
  guard let output = audioDevice(kAudioHardwarePropertyDefaultOutputDevice) else {
    return ["muted": false, "why": "no-output"]
  }
  if audioFlag(output, kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput) == 1 {
    return ["muted": false, "why": "already-muted"]
  }
  guard setMute(output, true) else { return ["muted": false, "why": "not-supported"] }
  mutedDevice = output
  return ["muted": true]
}

func unmuteOthers() {
  muteLock.lock()
  defer { muteLock.unlock() }
  guard let device = mutedDevice else { return }
  mutedDevice = nil
  _ = setMute(device, false)
}

// MARK: - Apps on this computer

func applications() -> [[String: String]] {
  let manager = FileManager.default
  let home = manager.homeDirectoryForCurrentUser.path
  let folders = [
    "/Applications", "/Applications/Utilities", "/System/Applications",
    "/System/Applications/Utilities", "\(home)/Applications",
  ]
  var found: [String: String] = [:]
  for folder in folders {
    for name in (try? manager.contentsOfDirectory(atPath: folder)) ?? [] where name.hasSuffix(".app") {
      let path = "\(folder)/\(name)"
      guard let bundle = Bundle(path: path)?.bundleIdentifier else { continue }
      found[bundle] = manager.displayName(atPath: path)
    }
  }
  for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular {
    if let bundle = app.bundleIdentifier, found[bundle] == nil {
      found[bundle] = app.localizedName ?? bundle
    }
  }
  return found.map { ["bundleId": $0.key, "name": $0.value] }
}

// MARK: - Speech on this computer

/// Turns speech into text without the audio leaving this computer. macOS 26 and
/// later carry the recogniser; it needs no permission of its own because the
/// app hands it sound the person already allowed the microphone for.
@available(macOS 26.0, *)
actor DeviceSpeech {
  private let analyzer: SpeechAnalyzer
  private let transcriber: SpeechTranscriber
  private let input: AsyncStream<AnalyzerInput>.Continuation
  private let format: AVAudioFormat
  private var settled = ""
  private var reader: Task<Void, Error>? = nil

  static func locale(for language: String) async -> Locale? {
    let wanted = language.isEmpty ? Locale.current : Locale(identifier: language)
    return await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
  }

  static func status(_ language: String) async -> String {
    guard SpeechTranscriber.isAvailable, let locale = await locale(for: language) else {
      return "unavailable"
    }
    let installed = await SpeechTranscriber.installedLocales.map { $0.identifier(.bcp47) }
    return installed.contains(locale.identifier(.bcp47)) ? "ready" : "downloadable"
  }

  static func install(_ language: String) async throws {
    guard let locale = await locale(for: language) else {
      throw Failure(code: "unavailable", message: "This Mac cannot recognise that language.")
    }
    let module = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
      try await request.downloadAndInstall()
    }
  }

  init(language: String, heard: @escaping @Sendable (String) -> Void) async throws {
    guard await DeviceSpeech.status(language) == "ready",
      let locale = await DeviceSpeech.locale(for: language)
    else {
      throw Failure(code: "unavailable", message: "This Mac cannot recognise that language yet.")
    }
    transcriber = SpeechTranscriber(
      locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults],
      attributeOptions: [])
    guard
      let best = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]),
      best.commonFormat == .pcmFormatInt16, best.sampleRate == 16_000, best.channelCount == 1
    else {
      throw Failure(code: "unavailable", message: "This Mac's recogniser needs another format.")
    }
    format = best
    analyzer = SpeechAnalyzer(modules: [transcriber])
    let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
    input = continuation
    try await analyzer.start(inputSequence: stream)
    reader = Task { [transcriber] in
      for try await result in transcriber.results {
        let words = String(result.text.characters)
        let all = self.take(words, final: result.isFinal)
        heard(all)
      }
    }
  }

  private func take(_ words: String, final: Bool) -> String {
    if final {
      settled += words
      return settled
    }
    return settled + words
  }

  func hear(_ samples: Data) {
    let frames = AVAudioFrameCount(samples.count / 2)
    guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames),
      let channel = buffer.int16ChannelData
    else { return }
    buffer.frameLength = frames
    samples.copyBytes(
      to: UnsafeMutableRawBufferPointer(start: channel[0], count: Int(frames) * 2))
    input.yield(AnalyzerInput(buffer: buffer))
  }

  func finish() async throws -> String {
    input.finish()
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    try await reader?.value
    return settled.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  func cancel() async {
    input.finish()
    reader?.cancel()
    await analyzer.cancelAndFinishNow()
  }
}

/// Speech requests run one after another, apart from the others: audio keeps
/// arriving while an app is slow to answer a question about its window.
let (speechRequests, speechQueue) = AsyncStream<() async -> Void>.makeStream()
let speechWorker = Task { for await job in speechRequests { await job() } }
var deviceSpeech: Any? = nil

func answerSpeech(_ action: String, _ request: [String: Any], _ id: NSNumber) async {
  do {
    guard #available(macOS 26.0, *) else {
      if action == "speechStatus" {
        send(["id": id, "ok": true, "status": "unavailable"])
        return
      }
      throw Failure(code: "unavailable", message: "Speech on this Mac needs macOS 26 or later.")
    }
    let language = request["language"] as? String ?? ""
    var reply: [String: Any] = ["id": id, "ok": true]
    switch action {
    case "speechStatus":
      reply["status"] = await DeviceSpeech.status(language)
    case "speechInstall":
      try await DeviceSpeech.install(language)
    case "speechStart":
      await (deviceSpeech as? DeviceSpeech)?.cancel()
      deviceSpeech = nil
      deviceSpeech = try await DeviceSpeech(language: language) { words in
        send(["event": "heard", "text": words])
      }
    case "speechAudio":
      if let encoded = request["samples"] as? String, let samples = Data(base64Encoded: encoded) {
        await (deviceSpeech as? DeviceSpeech)?.hear(samples)
      }
    case "speechFinish":
      guard let speech = deviceSpeech as? DeviceSpeech else {
        throw Failure(code: "failed", message: "Nothing was being recognised.")
      }
      deviceSpeech = nil
      reply["text"] = try await speech.finish()
    default:
      await (deviceSpeech as? DeviceSpeech)?.cancel()
      deviceSpeech = nil
    }
    send(reply)
  } catch let failure as Failure {
    send(["id": id, "ok": false, "code": failure.code, "error": failure.message])
  } catch {
    send(["id": id, "ok": false, "code": "failed", "error": "\(error)"])
  }
}

// MARK: - Asking

/// A question about another app's window. It is drawn here, not in the hosted
/// page, so that only a click on this panel can answer it, and it does not take
/// the focus from the app it is about.
final class Question: NSObject, NSWindowDelegate {
  private let panel: NSPanel
  private var answer: ((Int) -> Void)?

  init(title: String, detail: String, buttons: [String], answer: @escaping (Int) -> Void) {
    self.answer = answer
    panel = NSPanel(
      contentRect: NSRect(x: 0, y: 0, width: 420, height: 160),
      styleMask: [.titled, .closable, .nonactivatingPanel, .fullSizeContentView],
      backing: .buffered, defer: false)
    super.init()
    panel.titleVisibility = .hidden
    panel.titlebarAppearsTransparent = true
    panel.level = .modalPanel
    panel.isReleasedWhenClosed = false
    panel.hidesOnDeactivate = false
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
    panel.delegate = self
    panel.setAccessibilityLabel(title)

    let heading = NSTextField(wrappingLabelWithString: title)
    heading.font = .systemFont(ofSize: 14, weight: .semibold)
    let body = NSTextField(wrappingLabelWithString: detail)
    body.font = .systemFont(ofSize: 12)
    body.textColor = .secondaryLabelColor
    let row = NSStackView(
      views: buttons.enumerated().map { index, label in
        let button = NSButton(title: label, target: self, action: #selector(pressed(_:)))
        button.tag = index
        button.bezelStyle = .rounded
        return button
      })
    row.orientation = .horizontal
    row.spacing = 8
    let column = NSStackView(views: [heading, body, row])
    column.orientation = .vertical
    column.alignment = .leading
    column.spacing = 10
    column.edgeInsets = NSEdgeInsets(top: 28, left: 20, bottom: 18, right: 20)
    column.translatesAutoresizingMaskIntoConstraints = false
    let content = NSView()
    content.addSubview(column)
    panel.contentView = content
    NSLayoutConstraint.activate([
      column.topAnchor.constraint(equalTo: content.topAnchor),
      column.bottomAnchor.constraint(equalTo: content.bottomAnchor),
      column.leadingAnchor.constraint(equalTo: content.leadingAnchor),
      column.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      content.widthAnchor.constraint(equalToConstant: 420),
    ])
    panel.setContentSize(content.fittingSize)
  }

  func show() {
    let mouse = NSEvent.mouseLocation
    let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
    if let area = screen?.visibleFrame {
      panel.setFrameOrigin(
        NSPoint(x: area.midX - panel.frame.width / 2, y: area.minY + 190))
    }
    panel.orderFrontRegardless()
  }

  func dismiss() { settle(-1) }

  @objc private func pressed(_ sender: NSButton) { settle(sender.tag) }

  func windowWillClose(_ notification: Notification) { settle(-1) }

  private func settle(_ index: Int) {
    guard let answer else { return }
    self.answer = nil
    panel.delegate = nil
    panel.close()
    answer(index)
  }
}

var openQuestion: Question? = nil

func ask(_ request: [String: Any], _ id: NSNumber) {
  guard let title = request["title"] as? String, let detail = request["detail"] as? String,
    let buttons = request["buttons"] as? [String], !buttons.isEmpty
  else {
    send(["id": id, "ok": false, "code": "failed", "error": "The question is incomplete."])
    return
  }
  DispatchQueue.main.async {
    openQuestion?.dismiss()
    let question = Question(title: title, detail: detail, buttons: buttons) { index in
      openQuestion = nil
      send(["id": id, "ok": true, "answer": index])
    }
    openQuestion = question
    question.show()
  }
}

// MARK: - Requests

func requiredPid(_ request: [String: Any]) throws -> Int32 {
  guard let pid = (request["pid"] as? NSNumber)?.int32Value else {
    throw Failure(code: "failed", message: "The request names no app.")
  }
  return pid
}

func perform(_ request: [String: Any]) throws -> [String: Any] {
  switch request["action"] as? String {
  case "ping":
    return ["trusted": AXIsProcessTrusted()]
  case "watch":
    let names = request["keys"] as? [String] ?? []
    try DispatchQueue.main.sync { try keyWatch.watch(names) }
    return [:]
  case "listening":
    return ["listening": DispatchQueue.main.sync { keyWatch.isListening }]
  case "escape":
    let wanted = request["wanted"] as? Bool ?? false
    DispatchQueue.main.sync { keyWatch.wantEscape(wanted) }
    return [:]
  case "stripOption":
    let wanted = request["wanted"] as? Bool ?? false
    DispatchQueue.main.sync { keyWatch.stripOption(wanted) }
    return [:]
  case "front":
    return ["front": frontReading()]
  case "focus":
    return ["focus": try focusReading()]
  case "copySelection":
    return try copySelection(from: requiredPid(request))
  case "windowText":
    return try windowText(maximum: (request["maximum"] as? NSNumber)?.intValue ?? 8_000)
  case "insert":
    guard let value = request["text"] as? String, !value.isEmpty else {
      throw Failure(code: "failed", message: "There is no text to put in.")
    }
    return try insert(value, into: requiredPid(request))
  case "mute":
    return muteOthers()
  case "unmute":
    unmuteOthers()
    return [:]
  case "applications":
    return ["applications": applications()]
  default:
    throw Failure(code: "failed", message: "That is not something this helper does.")
  }
}

func finish() -> Never {
  giveClipboardBack()
  unmuteOthers()
  exit(0)
}

let endingQueue = DispatchQueue(label: "agi-quick-write.ending")
let endingSignals: [DispatchSourceSignal] = [SIGTERM, SIGINT, SIGHUP].map { number in
  signal(number, SIG_IGN)
  let source = DispatchSource.makeSignalSource(signal: number, queue: endingQueue)
  source.setEventHandler { finish() }
  source.resume()
  return source
}

// Requests run in order on one queue, away from the main run loop: a slow app
// answering an accessibility question must not hold up the key tap, which macOS
// switches off when it is slow.
let requestQueue = DispatchQueue(label: "agi-quick-write.requests")

Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) {
    guard let data = line.data(using: .utf8),
      let request = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let id = request["id"] as? NSNumber
    else { continue }
    // Answered by a click, which may take a while, so it does not hold up the rest.
    if request["action"] as? String == "ask" {
      ask(request, id)
      continue
    }
    if request["action"] as? String == "stopAsking" {
      DispatchQueue.main.async { openQuestion?.dismiss() }
      send(["id": id, "ok": true])
      continue
    }
    if let action = request["action"] as? String, action.hasPrefix("speech") {
      speechQueue.yield { await answerSpeech(action, request, id) }
      continue
    }
    requestQueue.async {
      do {
        var payload = try perform(request)
        payload["id"] = id
        payload["ok"] = true
        send(payload)
      } catch let failure as Failure {
        send(["id": id, "ok": false, "code": failure.code, "error": failure.message])
      } catch {
        send(["id": id, "ok": false, "code": "failed", "error": "\(error)"])
      }
    }
  }
  requestQueue.sync {}
  finish()
}

// An accessory has no Dock icon and never comes to the front by itself.
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()

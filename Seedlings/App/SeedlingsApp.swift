import SwiftUI
import UIKit
import WebKit

@main
struct SeedlingsApp: App {
    var body: some Scene {
        WindowGroup { SeedlingsShell().preferredColorScheme(.light) }
    }
}

extension UIColor {
    convenience init(hex: Int) {
        self.init(red: CGFloat((hex >> 16) & 255) / 255,
                  green: CGFloat((hex >> 8) & 255) / 255,
                  blue: CGFloat(hex & 255) / 255, alpha: 1)
    }
}

extension Color {
    static let ink = Color(UIColor(hex: 0x294734))
    static let paper = Color(UIColor(hex: 0xFAF7EC))
    static let moss = Color(UIColor(hex: 0x4D6E52))
}

@MainActor
final class SeedlingsBridge: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    @Published var showingCreator = false
    @Published var loadError: String?
    private(set) var character: CustomCharacter?
    private let store: CustomCharacterStore
    private let defaults: UserDefaults
    private let entry: URL?
    private weak var webView: WKWebView?

    init(store: CustomCharacterStore = CustomCharacterStore(), defaults: UserDefaults = .standard,
         entry: URL? = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "dist")) {
        self.store = store
        self.defaults = defaults
        self.entry = entry
        character = try? store.load()
    }

    func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // The web view owns its message handler. The bridge only holds a weak reference back.
        config.userContentController.add(self, name: "seedlings")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.isOpaque = false
        view.backgroundColor = UIColor(hex: 0xEAF0E5)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        webView = view
        reload()
        return view
    }

    func reload() {
        loadError = nil
        guard let entry else {
            loadError = "The bundled game is missing. Rebuild Seedlings with its web assets."
            return
        }
        webView?.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    func save(_ character: CustomCharacter) throws {
        try store.save(character)
        self.character = character
        defaults.set(true, forKey: "seedlings.useCustomCharacter")
        if let value = payload(character) { call("character", value: value) }
    }

    func pause() { webView?.evaluateJavaScript("window.seedlingsNative?.pause()") }

    private func payload(_ character: CustomCharacter) -> [String: Any]? {
        guard let data = try? JSONEncoder().encode(character) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private func call(_ action: String, value: [String: Any]) {
        webView?.callAsyncJavaScript(
            "window.seedlingsNative?.[action](value)", arguments: ["action": action, "value": value],
            in: nil, in: .page, completionHandler: nil
        )
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "seedlings", message.frameInfo.isMainFrame,
              isGamePage(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "ready":
            let stored: Any = character.flatMap(payload).map { $0 as Any } ?? NSNull()
            call("initialize", value: [
                "character": stored,
                "selected": defaults.bool(forKey: "seedlings.useCustomCharacter"),
                "sound": defaults.object(forKey: "seedlings.sound") as? Bool ?? true,
                "haptics": defaults.object(forKey: "seedlings.haptics") as? Bool ?? true,
                "best": defaults.double(forKey: "seedlings.best"),
                "canCreate": ifAvailableForCreation
            ])
        case "create":
            if #available(iOS 18.2, *) { showingCreator = true }
        case "selection":
            if let selected = body["detail"] as? Bool, !selected || character != nil {
                defaults.set(selected, forKey: "seedlings.useCustomCharacter")
            }
        case "setting":
            if let detail = body["detail"] as? [String: Any], let key = detail["key"] as? String,
               ["sound", "haptics"].contains(key), let value = detail["value"] as? Bool {
                defaults.set(value, forKey: "seedlings." + key)
            }
        case "best":
            if let value = body["detail"] as? Double, (0...100).contains(value) {
                defaults.set(max(defaults.double(forKey: "seedlings.best"), value), forKey: "seedlings.best")
            }
        case "haptic":
            guard defaults.object(forKey: "seedlings.haptics") as? Bool ?? true else { return }
            switch body["detail"] as? String {
            case "capture": UIImpactFeedbackGenerator(style: .light).impactOccurred()
            case "snip": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            default: break
            }
        default: break
        }
    }

    private var ifAvailableForCreation: Bool {
        if #available(iOS 18.2, *) { return true }
        return false
    }

    private func isGamePage(_ url: URL?) -> Bool {
        guard let entry, let url, url.isFileURL else { return false }
        return url.standardizedFileURL.path == entry.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && isGamePage(action.request.url) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loadError = "Seedlings couldn’t open its playfield."
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadError = "Seedlings was interrupted. Open the garden to start a fresh round."
    }
}

private struct GameWebView: UIViewRepresentable {
    let bridge: SeedlingsBridge

    func makeUIView(context: Context) -> WKWebView { bridge.makeWebView() }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

private struct SeedlingsShell: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var bridge = SeedlingsBridge()

    var body: some View {
        GameWebView(bridge: bridge)
            .ignoresSafeArea()
            .statusBarHidden()
            .persistentSystemOverlays(.hidden)
            .overlay {
                if let error = bridge.loadError {
                    VStack(spacing: 16) {
                        Text(error)
                        Button("Open Seedlings") { bridge.reload() }.buttonStyle(.borderedProminent)
                    }
                    .padding(24)
                    .background(Color.paper, in: RoundedRectangle(cornerRadius: 20))
                }
            }
            .sheet(isPresented: $bridge.showingCreator) {
                if #available(iOS 18.2, *) {
                    CustomCharacterCreator(character: bridge.character, onSave: bridge.save)
                }
            }
            .onChange(of: scenePhase) { _, phase in
                if phase != .active { bridge.pause() }
            }
    }
}

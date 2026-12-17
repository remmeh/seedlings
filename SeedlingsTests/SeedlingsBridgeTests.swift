import XCTest
import SwiftUI
import WebKit
@testable import Seedlings

final class SeedlingsBridgeTests: XCTestCase {
    private func sampleCustomCharacter() throws -> CustomCharacter {
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        let image = UIGraphicsImageRenderer(size: CGSize(width: 120, height: 80), format: format).image { context in
            context.cgContext.setFillColor(UIColor(hex: 0xE9B75B).cgColor)
            context.cgContext.fillEllipse(in: CGRect(x: 10, y: 5, width: 100, height: 70))
            context.cgContext.setFillColor(UIColor.black.cgColor)
            context.cgContext.fillEllipse(in: CGRect(x: 40, y: 35, width: 5, height: 5))
        }
        return try CharacterProcessor.pixelCharacter(from: image.cgImage!, name: "Dumpling")
    }

    func testPixelCharacterHasTransparencyAndMatchingReadablePalette() throws {
        let character = try sampleCustomCharacter()
        let image = try XCTUnwrap(character.image?.cgImage)
        XCTAssertEqual(image.width, 64); XCTAssertEqual(image.height, 64)
        XCTAssertEqual(character.name, "Dumpling")
        var hue: CGFloat = 0, saturation: CGFloat = 0, brightness: CGFloat = 0, alpha: CGFloat = 0
        character.color.getHue(&hue, saturation: &saturation, brightness: &brightness, alpha: &alpha)
        XCTAssertGreaterThan(hue, 0.07); XCTAssertLessThan(hue, 0.17)
        XCTAssertGreaterThan(saturation, 0.2); XCTAssertLessThan(brightness, 0.9)
        let context = CGContext(data: nil, width: 64, height: 64, bitsPerComponent: 8, bytesPerRow: 256,
                                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        context.draw(image, in: CGRect(x: 0, y: 0, width: 64, height: 64))
        let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
        XCTAssertEqual(pixels[3], 0)
        XCTAssertEqual(pixels[(32 * 64 + 32) * 4 + 3], 255)
    }

    func testCustomCharacterPersistsAndRejectsCorruptData() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = CustomCharacterStore(directory: directory)
        let character = try sampleCustomCharacter()
        try store.save(character)
        let loaded = try store.load()
        XCTAssertEqual(loaded.id, character.id)
        XCTAssertEqual(loaded.pngData, character.pngData)
        XCTAssertEqual(loaded.territoryHex, character.territoryHex)
        try Data("corrupt".utf8).write(to: directory.appendingPathComponent("character.json"))
        XCTAssertThrowsError(try store.load())
    }

    func testCustomColorRemainsVisibleForWhiteAndBlackCharacters() {
        for color in [UIColor.white, .black] {
            let hex = CharacterProcessor.territoryColor(color)
            XCTAssertNotEqual(hex, 0xFFFFFF); XCTAssertNotEqual(hex, 0)
            var h: CGFloat = 0, s: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
            UIColor(hex: hex).getHue(&h, saturation: &s, brightness: &b, alpha: &a)
            XCTAssertGreaterThanOrEqual(s, 0.24)
            XCTAssertGreaterThan(b, 0.64); XCTAssertLessThan(b, 0.89)
        }
    }

    @available(iOS 18.2, *)
    @MainActor
    func testCustomCharacterEditorRendersSavedSpriteAndColor() throws {
        let character = try sampleCustomCharacter()
        guard let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene else {
            XCTFail("An iPad window scene is required"); return
        }
        let window = UIWindow(windowScene: windowScene)
        window.frame = CGRect(x: 0, y: 0, width: 620, height: 1050)
        let controller = UIHostingController(rootView: CustomCharacterCreator(character: character, onSave: { _ in }))
        window.rootViewController = controller; window.makeKeyAndVisible()
        controller.view.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.2))
        let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
            window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
        }
        let attachment = XCTAttachment(image: image)
        attachment.name = "Custom character editor"
        attachment.lifetime = .keepAlways; add(attachment)
        XCTAssertEqual(controller.view.bounds.size, window.bounds.size)
        window.isHidden = true
    }

    @MainActor
    func testBundledGameReceivesLegacyCharacterAndUsesIt() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = CustomCharacterStore(directory: directory)
        let character = try sampleCustomCharacter()
        try store.save(character)
        let suite = "seedlings.bridge." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set(true, forKey: "seedlings.useCustomCharacter")
        let bridge = SeedlingsBridge(store: store, defaults: defaults)
        let view = bridge.makeWebView()
        view.frame = CGRect(x: 0, y: 0, width: 900, height: 650)
        let window = UIWindow(windowScene: try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene))
        let controller = UIViewController()
        controller.view.addSubview(view)
        window.rootViewController = controller
        window.makeKeyAndVisible()
        defer { window.isHidden = true }

        let migrated = try await waitForScript("document.querySelector('#selection')?.textContent === 'Selected: Dumpling'", in: view)
        XCTAssertTrue(migrated, bridge.loadError ?? "The bundled game did not receive the saved sprite.")
        let count = try await view.evaluateJavaScript("document.querySelectorAll('#picker button').length") as? Int
        XCTAssertEqual(count, 5)
        _ = try await view.evaluateJavaScript("document.querySelector('#play').click()")
        let playing = try await waitForScript("document.querySelector('#game')?.hidden === false", in: view)
        XCTAssertTrue(playing)
        _ = try await view.evaluateJavaScript("document.querySelector('#pause').click()")
        let paused = try await view.evaluateJavaScript("document.querySelector('#paused').open") as? Bool
        XCTAssertEqual(paused, true)

        _ = try await view.evaluateJavaScript("document.querySelector('#paused [data-menu]').click(); document.querySelector('#create').click()")
        let deadline = Date().addingTimeInterval(3)
        while !bridge.showingCreator && Date() < deadline { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertTrue(bridge.showingCreator)
        var updated = character
        updated.name = "Bao"
        updated.territoryHex = 0x9A784E
        try bridge.save(updated)
        let delivered = try await waitForScript("document.querySelector('#selection')?.textContent === 'Selected: Bao'", in: view)
        XCTAssertTrue(delivered)
        let saved = try store.load()
        XCTAssertEqual(saved.territoryHex, 0x9A784E)
    }

    @MainActor
    private func waitForScript(_ script: String, in view: WKWebView) async throws -> Bool {
        let deadline = Date().addingTimeInterval(8)
        while Date() < deadline {
            if (try? await view.evaluateJavaScript(script)) as? Bool == true { return true }
            try await Task.sleep(for: .milliseconds(80))
        }
        return false
    }
}

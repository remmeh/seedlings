# Seedlings

Seedlings is a top-down territory game. Leave a trail, loop back to your land, and claim the enclosed patch. Take the largest share of the island before the 60-second timer runs out.

The browser and iPad versions run the same JavaScript game with a Three.js orthographic renderer. The iPad app bundles the game for offline play and adds Apple Image Playground, Vision background removal, and native haptics through a SwiftUI and WebKit wrapper.

## Play in a browser

From the repository root:

```sh
npm ci --prefix Web
npm --prefix Web run build
npm --prefix Web start
```

Open http://127.0.0.1:4173. The game requires WebGL 2. To share the game, serve `Web/dist` from any static HTTPS host. The service worker caches the game for offline play after the first successful load. On iPad, use Safari’s **Add to Home Screen** to open the site as a web app.

Touch and hold a destination or drag the analog joystick. On a keyboard, use the arrow keys or WASD to move and Escape to pause. **Import a character** turns an image from Photos or Files into a pixel sprite, suggests a matching territory color, and saves your selection in the browser. Transparent PNGs work best for a clean silhouette.

## Run on iPad

1. Open `Seedlings.xcodeproj` in Xcode and select the Seedlings scheme.
2. Choose an iPad simulator or a connected iPad and press **⌘R**. For a physical device, select your development team and bundle identifier in Signing & Capabilities. Use the same bundle identifier to update an existing installation and retain its saved data.
3. In the game, tap **Create your own character**. On compatible devices with Apple Intelligence enabled, the native editor opens Image Playground, removes the background with Vision, and saves the resulting 64 × 64 sprite and territory color. The new character appears alongside the fruit choices. This editor requires iPadOS 18.2 or later.

The wrapper reads the existing app's saved character, best score, and sound and haptic preferences. Browser saves are stored separately. Xcode runs the checked-in bundle in `Web/dist` without needing Node. Rebuild the bundle with `npm --prefix Web run build` after editing the game.

## Verify

- Run `npm --prefix Web test` for movement, capture, trail cuts, island restart, rival routing, and the round timer.
- Run the Seedlings scheme’s tests on an iPad simulator for the WebKit bridge, saved character migration, sprite processing and storage. Apple Intelligence generation requires a compatible physical device with the feature enabled.

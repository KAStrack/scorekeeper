# Scorekeeper

A front-end-only score tracker for any game, built for phones and tablets. Plain HTML, CSS and JavaScript with no build step. The whole app lives in `docs/`.

## Hosting on GitHub Pages

1. Push this repository to GitHub.
2. Go to **Settings → Pages**, set **Source** to *Deploy from a branch*, choose your main branch and the **/docs** folder, then save.
3. The app is served at `https://<user>.github.io/<repo>/`. All paths are relative, so it works from a sub-path.

## Running locally

```
cd docs
python3 -m http.server 8000
```

Open `http://localhost:8000`. Camera scanning and the offline service worker need HTTPS or `localhost`. The service worker only registers over HTTPS.

## Features

- **Setup:** enter player names. Each player gets a random colour (tap the dot to change it; every colour has a name for screen readers). Options: lowest score wins, target score, keep screen on (on by default), face-to-face (2 players; the top half is upside down).
- **Game:** the screen is split between the players, laid out to give each tile as much room as possible, with no cap on players. The status bar shows the leader and their lead (ties included), plus Undo, Log and Menu.
- **Score panel:** an on-screen keypad with ±.
  - **Add** puts the typed number into the turn's subtotal and keeps the panel open.
  - **Add & Save** adds the typed number, then saves.
  - **Save** saves the subtotal. If a number was typed but not added, it asks whether to include it.
  - **Cancel** throws away the whole turn, with a confirmation if anything was added.
  - Tap a chip to remove a single part of the turn.
  - Each saved turn is one log entry with its breakdown, e.g. `+15 (7 + 3 + 5)`.
- **Log:** newest first, with running totals. Every entry can be edited or deleted. **Undo** removes the last entry after a confirmation.
- **Target score:** when someone reaches it, a winner prompt appears (End game / Keep playing). The target must be 1 or more; leave it empty for no target.
- **End of game:** a final standings screen with **Copy** and **Share** buttons (final standings as plain text; Share only appears where the device supports it), plus **Rematch** (same players and settings) or **New game**. The game's scores are cleared when it ends.
- **Remembered setup:** player names, order, colours and options are saved when a game starts, so the setup screen is filled in next time, even weeks later. **Clear players** on the setup screen removes the names and keeps the options.
- **Storage:** `localStorage` holds three things. `scorekeeper.game` is the game in progress, so a reload or a closed tab carries on where it left off; it is removed when the game ends. `scorekeeper.setup` is the remembered players and options. `scorekeeper.device` is a random id that a joining phone sends to the main phone, so a phone that reconnects replaces its old connection instead of being counted twice. It is never sent anywhere else.
- **Offline / installable:** a PWA with a manifest and a network-first service worker, so updates show up straight away when online.
- **Keyboard** (tablets with keyboards, desktop): digits, `-` for ±, Backspace, Enter = Add (or Save when nothing is typed), Esc = Cancel.

## Accessibility

The target is WCAG 2.2 AA. Every screen passes axe-core with the WCAG 2.0–2.2 A/AA and best-practice rules.

- **Screen readers:** every panel and pop-up is a proper dialog. Focus moves into it, Tab stays inside it, the page behind it is inert, and focus goes back to where it came from when it closes.
- **Announcements:** score changes are announced through a live region, including scores entered on another phone. For example: "Sam plus 9, total 12. Ben leads by 3 points." The score panel announces each Add ("Added plus 7. Turn total 10."). Connections and disconnections are announced too.
- **Tiles:** the spoken name is "Ben, leading, 15 points, last +7". It starts with the visible text, so voice control ("tap Ben") works.
- **Keyboard:** everything works by keyboard, with a visible yellow focus ring. The keypad accepts digits, `-`, Backspace, Enter and Esc. Buttons that become unavailable keep focus (they use `aria-disabled`).
- **Contrast:** all player colours and buttons give white text at least 4.5:1. Form fields have 3:1 borders.
- **Text size and zoom:** follows iOS Dynamic Type. Pinch zoom is allowed. The layout reflows at 320px wide and at 200% text, and the score panel scrolls if it can't fit.
- **High contrast:** Windows High Contrast / forced-colours mode keeps tiles, keys and the leader marker visible.
- **Reduced motion** is respected. Touch targets are at least 44px.
- **Sharing:** QR codes have text alternatives ("Send the link instead", "Paste reply code", "Copy code").

Automated checks can't replace a real screen reader, so do a run-through with VoiceOver (iOS) or TalkBack (Android) before relying on it.

## Sharing between phones

This is optional. It is peer-to-peer over WebRTC with **no server or third-party service**.

1. On the main phone: **Menu → Connect another phone**. A QR code appears.
2. The other phone scans it with its normal camera app. The app opens and shows a **reply** QR code.
3. The main phone taps **Scan their reply** and scans it. The phones are now connected.
   - If scanning is awkward, there are "Send the link instead" and "Paste reply code" options.

Repeat for each extra phone. Anyone can enter, edit or undo scores, and the main phone keeps the official copy and sends it out to everyone. Only the main phone can end the game or start a rematch.

Limits that come from having no server:

- Both phones must be on the **same Wi-Fi network**. Guest or hotel networks that isolate devices won't work.
- If a phone locks or leaves the page, its connection drops. Keep-screen-on is forced on while connected. To reconnect, the main phone connects that phone again (the joining phone can use "Scan to reconnect").
- A joined phone doesn't save the shared game. Its own saved game, if it has one, is untouched and comes back when it leaves.

## Files

```
docs/
  index.html
  manifest.webmanifest
  sw.js               service worker (bump VERSION on release)
  css/app.css
  js/app.js           UI (VERSION constant here too)
  js/state.js         game state and reducer (pure functions)
  js/sync.js          WebRTC peer-to-peer sharing
  js/qr.js            QR drawing + camera scanning
  js/wakelock.js      keep-screen-on
  vendor/qrcode.mjs   qrcode-generator 2.0.4 (MIT, Kazuhiko Arase)
  vendor/jsQR.min.js  jsQR 1.4.0 (Apache-2.0), loaded only when scanning
  icons/
```

## Releasing an update

Bump `VERSION` in both `docs/js/app.js` and `docs/sw.js`, so old offline caches are cleared.

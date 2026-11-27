# Glance Reply

**Telegram, read and answered in a glance.** Glance Reply brings a focused Telegram inbox to Even Realities G2. It surfaces the newest message, offers three short reply choices, and sends the selected choice as a reply to that message. The 576 × 288 monochrome display stays glanceable; the interaction uses the glasses touchpad.

## The read and write flow

1. The inbox opens on the newest unread text message delivered to the configured bot. Swipe down to move to the next older message.
2. Tap to request three concise reply suggestions. With no OpenRouter key, Glance Reply uses local, rule-based fallback suggestions and makes no LLM request.
3. Swipe up/down to move the ▶ marker between the three suggestions and **Skip**, then tap to send the marked one with Telegram's `reply_parameters`; tap again to continue. Choosing **Skip** dismisses the message without sending. The app also prevents a dismissed message from returning during the current session.
4. Swipe up to read a short digest of selected public Telegram channels from their `t.me/s/<channel>` previews. The digest is read-only. Swipe down to return to the inbox.
5. Double-tap backs out of the reply choices, or asks the system to exit from the root screen.

The demo server has three clearly fictional sample messages and does not contact Telegram when no bot token is configured (or when started with `DEMO=1`). The reply screen shows three suggestions plus a fourth **Skip** row.

Demo video (simulator, fictional data): [`demo/glance-reply-demo.mp4`](demo/glance-reply-demo.mp4).

## Run locally

Requirements: Node.js 24, npm, the Even Hub SDK and simulator. From this directory:

```powershell
npm ci
npm run server
```

In another terminal:

```powershell
npm run dev
```

In a third terminal, start the simulator:

```powershell
npx evenhub-simulator http://localhost:5173 --automation-port 9898
```

The demo backend listens on port `8787`; Vite serves the app on `5173`. The simulator's optional control API uses `9898`. `VITE_API_URL` can point the app at a different backend URL. For phone testing, set it to a host address reachable from the phone and update the manifest network whitelist accordingly.

### Connect a Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Add the bot to the direct chats or groups whose messages it should receive. Telegram bots only receive updates available to them; group privacy settings can limit which group messages are delivered.
3. Start the backend with the token in its environment. PowerShell example:

   ```powershell
   $env:TG_BOT_TOKEN = 'paste-token-in-your-local-terminal'
   $env:DIGEST_CHANNELS = 'telegram,durov'
   npm run server
   ```

   Keep credentials in the backend environment. Never place them in Vite variables, browser code, screenshots, or source control. With no token, the backend remains in safe demo mode.

Optional reply generation uses `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`. The default is `meta-llama/llama-3.3-70b-instruct:free`; model availability and provider terms can change. When enabled, the message text and its chat/sender labels are sent from the backend to OpenRouter for drafting. Without the key, drafts use deterministic local heuristics. Public channel digest fetches use `t.me/s/` and do not require a Telegram login. Channel retrieval needs network access.

## Architecture

- `src/core.ts` is the pure inbox state machine, 576 × 288 copy layout, reply fallback, and SDK event-envelope router.
- `src/main.ts` renders Even Hub text containers (the reply choices are drawn as text with a ▶ marker moved by swipes, which behaves consistently across firmware), routes text/list/system gestures, and calls the backend.
- `server/server.mjs` polls Telegram Bot API updates, keeps unread messages in an in-memory map, creates drafts, sends replies, and fetches public channel previews.
- `app.json` declares the app and its network permission.

The message queue is in memory only and disappears when the server stops. There is no database, analytics, message archive, or voice recording. OpenRouter is an optional external processor; the no-key fallback does not transmit message text to an LLM.

## Privacy and safety

- The Bot API token and optional OpenRouter key stay on the backend. The glasses app receives messages and draft text from that backend.
- A bot can only process updates Telegram makes available to it. Add it only to intended chats; follow Telegram group privacy settings and disclose the bot to participants where appropriate.
- The server does not persist Telegram updates or drafts to disk. Unread messages are held only in process memory until skipped, sent, or the server exits.
- A draft is never sent automatically. The wearer chooses a row; Skip dismisses without sending. Sending is disabled in tokenless demo mode and only prints the chosen sample reply to the local server log.
- Public channel posts are read from Telegram's public web previews and are never posted to or modified.
- If OpenRouter is configured, draft generation sends the message text, chat label, and sender label to that provider. Leave the key unset for local heuristic suggestions.

## Build and checks

```powershell
npm test
npm run build
```

The test command uses Node's built-in test runner. The pure state machine tests cover inbox/reply/send/next, Skip, digest navigation, stale drafts, input event routing, and selected list indexes.

## Components and licenses

| Component | Use | License / terms |
|---|---|---|
| Glance Reply source | App and backend | No license file is included in this repository; no license is claimed here. |
| `@evenrealities/even_hub_sdk` | Glasses bridge and display containers | MIT (package license) |
| `@evenrealities/evenhub-simulator` | Local simulator | MIT (package license) |
| Vite | Local web development/build | MIT |
| TypeScript | Type checking | Apache-2.0 |
| Node.js | Runtime | MIT |
| imageio-ffmpeg (optional recorder lookup) | Finds a local ffmpeg executable | BSD-2-Clause |
| FFmpeg (optional recorder) | H.264 screen capture | Not bundled. The local FFmpeg 9.0.2 build used here enables GPL and reports GPL-3.0-or-later; check the license of the executable you use. |
| Telegram Bot API | Bot messaging | Telegram API terms; not a separately licensed code dependency |
| OpenRouter (optional) | Remote model gateway | Hosted service, no offline model license; the selected model's own license applies. Default model: Llama 3.3 Community License. |

## Hackathon timing

No Glance Reply product code or content existed before **23 November 2026**. This project was built **27–29 November 2026** for the Heads Up: Even Realities hackathon, starting from the official open-source Even Hub `minimal` template (github.com/even-realities/evenhub-templates) and the public Even Hub SDK. The submission deadline is **29 November, 23:59 Dubai time** (30 November, 02:59 Vietnam time).

## Demo

[`demo/record-demo.ps1`](demo/record-demo.ps1) records the ≤35 second simulator walkthrough with ffmpeg and the simulator automation API. It refuses to record unless the backend is in tokenless DEMO mode. The MP4 is not included yet: the available simulator session remained on a blank glasses framebuffer after reload, so there was no valid product walkthrough to capture. The script writes `demo/glance-reply-demo.mp4` once the app is rendered in the simulator.

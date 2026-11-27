# DoraHacks submission

## Name

Glance Reply

## One-line pitch

Read the newest Telegram message and send a one-tap reply from the Even Realities G2 display.

## Problem

Checking a busy messaging app pulls attention away from the moment. Phone-sized conversations also do not fit a 576 × 288 monochrome glasses display. Glance Reply reduces the interaction to one message, three short response choices, and a deliberate send action.

## Who it is for

People who use Telegram for small teams, communities, and direct messages and want to triage bot-visible text conversations without opening a phone. It is especially useful when a brief acknowledgement or scheduling response is enough.

## How it works

The Even Hub app shows the newest unread message received by a Telegram bot. A tap asks the backend for three concise reply drafts, generated through optional OpenRouter access or local no-key heuristics. The wearer swipes to mark a draft and taps to send it as a Telegram reply, or selects Skip to dismiss the message. Swiping down advances through older messages; swiping up opens a read-only digest of public Telegram channel previews. A tokenless demo mode uses sample conversations and never sends to Telegram.

The bot token and optional model-provider key stay on the backend. The server keeps its unread queue in memory and does not archive messages to disk. Drafts are not sent without an explicit selection.

## Track

- Messaging & News
- Special prize: Best Telegram integration

## API feature requests

1. **Telegram Bot API — user-authorized inbox access:** a narrow, documented permission for a user to connect a bot to selected existing chats and receive only those chats' messages, without requiring every correspondent to initiate a bot conversation.
2. **Telegram Bot API — stable read-state cursor:** an update cursor or per-chat read marker that lets a companion client fetch the newest unread messages and acknowledge a specific message without polling ambiguity.
3. **Telegram Bot API — draft/preview send action:** a Bot API operation that validates a reply in context and returns a preview for a final user confirmation, while preserving reply-to threading.
4. **Even Hub SDK — explicit gesture event source and selection contract:** document a stable zero-based selected-list index and distinguish list navigation from app-level swipe gestures in event payloads.
5. **Even Hub SDK — speech-to-text primitive:** provide an opt-in on-device speech recognition result for short dictated replies, with clear mic state and no audio persistence.

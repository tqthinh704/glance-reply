// Glance Reply — pure UI state machine and text layout for the G2 display (576x288, ~400 chars per screen).
// No SDK imports, so it can be tested with `node --test`.

export type Msg = { id: string; chatId: number; chat: string; from: string; text: string; ts: number };
export type DigestItem = { channel: string; bullets: string[] };

export type Screen =
  | { kind: 'inbox' }
  | { kind: 'reply'; msg: Msg; drafts: string[] }
  | { kind: 'sent'; to: string; text: string }
  | { kind: 'digest'; index: number }
  | { kind: 'empty' };

export type Gesture = 'tap' | 'double' | 'up' | 'down' | 'long';

export type State = { screen: Screen; queue: Msg[]; digest: DigestItem[]; draftIndex: number };

export const MAX_LINE = 44; // approx chars per line at default font
export const SKIP = 'Skip';

export function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
}

export function initial(queue: Msg[], digest: DigestItem[] = []): State {
  return { screen: queue.length ? { kind: 'inbox' } : { kind: 'empty' }, queue, digest, draftIndex: 0 };
}

/** What the glasses should show for the current state. */
export function render(s: State): { title: string; body: string; list?: string[] } {
  const sc = s.screen;
  if (sc.kind === 'empty')
    return { title: 'Inbox clear', body: 'No new messages.\n\nSwipe up: channel digest\nDouble-tap: exit' };
  if (sc.kind === 'inbox') {
    const m = s.queue[0]!;
    const more = s.queue.length > 1 ? `  (+${s.queue.length - 1} more)` : '';
    return {
      title: clip(`${m.from} · ${m.chat}`, MAX_LINE) + more,
      body: `${clip(m.text, 220)}\n\nTap: reply   Swipe down: next\nSwipe up: digest   Double: exit`,
    };
  }
  if (sc.kind === 'reply') {
    if (!sc.drafts.length) return { title: clip(`Reply to ${sc.msg.from}`, MAX_LINE), body: `${clip(sc.msg.text, 90)}\n\nDrafting replies…` };
    const opts = [...sc.drafts.map((d) => clip(d, 56)), SKIP];
    const lines = opts.map((o, i) => (i === s.draftIndex ? '▶ ' : '   ') + o).join('\n');
    return { title: clip(`Reply to ${sc.msg.from}`, MAX_LINE), body: `${clip(sc.msg.text, 80)}\n\n${lines}\n\nSwipe: choose  Tap: send  Double: back` };
  }
  if (sc.kind === 'sent') return { title: 'Sent ✓', body: `To ${sc.to}:\n${clip(sc.text, 160)}\n\nTap: next message` };
  const d = s.digest[sc.index];
  if (!d) return { title: 'Digest', body: 'No channels configured.\n\nSwipe down: back to inbox' };
  return {
    title: clip(`${d.channel}  ${sc.index + 1}/${s.digest.length}`, MAX_LINE),
    body: d.bullets.map((b) => '• ' + clip(b, 110)).join('\n') + '\n\nSwipe up: next channel  down: inbox',
  };
}

export type Effect =
  | { type: 'needDrafts'; msg: Msg }
  | { type: 'send'; msg: Msg; text: string }
  | { type: 'skip'; msg: Msg }
  | { type: 'exit' }
  | null;

/** Pure transition. Side effects (fetch drafts, send) are returned for the caller to run. */
export function step(s: State, g: Gesture, listIndex?: number): { state: State; effect: Effect } {
  const sc = s.screen;
  if (g === 'double' && sc.kind !== 'reply') return { state: s, effect: { type: 'exit' } };
  switch (sc.kind) {
    case 'empty':
      if (g === 'up') return { state: { ...s, screen: { kind: 'digest', index: 0 } }, effect: null };
      return { state: s, effect: null };
    case 'inbox': {
      const m = s.queue[0]!;
      if (g === 'tap') return { state: { ...s, screen: { kind: 'reply', msg: m, drafts: [] }, draftIndex: 0 }, effect: { type: 'needDrafts', msg: m } };
      if (g === 'down') return { state: advance(s), effect: null };
      if (g === 'up') return { state: { ...s, screen: { kind: 'digest', index: 0 } }, effect: null };
      return { state: s, effect: null };
    }
    case 'reply': {
      if (g === 'double') return { state: { ...s, screen: { kind: 'inbox' } }, effect: null }; // back
      const n = sc.drafts.length + 1; // drafts + Skip
      if ((g === 'down' || g === 'up') && sc.drafts.length)
        return { state: { ...s, draftIndex: (s.draftIndex + (g === 'down' ? 1 : n - 1)) % n }, effect: null };
      if (g !== 'tap' || !sc.drafts.length) return { state: s, effect: null };
      const i = listIndex ?? s.draftIndex;
      if (i === sc.drafts.length) return { state: advance(s), effect: { type: 'skip', msg: sc.msg } }; // Skip
      if (i < 0 || i >= sc.drafts.length) return { state: s, effect: null };
      const text = sc.drafts[i]!;
      return { state: { ...s, screen: { kind: 'sent', to: sc.msg.from, text } }, effect: { type: 'send', msg: sc.msg, text } };
    }
    case 'sent':
      if (g === 'tap' || g === 'down') return { state: advance(s), effect: null };
      return { state: s, effect: null };
    case 'digest': {
      if (g === 'down') return { state: { ...s, screen: s.queue.length ? { kind: 'inbox' } : { kind: 'empty' } }, effect: null };
      if (g === 'up' && s.digest.length) return { state: { ...s, screen: { kind: 'digest', index: (sc.index + 1) % s.digest.length } }, effect: null };
      return { state: s, effect: null };
    }
  }
}

export type HubEvent = {
  listEvent?: { eventType?: number; currentSelectItemIndex?: number };
  textEvent?: { eventType?: number };
  sysEvent?: { eventType?: number };
};

export type RoutedEvent = { gesture: Gesture; listIndex?: number } | null;

/** Route the SDK's distinct event envelopes without treating missing event types as taps. */
export function routeHubEvent(event: HubEvent): RoutedEvent {
  const DOUBLE = 3;
  const CLICK = 0;
  const SCROLL_TOP = 1;
  const SCROLL_BOTTOM = 2;

  // CLICK_EVENT is 0 and protobuf omits zero fields, so a tap arrives as an envelope whose eventType is undefined.
  const typeOf = (e?: { eventType?: number }) => (e ? (e.eventType ?? CLICK) : undefined);
  if (typeOf(event.sysEvent) === DOUBLE || typeOf(event.textEvent) === DOUBLE || typeOf(event.listEvent) === DOUBLE)
    return { gesture: 'double' };

  // A list owns vertical input while it is visible. Its scroll events move list focus;
  // only its click selects an item. Never reinterpret them as inbox navigation.
  if (event.listEvent) {
    if (typeOf(event.listEvent) !== CLICK) return null;
    const index = event.listEvent.currentSelectItemIndex;
    return { gesture: 'tap', listIndex: Number.isInteger(index) ? index : 0 };
  }

  const type = event.textEvent ? typeOf(event.textEvent) : typeOf(event.sysEvent);
  if (type === CLICK) return { gesture: 'tap' };
  if (type === SCROLL_TOP) return { gesture: 'up' };
  if (type === SCROLL_BOTTOM) return { gesture: 'down' };
  return null;
}

/** Drop the current message and show the next one (or the empty screen). */
export function advance(s: State): State {
  const queue = s.queue.slice(1);
  return { ...s, queue, screen: queue.length ? { kind: 'inbox' } : { kind: 'empty' }, draftIndex: 0 };
}

export function withDrafts(s: State, msgId: string, drafts: string[]): State {
  const sc = s.screen;
  if (sc.kind !== 'reply' || sc.msg.id !== msgId) return s;
  return { ...s, screen: { ...sc, drafts: drafts.slice(0, 3) } };
}

/** New messages arrive while the user is reading: append, never reorder what is on screen. */
export function enqueue(s: State, incoming: Msg[]): State {
  const seen = new Set(s.queue.map((m) => m.id));
  const fresh = incoming.filter((m) => !seen.has(m.id));
  if (!fresh.length) return s;
  const queue = [...s.queue, ...fresh];
  return { ...s, queue, screen: s.screen.kind === 'empty' ? { kind: 'inbox' } : s.screen };
}

/** Offline fallback when no LLM key is configured: short, safe, context-aware replies. */
export function fallbackDrafts(text: string): string[] {
  const t = text.toLowerCase();
  if (/\b(meet|call|join|available|free)\b/.test(t) || /\?\s*$/.test(t) && /\b(today|tomorrow|now|later)\b/.test(t))
    return ['Yes, works for me 👍', "Can't right now, how about later today?", 'Let me check and get back to you'];
  if (/\?\s*$/.test(t)) return ['Yes', 'No, not yet', 'Good question, let me check and reply soon'];
  if (/\b(thanks|thank you|thx)\b/.test(t)) return ['Anytime!', 'Glad it helped!', '👍'];
  return ['Got it, thanks!', 'On it 👍', "I'll reply properly in a bit"];
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, step, render, withDrafts, enqueue, fallbackDrafts, clip, SKIP, type Msg } from './core.ts';

const m = (id: string, text = 'Can we meet at 3pm today?'): Msg => ({ id, chatId: 1, chat: 'Work', from: 'Anna', text, ts: 0 });

test('inbox → reply → send → next', () => {
  let s = initial([m('1'), m('2', 'Thanks for the doc!')]);
  assert.match(render(s).title, /Anna · Work\s+\(\+1 more\)/);
  let r = step(s, 'tap');
  assert.deepEqual(r.effect, { type: 'needDrafts', msg: m('1') });
  s = withDrafts(r.state, '1', ['Yes', 'No', 'Later', 'extra ignored']);
  assert.deepEqual(render(s).list, ['Yes', 'No', 'Later', SKIP]);
  r = step(s, 'tap', 1);
  assert.deepEqual(r.effect, { type: 'send', msg: m('1'), text: 'No' });
  assert.equal(render(r.state).title, 'Sent ✓');
  r = step(r.state, 'tap');
  assert.equal(r.state.queue[0]!.id, '2');
});

test('skip in reply list moves on without sending', () => {
  let s = withDrafts(step(initial([m('1')]), 'tap').state, '1', ['a', 'b', 'c']);
  const r = step(s, 'tap', 3);
  assert.equal(r.effect, null);
  assert.equal(r.state.screen.kind, 'empty');
});

test('double tap exits from inbox but goes back from reply', () => {
  const s = initial([m('1')]);
  assert.deepEqual(step(s, 'double').effect, { type: 'exit' });
  const reply = step(s, 'tap').state;
  assert.equal(step(reply, 'double').state.screen.kind, 'inbox');
});

test('digest navigation', () => {
  const s = initial([], [{ channel: 'A', bullets: ['x'] }, { channel: 'B', bullets: ['y'] }]);
  let r = step(s, 'up');
  assert.match(render(r.state).title, /A\s+1\/2/);
  r = step(r.state, 'up');
  assert.match(render(r.state).title, /B\s+2\/2/);
  r = step(r.state, 'down');
  assert.equal(r.state.screen.kind, 'empty');
});

test('stale drafts are ignored and enqueue dedupes', () => {
  const s = step(initial([m('1')]), 'tap').state;
  assert.equal(withDrafts(s, 'other', ['x']), s);
  const e = enqueue(initial([]), [m('5'), m('5')].slice(0, 1));
  assert.equal(e.screen.kind, 'inbox');
  assert.equal(enqueue(e, [m('5')]), e);
});

test('fallback drafts and clipping', () => {
  assert.equal(fallbackDrafts('Can we meet tomorrow?').length, 3);
  assert.match(fallbackDrafts('thanks a lot')[0]!, /Anytime/);
  assert.equal(clip('a'.repeat(50), 10).length, 10);
});

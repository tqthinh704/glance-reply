// Glance Reply backend: Telegram Bot API + reply drafts + public channel digest.
// Keys stay here, never in the G2 app.  Env:
//   TG_BOT_TOKEN / TELEGRAM_BOT_TOKEN  Telegram bot token (from @BotFather). Missing → demo mode with sample messages.
//   OPENROUTER_API_KEY  optional; without it drafts/digests use offline heuristics.
//   OPENROUTER_MODEL    optional, default a free model.
//   DIGEST_CHANNELS     comma list of public channel usernames, e.g. "durov,telegram"
//   PORT                default 8787
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Optional local secrets file (never committed): ~/.dream01/secrets/telegram_glance.env with TELEGRAM_BOT_TOKEN=...
try {
  const f = path.join(os.homedir(), '.dream01', 'secrets', 'telegram_glance.env');
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.+)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}
import { fallbackDrafts } from '../src/core.ts';

const TOKEN = process.env.DEMO === '1' ? '' : process.env.TG_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const OR_KEY = process.env.OPENROUTER_API_KEY || '';
const OR_MODEL = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
const CHANNELS = (process.env.DIGEST_CHANNELS || 'telegram,durov').split(',').map((s) => s.trim()).filter(Boolean);
const PORT = Number(process.env.PORT || 8787);
const DEMO = !TOKEN;

const inbox = new Map(); // id -> msg (unread)
let offset = 0;

const demoMsgs = [
  { id: 'd1', chatId: 0, chat: 'Product team', from: 'Linh', text: 'Can we move the 3pm sync to 4pm today? Client call ran over.', ts: Date.now() - 120_000 },
  { id: 'd2', chatId: 0, chat: 'Direct', from: 'Marco', text: 'Thanks for the deck! Sharing it with the investors tonight.', ts: Date.now() - 60_000 },
  { id: 'd3', chatId: 0, chat: 'Family', from: 'Mom', text: 'Are you coming for dinner on Sunday?', ts: Date.now() },
];
if (DEMO) demoMsgs.forEach((m) => inbox.set(m.id, m));

async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`telegram ${method}: ${j.description}`);
  return j.result;
}

async function pollTelegram() {
  if (DEMO) return;
  try {
    const updates = await tg('getUpdates', { offset, timeout: 0, allowed_updates: ['message'] });
    for (const u of updates) {
      offset = u.update_id + 1;
      const m = u.message;
      if (!m || !m.text || m.from?.is_bot) continue;
      const chat = m.chat.title || [m.chat.first_name, m.chat.last_name].filter(Boolean).join(' ') || 'Direct';
      const from = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.from?.username || 'Someone';
      inbox.set(`${m.chat.id}:${m.message_id}`, { id: `${m.chat.id}:${m.message_id}`, chatId: m.chat.id, messageId: m.message_id, chat, from, text: m.text, ts: m.date * 1000 });
    }
  } catch (e) { console.error(e.message); }
}
setInterval(pollTelegram, 3000);
pollTelegram();

async function llm(system, user) {
  if (!OR_KEY) return null;
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'Glance Reply' },
      body: JSON.stringify({ model: OR_MODEL, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.4 }),
    });
    const j = await r.json();
    return j.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; }
}

async function drafts(msg) {
  const out = await llm(
    'You write reply suggestions for a smart-glasses messaging app. Return exactly 3 short replies (max 60 characters each), one per line, no numbering, no quotes. Vary them: one yes/accept, one decline or alternative, one neutral holding reply. Match the language of the message.',
    `Chat: ${msg.chat}\nFrom: ${msg.from}\nMessage: ${msg.text}`,
  );
  const lines = (out || '').split('\n').map((s) => s.replace(/^[-*\d.\s"]+|"$/g, '').trim()).filter(Boolean).slice(0, 3);
  return lines.length === 3 ? lines : fallbackDrafts(msg.text);
}

// Public channels have a web preview at t.me/s/<name>: read-only, no login.
async function channelPosts(name) {
  const r = await fetch(`https://t.me/s/${encodeURIComponent(name)}`, { headers: { 'User-Agent': 'GlanceReply/0.1' } });
  const html = await r.text();
  const posts = [...html.matchAll(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/g)]
    .map((m) => m[1].replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&(#\d+|amp|quot|apos|lt|gt|nbsp);/g, (_, e) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' })[e] ?? String.fromCharCode(Number(e.slice(1)))).replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return posts.slice(-5);
}

async function digest() {
  const items = [];
  for (const ch of CHANNELS.slice(0, 5)) {
    try {
      const posts = await channelPosts(ch);
      if (!posts.length) continue;
      const out = await llm('Summarize these channel posts into exactly 3 bullets, each under 100 characters, most important first. One per line, no symbols.', posts.join('\n---\n'));
      const bullets = (out || '').split('\n').map((s) => s.replace(/^[-*•\d.\s]+/, '').trim()).filter(Boolean).slice(0, 3);
      items.push({ channel: '@' + ch, bullets: bullets.length ? bullets : posts.slice(-3).reverse().map((p) => p.slice(0, 100)) });
    } catch (e) { console.error('digest', ch, e.message); }
  }
  return items;
}

function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  });
  res.end(JSON.stringify(obj));
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://x');
  let body = {};
  if (req.method === 'POST') {
    let raw = '';
    for await (const c of req) raw += c;
    try { body = JSON.parse(raw || '{}'); } catch { return send(res, 400, { error: 'bad json' }); }
  }
  try {
    if (url.pathname === '/api/inbox') return send(res, 200, { demo: DEMO, messages: [...inbox.values()].sort((a, b) => b.ts - a.ts) });
    if (url.pathname === '/api/drafts') {
      const msg = inbox.get(body.id);
      if (!msg) return send(res, 404, { error: 'unknown message' });
      return send(res, 200, { id: msg.id, drafts: await drafts(msg) });
    }
    if (url.pathname === '/api/send') {
      const msg = inbox.get(body.id);
      if (!msg || typeof body.text !== 'string' || !body.text.trim()) return send(res, 400, { error: 'id and text required' });
      if (!DEMO) await tg('sendMessage', { chat_id: msg.chatId, text: body.text.slice(0, 4000), reply_parameters: { message_id: msg.messageId } });
      else console.log(`[demo] reply to ${msg.from}: ${body.text}`);
      inbox.delete(msg.id);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/skip') { inbox.delete(body.id); return send(res, 200, { ok: true }); }
    if (url.pathname === '/api/digest') return send(res, 200, { items: await digest() });
    if (url.pathname === '/api/log') { console.log('[client]', JSON.stringify(body)); return send(res, 200, { ok: true }); }
    if (url.pathname === '/health') return send(res, 200, { ok: true, demo: DEMO, llm: !!OR_KEY });
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`Glance Reply server on :${PORT} (${DEMO ? 'DEMO mode' : 'Telegram bot'}; LLM ${OR_KEY ? 'on' : 'offline drafts'})`));

import {
  waitForEvenAppBridge,
  TextContainerProperty,
  ListContainerProperty,
  ListItemContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  StartUpPageCreateResult,
} from '@evenrealities/even_hub_sdk'
import { initial, step, render, withDrafts, enqueue, routeHubEvent, type State, type Gesture, type Msg, type DigestItem } from './core'

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8787'
const bridge = await waitForEvenAppBridge()

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${path} ${r.status}`)
  return r.json() as Promise<T>
}

let state: State = initial([])
let pageCreated = false
let lastKey = ''
const dismissed = new Set<string>()
let digestRequested = false

// Two containers: a title line and the body (text, or a list for reply choices).
function page() {
  const v = render(state)
  const title = new TextContainerProperty({
    xPosition: 0, yPosition: 0, width: 576, height: 44, borderWidth: 0, paddingLength: 6,
    containerID: 1, containerName: 'title', content: v.title, isEventCapture: 0,
  })
  const text = new TextContainerProperty({
    xPosition: 0, yPosition: 46, width: 576, height: v.list ? 66 : 242, borderWidth: 1, borderColor: 3, borderRadius: 6, paddingLength: 8,
    containerID: 2, containerName: 'body', content: v.body, isEventCapture: v.list ? 0 : 1,
  })
  const list = v.list && new ListContainerProperty({
    xPosition: 0, yPosition: 116, width: 576, height: 172, borderWidth: 0, paddingLength: 4,
    containerID: 3, containerName: 'replies', isEventCapture: 1,
    itemContainer: new ListItemContainerProperty({ itemCount: v.list.length, itemWidth: 560, isItemSelectBorderEn: 1, itemName: v.list }),
  })
  return { textObject: [title, text], listObject: list ? [list] : undefined, containerTotalNum: list ? 3 : 2 }
}

async function paint() {
  const p = page()
  const key = JSON.stringify(render(state))
  if (key === lastKey && pageCreated) return
  if (!pageCreated) {
    const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(p))
    if (result !== StartUpPageCreateResult.success) {
      // The startup page already exists (e.g. after a hot reload or app resume): rebuild instead.
      const rebuilt = await bridge.rebuildPageContainer(new RebuildPageContainer(p))
      if (!rebuilt) {
        console.error('initial page creation failed', result)
        return
      }
    }
    pageCreated = true
  } else {
    const rebuilt = await bridge.rebuildPageContainer(new RebuildPageContainer(p))
    if (import.meta.env.DEV) void fetch(API + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paint: render(state).title, rebuilt, containers: p.containerTotalNum }) }).catch(() => {})
    if (!rebuilt) {
      console.error('page rebuild failed')
      return
    }
  }
  lastKey = key
}

async function dispatch(g: Gesture, listIndex?: number) {
  const previousState = state
  const { state: next, effect } = step(state, g, listIndex)
  state = next
  await paint()
  if (!effect) return
  if (effect.type === 'exit') return void bridge.shutDownPageContainer(1)
  if (effect.type === 'needDrafts') {
    const msg = effect.msg
    try {
      const r = await api<{ id: string; drafts: string[] }>('/api/drafts', { id: msg.id })
      state = withDrafts(state, r.id, r.drafts)
    } catch {
      state = withDrafts(state, msg.id, ['Got it, thanks!', 'On it 👍', "I'll reply soon"])
    }
    return paint()
  }
  if (effect.type === 'skip') {
    dismissed.add(effect.msg.id)
    try { await api('/api/skip', { id: effect.msg.id }) } catch (e) { dismissed.delete(effect.msg.id); console.error(e) }
    return
  }
  if (effect.type === 'send') {
    try {
      await api('/api/send', { id: effect.msg.id, text: effect.text })
      dismissed.add(effect.msg.id)
    } catch (e) {
      // A failed network send must not look successful or lose the selected message.
      if (next.screen.kind === 'sent') state = { ...previousState, screen: { kind: 'reply', msg: effect.msg, drafts: previousState.screen.kind === 'reply' ? previousState.screen.drafts : [] } }
      console.error(e)
      await paint()
    }
  }
}

bridge.onEvenHubEvent((event) => {
  const routed = routeHubEvent(event)
  if (import.meta.env.DEV) void fetch(API + '/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, routed }) }).catch(() => {})
  if (routed) void dispatch(routed.gesture, routed.listIndex)
})

async function refresh() {
  try {
    const inbox = await api<{ messages: Msg[] }>('/api/inbox')
    state = enqueue(state, inbox.messages.filter((msg) => !dismissed.has(msg.id)))
  } catch (e) {
    console.error('refresh failed', e)
  }
  await paint()

  // Public channel fetches may be slow or unavailable. Never make the inbox wait for them.
  if (!digestRequested) {
    digestRequested = true
    void api<{ items: DigestItem[] }>('/api/digest').then(async (dig) => {
      state = { ...state, digest: dig.items }
      if (state.screen.kind === 'digest') await paint()
    }).catch((e) => console.error('digest failed', e))
  }
}

await refresh()
setInterval(() => void refresh(), 5000)

import {
  waitForEvenAppBridge,
  TextContainerProperty,
  ListContainerProperty,
  ListItemContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  OsEventTypeList,
} from '@evenrealities/even_hub_sdk'
import { initial, step, render, withDrafts, enqueue, type State, type Gesture, type Msg, type DigestItem } from './core'

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8787'
const bridge = await waitForEvenAppBridge()

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${path} ${r.status}`)
  return r.json() as Promise<T>
}

let state: State = initial([])
let first = true
let lastKey = ''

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
  if (key === lastKey && !first) return
  lastKey = key
  if (first) {
    first = false
    await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(p))
  } else {
    await bridge.rebuildPageContainer(new RebuildPageContainer(p))
  }
}

async function dispatch(g: Gesture, listIndex?: number) {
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
  if (effect.type === 'send') {
    try { await api('/api/send', { id: effect.msg.id, text: effect.text }) } catch (e) { console.error(e) }
  }
}

function typeOf(e?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  return e ? (e.eventType ?? OsEventTypeList.CLICK_EVENT) : null
}

bridge.onEvenHubEvent((event) => {
  const sys = typeOf(event.sysEvent)
  const txt = typeOf(event.textEvent)
  const lst = typeOf(event.listEvent)
  const t = lst ?? txt ?? sys
  if (sys === OsEventTypeList.DOUBLE_CLICK_EVENT || txt === OsEventTypeList.DOUBLE_CLICK_EVENT || lst === OsEventTypeList.DOUBLE_CLICK_EVENT) return void dispatch('double')
  if (t === OsEventTypeList.SCROLL_TOP_EVENT && !event.listEvent) return void dispatch('up')
  if (t === OsEventTypeList.SCROLL_BOTTOM_EVENT && !event.listEvent) return void dispatch('down')
  if (t === OsEventTypeList.CLICK_EVENT) return void dispatch('tap', event.listEvent?.currentSelectItemIndex ?? 0)
})

async function refresh() {
  try {
    const [inbox, dig] = await Promise.all([
      api<{ messages: Msg[] }>('/api/inbox'),
      state.digest.length ? Promise.resolve(null) : api<{ items: DigestItem[] }>('/api/digest').catch(() => null),
    ])
    state = enqueue(state, inbox.messages)
    if (dig) state = { ...state, digest: dig.items }
  } catch (e) {
    console.error('refresh failed', e)
  }
  await paint()
}

await refresh()
setInterval(refresh, 5000)

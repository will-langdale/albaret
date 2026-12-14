import { api, id } from './save'

export async function activity() {
  const enabled = await api('history/config', undefined, {
    signal: AbortSignal.timeout(3000),
  }).catch(() => undefined)
  if (enabled !== true) return { enabled, emit() {}, flush() {} }

  const session = id()
  const encoder = new TextEncoder()
  const queue = []
  let order = 0
  let busy = false
  let timer

  function schedule(delay) {
    if (!timer) timer = setTimeout(flush, delay)
  }

  function batch(maxBytes) {
    const result = []
    let size = 2
    for (const item of queue) {
      if (result.length === 32 || size + item.size > maxBytes) break
      result.push(item.event)
      size += item.size
    }
    return result
  }

  async function flush() {
    clearTimeout(timer)
    timer = undefined
    if (busy || !queue.length) return
    busy = true
    const pending = batch(480 * 1024)
    let retry = false
    try {
      await api('history/events', pending)
    } catch (error) {
      retry = !error.status || error.status >= 500 || error.status === 429
    } finally {
      busy = false
      if (!retry) {
        const last = pending.at(-1).order
        while (queue[0]?.event.order <= last) queue.shift()
      }
      if (queue.length) schedule(retry ? 2500 : 250)
    }
  }

  addEventListener('online', flush)
  addEventListener('pagehide', () => {
    const pending = batch(48 * 1024)
    if (pending.length)
      api('history/events', pending, { keepalive: true }).catch(() => {})
  })

  return {
    enabled: true,
    flush,
    emit(kind, data, attempt) {
      const event = {
        kind,
        data,
        attempt,
        at: new Date().toISOString(),
        session,
        order: ++order,
      }
      const size = encoder.encode(JSON.stringify(event)).length + 1
      if (size > 450 * 1024) return
      queue.push({ event, size })
      if (queue.length > 256) queue.shift()
      schedule(250)
    },
  }
}

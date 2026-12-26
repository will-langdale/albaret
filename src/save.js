const $ = (id) => document.getElementById(id)
export async function api(path, data, options) {
  const res = await fetch('/api/' + path, {
    signal: AbortSignal.timeout(45000),
    ...options,
    ...(data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'X-Albaret': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
  })
  if (!res.ok)
    throw Object.assign(new Error('Request failed (' + res.status + ')'), {
      status: res.status,
    })
  if (res.status !== 204) return res.json()
}
export const id = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
function patch(before, after, meta, Base) {
  let i = 0,
    j = 0
  while (i < Math.min(before.length, after.length) && before[i] === after[i])
    i++
  if (/[\uDC00-\uDFFF]/.test(before[i] || '')) i--
  while (
    j < Math.min(before.length, after.length) - i &&
    before.at(-1 - j) === after.at(-1 - j)
  )
    j++
  if (j && /[\uDC00-\uDFFF]/.test(before[before.length - j])) j--
  return {
    ID: id(),
    Base,
    Source: meta.source,
    Speech: meta.speech || '',
    AttemptID: meta.attempt,
    At: new TextEncoder().encode(before.slice(0, i)).length,
    Removed: before.slice(i, before.length - j),
    Inserted: after.slice(i, after.length - j),
  }
}
export async function storage(download, events) {
  const status = $('save')
  const warn = (text) => {
    $('warning').textContent = text
    $('recovery').hidden = false
  }
  const prefix = 'albaret:'
  const drafts = () =>
    Object.keys(localStorage).filter((k) => k.startsWith(prefix))
  let key = prefix + id()
  let doc
  try {
    doc = await api('document')
  } catch {
    status.textContent = 'Offline'
    warn('Cannot load manuscript. Reconnect and refresh.')
  }
  $('recover').onclick = () => {
    const panel = $('copies').querySelector('div')
    panel.replaceChildren()
    function row(name, text, k) {
      const label = document.createElement('p'),
        save = document.createElement('button')
      label.textContent = name + ' — ' + text.slice(0, 65)
      save.textContent = 'Download Markdown'
      save.onclick = () => download(text, name + '.md')
      panel.append(label, save)
      if (k && (k !== key || blocked)) {
        const remove = document.createElement('button')
        remove.textContent = 'Discard copy'
        remove.onclick = () => {
          if (confirm('Discard this local recovery copy?')) {
            localStorage.removeItem(k)
            $('copies').close()
          }
        }
        panel.append(remove)
      }
    }
    for (const k of drafts()) {
      const d = JSON.parse(localStorage[k])
      row('Draft ' + d.time, d.text, k)
    }
    api('document')
      .then((d) => row('Server revision ' + d.Revision, d.Text))
      .catch(() => row('Unavailable', 'Server offline'))
    $('copies').showModal()
  }
  let text = doc?.Text ?? '',
    queue = [],
    timer,
    busy = false,
    blocked = !doc
  const keys = drafts()
  if (keys.length === 1 && (!doc || keys[0] === sessionStorage.recoveryKey)) {
    const draft = JSON.parse(localStorage[keys[0]])
    if (
      !doc ||
      draft.queue[0]?.Base === doc.Revision ||
      draft.queue[0]?.Base + 1 === doc.Revision
    ) {
      text = draft.text
      queue = draft.queue
      key = keys[0]
    } else
      warn('A different local draft exists. Download it before discarding.')
  } else if (keys.length)
    warn('Local drafts found. Compare downloads before discarding.')
  function persist() {
    try {
      sessionStorage.recoveryKey = key
      if (queue.length)
        localStorage[key] = JSON.stringify({
          text,
          queue,
          time: new Date().toLocaleString(),
        })
      else localStorage.removeItem(key)
    } catch {
      warn('Local recovery unavailable. Download a copy.')
    }
  }
  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(flush, delay)
  }
  async function flush() {
    if (busy || blocked) return
    busy = true
    try {
      while (queue.length) {
        status.textContent = 'Saving…'
        doc.Revision = await api('document', queue[0])
        queue.shift()
        persist()
      }
      status.textContent = 'Saved'
      status.className = 'ok'
    } catch (e) {
      blocked = [409, 422, 400, 413].includes(e.status)
      const pending = queue[0]
      if (blocked && pending?.AttemptID)
        events.emit(
          'document.save_rejected',
          { transaction: pending.ID, base: pending.Base, status: e.status },
          pending.AttemptID,
        )
      status.textContent = 'Unsaved'
      if (blocked)
        warn(
          e.status === 409
            ? 'The server has a newer revision. Download both copies, then discard this draft and reload.'
            : 'Save rejected. Download a backup before reloading.',
        )
      else schedule(2500)
    } finally {
      busy = false
    }
  }
  addEventListener('online', flush)
  if (doc) flush()
  return {
    text,
    change(next, meta) {
      const last = queue.at(-1)
      if (
        meta.source === 'manual' &&
        last?.Source === 'manual' &&
        (!busy || queue.length > 1)
      ) {
        const start = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
          new TextEncoder().encode(text).slice(0, last.At),
        ).length
        text =
          text.slice(0, start) +
          last.Removed +
          text.slice(start + last.Inserted.length)
        queue.pop()
      }
      const entry = patch(
        text,
        next,
        meta,
        (doc?.Revision ?? -1) + queue.length,
      )
      queue.push(entry)
      text = next
      persist()
      status.className = ''
      status.textContent = 'Unsaved'
      schedule(400)
      return entry.ID
    },
  }
}

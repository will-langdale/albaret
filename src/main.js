import { interpreter } from './command'
import { setupVoice } from './voice'
import { storage } from './save'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/source-serif-4/wght-italic.css'
import '@fontsource-variable/dm-sans'
import './style.css'
import { editor } from './editor'
import { activity } from './events'

const $ = (id) => document.getElementById(id)
for (const b of document.querySelectorAll('[data-icon]')) {
  if (b.title) b.setAttribute('aria-label', b.title)
  b.insertAdjacentHTML(
    'afterbegin',
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
      b.dataset.icon +
      '"/></svg>',
  )
}
const theme = $('theme')
theme.value = localStorage.theme || 'auto'
theme.onchange = () =>
  (document.documentElement.dataset.theme = localStorage.theme = theme.value)
theme.onchange()
function download(text, name = 'manuscript.md') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([text], { type: 'text/markdown;charset=utf-8' }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
let previous
function report(doc, sel, u, r) {
  if (doc !== previous) {
    previous = doc
    const words =
      doc.toString().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ||
      0
    $('count').textContent = words + ' word' + (words === 1 ? '' : 's')
    const heading = doc.line(1).text.match(/^# (.+)/)
    $('title').hidden = !!heading
    document.title = (heading?.[1] || 'Untitled') + ' · Albaret'
  }
  const line = doc.lineAt(sel.head)
  $('position').textContent =
    'Ln ' + line.number + ', Col ' + (sel.head - line.from + 1)
  $('undo').disabled = !u
  $('redo').disabled = !r
}
const events = await activity()
$('settings').onclick = () => {
  events.flush()
  $('prefs').showModal()
}
const captureStatus =
  events.enabled === undefined ? 'unavailable' : events.enabled ? 'on' : 'off'
$('event-capture').textContent =
  'Activity capture is ' +
  captureStatus +
  '. History downloads may contain private manuscript text and transcripts.'
const store = await storage(download, events)
const recent = []
const edit = editor(
  store.text,
  (text, meta) => {
    recent.push(meta.source + ' ' + (meta.speech || '').slice(0, 200))
    if (recent.length > 5) recent.shift()
    return store.change(text, meta)
  },
  report,
  events,
)
$('title').onclick = () => {
  const title = prompt('Manuscript title')
  if (title?.trim()) {
    const insert = '# ' + title.trim() + '\n'
    edit.apply(
      [{ from: 0, to: 0, insert }],
      { source: 'manual' },
      { anchor: insert.length },
    )
  }
  edit.focus()
}
for (const name of ['undo', 'redo', 'find'])
  $(name).onclick = () => {
    edit.focus()
    edit[name]()
  }
$('download').onclick = () => download(edit.text())
$('editor').onclick = (event) => {
  if (event.target === $('editor')) edit.focus()
}
edit.focus()
setupVoice(edit, interpreter(edit, recent, events), events)

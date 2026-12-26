import { api, id } from './save'
import { record } from './recorder'
const $ = (id) => document.getElementById(id)
const modes = ['dictate', 'command']
export async function setupVoice(edit, command, events) {
  let provider = 'off'
  try {
    provider = await api('voice')
  } catch {}
  const mock = provider === 'Mock'
  const touchControls = matchMedia('(pointer: coarse)')
  const msg = $('message')
  let active,
    waiting = 0,
    serial = Promise.resolve(),
    timer,
    binding = -1
  const keys = JSON.parse(localStorage.keysVoice || '["F8","F9"]')
  function show(text, partial = false) {
    clearTimeout(timer)
    msg.textContent = text
    msg.classList.toggle('partial', partial)
    if (!active && !waiting)
      timer = setTimeout(() => (msg.textContent = ''), 5000)
  }
  $('privacy').textContent =
    provider === 'off'
      ? 'Voice off. Set OPENROUTER_API_KEY on the server to enable it.'
      : mock
        ? 'Mock mode uses sample speech. No microphone or AI calls.'
        : 'OpenRouter receives speech audio and, for commands, your manuscript and recent edit context. No raw audio is saved here.'
  function labels() {
    $('provider').textContent =
      provider === 'off'
        ? 'Voice off'
        : provider + (touchControls.matches ? ' · Tap to start or stop' : ' · Hold to speak')
    modes.forEach((name, i) => {
      const shortcut = $(name).querySelector('kbd')
      shortcut.textContent = keys[i]
      shortcut.hidden = touchControls.matches
      $('key' + i).textContent = binding === i ? 'Press key…' : keys[i]
    })
    document.documentElement.style.setProperty(
      '--hint',
      JSON.stringify(
        provider === 'off'
          ? 'Start writing…'
          : touchControls.matches
            ? 'Start writing, or tap Dictate…'
            : 'Start writing, or hold ' + keys[0] + ' to dictate…',
      ),
    )
  }
  labels()
  touchControls.addEventListener('change', labels)
  $('prefs').onclose = () => {
    binding = -1
    labels()
    edit.focus()
  }
  function start(i, key) {
    if (active || document.querySelector('dialog[open]')) return
    if (provider === 'off') {
      show($('privacy').textContent)
      return
    }
    const job = (active = {
      startedAt: performance.now(),
      manual: edit.manual(),
      i,
      key,
      parts: [],
      revision: edit.revision(),
      ahead: waiting > 0,
      selection: edit.selection(),
      attempt: events.enabled ? id() : undefined,
    })
    events.emit(
      'voice.started',
      {
        mode: modes[i],
        provider,
        revision: job.revision,
        anchor: job.selection.anchor,
        head: job.selection.head,
      },
      job.attempt,
    )
    $(modes[i]).classList.add('active')
    $(modes[i]).setAttribute('aria-pressed', 'true')
    show(i ? 'Listening for a command…' : 'Dictating…')
    function partial(index, text) {
      if (active !== job) return
      job.parts[index] = text
      show(job.parts.join(' '), true)
    }
    function ready() {
      if (active !== job || job.readyAt !== undefined) return
      job.readyAt = performance.now()
      events.emit(
        'voice.capture_ready',
        { mode: modes[i], simulated: mock, startupMs: Math.round(job.readyAt - job.startedAt) },
        job.attempt,
      )
    }
    if (mock) {
      ready()
      const sample = i
        ? 'Change the bear into a wolf.'
        : 'A brown bear crossed the river.'
      partial(0, sample.slice(0, 9))
      setTimeout(() => partial(0, sample), 180)
      job.stop = async () => {
        await new Promise((r) => setTimeout(r, 160))
        return sample
      }
    } else
      job.stop = record(
        partial,
        (reason, error) => {
          if (active === job) stop(reason, error)
        },
        job.attempt,
        ready,
      )
    job.limit = setTimeout(() => stop('time_limit'), 120000)
  }
  function stop(reason, error) {
    if (!active) return
    const job = active
    active = null
    clearTimeout(job.limit)
    $(modes[job.i]).classList.remove('active')
    $(modes[job.i]).setAttribute('aria-pressed', 'false')
    const stoppedAt = performance.now()
    events.emit(
      'voice.capture_stopped',
      {
        mode: modes[job.i],
        reason,
        elapsedMs: Math.round(stoppedAt - job.startedAt),
        captureMs: job.readyAt === undefined ? null : Math.round(stoppedAt - job.readyAt),
      },
      job.attempt,
    )
    const result = job.stop(!!error).catch((e) => {
      error = e.message
    })
    waiting++
    show('Finalising transcription…')
    serial = serial
      .then(async () => {
        const speech = await result
        if (speech)
          events.emit('voice.transcribed', { transcript: speech }, job.attempt)
        if (error || !speech)
          throw Error(error || 'No speech captured. Try speaking a little longer.')
        if (
          job.manual !== edit.manual() ||
          (!job.ahead && edit.revision() !== job.revision)
        )
          throw Error('Document changed. Repeat the last action.')
        if (job.i) {
          if (!job.ahead && !edit.selection().eq(job.selection))
            throw Error('Selection changed. Repeat the command.')
          if (!active) show('Applying command…')
          return command(speech, mock, job.attempt)
        }
        const { from, to } = job.ahead ? edit.selection() : job.selection
        const text = edit.text()
        const space =
          from &&
          /[^\s([{“]$/.test(text.slice(0, from)) &&
          !/^[.,!?;:]/.test(speech)
            ? ' '
            : ''
        const insert = space + speech
        edit.apply(
          [{ from, to, insert }],
          {
            source: 'dictation',
            speech,
            attempt: job.attempt,
            operations: ['insert'],
          },
          { anchor: from + insert.length },
        )
        return 'Dictation added'
      })
      .then((message) => {
        events.emit('voice.finished', { status: 'completed' }, job.attempt)
        return message
      })
      .catch((e) => {
        events.emit(
          'voice.finished',
          { status: 'failed', message: e.message },
          job.attempt,
        )
        return e.message
      })
      .then((message) => {
        waiting--
        if (!active) show(waiting ? 'Finalising transcription…' : message)
      })
  }
  modes.forEach((name, i) => {
    $('key' + i).onclick = () => {
      binding = i
      labels()
    }
    const b = $(name)
    b.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      e.preventDefault()
      if (e.pointerType === 'touch') return
      b.setPointerCapture(e.pointerId)
      edit.focus()
      start(i, e.pointerId)
    }
    b.onpointerup = (e) => {
      if (e.pointerType === 'touch') {
        if (!e.isPrimary || !b.contains(document.elementFromPoint(e.clientX, e.clientY)))
          return
        if (active?.key === 'touch' && active.i === i) stop('user')
        else if (!active) start(i, 'touch')
        return
      }
      if (active?.key === e.pointerId) stop('user')
    }
    b.onpointercancel = (e) => {
      if (active?.key === e.pointerId) stop('pointer_cancelled')
    }
    b.onlostpointercapture = (e) => {
      if (active?.key === e.pointerId) stop('pointer_capture_lost')
    }
    b.onkeydown = (e) => {
      if (['Space', 'Enter'].includes(e.code) && !e.repeat) start(i, e.code)
    }
  })
  addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || e.isComposing) return
      if (binding >= 0) {
        e.preventDefault()
        if (
          /^(F([1-9]|1[0-9]|2[0-4])|(Shift|Alt|Control|Meta)(Left|Right))$/.test(
            e.code,
          ) &&
          !keys.includes(e.code)
        ) {
          keys[binding] = e.code
          localStorage.keysVoice = JSON.stringify(keys)
        }
        binding = -1
        labels()
        return
      }
      if (active && /Left|Right/.test(active.key) && active.key !== e.code)
        stop('shortcut_cancelled', 'Shortcut cancelled.')
      const i = keys.indexOf(e.code)
      if (
        i < 0 ||
        document.querySelector('dialog[open]') ||
        e.target.matches('input,textarea,select')
      )
        return
      if (
        /^F/.test(e.code) &&
        (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey)
      )
        return
      if (/^F/.test(e.code)) e.preventDefault()
      start(i, e.code)
    },
    true,
  )
  addEventListener('keyup', (e) => {
    if (active?.key === e.code) stop('user')
  })
  addEventListener('blur', () => stop(document.hidden ? 'page_hidden' : 'focus_lost'))
  addEventListener('offline', () => stop('offline', 'Connection lost. Recording stopped.'))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop('page_hidden')
    if (document.hidden) events.flush()
  })
}

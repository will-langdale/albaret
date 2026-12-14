import { api } from './save'
function check(ok, reason = 'Invalid command response. Nothing changed.') {
  if (!ok) throw Error(reason)
}
function fields(object, list) {
  check(
    object &&
      typeof object === 'object' &&
      Object.keys(object).sort().join() === list,
  )
}
// Resolve exact quotes in the original string. JS and CodeMirror both index UTF-16.
export function plan(reply, { text, revision, from, to }) {
  fields(reply, 'ops,reason,revision')
  check(reply.revision === revision, 'Stale command. Try again.')
  check(
    Array.isArray(reply.ops) &&
      reply.ops.length <= 32 &&
      typeof reply.reason === 'string',
  )
  check(
    reply.ops.length,
    reply.reason.slice(0, 160) || 'Please clarify the passage.',
  )
  check(
    Number.isInteger(from) &&
      Number.isInteger(to) &&
      from >= 0 &&
      from <= to &&
      to <= text.length,
  )
  function locate(quote) {
    check(quote, 'No passage specified.')
    if (text.slice(from, to) === quote) return from
    const index = text.indexOf(quote)
    check(index >= 0, 'Passage not found.')
    check(
      text.lastIndexOf(quote) === index,
      'Multiple matches. Select the intended passage.',
    )
    return index
  }
  const changes = []
  for (const op of reply.ops) {
    fields(op, 'before,target,type,value')
    check(
      Object.values(op).every(
        (s) =>
          typeof s === 'string' &&
          s.isWellFormed() &&
          !/[\r\0]/.test(s) &&
          s.length <= 64000,
      ),
    )
    const { type, target, value, before } = op
    if (['undo', 'redo', 'select', 'navigate'].includes(type)) {
      check(reply.ops.length === 1 && !value)
      if (type === 'undo' || type === 'redo') {
        check(!target)
        return { type }
      }
      const a = type === 'navigate' && !target ? text.length : locate(target)
      return {
        type: 'select',
        args: [a, type === 'select' ? a + target.length : a],
      }
    }
    if (type === 'insert') {
      check(value && !target)
      changes.push({ from, to: from, insert: value })
      continue
    }
    const start = locate(target),
      end = start + target.length
    check(['delete', 'move', 'replace'].includes(type))
    check(type === 'replace' ? !!value : !value)
    changes.push({ from: start, to: end, insert: value })
    if (type === 'move') {
      const pos = before ? locate(before) : text.length
      check(pos < start || pos > end)
      changes.push({ from: pos, to: pos, insert: target })
    }
  }
  changes.sort((a, b) => a.from - b.from)
  changes.forEach((c, i) => {
    if (i)
      check(
        changes[i - 1].to <= c.from && changes[i - 1].from !== c.from,
        'Edits overlap. Try separate commands.',
      )
  })
  check(changes.reduce((n, c) => n + c.insert.length, 0) <= 64000)
  const insertion = reply.ops.length === 1 && reply.ops[0].type === 'insert'
  return {
    changes,
    selection: insertion
      ? { anchor: from + changes[0].insert.length }
      : undefined,
  }
}
export function interpreter(edit, recent, events) {
  return async (instruction, mock, attempt) => {
    const { from, to } = edit.selection(),
      text = edit.text(),
      revision = edit.revision()
    const context = {
      from,
      to,
      text,
      revision,
      selected: text.slice(from, to),
      instruction,
      recent,
    }
    let stage = 'context'
    try {
      check(
        new TextEncoder().encode(text).length <= 64000,
        'Commands support up to 64,000 UTF-8 bytes. Dictation remains available.',
      )
      stage = 'model'
      const response = mock
        ? {
            revision,
            reason: '',
            ops: [
              { type: 'replace', target: 'bear', value: 'wolf', before: '' },
            ],
          }
        : await api('command', { ...context, attemptId: attempt })
      if (mock)
        events.emit('command.mock_proposed', { proposal: response }, attempt)
      stage = 'context'
      check(
        edit.revision() === revision &&
          edit.selection().from === from &&
          edit.selection().to === to,
        'Document or cursor changed. Try again.',
      )
      stage = 'validation'
      const { changes, selection, type, args } = plan(response, context)
      stage = 'editor'
      const operations = response.ops.map((op) => op.type)
      const meta = {
        source: 'command',
        speech: instruction,
        attempt,
        operations,
      }
      if (changes) edit.apply(changes, meta, selection)
      else if (type === 'select') edit.select(...args, meta)
      else if (!edit[type](meta)) {
        events.emit('command.finished', { status: 'noop', operations }, attempt)
        return 'Nothing to ' + type
      }
      events.emit(
        'command.finished',
        { status: 'applied', operations },
        attempt,
      )
      return 'Command applied'
    } catch (error) {
      events.emit(
        'command.finished',
        {
          status: 'rejected',
          stage,
          message: error.message,
          httpStatus: error.status,
        },
        attempt,
      )
      throw error
    }
  }
}

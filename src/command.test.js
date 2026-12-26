import { test, expect } from 'bun:test'
import { plan } from './command'
const context = { text: '🐻 brown bear bear', revision: 1, from: 0, to: 0 }
const replace = { type: 'replace', target: 'brown', value: 'polar', before: '' }
const reply = (...ops) => ({ revision: 1, ops, reason: '' })
test('atomic Unicode edits', () => {
  expect(
    plan(reply(replace, { ...replace, target: '🐻', value: 'A' }), context)
      .changes,
  ).toEqual([
    { from: 0, to: 2, insert: 'A' },
    { from: 3, to: 8, insert: 'polar' },
  ])
})
test('selection resolves ambiguity', () => {
  expect(
    plan(reply({ ...replace, target: 'bear' }), { ...context, from: 9, to: 13 })
      .changes[0].from,
  ).toBe(9)
})
test('invalid, ambiguous, overlapping and stale proposals', () => {
  for (const r of [
    null,
    {},
    reply({ ...replace, target: 'bear' }),
    reply({ ...replace, value: '\ud800' }),
    reply(replace, replace),
    reply({ ...replace, type: 'eval' }),
    reply({ ...replace, target: 'ghost' }),
    { ...reply(replace), revision: 2 },
    reply({ ...replace, value: null }),
  ])
    expect(() => plan(r, context)).toThrow()
})
test('move and navigate', () => {
  expect(
    plan(
      reply({
        ...replace,
        type: 'move',
        target: 'brown',
        before: '🐻',
        value: '',
      }),
      context,
    ).changes,
  ).toHaveLength(2)
  expect(
    plan(
      reply({ ...replace, type: 'navigate', target: '', value: '' }),
      context,
    ).args,
  ).toEqual([18, 18])
})

test('explicit replacement rejects a missing source and an unrelated proposal', () => {
  const ctx = {
    ...context,
    text: 'The lighthouse flashed twice before dawn.',
    instruction: 'Replace the purple submarine with the red canoe.',
  }
  const unrelated = reply({ ...replace, target: 'lighthouse', value: 'red canoe' })
  expect(() => plan(unrelated, ctx)).toThrow('Requested phrase not found')
  ctx.text += ' A purple submarine surfaced.'
  expect(() => plan(unrelated, ctx)).toThrow('did not target the requested phrase')
  const correct = reply({ ...replace, target: 'purple submarine', value: 'red canoe' })
  expect(plan(correct, ctx).changes).toEqual([
    { from: ctx.text.indexOf('purple submarine'), to: ctx.text.indexOf(' surfaced'), insert: 'red canoe' },
  ])
})

test('quoted literals and selection or description-based replacements', () => {
  const target = reply({ ...replace, target: 'brown', value: 'polar' })
  for (const instruction of [
    'Replace “brown” with “polar”.',
    'Replace the selected word with polar.',
    'Replace the adjective describing the bear with polar.',
    'Replace the word before bear with polar.',
  ]) expect(plan(target, { ...context, instruction }).changes).toHaveLength(1)
})

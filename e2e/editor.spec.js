import { test, expect } from '@playwright/test'
const content = (p) => p.locator('.cm-content')
async function saved(p) {
  await expect(p.locator('#save')).toHaveText('Saved')
}
test.beforeEach(async ({ page: p }) => {
  await p.goto('/')
  await expect(p.locator('#provider')).toContainText('Mock')
  await content(p).focus()
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Backspace')
  await saved(p)
})
test('Markdown, Unicode, search, history, refresh and export', async ({
  page: p,
}) => {
  const text = '# Winter 🐻\n\nThe **snow** fell.'
  await p.keyboard.insertText(text)
  await saved(p)
  await p.reload()
  await expect(content(p)).toContainText('The **snow** fell.')
  await p.keyboard.press('Control+End')
  await p.keyboard.type('!')
  await p.locator('#undo').click()
  await expect(content(p)).not.toContainText('!')
  await p.locator('#redo').click()
  await expect(content(p)).toContainText('!')
  await saved(p)
  await p.locator('#find').click()
  await expect(p.locator('.cm-search')).toBeVisible()
  const pending = p.waitForEvent('download')
  await p.locator('#download').click()
  const file = await pending
  const { readFile } = await import('node:fs/promises')
  expect(await readFile(await file.path(), 'utf8')).toBe(text + '!')
})
test('provisional speech, rapid command, atomic undo and redo', async ({
  page: p,
}) => {
  await p.keyboard.down('F8')
  await expect(p.locator('output')).toContainText('A brown')
  await expect(content(p)).not.toContainText('bear')
  await p.keyboard.up('F8')
  await p.keyboard.press('F9')
  await expect(content(p)).toHaveText('A brown wolf crossed the river.')
  await p.keyboard.press('Control+z')
  await expect(content(p)).toHaveText('A brown bear crossed the river.')
  await p.keyboard.press('Control+z')
  await expect(content(p)).not.toContainText('bear')
  await p.keyboard.press('Control+Shift+z')
  await saved(p)
  await p.reload()
  await expect(content(p)).toHaveText('A brown bear crossed the river.')
})
test('blur stops capture and duplicate releases do not repeat', async ({
  page: p,
}) => {
  await p.keyboard.down('F8')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await p.keyboard.up('F8')
  await expect(p.locator('#dictate')).not.toHaveClass(/active/)
  await expect(content(p)).toHaveText('A brown bear crossed the river.')
  await saved(p)
})
test('manual edits win over delayed voice', async ({ page: p }) => {
  await p.keyboard.press('F8')
  await p.keyboard.insertText('keep')
  await expect(p.locator('output')).toContainText('changed')
  await expect(content(p)).toHaveText('keep')
  await saved(p)
})
test('interrupted save recovers and conflicting tabs cannot overwrite', async ({
  page: p,
  context,
}) => {
  await p.route('**/api/document', (r) =>
    r.request().method() === 'POST' ? r.abort() : r.continue(),
  )
  await p.keyboard.insertText('local words')
  await expect(p.locator('#save')).toHaveText('Unsaved')
  await p.unrouteAll()
  await p.reload()
  await expect(content(p)).toHaveText('local words')
  await saved(p)
  const b = await context.newPage()
  await b.goto('/')
  await expect(content(b)).toHaveText('local words')
  await p.keyboard.insertText('one')
  await saved(p)
  await b.keyboard.insertText('two')
  await expect(b.locator('#warning')).toContainText('revision')
  await b.locator('#recover').click()
  await expect(b.locator('#copies')).toContainText('two')
  await expect(b.locator('#copies')).toContainText('one')
})
test('missing credentials leave a usable editor', async ({ page: p }) => {
  await p.route('**/api/voice', (r) => r.fulfill({ json: 'off' }))
  await p.reload()
  await expect(p.locator('#provider')).toHaveText('Voice off')
  await p.keyboard.press('F8')
  await expect(p.locator('output')).toContainText('OPENROUTER_API_KEY')
  await p.keyboard.type('Manual')
  await saved(p)
})
test('two edits form one undo operation and a stale reply cannot overwrite typing', async ({
  page: p,
}) => {
  await p.route('**/api/voice', (r) => r.fulfill({ json: 'OpenRouter' }))
  await p.route('**/api/transcribe', (r) =>
    r.fulfill({ json: 'Change both animals' }),
  )
  await p.route('**/api/command', async (r) => {
    const { revision } = r.request().postDataJSON()
    await new Promise((resolve) => setTimeout(resolve, 350))
    await r.fulfill({
      json: {
        revision,
        reason: '',
        ops: [
          ['fox', 'cat'],
          ['bear', 'wolf'],
        ].map(([target, value]) => ({
          type: 'replace',
          target,
          value,
          before: '',
        })),
      },
    })
  })
  await p.addInitScript(() => {
    const track = { stop() {} }
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        }),
      },
    })
    window.AudioContext = class {
      audioWorklet = { addModule: async () => {} }
      createMediaStreamSource() {
        return { connect: (node) => node }
      }
      resume() {}
      close() {}
    }
    window.AudioWorkletNode = class {
      port = {
        postMessage: () => {
          this.port.onmessage({ data: new Float32Array(2048).fill(0.5) })
          this.port.onmessage({ data: null })
        },
      }
      connect() {}
    }
  })
  await p.reload()
  await expect(p.locator('#provider')).toContainText('OpenRouter')
  await p.keyboard.insertText('🐻 fox bear')
  await p.keyboard.press('F9')
  await expect(content(p)).toHaveText('🐻 cat wolf')
  await p.keyboard.press('Control+z')
  await expect(content(p)).toHaveText('🐻 fox bear')
  await p.keyboard.press('F9')
  await expect(p.locator('output')).toContainText('Applying')
  await p.keyboard.insertText('!')
  await expect(p.locator('output')).toContainText('changed')
  await expect(content(p)).toHaveText('🐻 fox bear!')
  await saved(p)
})
test('title puts the caret in the body and search accepts keyboard input', async ({
  page: p,
}) => {
  p.once('dialog', (dialog) => dialog.accept('A beginning'))
  await p.locator('#title').click()
  await p.keyboard.type('Once')
  await expect(p.locator('.cm-line').first()).toHaveText('# A beginning')
  await expect(p.locator('.cm-line').nth(1)).toHaveText('Once')
  await p.locator('#find').click()
  const search = p.locator('.cm-search input').first()
  await search.click()
  await search.fill('Once')
  await expect(search).toBeFocused()
  await saved(p)
})

test('exports correlated activity and raw manuscript transactions', async ({
  page: p,
}) => {
  await p.keyboard.insertText('bear')
  await p.keyboard.press('ArrowLeft')
  await p.keyboard.press('F9')
  await expect(content(p)).toHaveText('wolf')
  await saved(p)
  const readLines = (text) =>
    text.trim().split('\n').filter(Boolean).map(JSON.parse)
  const currentAttempt = async () => {
    const response = await p.request.get('/api/history/events')
    const records = readLines(await response.text())
    return records.findLast(
      (entry) =>
        entry.kind === 'voice.started' && entry.data.mode === 'command',
    )?.attempt
  }
  await expect.poll(currentAttempt).toBeTruthy()
  const attempt = await currentAttempt()
  const commandActivity = async () => {
    const response = await p.request.get(
      '/api/history/events?attempt=' + attempt,
    )
    return readLines(await response.text())
  }
  await expect
    .poll(async () => (await commandActivity()).map((e) => e.kind))
    .toEqual(
      expect.arrayContaining([
        'voice.transcribed',
        'command.mock_proposed',
        'editor.applied',
        'command.finished',
        'document.saved',
      ]),
    )
  const events = await commandActivity()
  expect(
    events.find((e) => e.kind === 'voice.transcribed').data.transcript,
  ).toBe('Change the bear into a wolf.')
  const edit = events.find((e) => e.kind === 'editor.applied')
  expect(edit.data.operations).toEqual(['replace'])
  expect(events.find((e) => e.kind === 'document.saved').data.transaction).toBe(
    edit.data.transaction,
  )

  await p.getByRole('button', { name: 'Preferences' }).click()
  const { readFile } = await import('node:fs/promises')
  for (const [label, filename] of [
    ['Download activity history', 'events.jsonl'],
    ['Download raw manuscript journal', 'history.jsonl'],
  ]) {
    const pending = p.waitForEvent('download')
    await p.getByRole('link', { name: label }).click()
    const file = await pending
    expect(file.suggestedFilename()).toBe(filename)
    const rows = readLines(await readFile(await file.path(), 'utf8'))
    if (filename === 'history.jsonl') {
      expect(rows.find((r) => r.ID === edit.data.transaction)).toMatchObject({
        AttemptID: attempt,
        Inserted: 'wolf',
      })
    } else {
      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'selection.changed',
            session: edit.session,
            data: expect.objectContaining({
              source: 'user',
              before: { anchor: 4, head: 4 },
              after: { anchor: 3, head: 3 },
            }),
          }),
        ]),
      )
    }
  }
})

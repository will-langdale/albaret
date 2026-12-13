import { EditorView, keymap, placeholder, Decoration } from '@codemirror/view'
import {
  history,
  historyKeymap,
  defaultKeymap,
  undo,
  redo,
  undoDepth,
  redoDepth,
  isolateHistory,
} from '@codemirror/commands'
import { searchKeymap, openSearchPanel } from '@codemirror/search'
import {
  StateField,
  StateEffect,
  Transaction,
  Annotation,
} from '@codemirror/state'
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { markdown } from '@codemirror/lang-markdown'

const action = Annotation.define(),
  flash = StateEffect.define()
const marks = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(flash)) return effect.value
    return tr.docChanged ? Decoration.none : value
  },
  provide: (f) => EditorView.decorations.from(f),
})
export function editor(doc, onChange, onState) {
  let manual = 0,
    revision = 0,
    timer,
    speech = ''
  const view = new EditorView({
    parent: document.querySelector('#editor'),
    doc,
    extensions: [
      history(),
      markdown(),
      marks,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        'aria-label': 'Manuscript',
        spellcheck: 'true',
      }),
      placeholder('Start writing…'),
      keymap.of([...historyKeymap, ...searchKeymap, ...defaultKeymap]),
      syntaxHighlighting(
        HighlightStyle.define([
          { tag: tags.heading1, class: 'heading' },
          { tag: tags.heading, fontWeight: '650' },
          { tag: tags.emphasis, fontStyle: 'italic' },
          { tag: tags.strong, fontWeight: '700' },
          {
            tag: [tags.link, tags.monospace, tags.processingInstruction],
            color: 'var(--accent)',
          },
        ]),
      ),
      EditorView.updateListener.of((update) => {
        for (const tr of update.transactions)
          if (tr.docChanged) {
            revision++
            const meta = tr.annotation(action) || {
              speech,
              source: tr.isUserEvent('undo')
                ? 'undo'
                : tr.isUserEvent('redo')
                  ? 'redo'
                  : 'manual',
            }
            if (!meta.speech) manual++
            onChange(tr.newDoc.toString(), meta)
          }
        if (update.docChanged || update.selectionSet) report()
      }),
    ],
  })
  view.contentDOM.addEventListener(
    'keydown',
    (event) => {
      if (
        event.shiftKey &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 'z'
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
        redo(view)
      }
    },
    true,
  )
  function historyAction(fn, s) {
    speech = s
    try {
      return fn(view)
    } finally {
      speech = ''
    }
  }
  const selection = () => view.state.selection.main
  function report() {
    onState(
      view.state.doc,
      selection(),
      undoDepth(view.state),
      redoDepth(view.state),
    )
  }
  report()
  return {
    manual: () => manual,
    text: () => view.state.doc.toString(),
    selection,
    revision: () => revision,
    focus: () => view.focus(),
    undo: (s = '') => historyAction(undo, s),
    redo: (s = '') => historyAction(redo, s),
    find: () => openSearchPanel(view),
    select: (anchor, head = anchor) =>
      view.dispatch({ selection: { anchor, head }, scrollIntoView: true }),
    apply(changes, meta, selection) {
      view.dispatch({
        changes,
        selection,
        scrollIntoView: !!selection,
        annotations: [
          action.of(meta),
          isolateHistory.of('full'),
          Transaction.userEvent.of('input.voice'),
        ],
      })
      const ranges = []
      let delta = 0
      for (const { from, to, insert } of changes) {
        if (insert)
          ranges.push(
            Decoration.mark({ class: 'flash' }).range(
              from + delta,
              from + delta + insert.length,
            ),
          )
        delta += insert.length - (to - from)
      }
      view.dispatch({ effects: flash.of(Decoration.set(ranges)) })
      clearTimeout(timer)
      timer = setTimeout(
        () => view.dispatch({ effects: flash.of(Decoration.none) }),
        1300,
      )
    },
  }
}

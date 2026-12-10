import { Prec, StateEffect, StateField } from '@codemirror/state';
import { Command, Decoration, EditorView, WidgetType, keymap } from '@codemirror/view';

/**
 * Inline AI suggestion ("ghost text") for the editor.
 *
 * The suggestion lives outside the document until the user accepts it, so nothing here can
 * disturb the completion sources, undo history, or the code checks the host component runs.
 */

/** Shows `text` at the caret, or clears the suggestion when given `null`. */
export const setGhost = StateEffect.define<string | null>();

class GhostWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }

  override eq(other: WidgetType) {
    return other instanceof GhostWidget && other.text === this.text;
  }

  override toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-ghost-text';
    // textContent, never innerHTML: this text comes from a model.
    span.textContent = this.text;
    return span;
  }

  /** Let the editor handle clicks and typing around the suggestion as if it were not there. */
  override ignoreEvent() {
    return true;
  }
}

/** Current suggestion, dropped as soon as the user types or moves the caret. */
export const ghostField = StateField.define<string | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setGhost)) value = effect.value;
    }
    if (tr.docChanged || tr.selection) return null;
    return value;
  },
});

const ghostDecorations = EditorView.decorations.compute([ghostField, 'selection'], (state) => {
  const text = state.field(ghostField);
  if (!text) return Decoration.none;
  const widget = Decoration.widget({ widget: new GhostWidget(text), side: 1 });
  return Decoration.set([widget.range(state.selection.main.head)]);
});

/**
 * Inserts the suggestion at the caret. Returns false when there is nothing to accept.
 *
 * A visible suggestion always wins over the autocomplete popup: it only appears right after an
 * explicit request and disappears on the next keystroke, so Tab cannot plausibly mean anything
 * else. The editor closes the popup when it shows a suggestion for the same reason.
 */
export const acceptGhost: Command = (view) => {
  const text = view.state.field(ghostField);
  if (!text) return false;
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    effects: setGhost.of(null),
    userEvent: 'input.complete',
  });
  return true;
};

/** Drops the suggestion. Returns false when there is none, so Escape keeps closing panels. */
export const dismissGhost: Command = (view) => {
  if (!view.state.field(ghostField)) return false;
  view.dispatch({ effects: setGhost.of(null) });
  return true;
};

/**
 * Adds ghost text to an editor. Tab and Escape only intercept while a suggestion is showing, so
 * everything else keeps working; `request` is called by Ctrl-Shift-Space to ask for a suggestion.
 */
export function ghostSetup(request: () => void) {
  return [
    ghostField,
    ghostDecorations,
    Prec.highest(
      keymap.of([
        {
          key: 'Ctrl-Shift-Space',
          run: () => {
            request();
            return true;
          },
        },
        { key: 'Tab', run: acceptGhost },
        { key: 'Escape', run: dismissGhost },
      ])
    ),
  ];
}

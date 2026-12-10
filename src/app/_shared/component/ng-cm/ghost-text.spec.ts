import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { acceptGhost, dismissGhost, ghostField, ghostSetup, setGhost } from './ghost-text';

describe('AI ghost text', () => {
  let host: HTMLElement;
  let view: EditorView;
  let requests: number;

  const ghost = () => host.querySelector<HTMLElement>('.cm-ghost-text');

  function create(doc = 'const a = ') {
    requests = 0;
    host = document.createElement('div');
    document.body.appendChild(host);
    view = new EditorView({
      parent: host,
      doc,
      extensions: [ghostSetup(() => requests++), keymap.of([indentWithTab])],
    });
    view.dispatch({ selection: { anchor: doc.length } });
    return view;
  }

  afterEach(() => {
    view?.destroy();
    host?.remove();
  });

  it('renders the suggestion at the caret without touching the document', () => {
    create();
    view.dispatch({ effects: setGhost.of('1;') });

    expect(view.state.doc.toString()).toBe('const a = ');
    expect(ghost()?.textContent).toBe('1;');
  });

  it('drops the suggestion as soon as the user types or moves the caret', () => {
    create();
    view.dispatch({ effects: setGhost.of('1;') });
    view.dispatch({ changes: { from: 10, insert: 'x' }, selection: { anchor: 11 } });

    expect(view.state.field(ghostField)).toBeNull();
    expect(ghost()).toBeNull();
  });

  it('accepts the suggestion on Tab and keeps it out of the way afterwards', () => {
    create();
    view.dispatch({ effects: setGhost.of('1;') });

    expect(acceptGhost(view)).toBeTrue();
    expect(view.state.doc.toString()).toBe('const a = 1;');
    expect(view.state.selection.main.head).toBe(12);
    expect(view.state.field(ghostField)).toBeNull();
  });

  it('dismisses on Escape but leaves Escape alone when nothing is showing', () => {
    create();
    expect(dismissGhost(view)).toBeFalse();

    view.dispatch({ effects: setGhost.of('1;') });
    expect(dismissGhost(view)).toBeTrue();
    expect(view.state.doc.toString()).toBe('const a = ');
    expect(ghost()).toBeNull();
  });

  it('keeps Tab indenting when there is no suggestion', () => {
    create();
    expect(acceptGhost(view)).toBeFalse();
    expect(view.state.doc.toString()).toBe('const a = ');
  });

  it('replaces the selection when the suggestion is accepted', () => {
    create('const a = 9');
    view.dispatch({ selection: { anchor: 10, head: 11 } });
    view.dispatch({ effects: setGhost.of('1;') });

    expect(acceptGhost(view)).toBeTrue();
    expect(view.state.doc.toString()).toBe('const a = 1;');
  });

  it('asks for a suggestion on Ctrl-Shift-Space', () => {
    create();

    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: ' ', code: 'Space', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true,
      })
    );

    expect(requests).toBe(1);
  });
});

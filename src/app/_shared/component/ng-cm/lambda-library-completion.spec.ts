import { acceptCompletion, autocompletion, CompletionContext, currentCompletions } from '@codemirror/autocomplete';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { completeLambdaLibraryMembers, LambdaLibraryCompletion } from './ng-cm.component';

describe('lambda library member completion', () => {
  const members: LambdaLibraryCompletion[] = [
    { variable: 'lambda_2', name: 'getStaffInfo', parameters: ['id', 'name'], detail: 'Staff' },
    { variable: 'lambda_2', name: 'limit', detail: 'Staff' },
    { variable: 'lambda_3', name: 'other', detail: 'Other' }
  ];

  function complete(doc: string, pos = doc.length) {
    const state = EditorState.create({ doc, extensions: [javascript()] });
    return completeLambdaLibraryMembers(new CompletionContext(state, pos, false), members);
  }

  it('suggests only the bound library members immediately after a dot', () => {
    const result = complete('lambda_2.');
    expect(result?.from).toBe(9);
    expect(result?.options.map(option => option.label)).toEqual(['getStaffInfo', 'limit']);
  });

  it('replaces only the property, including when completing in the middle of a name', () => {
    const doc = 'lambda_2.getOld';
    const result = complete(doc, 'lambda_2.get'.length)!;
    expect(doc.slice(0, result.from) + result.options[0].label + doc.slice(result.to)).toBe('lambda_2.getStaffInfo');
    expect(complete('lambda_2?.ge')?.options.map(option => option.label)).toEqual(['getStaffInfo', 'limit']);
  });

  it('does not offer library members in unrelated expressions, strings, or comments', () => {
    for (const doc of ['lambda_9.', 'other.lambda_2.ge', '"lambda_2.ge"', '// lambda_2.ge']) {
      const pos = doc.startsWith('"') ? doc.length - 1 : doc.length;
      expect(complete(doc, pos)).withContext(doc).toBeNull();
    }
  });

  it('automatically opens and inserts a member after typing a dot', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const view = new EditorView({
      parent: host,
      doc: 'lambda_2',
      extensions: [
        javascript(),
        javascriptLanguage.data.of({ autocomplete: (context: CompletionContext) => completeLambdaLibraryMembers(context, members) }),
        autocompletion()
      ]
    });
    try {
      view.focus();
      view.dispatch({ changes: { from: 8, insert: '.' }, selection: { anchor: 9 }, userEvent: 'input.type' });
      await new Promise(resolve => setTimeout(resolve, 400));
      expect(currentCompletions(view.state).map(option => option.label)).toContain('getStaffInfo');
      expect(acceptCompletion(view)).toBeTrue();
      expect(view.state.doc.toString()).toBe('lambda_2.getStaffInfo(id, name)');
    } finally {
      view.destroy();
      host.remove();
    }
  });

  it('shows function signatures and inserts values without parentheses', () => {
    const options = complete('lambda_2.')!.options;
    expect(options[0].displayLabel).toBe('getStaffInfo(id, name)');
    expect(options[0].apply).toBe('getStaffInfo(id, name)');
    expect(options[1].type).toBe('property');
    expect(options[1].apply).toBeUndefined();
  });
});

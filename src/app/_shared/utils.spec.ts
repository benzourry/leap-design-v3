import { compileTpl, getFieldErrorMessages, getMermaidTheme, splitSearchTextParam } from './utils';

describe('getFieldErrorMessages date range errors', () => {
  const field = { label: 'Date', v: {} };

  it('describes the minDate limit using the configured date', () => {
    const minDate = new Date(2024, 5, 15).getTime();

    const messages = getFieldErrorMessages({ minDate: { minDate } }, field, 'en');

    expect(messages.length).toBe(1);
    expect(messages[0]).toContain('should not be before');
    expect(messages[0]).toContain('2024');
  });

  it('describes the maxDate limit in Malay when the language is ms', () => {
    const maxDate = new Date(2024, 5, 15).getTime();

    const messages = getFieldErrorMessages({ maxDate: { maxDate } }, field, 'ms');

    expect(messages.length).toBe(1);
    expect(messages[0]).toContain('tidak boleh selepas');
  });

  it('falls back to the configured field limit when the error carries no value', () => {
    const maxDate = new Date(2024, 5, 15).getTime();

    const messages = getFieldErrorMessages({ maxDate: true }, { label: 'Date', v: { maxDate } }, 'en');

    expect(messages[0]).toContain('2024');
  });
});

describe('Markdown rendering', () => {
  it('renders Mermaid fences with four spaces of shared indentation', () => {
    const markdown = [
      '<x-markdown>',
      '    ~~~mermaid',
      '    graph TD',
      '      A[Start] --> B{Is it?};',
      '      B -->|Yes| C[OK];',
      '      B -->|No| D[Cancel];',
      '    ~~~',
      '</x-markdown>'
    ].join('\n');

    const rendered = compileTpl(markdown, {}, 'mermaid-indent-test');

    expect(rendered).toContain('class="mermaid"');
  });
});

describe('compileTpl caching', () => {
  it('compiles a template only once per scope', () => {
    const spy = spyOn(document, 'createElement').and.callThrough();
    const template = '<div class="row"><span x-foreach="$ of $.items">{{$}}</span></div>';

    compileTpl(template, { $: { items: [1], name: 'a' } }, 'cache-scope-a');
    compileTpl(template, { $: { items: [2], name: 'b' } }, 'cache-scope-a');

    const compilations = spy.calls.allArgs().filter(args => args[0] === 'x-template').length;
    expect(compilations).toBe(1);
  });

  it('keeps the compiled template per scope so contexts do not leak', () => {
    const template = '<span>$this$:{{$.label}}</span>';

    const add = compileTpl(template, { $: { label: 'add entry' } }, 'add');
    const edit = compileTpl(template, { $: { label: 'edit entry' } }, 'edit');

    expect(add).toContain('add entry');
    expect(edit).toContain('edit entry');
  });
});

describe('getMermaidTheme', () => {
  let previousTheme: string | null;
  let darkModeElement: HTMLDivElement;

  beforeEach(() => {
    previousTheme = document.documentElement.getAttribute('data-bs-theme');
    document.documentElement.setAttribute('data-bs-theme', 'light');
    darkModeElement = document.createElement('div');
    document.body.appendChild(darkModeElement);
  });

  afterEach(() => {
    if (previousTheme === null) {
      document.documentElement.removeAttribute('data-bs-theme');
    } else {
      document.documentElement.setAttribute('data-bs-theme', previousTheme);
    }
    darkModeElement.remove();
  });

  it('uses Mermaid dark theme when the application theme is dark', () => {
    document.documentElement.setAttribute('data-bs-theme', 'dark');

    expect(getMermaidTheme()).toBe('dark');
  });

  it('uses Mermaid dark theme for dark-mode containers', () => {
    darkModeElement.classList.add('dark-mode');

    expect(getMermaidTheme()).toBe('dark');
  });

  it('uses Mermaid default theme when the application theme is light', () => {
    expect(getMermaidTheme()).toBe('default');
  });
});

describe('splitSearchTextParam', () => {
  it('moves searchText out of the filters payload', () => {
    const { filters, searchText } = splitSearchTextParam({ '$.name~contain': 'ali', searchText: 'invoice acme' });

    expect(searchText).toBe('invoice acme');
    expect(filters).toEqual({ '$.name~contain': 'ali' });
  });

  it('keeps the typed value when the route carries no searchText', () => {
    expect(splitSearchTextParam({ '$.name~contain': 'ali' }).searchText).toBeUndefined();
    expect(splitSearchTextParam(null)).toEqual({ filters: {}, searchText: undefined });
  });

  it('clears the search box when the route passes an empty searchText', () => {
    expect(splitSearchTextParam({ searchText: '' }).searchText).toBe('');
  });
});

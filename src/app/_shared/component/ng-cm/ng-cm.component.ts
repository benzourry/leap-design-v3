import { Component, ElementRef, AfterViewInit, forwardRef, Optional, Inject, input, output, viewChild, OnDestroy, effect, Provider, inject, signal, ChangeDetectorRef } from '@angular/core';
import { NG_VALUE_ACCESSOR, NG_VALIDATORS, NG_ASYNC_VALIDATORS, NgModel } from '@angular/forms';
import { copyLineDown, indentWithTab, undo } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { EditorView } from 'codemirror';
import { CompletionContext, snippetCompletion, Completion, CompletionResult } from "@codemirror/autocomplete";
import { rekaTheme, rekaDarkTheme } from './reka-theme';

import { 
  placeholder, EditorViewConfig, lineNumbers, highlightActiveLineGutter, 
  highlightSpecialChars, drawSelection, dropCursor, rectangularSelection, 
  crosshairCursor, highlightActiveLine, keymap, KeyBinding, Decoration, 
  DecorationSet, ViewPlugin, ViewUpdate
} from '@codemirror/view';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { 
  foldAll, unfoldAll, foldGutter, indentOnInput, syntaxTree,
  syntaxHighlighting, defaultHighlightStyle, 
  bracketMatching, foldKeymap,
  foldEffect,
  foldable
} from '@codemirror/language';
import { history, defaultKeymap, historyKeymap } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap, openSearchPanel, search, closeSearchPanel } from '@codemirror/search';
import { closeBrackets, autocompletion, closeBracketsKeymap, closeCompletion, completionKeymap } from '@codemirror/autocomplete';
import { ElementBase } from '../../../run/_component/element-base';
import { ThemeService } from '../../service/theme.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { NgbDropdown, NgbDropdownItem, NgbDropdownMenu, NgbDropdownToggle } from '@ng-bootstrap/ng-bootstrap';
import { finalize } from 'rxjs';
import { ASSISTANT_COMPLETION_PREFIX_CHARS, ASSISTANT_COMPLETION_SUFFIX_CHARS } from '../../../design/editor/assistant/assistant-api.contract';
import { AiCompletionService } from './ai-completion.service';
import { ghostSetup, setGhost } from './ghost-text';

export const CUSTOMINPUT_VALUE_ACCESSOR: Provider = {
  provide: NG_VALUE_ACCESSOR,
  useExisting: forwardRef(() => NgCmComponent),
  multi: true,
};

export interface LambdaLibraryCompletion {
  variable: string;
  name: string;
  detail: string;
  parameters?: string[];
}

export function completeLambdaLibraryMembers(
  context: CompletionContext,
  members: readonly LambdaLibraryCompletion[]
): CompletionResult | null {
  if (!members.length) return null;
  let node = syntaxTree(context.state).resolveInner(context.pos, -1);
  while (node.name !== 'MemberExpression') {
    if (['String', 'TemplateString', 'LineComment', 'BlockComment', 'RegExp'].includes(node.name)) return null;
    if (!node.parent) return null;
    node = node.parent;
  }
  const object = node.firstChild;
  const accessor = object?.nextSibling;
  if (object?.name !== 'VariableName' || !accessor || !['.', '?.'].includes(accessor.name)
      || context.pos < accessor.to) return null;
  const property = accessor.nextSibling;
  if (property?.name === 'PropertyName' && context.pos > property.to) return null;
  const variable = context.state.sliceDoc(object.from, object.to);
  const options = members.filter(member => member.variable === variable)
    .map(member => {
      if (member.parameters === undefined) return { label: member.name, detail: member.detail, type: 'property' };
      const signature = `${member.name}(${member.parameters.join(', ')})`;
      return { label: member.name, displayLabel: signature, apply: signature, detail: member.detail, type: 'function' };
    });
  if (!options.length) return null;
  return {
    from: property?.name === 'PropertyName' ? property.from : context.pos,
    to: property?.name === 'PropertyName' ? property.to : context.pos,
    options,
    validFor: /^[\w$\xa1-\uffff]*$/
  };
}

const tagRegex = /<\/?x-(if|foreach|for|else-if|else|markdown)[^>]*>/ig;
const attrRegex = /x-(if|foreach|for)="[^"]*"/g;
const variableRegex = /(\{\{([^}]*)\}\})|(\[#([^#]*)#\])/g;
const rekaKeywordRegex = /\$(this\$|conf\$|_|prev\$|user\$|param\$|\$|popup|go|action\$|base\$|baseUrl\$|baseApi\$|token\$)/g;

const customXIfHighlight = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = this.buildDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = this.buildDecorations(update.view);
    }
  }

  private getJsTokenClass(nodeName: string): string {
    const tokenMap: Record<string, string> = {
      'VariableName': 'cm-variable',
      'PropertyName': 'cm-property', 
      'String': 'cm-string',
      'Number': 'cm-number',
      'Keyword': 'cm-keyword',
      'Operator': 'cm-operator',
      'Punctuation': 'cm-punctuation',
      'FunctionName': 'cm-function'
    };
    return tokenMap[nodeName] || 'cm-default';
  }

  buildDecorations(view: EditorView) {
    const decorations: any[] = [];
    
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.doc.sliceString(from, to);

      tagRegex.lastIndex = 0;
      let match;
      while ((match = tagRegex.exec(text)) !== null) {
        decorations.push(Decoration.mark({ class: "cm-tag-x-" + match[1] })
          .range(from + match.index, from + match.index + match[0].length));
      }

      variableRegex.lastIndex = 0;
      while ((match = variableRegex.exec(text)) !== null) {
        let fullMatch = '', jsContent = '';
  
        if (match[1]) {
          fullMatch = match[1];
          jsContent = match[2];
        } else if (match[3]) {
          fullMatch = match[3];
          jsContent = match[4];
        }
        
        try {
          // const jsState = EditorState.create({
          //   doc: jsContent,
          //   extensions: [javascript()]
          // });
          
          // const tree = syntaxTree(jsState);
          // tree.iterate({
          //   enter: (node) => {
          //     if (node.from < node.to) {
          //       const className = this.getJsTokenClass(node.name);
          //       decorations.push(Decoration.mark({ class: className + " " + node.name })
          //         .range(
          //           from + match.index + 2 + node.from,
          //           from + match.index + 2 + node.to
          //         ));
          //     }
          //   }
          // });
          const tree = javascriptLanguage.parser.parse(jsContent);
          
          tree.iterate({
            enter: (node) => {
              if (node.from < node.to) {
                const className = this.getJsTokenClass(node.name);
                decorations.push(Decoration.mark({ class: className + " " + node.name })
                  .range(
                    from + match.index + 2 + node.from,
                    from + match.index + 2 + node.to
                  ));
              }
            }
          });

          decorations.push(Decoration.mark({ class: "cm-js-expression" })
            .range(from + match.index, from + match.index + fullMatch.length));

        } catch (e) {
          decorations.push(Decoration.mark({ class: "cm-js-expression" })
            .range(from + match.index, from + match.index + fullMatch.length));
        }
      }

      rekaKeywordRegex.lastIndex = 0;
      while ((match = rekaKeywordRegex.exec(text)) !== null) {
        decorations.push(Decoration.mark({ class: "cm-reka-key" })
          .range(from + match.index, from + match.index + match[0].length));
      }

      attrRegex.lastIndex = 0;
      while ((match = attrRegex.exec(text)) !== null) {
        decorations.push(Decoration.mark({ class: "cm-attr-x-" + match[1] })
          .range(from + match.index, from + match.index + match[0].length));
      }
    }
    return Decoration.set(decorations, true);
  }
}, {
  decorations: v => v.decorations
});

const errorTrackerPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  dom: HTMLElement;

  constructor(view: EditorView) {
    this.dom = document.createElement("div");
    this.dom.className = "cm-error-scrollbar-track";
    view.dom.appendChild(this.dom);
    this.decorations = this.updateErrors(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = this.updateErrors(update.view);
    }
  }

  updateErrors(view: EditorView) {
    const text = view.state.doc.toString();
    const decos: any[] = [];
    const errorLines = new Set<number>();

    // Helper to register an error for both the squiggly line and the scrollbar
    const addErr = (from: number, to: number) => {
      decos.push(Decoration.mark({ class: "cm-syntax-error" }).range(from, to));
      errorLines.add(view.state.doc.lineAt(from).number);
    };

    // 1. Scan for Native Syntax Errors
    syntaxTree(view.state).iterate({
      enter: (node) => {
        if (node.type.isError) {
          addErr(node.from, node.from === node.to ? node.to + 1 : node.to);
        }
      }
    });

    // 2. Scan for Broken {{ }} Variables
    const regex = /\{\{[^}\n]*\}(?!\})|\{\{[^}\n<]*(?=[<{\n]|$)/g;
    for (let m; (m = regex.exec(text)) !== null;) {
      addErr(m.index, m.index + m[0].length);
    }

    // 3. Draw Scrollbar Marks
    this.dom.innerHTML = "";
    const totalLines = view.state.doc.lines || 1;
    
    errorLines.forEach(line => {
      const mark = Object.assign(document.createElement("div"), {
        className: "cm-error-mark",
        title: `Syntax Error on line ${line}`,
        onclick: (e: Event) => {
          e.stopPropagation();
          view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(line).from, { y: "center" }) });
        }
      });
      mark.style.top = `${(line / totalLines) * 100}%`;
      this.dom.appendChild(mark);
    });

    // Return the squiggly line decorations
    return Decoration.set(decos.sort((a, b) => a.from - b.from), true);
  }

  destroy() { 
    this.dom.remove(); 
  }
}, { 
  decorations: v => v.decorations 
});


@Component({
  selector: 'app-cm',
  templateUrl: './ng-cm.component.html',
  styleUrls: ['./ng-cm.component.scss'],
  imports: [FaIconComponent, NgbDropdown, NgbDropdownToggle, NgbDropdownMenu, NgbDropdownItem],
  providers: [CUSTOMINPUT_VALUE_ACCESSOR],
  standalone: true,
})
export class NgCmComponent extends ElementBase<any> implements AfterViewInit, OnDestroy {

  // uniqueTransitionName = `cm-editor-${Math.random().toString(36).substring(2, 9)}`;
  activeTransitionName = signal<string | null>(null);
  isTransitioning = signal<boolean>(false);
  
  model = viewChild(NgModel);

  valueChange = output<string>();
  options = input<any>(); 
  lang = input<string>('javascript'); 
  editorStyle = input<any>(); 
  linenumber = input<boolean>(true);
  readOnly = input<boolean>(false);
  lambda = input<boolean>(false);
  hideControl = input<boolean>(false);
  placeholder = input<string>('');
  extraAutoComplete = input<any[]>([]);
  libraryCompletions = input<LambdaLibraryCompletion[]>([]);
  subType = input<string>('');
  skipCheck = input<boolean>(false);
  label = input<string>('');
  /** Offer inline AI suggestions at the caret. Needs the backend assistant endpoint. */
  aiComplete = input<boolean>(true);

  // Converted to signals
  isFullscreen = signal<boolean>(false);
  codeStatus = signal<string>("");
  isAssignmentError = signal<boolean>(false);
  aiCompleting = signal<boolean>(false);

  private readonly aiCompletion = inject(AiCompletionService);
  /** Flips to false for the session once the backend reports no usable assistant. */
  readonly aiAvailable = this.aiCompletion.available;

  codemirrorhost = viewChild.required<ElementRef>('codemirrorhost'); 

  config!: EditorViewConfig;
  editor!: EditorView;
  editableCompartment = new Compartment();
  themeCompartment = new Compartment();

  private themeService = inject(ThemeService, { optional: true });

  private cdr = inject(ChangeDetectorRef);
  
  plusSquare: string = '<svg role="img" aria-hidden="true" focusable="false" data-prefix="far" data-icon="plus-square" class="svg-inline--fa fa-plus-square fa-w-14 fa-fw fa-2x" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><path fill="currentColor" d="M352 240v32c0 6.6-5.4 12-12 12h-88v88c0 6.6-5.4 12-12 12h-32c-6.6 0-12-5.4-12-12v-88h-88c-6.6 0-12-5.4-12-12v-32c0-6.6 5.4-12 12-12h88v-88c0-6.6 5.4-12 12-12h32c6.6 0 12 5.4 12 12v88h88c6.6 0 12 5.4 12 12zm96-160v352c0 26.5-21.5 48-48 48H48c-26.5 0-48-21.5-48-48V80c0-26.5 21.5-48 48-48h352c26.5 0 48 21.5 48 48zm-48 346V86c0-3.3-2.7-6-6-6H54c-3.3 0-6 2.7-6 6v340c0 3.3 2.7 6 6 6h340c3.3 0 6-2.7 6-6z"></path></svg>';
  minusSquare: string = '<svg role="img" aria-hidden="true" focusable="false" data-prefix="far" data-icon="minus-square" class="svg-inline--fa fa-minus-square fa-w-14 fa-fw fa-2x" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><path fill="currentColor" d="M108 284c-6.6 0-12-5.4-12-12v-32c0-6.6 5.4-12 12-12h232c6.6 0 12 5.4 12 12v32c0 6.6-5.4 12-12 12H108zM448 80v352c0 26.5-21.5 48-48 48H48c-26.5 0-48-21.5-48-48V80c0-26.5 21.5-48 48-48h352c26.5 0 48 21.5 48 48zm-48 346V86c0-3.3-2.7-6-6-6H54c-3.3 0-6 2.7-6 6v340c0 3.3 2.7 6 6 6h340c3.3 0 6-2.7 6-6z"></path></svg>';

  extraKeyMap: KeyBinding[] = [{ key: 'Ctrl-d', run: copyLineDown }];

  customBasicSetup: any[] = [
    // errorTrackerPlugin,
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
      ...this.extraKeyMap
    ])
  ];

  isSearchOpen = signal<boolean>(false);

  constructor(
    @Optional() @Inject(NG_VALIDATORS) validators: Array<any>,
    @Optional() @Inject(NG_ASYNC_VALIDATORS) asyncValidators: Array<any>,
  ) {
    super(validators, asyncValidators);

    effect(() => {
      this.editor?.dispatch({
        effects: this.editableCompartment.reconfigure(EditorView.editable.of(!this.readOnly()))
      });
    });

    effect(() => {
      const themePref = this.themeService?.currentTheme();
      const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark' ||
        themePref === 'dark' ||
        (themePref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);

      this.editor?.dispatch({
        effects: this.themeCompartment.reconfigure(isDark ? rekaDarkTheme : rekaTheme)
      });
    });
  }

  override writeValue(value: string): void {
    const safeValue = value ?? '';
    this.editor?.dispatch({
      changes: { from: 0, to: this.editor.state.doc.length, insert: safeValue },
      annotations: Transaction.addToHistory.of(false)
    });
    this.value = safeValue;
    this.evaluateASTChecks(safeValue);
  }

  ngAfterViewInit(): void {
    const jsDocCompletions = javascript().language.data.of({ autocomplete: this.myJsCompletions });
    const lambdaDocCompletions = javascript().language.data.of({ autocomplete: this.myLambdaCompletions });
    const htmlDocCompletions = html({ selfClosingTags: true }).language.data.of({ autocomplete: this.myHtmlCompletions });

    const langPack: Record<string, any[]> = {
      "html": [html({ selfClosingTags: true }), customXIfHighlight],
      "javascript": [javascript()],
      "json": [javascript()],
      "lambda": [javascript()]
    };

    const completionPack: Record<string, any[]> = {
      "html": [htmlDocCompletions],
      "javascript": [jsDocCompletions],
      "json": [jsDocCompletions],
      "lambda": [htmlDocCompletions, lambdaDocCompletions]
    };

    const currentLang = this.lang() || 'javascript';
    const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';

    const ext = [
      ...this.customBasicSetup,
      ...(!this.skipCheck() ? [errorTrackerPlugin] : []),
      ...(this.linenumber() ? [lineNumbers()] : []),
      ...(this.placeholder() ? [placeholder(this.placeholder()!)] : []),
      this.themeCompartment.of(isDark ? rekaDarkTheme : rekaTheme),
      this.editableCompartment.of(EditorView.editable.of(!this.readOnly())),
      EditorView.updateListener.of(update => {
        if (update.docChanged) {
          this.valueChanged(update.state.doc.toString());
        }

        if (this.editor) {
          const searchPanelExists = !!this.editor.dom.querySelector('.cm-search');
          if (this.isSearchOpen() !== searchPanelExists) {
            this.isSearchOpen.set(searchPanelExists);
          }
        }
      }),
      keymap.of([indentWithTab]),
      ...(this.aiComplete() ? ghostSetup(() => this.requestAiCompletion()) : []),
      foldGutter({
        markerDOM: (open) => {
          const g = document.createElement("div");
          g.className = "foldmarker";
          g.innerHTML = open ? this.minusSquare : this.plusSquare;
          return g;
        }
      }),
      ...(langPack[currentLang] || []),
      ...(completionPack[currentLang] || [])
    ];

    this.config = {
      doc: this.value || '',
      extensions: ext,
      parent: this.codemirrorhost().nativeElement
    };

    this.editor = new EditorView(this.config);
  }

  valueChanged(event: string) {
    this.value = event;
    this.valueChange.emit(event);
    
    if (!this.skipCheck()) {
       this.checkCode(event);
    }
    
    this.evaluateASTChecks(event);
  }

  private evaluateASTChecks(code: string) {
    if (this.subType() === 'passive') {
      this.isAssignmentError.set(this.isAssignmentExpression(code));
    } else {
      this.isAssignmentError.set(false);
    }
  }

  async formatCode() {
    if (!this.value) return;

    try {
      // Import Prettier and safely unwrap the default export if the bundler packed it
      const prettierModule = await import('prettier/standalone');
      const format = prettierModule.format || (prettierModule as any).default?.format;

      if (!format) throw new Error("Prettier formatter could not be loaded.");

      let parserName = 'babel';
      let plugins: any[] = [];
      
      // Helper to safely unwrap dynamically imported plugins
      // THIS is what was missing!
      const unwrap = (m: any) => m.default || m;

      // Load the correct plugins based on the active language
      // Load the correct plugins based on the active language
      if (this.lang() === 'html') {
        
        // 1. Tell Prettier to use the forgiving 'angular' parser
        parserName = 'angular'; 
        
        // 2. ⚠️ IMPORTANT: In standalone Prettier, the 'angular' parser 
        // is actually bundled inside the 'html' plugin! So we import 'html'.
        const pluginHtml = await import('prettier/plugins/html');
        const pluginBabel = await import('prettier/plugins/babel');
        const pluginEstree = await import('prettier/plugins/estree');
        const pluginPostcss = await import('prettier/plugins/postcss');
        
        plugins = [
          unwrap(pluginHtml), // Contains html, vue, and angular parsers
          unwrap(pluginBabel), 
          unwrap(pluginEstree), 
          unwrap(pluginPostcss)
        ];
        
      } else if (this.lang() === 'json') {
        parserName = 'json';
        const pluginBabel = await import('prettier/plugins/babel');
        const pluginEstree = await import('prettier/plugins/estree');
        plugins = [unwrap(pluginBabel), unwrap(pluginEstree)];
      } else {
        parserName = 'babel';
        const pluginBabel = await import('prettier/plugins/babel');
        const pluginEstree = await import('prettier/plugins/estree');
        plugins = [unwrap(pluginBabel), unwrap(pluginEstree)];
      }

      // Format the code
      const formatted = await format(this.value, {
        parser: parserName,
        plugins: plugins,
        bracketSameLine: true,
        printWidth: 200,
        htmlWhitespaceSensitivity: 'ignore' // Forces Prettier to respect your manual line breaks in text
      });

      // Dispatch the formatted code to CodeMirror
      this.editor?.dispatch({
        changes: { from: 0, to: this.editor.state.doc.length, insert: formatted }
      });
      
      this.codeStatus.set(""); // Clear any previous errors

    } catch (err: any) {
      console.error("Formatting Error:", err);
      this.codeStatus.set("Format Error: " + (err.message ? err.message.split('\n')[0] : String(err)));
    }
  }

  dontComplete = [
    "TemplateString", "String", "RegExp",
    "LineComment", "BlockComment",
    "VariableDefinition", "TypeDefinition", "Label",
    "PropertyDefinition", "PropertyName",
    "PrivatePropertyDefinition", "PrivatePropertyName"
  ];

  myJsCompletions = (context: CompletionContext) => {
    const Identifier = /^[\w$\xa1-\uffff][\w$\d\xa1-\uffff]*$/;
    const inner = syntaxTree(context.state).resolveInner(context.pos, -1);

    if (this.dontComplete.includes(inner.name)) return null;

    const isWord = inner.name === "VariableName" ||
      (inner.to - inner.from < 20 && Identifier.test(context.state.sliceDoc(inner.from, inner.to)));

    if (!isWord && !context.explicit) return null;

    const all = [
      { c: 1, label: "$", type: "text", apply: "$.#{field-code}", detail: "Form data binding" },
      { c: 1, label: "$prev$", type: "text", apply: "$prev$.#{field-code}", detail: "Previous form data binding" },
      { c: 1, label: "$user$.name", type: "property", apply: "$user$.name", detail: "Name of logged in user" },
      { c: 1, label: "$user$.email", type: "property", apply: "$user$.email", detail: "Email of logged in user" },
      { c: 1, label: "$user$.imageUrl", type: "property", apply: "$user$.imageUrl", detail: "Photo URL of logged in user" },
      { c: 1, label: "$user$.provider", type: "property", apply: "$user$.provider", detail: "Identity provider (ie: google, facebook)" },
      { c: 1, label: "$user$.providerId", type: "property", apply: "$user$.providerId", detail: "User ID provided by the identity provider" },
      { c: 1, label: "$user$.groups", type: "property", apply: "$user$.groups['${groupId}']", detail: "Check if user belong to the specified group ID" },
      { c: 1, label: "$user$.attributes", type: "property", apply: "$user$.attributes.${field}", detail: "Additional attributes provided by identity provider" },
      { c: 1, label: "$this$", type: "text", apply: "$this$.#{variable}", detail: "Local variable holder (transient)" },
      { c: 1, label: "$conf$", type: "text", apply: "$conf$.#{variable}", detail: "App-wide/global variable holder" },
      { c: 1, label: "$param$", type: "text", apply: "$param$.#{key}", detail: "Get passed parameter value" },
      { c: 1, label: "$baseUrl$", type: "text", apply: "$baseUrl$", detail: "Get base frontend URL" },
      { c: 1, label: "$base$", type: "text", apply: "$base$", detail: "Get base backend" },
      { c: 1, label: "$baseApi$", type: "text", apply: "$baseApi$", detail: "Get base backend API" },
      { c: 1, label: 'iife', type: 'function', apply: '(function(){\n\n\t${//codes here}\n\n})()', detail: "IIFE (Immediately Invoked Function Expression)" },
      { c: 2, label: "$http$", type: "function", apply: "$http$('#{url}', res=>{\n\t#{//codes here}\n})", detail: "HTTP Get request" },
      { c: 2, label: "$post$", type: "function", apply: "$post$('#{url}',{\n\t#{/*request-body*/}\n},res=>{\n\t#{//codes here}\n}, err=>{\n\t#{//error-handling}\n})", detail: "HTTP POST request" },
      { c: 2, label: "$web$.get", type: "function", apply: "$web$.get('#{url}', {#{config}}).subscribe(res=>{})", detail: "HTTP Get request (using HttpCLient)" },
      { c: 2, label: "$endpoint$", type: "function", apply: "$endpoint$('${endpoint-code}',{\n\t${//param}\n},\ndata=>{\n\t${//to-do with data}\n},\nerror=>{\n})", detail: "Request REKA endpoint" },
      { c: 2, label: "$update$", type: "function", apply: "$update$(${entryId}, {${/*updated object*/}})", detail: "Update/patch entry data" },
      { c: 2, label: "$upload$", type: "function", apply: "$upload$({\n\tfile:${/*blob*/},\n\titemId:${/*itemId*/},\n\tbucketId:${/*bucketId*/}\n}, attachment=>{\n\t/*attachment.fileUrl;*/\n})", detail: "Upload file blob" },
      { c: 2, label: "$updateLookup$", type: "function", apply: "$updateLookup$(${lookupEntryId}, {${/*updated object*/}})", detail: "Update/patch lookup entry data" },
      { c: 2, label: "$merge$", type: "function", apply: "$merge$(#{target}, #{source})", detail: "Merge 2 object and return merged orbject" },
      { c: 2, label: "$loadjs$", type: "function", apply: "$loadjs$(${script-url}, ${callback-fn})", detail: "Load external javascript file" },
      { c: 2, label: "$live$.watch", type: "function", apply: "$live$.watch(['${channel-list}'], res=>{\n\t${//do something}\n})", detail: "Listen to live update from specified channel" },
      { c: 2, label: "$live$.publish", type: "function", apply: "$live$.publish(['${channel-list}'], '${message}')", detail: "Publish live update to specified channel" },
      { c: 2, label: "$digest$", type: "function", apply: "$digest$()", detail: "Force page update (if update was done through DOM)" },
      { c: 2, label: "$toast$", type: "function", apply: "$toast$(\"#{content}\", #{{classname: 'bg-success text-light'}})", detail: "Show toast alert at the top-right" },
      { c: 1, label: "dayjs().format", type: "text", apply: "dayjs(${field_code}).format(\"${DD-MM-YYYY}\")", detail: "DayJs" },
      { c: 2, label: "echarts.init", type: "text", apply: "echarts.init(#{dom},{#{//echarts options}})", detail: "Create ECharts chart/graph" },
      { c: 2, label: "$q$", type: "text", apply: "$q$('#{html element selector}')", detail: "Get element using query selector" },
      { c: 2, label: "onInit()", type: "text", apply: "onInit()", detail: "Trigger Init Function" },
      { c: 2, label: "onSave()", type: "text", apply: "onSave()", detail: "Trigger On Save" },
      { c: 2, label: "onSubmit()", type: "text", apply: "onSubmit()", detail: "Trigger On Submit" },
      { c: 2, label: "onView()", type: "text", apply: "onView()", detail: "Trigger On View" },
      { c: 1, label: "ServerDate.now()", type: "text", apply: "ServerDate.now()", detail: "Get server timestamp" },
      { c: 1, label: "ServerDate.offset", type: "text", apply: "ServerDate.offset", detail: "Get server time offset (against browser time)" },
      { c: 2, label: "$merge$", type: "text", apply: "$merge$(#{target},${source})", detail: "Perform object deep merge" },
      ...this.extraAutoComplete()
    ];

    let finalList: any[] = [];
    if (this.subType() === 'passive') {
      finalList = all.filter(i => i.c === 1);
    } else if (this.subType() === 'active') {
      finalList = all;
    }

    return {
      from: isWord ? inner.from : context.pos,
      options: this.processSnippet([...finalList])
    };
  }

  myLambdaCompletions = (context: CompletionContext) => {
    const libraryMembers = completeLambdaLibraryMembers(context, this.libraryCompletions());
    if (libraryMembers) return libraryMembers;
    const Identifier = /^[\w$\xa1-\uffff][\w$\d\xa1-\uffff]*$/;
    const inner = syntaxTree(context.state).resolveInner(context.pos, -1);

    if (this.dontComplete.includes(inner.name)) return null;

    const isWord = inner.name === "VariableName" ||
      (inner.to - inner.from < 20 && Identifier.test(context.state.sliceDoc(inner.from, inner.to)));

    if (!isWord && !context.explicit) return null;

    return {
      from: isWord ? inner.from : context.pos,
      options: this.processSnippet([
        { label: '_export', type: 'variable', apply: '_export', detail: 'Export library members' },
        { label: '_request.getParameter', type: "method", apply: "_request.getParameter(\"${key}\")", detail: "Get request parameter" },
        { label: '_param', type: "method", apply: "_param.${key}", detail: "Get parameter from cogna tool or request parameter" },
        { label: '_param._body', type: "method", apply: "_param._body", detail: "Get request body from POST request" },
        { label: "_out.put", type: "method", apply: "_out.put(\"${key}\", ${value})", detail: "Add item in output" },
        { label: "_response", type: "method", apply: "_response.#{}", detail: "Access to HTTP response" },
        { label: "_response.sendRedirect", type: "method", apply: "_response.sendRedirect('#{url}')", detail: "Redirect to URL" },
        { label: "print", type: "method", apply: "print(${value})", detail: "Print output" },
        ...this.extraAutoComplete()
      ])
    };
  }

  myHtmlCompletions = (context: CompletionContext) => {
    const word = context.matchBefore(/.\w*/);
    if (word && word.from === word.to && !context.explicit) return null;

    let defaultList: any[] = [];
    if (this.subType() !== 'mailer') {
      defaultList = [
        { label: "<x-foreach>", type: "text", apply: "<x-foreach $=\"item of ${list}\">\n\t{{item}}\n</x-foreach>", detail: "Foreach loop", boost: 10 },
        { label: "<x-if>", type: "text", apply: "<x-if $=\"${condition}\">\n</x-if>", detail: "Conditional if clause", boost: 9 },
        { label: "<x-else-if>", type: "text", apply: "<x-else-if $=\"${condition}\">\n</x-if>", detail: "Conditional if-else clause", boost: 8 },
        { label: "<x-else>", type: "text", apply: "<x-else/>", detail: "Conditional else (used inside <x-if>)", boost: 8 },
        { label: "<x-for>", type: "text", apply: "<x-for $=\"i=0;i<size;i++\">\n</x-for>", detail: "Normal for loop", boost: 6 },
        { label: "<x-markdown>", type: "text", apply: "<x-markdown>\n</x-markdown>", detail: "Add markdown formatted content", boost: 6 },
        { label: "x-foreach", type: "text", apply: "x-foreach=\"item of ${list}\"", detail: "Foreach loop (inline attribute)", boost: 5 },
        { label: "x-if", type: "text", apply: "x-if=\"${condition}\"", detail: "Conditional if clause (inline attribute)", boost: 5 },
        { label: "x-for", type: "text", apply: "x-for=\"i=0;i<size;i++\"", detail: "Normal for loop (inline attribute)", boost: 5 },
        { label: "dayjs().format", type: "text", apply: "dayjs(${field_code}).format('DD-MM-YYYY')", detail: "DayJs" }
      ];
    }

    return {
      from: word ? word.from + word.text.search(/\S|$/) : context.pos,
      options: this.processSnippet([
        ...defaultList,
        ...this.extraAutoComplete()
      ]),
    };
  }

  foldAll() { this.foldLevel(2) }
  unfoldAll() { unfoldAll(this.editor); }
  openSearch() { openSearchPanel(this.editor); }
  undo() { undo(this.editor); }

  foldLevel(targetDepth: number) {
    // 1. Unfold everything first so we start from a clean slate
    unfoldAll(this.editor);

    const state = this.editor.state;
    const lines = state.doc.lines;
    const foldRanges: {from: number, to: number}[] = [];

    // 2. Find every valid foldable block in the document
    for (let i = 1; i <= lines; i++) {
      const line = state.doc.line(i);
      const range = foldable(state, line.from, line.to);
      
      // CodeMirror returns a range if the line is the *start* of a foldable block.
      if (range) {
        // Prevent duplicates just in case multiple lines trigger the same range
        if (!foldRanges.find(r => r.from === range.from && r.to === range.to)) {
          foldRanges.push(range);
        }
      }
    }

    // 3. Calculate nesting depth for each block
    const effects = [];
    for (const currentRange of foldRanges) {
      let depth = 1;
      
      // Check how many other ranges completely enclose this one
      for (const parentRange of foldRanges) {
        if (
          parentRange !== currentRange &&
          parentRange.from <= currentRange.from &&
          parentRange.to >= currentRange.to
        ) {
          depth++;
        }
      }

      // 4. If the depth matches our target, queue it for folding
      if (depth === targetDepth) {
        effects.push(foldEffect.of(currentRange));
      }
    }

    // 5. Dispatch all fold effects at once
    if (effects.length) {
      this.editor.dispatch({ effects });
    }
  }

  processSnippet(list: any[]): Completion[] {
    return list.map(i => snippetCompletion(i.apply, i));
  }

  public insertText(text: string) {
    const range = this.editor.state.selection.ranges[0];
    this.editor.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      selection: { anchor: range.from + text.length }
    });
  }

  /**
   * Asks the creator's assistant for one inline suggestion at the caret. On demand only: the
   * surrounding code leaves the browser only when the creator presses the shortcut or the
   * toolbar button.
   */
  requestAiCompletion() {
    if (!this.aiComplete() || this.readOnly() || this.aiCompleting()) return;

    const view = this.editor;
    if (!view) return;

    // A toolbar click puts the focus on the button, and Tab then walks the buttons instead of
    // accepting the suggestion.
    view.focus();

    const { from, to } = view.state.selection.main;
    const prefix = view.state.sliceDoc(Math.max(0, from - ASSISTANT_COMPLETION_PREFIX_CHARS), from);
    const suffix = view.state.sliceDoc(to, Math.min(view.state.doc.length, to + ASSISTANT_COMPLETION_SUFFIX_CHARS));
    if (!prefix.trim() && !suffix.trim()) return;

    view.dispatch({ effects: setGhost.of(null) });
    this.aiCompleting.set(true);

    this.aiCompletion
      .complete({ prefix, suffix, lang: this.lang() || 'javascript' })
      .pipe(finalize(() => this.aiCompleting.set(false)))
      .subscribe(text => {
        // Ignore an answer the caret has already moved away from.
        if (!text || !this.editor || this.editor.state.selection.main.head !== from) return;
        // The popup would otherwise keep Tab for itself: the html completion source has something
        // to offer for every word.
        closeCompletion(this.editor);
        this.editor.dispatch({ effects: setGhost.of(text) });
      });
  }

  checkCode = (code: string) => {
    try {
      const validatorMap: Record<string, (c: string) => void> = {
        "javascript": this.isValidJs,
        "json": this.isValidJson,
        "lambda": this.isValidJs,
        "html": this.isValidHTML
      };
      
      const lang = this.lang() || 'javascript';
      if (validatorMap[lang]) {
        validatorMap[lang](code);
      }
      this.codeStatus.set("");
    } catch (e: any) {
      this.codeStatus.set("ERR: " + e.message);
    }
  };

  isAssignmentExpression(codeString: string): boolean {
    if (!codeString) return false;
    try {
      // const state = EditorState.create({
      //   doc: codeString,
      //   extensions: [javascript()]
      // });
  
      // const tree = syntaxTree(state);
      const tree = javascriptLanguage.parser.parse(codeString);
      const cursor = tree.cursor();
  
      if (!cursor.firstChild()) return false;
  
      if (String(cursor.name) === "ExpressionStatement") {
        if (cursor.firstChild()) {
          return String(cursor.name) === "AssignmentExpression";
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  isValidJs(code: string) {
    try {
      new Function(code);
    } catch(e) {
      throw e;
    }
  }

  isValidJson(code: string) {
    if (code) {
      try {
        JSON.parse(code);
      } catch(e) {
        throw e;
      }
    }
  }

  isValidHTML(html: string) {
    // Parser checks can go here if needed
  }

  toggleSearch() {
    if (this.editor) {
      const closed = closeSearchPanel(this.editor);
      if (!closed) {
        openSearchPanel(this.editor);
      }
    }
  }

  
  // toggleFullscreen(): void {
  //   if (!this.isFullscreen()) {
  //     this.isFullscreen.set(true);
      
  //     // Explicitly pass window.location.href to perfectly preserve your /#/ hash.
  //     // Because the URL doesn't change, the Angular Router will ignore the subsequent back button event.
  //     window.history.pushState({ cmFullscreen: true }, '', window.location.href);
      
  //   } else {
  //     // If closing via the button, trigger the browser back action.
  //     if (window.history.state?.cmFullscreen) {
  //       window.history.back();
  //     } else {
  //       this.isFullscreen.set(false);
  //     }
  //   }
  // }

  // @HostListener('window:popstate')
  // onPopState(): void {
  //   // Intercepts the back button. Angular Router also sees this event, 
  //   // but ignores it because the hash URL hasn't changed.
  //   if (this.isFullscreen()) {
  //     this.isFullscreen.set(false);
  //   }
  // }

  // ngOnDestroy(): void {
  //       // Clean up the history state if the component unmounts while open
  //   if (this.isFullscreen() && window.history.state?.cmFullscreen) {
  //     window.history.back();
  //   }
  //   this.editor?.destroy();
  // }

  private triggerTransition(action: () => void) {
    if (!document.startViewTransition) {
      action();
      return;
    }

    this.activeTransitionName.set('active-cm-fullscreen');

    // Enable the transition name right before the browser takes the snapshot
    this.isTransitioning.set(true);
    this.cdr.detectChanges(); 

    const transition = document.startViewTransition(() => {
      action();
      this.cdr.detectChanges();
    });

    // Clean up the transition name when the animation finishes
    transition.finished.finally(() => {
      this.activeTransitionName.set(null);
      this.isTransitioning.set(false);
      this.cdr.detectChanges();
    });
  }

  private popStateListener = (event: PopStateEvent) => {
    if (this.isFullscreen()) {
      event.stopImmediatePropagation();
      event.stopPropagation();
      
      this.triggerTransition(() => {
        this.isFullscreen.set(false);
        window.removeEventListener('popstate', this.popStateListener, { capture: true });
        this.removeFullscreenKeydownListener();
      });
    }
  };

  private fullscreenKeydownListener = (event: KeyboardEvent) => {
    if (this.isFullscreen() && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.toggleFullscreen();
    }
  };

  private addFullscreenKeydownListener(): void {
    window.addEventListener('keydown', this.fullscreenKeydownListener, { capture: true });
  }

  private removeFullscreenKeydownListener(): void {
    window.removeEventListener('keydown', this.fullscreenKeydownListener, { capture: true });
  }

  toggleFullscreen(): void {
    if (!this.isFullscreen()) {
      this.triggerTransition(() => {
        this.isFullscreen.set(true);
        window.addEventListener('popstate', this.popStateListener, { capture: true });
        this.addFullscreenKeydownListener();
        window.history.pushState({ cmFullscreen: true }, '', window.location.href);
      });
    } else {
      if (window.history.state?.cmFullscreen) {
        // Triggering back() asynchronously fires popStateListener, which handles the transition
        window.history.back(); 
      } else {
        this.triggerTransition(() => {
          this.isFullscreen.set(false);
          window.removeEventListener('popstate', this.popStateListener, { capture: true });
          this.removeFullscreenKeydownListener();
        });
      }
    }
  }


  ngOnDestroy(): void {
    // Clean up the history state if the component unmounts while open
    if (this.isFullscreen() && window.history.state?.cmFullscreen) {
      window.history.back();
    }
    // Clean up our manual event listener
    window.removeEventListener('popstate', this.popStateListener, { capture: true });
    this.removeFullscreenKeydownListener();
    this.editor?.destroy();
  }

}
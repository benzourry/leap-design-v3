import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, effect, ElementRef, inject, OnInit, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpParams } from '@angular/common/http';
import { DatePipe, KeyValuePipe, NgTemplateOutlet } from '@angular/common';
import { NgbModal, NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, NgbNavContent, NgbNavOutlet, NgbDropdown, NgbDropdownToggle, NgbDropdownMenu, NgbDropdownItem } from '@ng-bootstrap/ng-bootstrap';
import { ToastService } from '../../../../_shared/service/toast-service';
import { AppService } from '../../../../service/app.service';
import { UserService } from '../../../../_shared/service/user.service';
import { ScreenService } from '../../../../service/screen.service';
import { FormService } from '../../../../service/form.service';
import { NgForm, FormsModule } from '@angular/forms';
import { DatasetService } from '../../../../service/dataset.service';
import { cleanText, compileTpl, splitAsList } from '../../../../_shared/utils';
import { GroupService } from '../../../../service/group.service';
import { CommService } from '../../../_service/comm.service';
import dayGridPlugin from '@fullcalendar/angular/daygrid';
import timeGridPlugin from '@fullcalendar/angular/timegrid';
import { DashboardService } from '../../../../service/dashboard.service';
import { AngularEditorConfig, AngularEditorModule } from '@kolkov/angular-editor';
import { base, baseApi } from '../../../../_shared/constant.service';
import { EditScreenComponent } from '../../../_modal/edit-screen/edit-screen.component';
import { FullCalendarModule } from '@fullcalendar/angular';
import { NgCmComponent } from '../../../../_shared/component/ng-cm/ng-cm.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { CognaService } from '../../../../service/cogna.service';
import { IconPickerComponent } from '../../../../_shared/component/icon-picker/icon-picker.component';
import { BucketService } from '../../../../service/bucket.service';
import { EntryService } from '../../../../run/_service/entry.service';
import { LookupService } from '../../../../run/_service/lookup.service';
import { CdkDropList, CdkDrag, CdkDragHandle, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { IconSplitPipe } from '../../../../_shared/pipe/icon-split.pipe';
import { MetaTrailViewerComponent } from '../../../../_shared/modal/meta-trail-viewer/meta-trail-viewer.component';
import { MetaTrailService } from '../../../../service/metatrail.service';
import { AssistantPaletteDirective } from '../../assistant/assistant-palette.directive';
import { AssistantLocalContextService } from '../../assistant/assistant-local-context.service';
import { AssistantSidePanelService } from '../../assistant/assistant-side-panel.service';
import { ASSISTANT_PALETTE_DRAG_DELAY, flattenAssistantPalette, groupAssistantPalette } from '../../assistant/assistant-palette';
import { EditorIdChipComponent } from '../editor-id-chip.component';

type SnippetTarget = 'content' | 'pre' | 'post' | 'calendar' | 'calendarpopup' | 'map';
type SnippetKind = 'variable' | 'section' | 'action';

interface ScreenPaletteSnippet {
  label: string;
  group: string;
  text: string;
  kind: SnippetKind;
}

@Component({
    selector: 'app-screen-editor',
    templateUrl: './screen-editor.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrls: ['./screen-editor.component.scss', '../../../../../assets/css/tile.scss',
        '../../../../../assets/css/element-action.css'],
    imports: [FaIconComponent, RouterLink, FormsModule, NgbNav, NgbNavItem, IconPickerComponent, NgbNavItemRole,
        NgbNavLink, NgbNavLinkBase, NgbNavContent, AngularEditorModule, NgCmComponent, FullCalendarModule,
        CdkDropList, CdkDrag, CdkDragHandle, IconSplitPipe, NgTemplateOutlet, DatePipe, AssistantPaletteDirective,
        NgbNavOutlet, NgbDropdown, NgbDropdownToggle, NgbDropdownMenu, NgbDropdownItem,
        EditScreenComponent, KeyValuePipe, MetaTrailViewerComponent, EditorIdChipComponent]
})
export class ScreenEditorComponent implements OnInit {

  private screenService = inject(ScreenService);
  private groupService = inject(GroupService);
  private entryService = inject(EntryService);
  private modalService = inject(NgbModal);
  private userService = inject(UserService);
  private formService = inject(FormService);
  private datasetService = inject(DatasetService);
  private dashboardService = inject(DashboardService);
  private cognaService = inject(CognaService);
  private bucketService = inject(BucketService);
  private lookupService = inject(LookupService);
  private route = inject(ActivatedRoute);
  private appService = inject(AppService);
  private metaTrailService = inject(MetaTrailService);
  private commService = inject(CommService);
  private toastService = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private assistantContext = inject(AssistantLocalContextService).createRegistration();
  readonly assistantPanel = inject(AssistantSidePanelService);
  readonly paletteDragDelay = ASSISTANT_PALETTE_DRAG_DELAY;
  private readonly screenToolbar = viewChild<ElementRef<HTMLElement>>('screenToolbar');
  private readonly screenScroll = viewChild<ElementRef<HTMLElement>>('screenScroll');

  constructor() {
    effect(onCleanup => {
      const toolbar = this.screenToolbar()?.nativeElement;
      const scroll = this.screenScroll()?.nativeElement;
      if (!toolbar || !scroll) return;

      const updateOffset = () => {
        scroll.style.setProperty('--ng-cm-sticky-top', `${toolbar.getBoundingClientRect().height}px`);
      };
      const observer = new ResizeObserver(updateOffset);
      observer.observe(toolbar);
      updateOffset();
      onCleanup(() => {
        observer.disconnect();
        scroll.style.removeProperty('--ng-cm-sticky-top');
      });
    });
    const dragOver = (event: DragEvent) => this.onSnippetDragOver(event);
    const drop = (event: DragEvent) => this.onSnippetDrop(event);
    document.addEventListener('dragover', dragOver, true);
    document.addEventListener('drop', drop, true);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('dragover', dragOver, true);
      document.removeEventListener('drop', drop, true);
    });
    this.destroyRef.onDestroy(() => this.assistantContext.clear());
    this.commService.changeEmitted$.subscribe(data => {
      if (data.key === 'assistant-screen' && this.app?.id) {
        this.getScreenList(this.app.id);
        if (this.curScreen?.id) this.getScreenData(this.curScreen.id);
      }
    });
  }

  readonly curScreenForm = viewChild<NgForm>('contentForm');

  curScreen: any;
  screenLoading: boolean;

  /** Lazily initialised calendar options so older screens without a `data.calendar` block can be edited. */
  get cal(): any {
    if (!this.curScreen) return {};
    if (!this.curScreen.data) this.curScreen.data = {};
    if (!this.curScreen.data.calendar) this.curScreen.data.calendar = {};
    return this.curScreen.data.calendar;
  }

  /** Weekends are shown unless the calendar options hide them. */
  get showWeekends(): boolean {
    return this.cal.weekends !== false;
  }

  set showWeekends(value: boolean) {
    this.cal.weekends = value;
  }

  screenList: any[];
  datasetList: any[];
  dashboardList: any[];
  cognaList: any[];
  bucketList: any[];
  app: any;
  user: any;

  $this$:any = {};
  base: string = base;
  baseApi: string = baseApi;
  baseUrl: string = '';
  $param$:any = {};

  label: string;
  next: number;
  nextType: string;
  offline: boolean;

  formList: any[];
  builtInVar: any[] = [{ var: 'imgPath', label: 'Image Path' }];
  calendarPlugins = [dayGridPlugin, timeGridPlugin];

  editorConfig: AngularEditorConfig = {
    editable: true,
    spellcheck: true,
    height: 'auto',
    minHeight: '0',
    maxHeight: 'auto',
    width: 'auto',
    minWidth: '0',
    translate: 'yes',
    enableToolbar: true,
    showToolbar: true,
    placeholder: 'Enter text here...',
    defaultParagraphSeparator: '',
    defaultFontName: '',
    defaultFontSize: '',
    fonts: [
      { class: 'arial', name: 'Arial' },
      { class: 'times-new-roman', name: 'Times New Roman' },
      { class: 'calibri', name: 'Calibri' },
      { class: 'comic-sans-ms', name: 'Comic Sans MS' }
    ],
    customClasses: [
      {
        name: 'quote',
        class: 'quote',
      },
      {
        name: 'redText',
        class: 'redText'
      },
      {
        name: 'titleText',
        class: 'titleText',
        tag: 'h1',
      }, {
        name: 'buttonLink',
        class: 'btn btn-round btn-sm btn-secondary',
        tag: 'a',
      }, {
        name: 'limitWidth',
        class: 'limit-width',
        tag: 'div',
      }, {
        name: 'card',
        class: '<!--',
        tag: 'div class="card card-clean"><div class="card-header">Title</div><div class="card-body">Content</div></div> <!-- '
      }, {
        name: 'table',
        class: '<!--',
        tag: 'table class="table table-bordered"><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table> <!-- '
      }
    ],
    uploadUrl: 'v1/image',
    uploadWithCredentials: false,
    sanitize: false,
    toolbarPosition: 'top',
    toolbarHiddenButtons: []
  };
  otherAppList:any[]=[];

  ngOnInit() {
    this.userService.getCreator().subscribe((user) => {
      this.user = user;

      this.route.parent.parent.parent.params.subscribe(params => {
        const appId = params['appId'];
        if (appId) {
          this.paletteAppId = +appId; 
          let appParams = new HttpParams()
            .set("email", user.email);

          this.appService.getApp(appId, appParams)
            .subscribe(res => { 
              this.app = res;
              this.getScreenList(appId);
              this.getFormList(appId);
              this.getCognaList(appId);
              this.getDatasetList(appId);
              this.getDashboardList(appId);
              this.getBucketList(appId);
              this.getLookupList(appId);
              this.getAccessList(appId);
              this.cdr.detectChanges(); 
            });
        }
      })

      this.route.queryParams.subscribe(queryParams => {
        const id = queryParams['id'];
        if (id) {
          this.getScreenData(id);
        }
      })

      this.appService.getAppMyList({
        email: this.user.email,
        size: 999,
        sort: 'id,desc'
      }).subscribe(res => {
        this.otherAppList = res.content;
      })
    });
  }

  defaultBucketParam:string = `{
    searchText: '', 
    email: $user$.email, 
    fileType: 'image/jpeg', 
    itemId: 1, 
    entryId: 1
}`  
  defaultCognaParam:string = `{
    longitude: 110.33, 
    latitude: 1.48
}`  
  defaultMapStyle:string = `height: 600px;`

  codeeditor = viewChild<NgCmComponent>('codeeditor')
  codeeditorpopupcontent = viewChild<NgCmComponent>('codeeditorpopupcontent')
  codeeditorcalendartitle = viewChild<NgCmComponent>('codeeditorcalendartitle')
  codeeditorcalendarpopup = viewChild<NgCmComponent>('codeeditorcalendarpopup')
  codeeditorpre = viewChild<NgCmComponent>('codeeditorpre')
  codeeditorpost = viewChild<NgCmComponent>('codeeditorpost')

  activeEditorTab = 'content';
  snippetFilter = '';
  private focusedSnippetTarget: SnippetTarget | null = null;
  private calendarSnippetTarget: 'calendar' | 'calendarpopup' = 'calendar';
  private visualSelection: { target: SnippetTarget; range: Range } | null = null;
  private draggedSnippet: ScreenPaletteSnippet | null = null;

  get snippetTarget(): SnippetTarget | null {
    if (this.activeEditorTab === 'pre' || this.activeEditorTab === 'post') {
      return this.activeEditorTab;
    }
    if (this.activeEditorTab !== 'content') return null;
    switch (this.curScreen?.type) {
      case 'page':
      case 'list':
      case 'static':
        return 'content';
      case 'calendar':
        return this.calendarSnippetTarget;
      case 'map':
        return 'map';
      default:
        return null;
    }
  }

  get snippetGroups(): { label: string; items: ScreenPaletteSnippet[] }[] {
    const target = this.snippetTarget;
    if (!target || !this.curScreen) return [];
    const snippets: ScreenPaletteSnippet[] = [];
    const type = this.curScreen.type;
    const hasVariables = (type === 'page' && ['content', 'pre', 'post'].includes(target))
      || (type === 'list' && target === 'content')
      || (type === 'calendar' && (target === 'calendar' || target === 'calendarpopup'))
      || (type === 'map' && target === 'map');

    if (hasVariables) {
      const source = type === 'page' ? this.curScreen.form : this.curScreen.dataset?.form;
      const addFields = (items: Record<string, { type: string; label: string }> | undefined, prefix: string, group: string) => {
        Object.keys(items ?? {}).sort().forEach(key => {
          const item = items![key];
          if (item.type !== 'static') {
            snippets.push({ label: item.label, group, text: this.getItemText(prefix, item), kind: 'variable' });
          }
        });
      };
      addFields(source?.items, '$', 'Variables');
      addFields(source?.prev?.items, '$prev$', 'Previous variables');

      if (source?.id && this.form?.id === source.id && this.form.items) {
        for (const section of this.form.sections ?? []) {
          if (section.type === 'list') {
            snippets.push({ label: section.title, group: 'List sections', text: this.getLoopCode(section), kind: 'section' });
          }
        }
      }
    }
    for (const action of this.curScreen.actions ?? []) {
      snippets.push({ label: action.label, group: 'Actions', text: `{{$go['${action.id}']}}`, kind: 'action' });
    }
    const filter = this.snippetFilter.trim().toLocaleLowerCase();
    const groups = new Map<string, ScreenPaletteSnippet[]>();
    for (const snippet of snippets) {
      if (filter && !String(snippet.label ?? '').toLocaleLowerCase().includes(filter)) continue;
      const items = groups.get(snippet.group) ?? [];
      items.push(snippet);
      groups.set(snippet.group, items);
    }
    return Array.from(groups, ([label, items]) => ({ label, items }));
  }

  onSnippetEditorFocus(event: FocusEvent): void {
    const target = this.targetFromElement(event.target);
    if (target === 'calendar' || target === 'calendarpopup') {
      this.calendarSnippetTarget = target;
    }
    if (target && target === this.snippetTarget) this.focusedSnippetTarget = target;
  }

  saveVisualSelection(event: FocusEvent): void {
    const element = event.target;
    if (!(element instanceof HTMLElement) || !element.classList.contains('angular-editor-textarea')) return;
    const target = this.targetFromElement(element);
    const selection = window.getSelection();
    if (target && selection?.rangeCount && element.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      this.visualSelection = { target, range: selection.getRangeAt(0).cloneRange() };
    }
  }

  insertPaletteSnippet(snippet: ScreenPaletteSnippet): void {
    const target = this.snippetTarget;
    if (this.isTimeWarping || !target || !this.isSnippetAllowed(snippet, target)) return;
    this.insertSnippet(snippet.text, target);
  }

  startSnippetDrag(event: DragEvent, snippet: ScreenPaletteSnippet): void {
    if (this.isTimeWarping || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    this.draggedSnippet = snippet;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-screen-palette-snippet', '1');
  }

  endSnippetDrag(): void {
    this.draggedSnippet = null;
  }

  private targetFromElement(element: EventTarget | null): SnippetTarget | null {
    if (!(element instanceof Element) || !this.screenScroll()?.nativeElement.contains(element)) return null;
    const target = element.closest<HTMLElement>('[data-snippet-target]')?.dataset['snippetTarget'];
    return target === 'content' || target === 'pre' || target === 'post' || target === 'calendar' || target === 'calendarpopup' || target === 'map'
      ? target : null;
  }

  private isSnippetAllowed(snippet: ScreenPaletteSnippet, target: SnippetTarget): boolean {
    return target === this.snippetTarget && this.snippetGroups.some(group =>
      group.items.some(item => item.kind === snippet.kind && item.group === snippet.group && item.text === snippet.text));
  }

  private onSnippetDragOver(event: DragEvent): void {
    if (!this.draggedSnippet) return;
    event.preventDefault();
    const target = this.targetFromElement(event.target);
    const editable = event.target instanceof Element
      && !!event.target.closest('.cm-content, .angular-editor-textarea');
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = !this.isTimeWarping && editable && target && this.isSnippetAllowed(this.draggedSnippet, target)
        ? 'copy' : 'none';
    }
  }

  private onSnippetDrop(event: DragEvent): void {
    if (!this.draggedSnippet) return;
    event.preventDefault();
    event.stopPropagation();
    const target = this.targetFromElement(event.target);
    const editable = event.target instanceof Element
      && !!event.target.closest('.cm-content, .angular-editor-textarea');
    if (!this.isTimeWarping && editable && target && this.isSnippetAllowed(this.draggedSnippet, target)) {
      this.insertSnippet(this.draggedSnippet.text, target, { x: event.clientX, y: event.clientY });
    }
    this.draggedSnippet = null;
  }

  private insertSnippet(text: string, target: SnippetTarget, point?: { x: number; y: number }): void {
    const cm = target === 'content' ? this.codeeditor()
      : target === 'pre' ? this.codeeditorpre()
      : target === 'post' ? this.codeeditorpost()
      : target === 'calendar' ? this.codeeditorcalendartitle()
      : target === 'calendarpopup' ? this.codeeditorcalendarpopup() : this.codeeditorpopupcontent();
    if (cm) {
      if (point) {
        const position = cm.editor.posAtCoords(point);
        if (position === null) {
          this.toastService.show('Could not locate the drop position.', { classname: 'bg-warning text-dark' });
          return;
        }
        cm.editor.dispatch({ changes: { from: position, insert: text }, selection: { anchor: position + text.length } });
      } else {
        cm.insertText(text);
      }
      cm.editor.focus();
      this.markSnippetChanged();
      return;
    }

    const host = this.screenScroll()?.nativeElement.querySelector<HTMLElement>(`[data-snippet-target="${target}"] .angular-editor-textarea`);
    if (!host) {
      this.toastService.show('Focus an applicable editor before inserting a snippet.', { classname: 'bg-warning text-dark' });
      return;
    }
    let range: Range | null = null;
    if (point) {
      const doc = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
      const caret = doc.caretPositionFromPoint?.(point.x, point.y);
      if (caret) {
        range = document.createRange();
        range.setStart(caret.offsetNode, caret.offset);
        range.collapse(true);
      } else {
        range = doc.caretRangeFromPoint?.(point.x, point.y) ?? null;
      }
      if (!range || !host.contains(range.commonAncestorContainer)) {
        this.toastService.show('Could not locate the drop position.', { classname: 'bg-warning text-dark' });
        return;
      }
    } else if (this.focusedSnippetTarget === target && this.visualSelection?.target === target
      && host.contains(this.visualSelection.range.commonAncestorContainer)) {
      range = this.visualSelection.range.cloneRange();
    } else {
      range = document.createRange();
      range.selectNodeContents(host);
      range.collapse(false);
    }
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    host.focus();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.focusedSnippetTarget = target;
    this.visualSelection = { target, range: range.cloneRange() };
    host.dispatchEvent(new Event('input', { bubbles: true }));
    this.markSnippetChanged();
  }

  private markSnippetChanged(): void {
    this.curScreenForm()?.form.markAsDirty();
    this.cdr.markForCheck();
  }
  
  insertTextAtCursor(text: string, cm: NgCmComponent | undefined) {
    if (cm) {
      cm.insertText(text);
    } else if (this.showWysiwyg) {
      this.insertText(text);
    } else {
      throw new Error('Cannot insert text without an active editor');
    }
  }

  getItemText(pre,item){
    var type = item.type;
    var bindLabel = item.bindLabel;
    var pipe = ''
    if (type == 'date') {
      pipe = '|date';
    } else if (['select', 'radio'].indexOf(type) > -1) {
      pipe = '.name';
    } else if (['modelPicker'].indexOf(type) > -1) {
      pipe = '.'+bindLabel;
    } else if (type == 'qr') {
      pipe = '|qr';
    } else if (type == 'file') {
      pipe = '|src';
    }
    return '{{' + pre +'.'+ item.code + pipe + '}}';
  }

  showWysiwyg: boolean;
  insertText(text) {
    var sel, range;
    if (window.getSelection) {
      sel = window.getSelection();
      if (sel.getRangeAt && sel.rangeCount) {
        range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(text));
      }
    } else if ((document as any).selection && (document as any).selection.createRange) {
      (document as any).selection.createRange().text = text;
    }
  }

  getItems(section) {
    return section.items
      .filter(i => this.form.items[i.code].type != 'static')
      .map(i => {
        var type = this.form.items[i.code].type;
        var bindLabel = this.form.items[i.code].bindLabel;
        var pipe = ''
        if (type == 'date') {
          pipe = '|date';
        } else if (['select', 'radio'].indexOf(type) > -1) {
          pipe = '.name';
        } else if (['modelPicker'].indexOf(type) > -1) {
          pipe = '.'+bindLabel;
        } else if (type == 'qr') {
          pipe = '|qr';
        } else if (type == 'file') {
          pipe = '|src';
        }
        return '\t{{i.' + i.code + pipe + '}}';
      })
      .join("<br/>\n");
  }
  getItemsJs(section) {
    return section.items
      .filter(i => this.form.items[i.code].type != 'static')
      .map(i => {
        var type = this.form.items[i.code].type;
        var bindLabel = this.form.items[i.code].bindLabel;
        var pipe = '';
        if (['select', 'radio'].indexOf(type) > -1) {
          pipe = '.name';
        } else if (['modelPicker'].indexOf(type) > -1) {
          pipe = '.'+bindLabel;
        } 
        return '\ti.' + i.code + pipe + ';';
      })
      .join("\n");
  }

  actionComps:any={}
  getActionComponents(id){
    this.screenService.getScreenActionComps(id)
    .subscribe(res=>{
      this.actionComps = res;
    })    
  }

  editScreenData: any;
  editScreen(content, data, isNew) {
    if (this.isTimeWarping) { this.toastService.show("Cannot edit screen while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }
    
    this.editScreenData = data;
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(screen => {
        this.screenService.saveScreen(this.app.id, screen)
          .subscribe(res => {
            this.getScreenList(this.app.id);
            this.getScreenData(res.id);
            this.getActionComponents(res.id);
            this.toastService.show("Screen saved successfully", { classname: 'bg-success text-light' });
            this.cdr.detectChanges(); 
          });
      }, res => { });
  }

  getLoopCode = (section) => "<x-foreach $=\"i of $." + section.code + "\">\n" + this.getItems(section) + "\n\t${<!--More codes-->}\n<\/x-foreach>"
  getLoopCodeJs = (section) => "$." + section.code + ".forEach(i=>{\n" + this.getItemsJs(section) + "\n\t${//More codes}\n})";

  removeScreenData: any;
  removeScreen(content, data) {
    if (this.isTimeWarping) { this.toastService.show("Cannot remove screen while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    this.removeScreenData = data;
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then((data) => {
        this.screenService.removeScreen(data.id)
          .subscribe(res => {
            this.getScreenList(this.app.id);
            delete this.curScreen;
            this.cdr.detectChanges(); 

          }, (res) => {
          });
      }, res => { });
  }

  accessList: any[] = [];
  getAccessList(appId) {
    this.groupService.getGroupList({ appId: appId, size: 999 })
      .subscribe(res => {
        this.accessList = res.content;
        this.cdr.detectChanges(); 

      });
  }

  lookupList: any[] = [];
  getLookupList(appId) {
    let params = { appId: appId }
    this.lookupService.getFullLookupList(params)
        .subscribe(res => {
            this.lookupList = res.content;
            this.buildPalette();
            this.cdr.detectChanges(); 
        })
  }

  loadOtherAppList(type,appId) {
    this.getScreenList(appId);
    this.getFormList(appId);
    this.getCognaList(appId);
    this.getDatasetList(appId);
    this.getDashboardList(appId);
    this.getBucketList(appId);
    this.getLookupList(appId);
    this.cdr.detectChanges(); 
  }

  getFormList(appId) {
    let params = new HttpParams()
      .set("appId", appId)

    this.formService.getListBasic(params)
      .subscribe(res => {
        this.formList = res.content;
        this.buildPalette();
        this.cdr.detectChanges(); 

      });
  }

  getBucketList(appId) {
    this.bucketService.getBucketList({appId})
      .subscribe(res => {
        this.bucketList = res.content;
        this.buildPalette();
        this.cdr.detectChanges(); 
      });
  }


  getCognaList(appId) {
    this.cognaService.getCognaList({appId})
      .subscribe(res => {
        this.cognaList = res.content;
        this.cdr.detectChanges(); 

      });
  }

  form: any = {};
  editScreenForm: any = {}
  loadForm(id, holder) {
    this.formService.getForm(id)
      .subscribe(res => {
        Object.assign(holder, res);
        this.populateAutoComplete();
        this.cdr.detectChanges(); 
      });
  }

  bucket: any = {};
  loadBucket(id, holder) {
    this.bucketService.getBucket(id)
      .subscribe(res => {
        Object.assign(holder, res);
        this.populateAutoComplete();
        this.cdr.detectChanges(); 
      });
  }

  dataset: any = {};
  editScreenDataset: any = {}
  loadDataset(datasetId, holder) {
    this.datasetService.getDataset(datasetId)
      .subscribe(res => {
        this.loadForm(res.form.id, this.form);
        Object.assign(holder, res);
        this.cdr.detectChanges(); 
      })
  }

  getDatasetList(appId) {
    this.datasetService.getDatasetList(appId)
      .subscribe(res => {
        this.datasetList = res;
        this.buildPalette();
        this.cdr.detectChanges(); 

      })
  }

  getDashboardList(appId) {
    this.dashboardService.getDashboardList(appId)
      .subscribe(res => {
        this.dashboardList = res;
        this.dashboardList.forEach(i => {
          this.extraAutoCompleteJs.push({ label: `(dashboardId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
          this.extraAutoCompleteHtml.push({ label: `(dashboardId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
        })
        this.buildPalette();
        this.cdr.detectChanges(); 

      })
  }

  moreAutocomplete() {
    this.formService.moreAutocompleteJs()
      .subscribe(res => {
        if (res?.list){
          this.extraAutoCompleteJs.push(...res.list);
          this.cdr.detectChanges(); 
        }
      })
    this.formService.moreAutocompleteHtml()
      .subscribe(res => {
        if (res?.list){
          this.extraAutoCompleteHtml.push(...res.list);
          this.cdr.detectChanges(); 
        }
      })
  }

  extraAutoCompleteHtml: any[] = [];
  extraAutoCompleteJs: any[] = [];
  
  populateAutoComplete() {

    this.extraAutoCompleteHtml = [];
    this.extraAutoCompleteJs = [];

    this.extraAutoCompleteJs.push({c: 2, label: "$reload$()", type: "text", apply: "$reload$()", detail: "Reload current screen"});

    this.curScreen.actions?.forEach(a => {
      this.extraAutoCompleteHtml.push({ label: `{{$go['${a.id}']}}`, type: "text", apply: `{{$go['${a.id}']}}`, detail: a.label })
      this.extraAutoCompleteHtml.push({ label: `$popup['${a.id}']()`, type: "text", apply: `$popup['${a.id}']()`, detail: a.label })
      this.extraAutoCompleteJs.push({ label: `$popup['${a.id}']()`, type: "text", apply: `$popup['${a.id}']()`, detail: a.label })
    })
    if (['list', 'page', 'static','map'].indexOf(this.curScreen.type) > -1) {
      if (this.form?.items) {
        Object.keys(this.form?.items).forEach(key => {
          var value = this.form?.items[key];
          if (this.form?.items[key].type != 'static') {
            if (['select', 'radio'].indexOf(value?.type) > -1) {
              this.extraAutoCompleteHtml.push({ c: 1, detail: `{{$.${key}.name}}`, type: "text", apply: `{{$.${key}.name}}`, label: value.label })
              this.extraAutoCompleteJs.push({ c: 1, detail: `$.${key}.name`, type: "text", apply: `$.${key}.name`, label: value.label })
            } else if (['date'].indexOf(value?.type) > -1) {
              this.extraAutoCompleteHtml.push({ c: 1, detail: `{{$.${key}}}`, type: "text", apply: `{{$.${key}|date:'DD-MM-YYYY'}}`, label: value.label })
              this.extraAutoCompleteJs.push({ c: 1, detail: `$.${key}`, type: "text", apply: `$.${key}`, label: value.label })
            } else if (['file'].indexOf(value?.type) > -1) {
              this.extraAutoCompleteHtml.push({ c: 1, detail: `{{$.${key}}}`, type: "text", apply: `{{$.${key}|file}}`, label: value.label })
              this.extraAutoCompleteJs.push({ c: 1, detail: `$.${key}`, type: "text", apply: `"${baseApi}/entry/file/" + $.${key}`, label: value.label })
            } else {
              this.extraAutoCompleteHtml.push({ c: 1, detail: `{{$.${key}}}`, type: "text", apply: `{{$.${key}}}`, label: value.label })
              this.extraAutoCompleteJs.push({ c: 1, detail: `$.${key}`, type: "text", apply: `$.${key}`, label: value.label })
            }
          }
        });
      }
      if (this.form?.prev) {
        Object.keys(this.form?.prev?.items).forEach(key => {
          var value = this.form?.prev?.items[key];
          if (this.form?.prev?.items[key].type != 'static') {
            this.extraAutoCompleteHtml.push({ label: `{{$prev$.${key}${(['select', 'radio'].indexOf(value?.type) > -1 ? '.name' : '')}}}`, type: "text", apply: `{{$prev$.${key}${(['select', 'radio'].indexOf(value?.type) > -1 ? '.name' : '')}}}`, detail: value.label })
            this.extraAutoCompleteJs.push({ label: `$prev$.${key}${(['select', 'radio'].indexOf(value?.type) > -1 ? '.name' : '')}`, type: "text", apply: `$prev$.${key}${(['select', 'radio'].indexOf(value?.type) > -1 ? '.name' : '')}`, detail: value.label })
          }
        });
      }
      if (this.form) {
        this.form?.sections?.forEach(section => {
          if (section.type == 'list') {
            this.extraAutoCompleteHtml.push({ label: '(child) $.' + section.code, type: "text", apply: this.getLoopCode(section), detail: '' + section.title })
            this.extraAutoCompleteJs.push({ label: '(child) $.' + section.code, type: "text", apply: this.getLoopCodeJs(section), detail: '' + section.title })
          }
        })
      }

      this.screenList?.forEach(i => {
        this.extraAutoCompleteJs.push({ label: `(screenId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
        this.extraAutoCompleteHtml.push({ label: `(screenId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
      })

      this.datasetList?.forEach(i => {
        this.extraAutoCompleteJs.push({ type: 'text', label: `(datasetId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
        this.extraAutoCompleteJs.push({ type: 'function', label: `(http-dataset:${i.id}) ${i.title}`, apply: `$http$(\"${baseApi}/entry/list?datasetId=${i.id}&email=\"+$user$.email, res=>{\n\t$this$.dataset_${i.id} = res.content;\n\t$this$.dataset_${i.id}_total = res.page?.totalElements;\n\t#{//more codes}\n})`, detail: i.title });
        this.extraAutoCompleteHtml.push({ type: 'text', label: `(datasetId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
      })

      this.formList?.forEach(i => {
        this.extraAutoCompleteJs.push({ type: 'text', label: `(formId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
        this.extraAutoCompleteJs.push({ type: 'function', label: `(http-form:${i.id}) ${i.title}`, apply: `$http$(\"${baseApi}/entry/by-params?formId=${i.id}&key=\"+value, res=>{\n\t$this$.entry_${i.id} = res;\n\t#{//more codes}\n})`, detail: i.title + " by param" });
        this.extraAutoCompleteHtml.push({ type: 'text', label: `(formId:${i.id}) ${i.title}`, apply: i.id + "", detail: i.title });
      })

      this.accessList?.forEach(i => {
        this.extraAutoCompleteJs.push({ label: `(groupId:${i.id}) ${i.name}`, apply: i.id + "", detail: i.name });
        this.extraAutoCompleteHtml.push({ label: `(groupId:${i.id}) ${i.name}`, apply: i.id + "", detail: i.name });
      })

      this.moreAutocomplete();
      this.cdr.detectChanges(); 

    }

    this.cdr.detectChanges();

  }

  getScreenData(id) {
    if (this.isTimeWarping) this.exitTimeWarp(); 
    this.getActionComponents(id);
    this.screenService.getScreen(id)
      .subscribe(res => {
        if (this.curScreen?.id !== res.id) {
          this.focusedSnippetTarget = null;
          this.visualSelection = null;
          this.draggedSnippet = null;
        }
        this.curScreen = res;
        this.assistantContext.set({ type: 'screen', id: Number(res.id), label: res.title });
        this.cdr.detectChanges(); 

        setTimeout(() => {
          this.curScreenForm()?.form.markAsPristine();
          this.cdr.markForCheck();
        });
        
        if (!res.data) {
          res.data = {};
        }
        if (!res.data.content) {
          res.data.content = "";
        }
        if (res.type == 'calendar' && !res.data.calendar) {
          res.data.calendar = {};
        }
        this.calendarSnippetTarget = 'calendar';
        if (['list','calendar','map'].indexOf(res.type)>-1) {
          if (res.dataset?.id) this.loadDataset(res.dataset.id, this.dataset);
        } else if (res.type == 'bucket') {
          this.loadBucket(res.bucket.id, this.bucket);
        } else if (res.type == 'page') {
          this.loadForm(res.form.id, this.form);
        } else if (['static','combine'].indexOf(res.type)>-1) {
          this.form = {};
          this.dataset = {};
          this.populateAutoComplete(); 
        }
      })
  }

  getScreenList(appId) {
    this.screenLoading = true;
    this.screenService.getScreenList(appId)
      .subscribe(res => {
        this.screenList = res;
        this.buildPalette();
        this.screenLoading = false;
        this.commService.emitChange({ key: 'screen', value: res.length });
        this.cdr.detectChanges(); 
      })
  }

  saveScreen(screen, form: NgForm) {
    if (this.isTimeWarping) { 
      this.toastService.show("Cannot save screen while TimeWarp is active.", { classname: 'bg-warning text-dark' }); 
      return; 
    }
    this.screenService.saveScreen(this.app.id, screen)
      .subscribe(res => {
        this.getScreenData(screen.id);
        form.form.markAsPristine();
        this.toastService.show("Screen content saved successfully", { classname: 'bg-success text-light' });
      });
  }

  editActionData: any;
  editAction(content, data) {
    if (this.isTimeWarping) { this.toastService.show("Cannot edit actions while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (!data.x) {
      data['x'] = {};
    }
    this.editActionData = data;
    if (!this.editActionData.appId){      
      this.editActionData.appId = this.app.id;
    }
    this.loadOtherAppList(this.editActionData.type,this.editActionData.appId);   
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then((data) => {
        this.screenService.saveAction(this.curScreen.id, data)
          .subscribe(res => {
            this.getScreenData(this.curScreen.id);
            this.toastService.show("Screen action saved successfully", { classname: 'bg-success text-light' });
          }, dismiss => { });
      })
  }

  removeActionData: any;
  removeAction(content, data) {
    if (this.isTimeWarping) { this.toastService.show("Cannot remove actions while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    this.removeActionData = data;
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then((data) => {
        this.screenService.removeAction(data.id)
          .subscribe({
            next: (res) => {
              this.getScreenData(this.curScreen.id);
              this.toastService.show("Screen action removed successfully", { classname: 'bg-success text-light' });
            },
            error: (err) => { }
          })
      }, res => { });
  }

  addScreenAction(list, action) {
    if (list['actions'] == null) {
      list['actions'] = [];
    }
    list['actions'].push(action);
  }

  curPreviewPage: any = {};
  curPreviewList: any[] = [];
  runPreview(type, id) {
    if (type == 'page') {
      this.entryService.getEntry(id, this.curScreen.form.id)
        .subscribe(res => {
          this.curPreviewPage = res.data;
          this.curPreviewPage.$id = res.id;
          this.curPreviewPage.$prev = res.prev;
        })
    } else if (type == 'list') {
      this.entryService.getListByDatasetData(this.curScreen.dataset.id, { email: this.user.email })
        .subscribe(res => {
          this.curPreviewList = res;
        })
    } else if (type == 'calendar') {
      this.loadDatasetEvent(this.curScreen.dataset.id);
    }
  }

  entryEvent: any[] = [];
  loadDatasetEvent(dsId) {
    this.entryEvent = [];
    this.datasetService.getDataset(dsId)
      .subscribe(ds => {
        this.entryService.getListByDatasetData(dsId, { email: this.user.email })
          .subscribe(list => {
            list.forEach(e => {
              this.entryEvent.push({
                title: e[this.curScreen.data.title],
                start: e[this.curScreen.data.start],
                end: e[this.curScreen.data.end],
                color: this.randomHsl()
              });
            })
          })
      })
  }

  randomHsl = () => `hsla(${Math.random() * 360}, 60%, 40%, 1)`;

  compileTpl = compileTpl;
  cleanText = cleanText;

  onKeyDown($event): void {
    if (navigator.platform.match('Mac')) {
      this.handleMacKeyEvents($event);
    }
    else {
      this.handleWindowsKeyEvents($event);
    }
  }

  handleMacKeyEvents($event) {
    let charCode = String.fromCharCode($event.which).toLowerCase();
    if ($event.metaKey && charCode === 's') {$event.preventDefault();
      this.saveScreen(this.curScreen, this.curScreenForm())
    }
  }

  handleWindowsKeyEvents($event) {
    let charCode = String.fromCharCode($event.which).toLowerCase();
    if ($event.ctrlKey && charCode === 's') {$event.preventDefault();
      this.saveScreen(this.curScreen, this.curScreenForm())
    }
  }

  process(str) {
    var div = document.createElement('div');
    div.innerHTML = str?.trim(); 
    return this.format(div, 0).innerHTML.replace(/^\s*[\r\n]/gm, '');
  }

  format(node, level) {
    var indentBefore = new Array(level++ + 1).join('\t'),
      indentAfter = new Array(level - 1).join('\t'),
      textNode;

    for (var i = 0; i < node.children.length; i++) {
      textNode = document.createTextNode('\n' + indentBefore);
      node.insertBefore(textNode, node.children[i]);

      this.format(node.children[i], level);

      if (node.lastElementChild == node.children[i]) {
        textNode = document.createTextNode('\n' + indentAfter);
        node.appendChild(textNode);
      }
    }
    return node;
  }

  chatSuggestData:any;
  addChatSuggestion(tpl,data, isNew){
    if (this.isTimeWarping) { this.toastService.show("Cannot edit suggestions while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (!this.curScreen?.data?.suggestion){
      this.curScreen.data.suggestion = [];
    } 
    this.chatSuggestData = data;
    history.pushState(null, null, window.location.href);
    this.modalService.open(tpl, { backdrop: 'static' })
      .result.then(res => {
        if (isNew){
          this.curScreen.data.suggestion.push(res);
        }        
        this.screenService.saveScreen(this.app.id, this.curScreen)
          .subscribe(res => {
            this.getScreenData(res.id);
            this.toastService.show("Screen saved successfully", { classname: 'bg-success text-light' });
          });
      }, res => { });
  }

  addCombineCompData:any;
  addCombineComp(tpl,data, isNew){
    if (this.isTimeWarping) { this.toastService.show("Cannot edit components while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (!this.curScreen?.data?.comps){
      this.curScreen.data.comps = [];
    } 
    this.addCombineCompData = data;
    if (this.addCombineCompData?.appId){
      this.loadOtherAppList(this.addCombineCompData?.type,this.addCombineCompData?.appId);
    }else{
      this.addCombineCompData.appId = this.app.id;
    }
    history.pushState(null, null, window.location.href);
    this.modalService.open(tpl, { backdrop: 'static' })
      .result.then(res => {
        if (isNew){
          this.curScreen.data.comps.push(res);
        }        
        this.screenService.saveScreen(this.app.id, this.curScreen)
          .subscribe(res => {
            this.getScreenData(res.id);
            this.toastService.show("Screen saved successfully", { classname: 'bg-success text-light' });
          });
      }, res => { });
  }

  removeCombineComp(index){
    if (this.isTimeWarping) { this.toastService.show("Cannot remove components while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (confirm("Are you sure you want to remove this component?")){
      this.curScreen.data.comps.splice(index, 1);
      this.screenService.saveScreen(this.app.id, this.curScreen)
          .subscribe(res => {
            this.getScreenData(res.id);
            this.toastService.show("Screen saved successfully", { classname: 'bg-success text-light' });
          });
    }
  }

  removeChatSuggestion(index){
    if (this.isTimeWarping) { this.toastService.show("Cannot remove suggestions while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (confirm("Are you sure you want to remove this chat suggestion?")){
      this.curScreen.data.suggestion.splice(index, 1);
      this.screenService.saveScreen(this.app.id, this.curScreen)
          .subscribe(res => {
            this.getScreenData(res.id);
            this.toastService.show("Screen saved successfully", { classname: 'bg-success text-light' });
          });
    }
  }

  formatJson(text) {
    var g = JSON.stringify(JSON.parse(text));
    return g;
  }

  facetList:any[]=[];
  loadFacet(formId){
    this.formService.getForm(formId)
    .subscribe(res => {
      this.facetList = this.removeFromArray(this.getAsList(res?.x?.facet),['add','edit','view'])
    });
  }

  getAsList = splitAsList;

  removeFromArray(array, item) {
      return (array ? array : []).filter(r => item.indexOf(r) == -1);
  }

  dropSubs(event: CdkDragDrop<any[]>, targetProperty: string) {
    if (this.isTimeWarping) { this.toastService.show("Cannot reorder items while TimeWarp is active.", { classname: 'bg-warning text-dark' }); return; }

    if (!this.curScreen.data[targetProperty]) {
      this.curScreen.data[targetProperty] = [];
    }

    let targetArray = this.curScreen.data[targetProperty];

    if (event.previousContainer.id === "palette-pane") {
      const clone = Object.assign({}, event.previousContainer.data[event.previousIndex]);
      targetArray.splice(event.currentIndex, 0, clone);
    } else {
      if (event.previousContainer === event.container) {
        moveItemInArray(targetArray, event.previousIndex, event.currentIndex);
      }
    }

    this.curScreen.data[targetProperty] = targetArray.map((val, $index) => {
        val.sortOrder = $index;
        return val;
    });

    this.saveScreen(this.curScreen, this.curScreenForm());
    this.cdr.detectChanges();
  }

  compareByIdFn(a, b): boolean {
    return (a && a.id) === (b && b.id);
  }

  // --- PALETTE VARIABLES ---
  paletteFilter: string = "";
  paletteAppId: number;
  palettes: any[] = [];
  get paletteGroups() {
    return groupAssistantPalette(this.palettes, this.paletteFilter);
  }
  get paletteItems() {
    return flattenAssistantPalette(this.paletteGroups);
  }
  
  datasetIcon: any = {
    all: 'fas:list',
    user: 'fas:list-ol',
    admin: 'fas:table',
    action: 'fas:check-square'
  };

  screenIcon: any = {
    qr: 'fas:qrcode',
    static: 'far:file',
    list: 'fas:stream',
    page: 'far:file',
    calendar: 'far:calendar-alt',
    chatbot: 'fas:robot'
  };

  loadPaletteList(appId: number) {
    this.loadOtherAppList('', appId); 
  }

  buildPalette() {
    this.palettes = [];
    const appId = this.paletteAppId || this.app?.id;

    this.formList?.forEach(f => {
      this.palettes.push({ title: f.title, type: 'add', screenId: f.id, icon: 'fas:plus-square', appId: appId });
      if (f.single) {
        this.palettes.push({ title: 'Edit ' + f.title, type: 'edit-single', screenId: f.id, icon: 'fas:edit', appId: appId });
        this.palettes.push({ title: 'View ' + f.title, type: 'view-single', screenId: f.id, icon: 'far:file', appId: appId });
      }
    });

    this.datasetList?.forEach(f => {
      this.palettes.push({ title: f.title, type: 'dataset', screenId: f.id, icon: this.datasetIcon[f.type] || 'fas:list', appId: appId });
    });

    this.dashboardList?.forEach(f => {
      this.palettes.push({ title: f.title, type: 'dashboard', screenId: f.id, icon: 'fas:tachometer-alt', appId: appId });
    });

    this.screenList?.forEach(f => {
      this.palettes.push({ title: f.title, type: 'screen', screenId: f.id, icon: this.screenIcon[f.type] || 'far:file', appId: appId });
    });

    this.lookupList?.forEach(f => {
      this.palettes.push({ title: f.name, type: 'lookup', screenId: f.id, icon: 'far:caret-square-down', appId: appId });
    });

    this.accessList?.forEach(a => {
      this.palettes.push({ title: 'Manage User: ' + a.name, type: 'user', screenId: a.id, icon: 'fas:users-cog', appId: appId });
    });
    this.palettes.push({ title: 'Manage All User', type: 'user', screenId: undefined, icon: 'fas:users-cog', appId: appId });

    this.cdr.detectChanges();
  }

  // ==========================================
  // META TRAILS LOGIC
  // ==========================================
  currentMetaTrailScope: string = "";
  currentObj: any = null;

  viewMetaTrails(content: any, scope: string, currentObj: any) {
    this.currentMetaTrailScope = scope;
    this.currentObj = currentObj;
    history.pushState(null, '', window.location.href);
    this.modalService.open(content, { backdrop: 'static', size: 'lg' }).result.then(() => {}, () => {});
  }

  onTrailReverted(modalCloseFn: any) {
    this.getScreenData(this.curScreen.id); 
  }

// ==========================================
  // TIMEWARP LOGIC
  // ==========================================
  timeWarpTrails: any[] = [];
  liveScreenSnapshot: any = null;
  timeWarpIndex: number = 0;
  isTimeWarping: boolean = false;

  private clone = <T>(obj: T): T => obj ? JSON.parse(JSON.stringify(obj)) : obj;

  toggleTimeWarp() {
    if (this.isTimeWarping) {
      this.exitTimeWarp();
    } else {
      this.startTimeWarp();
    }
  }

  startTimeWarp() {
    this.metaTrailService.getMetaTrails(`screen_${this.curScreen.id}`, { sort: 'timestamp,desc', size: 99 }).subscribe({
      next: (res) => {
        const recentTrails = (res.content || []).reverse();
        // Safely match backend MODULE types
        const trails = recentTrails?.filter((t: any) => ['screen', 'screen_action'].includes(t.module?.toLowerCase())) || [];
        if (!trails.length) {
          this.toastService.show("No MetaTrail history available for this screen.", { classname: 'bg-warning text-dark' });
          return;
        }

        this.liveScreenSnapshot = this.clone(this.curScreen);
        
        // Append current state to the timeline
        this.timeWarpTrails = [...trails, {
          timestamp: new Date().toISOString(),
          action: 'CURRENT',
          email: this.user?.email || 'You',
          module: 'screen',
          data: this.clone(this.liveScreenSnapshot)
        }];

        this.isTimeWarping = true;
        this.timeWarpIndex = this.timeWarpTrails.length - 1;
        this.applyTimeWarp(this.timeWarpIndex);
      },
      error: () => this.toastService.show("Failed to load MetaTrails for TimeWarp.", { classname: 'bg-danger text-light' })
    });
  }

  applyTimeWarp(index: number) {
    if (!this.timeWarpTrails[index]) return;

    // 1. Locate nearest full screen base snapshot
    let baseIdx = index;
    while (baseIdx >= 0 && this.timeWarpTrails[baseIdx].module?.toLowerCase() !== 'screen') baseIdx--;
    if (baseIdx < 0) return;

    // 2. Restore base screen properties safely
    this.applyScreenSnapshot(this.timeWarpTrails[baseIdx].data);

    // 3. Roll forward action deltas up to the selected slider index
    for (let i = baseIdx + 1; i <= index; i++) {
      const { action, data, moduleId } = this.timeWarpTrails[i];
      const module = this.timeWarpTrails[i].module?.toLowerCase();
      const isRemoved = 'delete'==action?.toLowerCase();

      if (module === 'screen_action' && data) {
        const sId = data.id || moduleId;
        const idx = this.curScreen.actions.findIndex((s: any) => (s.id || s.code) === (sId || data.code));
        
        if (isRemoved) {
          if (idx > -1) this.curScreen.actions.splice(idx, 1);
        } else {
          const snap = this.clone(data);
          if (idx > -1) Object.assign(this.curScreen.actions[idx], snap);
          else this.curScreen.actions.push(snap);
        }
      }
    }

    this.cdr.detectChanges();
  }

  exitTimeWarp() {
    if (this.liveScreenSnapshot) {
      this.applyScreenSnapshot(this.liveScreenSnapshot);
    }
    this.isTimeWarping = false;
    this.liveScreenSnapshot = null;
    this.cdr.detectChanges();
  }

  restoreTimeWarpVersion() {
    const selectedTrail = this.timeWarpTrails[this.timeWarpIndex];

    // Prevent reverting if the slider is on the unsaved "CURRENT" live state
    if (!selectedTrail?.id || selectedTrail.action === 'CURRENT') {
      this.toastService.show("You are already on the current version.", { classname: 'bg-info text-dark' });
      this.exitTimeWarp();
      return;
    }

    if (confirm("Are you sure you want to revert the screen to this historical version?")) {
      this.isTimeWarping = false; 
      
      this.metaTrailService.revertMetaTrail(selectedTrail.id).subscribe({
        next: () => {
          this.toastService.show("Historical version restored successfully.", { classname: 'bg-success text-light' });
          this.liveScreenSnapshot = null;
          this.getScreenData(this.curScreen.id); 
        },
        error: () => {
          this.isTimeWarping = true;
          this.toastService.show("Failed to restore version.", { classname: 'bg-danger text-light' });
        }
      });
    }
  }

  // Helper to safely map snapshots to curScreen without destroying references
  private applyScreenSnapshot(snapshot: any) {
    const copy = this.clone(snapshot);
    ['title', 'description', 'type'].forEach(k => {
      if (copy[k] !== undefined) this.curScreen[k] = copy[k];
    });

    this.curScreen.data = copy.data || {};
    this.curScreen.actions = copy.actions || [];
  }

}
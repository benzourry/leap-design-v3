import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faPaperclip, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { filter, Subscription } from 'rxjs';
import { baseApi } from '../../_shared/constant.service';
import { ASSISTANT_ATTACHMENT_ACCEPT, ASSISTANT_ATTACHMENT_TYPES, assistantAttachmentType } from '../../_shared/assistant-attachment';
import { atobUTF, compileTpl } from '../../_shared/utils';
import { atScrollEnd } from '../../_shared/scroll-end';
import { RunService } from '../_service/run.service';
import { AssistantDatasetEntry, AssistantFormUpdate, AssistantLookupEntry, UserAssistantUpdatesService, visibleFormValues, visibleViewEntry } from './user-assistant-updates.service';

/** Prefix older catalog rows carried in the template itself; stripped before navigating. */
const ROUTE_BASE_URL = '$baseUrl$';

type ResourceType = 'form' | 'dataset' | 'dashboard' | 'screen' | 'lookup' | 'start';
interface ActiveScreen { type: ResourceType; id: number; action: string | null }
interface Message { role: 'user' | 'assistant'; content: string; html?: string }
interface ReviewRow { field: string; value: string }
interface Availability {
  enabled: boolean; name: string | null; greeting: string | null;
  capabilities?: Record<string, boolean>; resources?: Record<string, number[]>;
  profileFields?: string[];
  resourceCapabilities?: Record<string, string[]>;
}
interface LookupEntries { importing: boolean; entries: unknown[] }
export interface LookupChange {
  entryId: number; name: string | null; code: string | null; extra: string | null;
  data: Record<string, unknown> | null;
}
export interface LookupRemoval { entryId: number; name: string | null; code: string | null }
interface PendingLookupChange extends LookupChange { entryName: string }
interface PendingLookupRemoval extends LookupRemoval { entryName: string }
interface DatasetEntries { importing: boolean; formId: number; entries: Record<string, unknown>[] }
export interface DatasetChange { entryId: number; data: Record<string, unknown> | null }
export interface DatasetRemoval { entryId: number }
interface PendingDatasetChange extends DatasetChange { entryLabel: string }
interface PendingDatasetRemoval extends DatasetRemoval { entryLabel: string }
interface Attachment { name: string; mimeType: string; dataBase64: string }
interface NavigationMatch {
  type: string;
  id: number;
  label: string;
  route: string;
  description: string | null;
  /** Which destination the catalog route offered, for example "Create a new entry". */
  destination?: string | null;
}
interface NavigationPlan { navigation: boolean; matches: NavigationMatch[] }
interface WorkflowSuggestion {
  title: string;
  description: string;
  kind: 'navigate' | 'chat';
  route: string | null;
  prompt: string | null;
}
interface WorkflowPlan { workflow: boolean; suggestions: WorkflowSuggestion[] }
type FormIntent = 'fill' | 'save' | 'submit' | 'chat';
type LookupIntent = 'save' | 'import' | 'edit' | 'remove';
type DatasetIntent = 'add' | 'import' | 'edit' | 'remove' | 'chat';

const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const MAX_ATTACHMENT_TOTAL_BYTES = 8 * 1024 * 1024;
/** Longest prompt the chat, form, and dataset endpoints accept; sending stops here. */
const MAX_PROMPT_LENGTH = 4000;
/** The textarea accepts more text than can be sent, so a long prompt is editable before it is shortened. */
const MAX_INPUT_LENGTH = 16000;
/** Largest screen context kept when a prompt is sent; the backend rejects more. */
const MAX_CONTEXT_CHARS = 20000;
/** Fallback capabilities per screen type for servers that do not publish a capability catalog. */
const DEFAULT_SCREEN_CAPABILITIES: Record<ResourceType, string[]> = {
  form: ['formSummarize', 'formFill', 'formSave', 'formSubmit'],
  dataset: ['datasetList', 'datasetAdd', 'datasetImport', 'datasetEdit', 'datasetRemove'],
  dashboard: ['dashboardSummarize'],
  screen: ['screenRead'],
  lookup: ['lookupSave', 'lookupImport', 'lookupEdit', 'lookupRemove'],
  start: ['startRead'],
};
const MESSAGE_CHANGED = 'The message changed while it was being processed. Please send it again.';
const PROMPT_TOO_LONG = `Questions must be no longer than ${MAX_PROMPT_LENGTH} characters.`;
const APP_CHANGED = 'The app changed while the response was being generated. Please send your message again.';
const INTENT_UNKNOWN = 'The assistant could not determine the requested action.';
const UNCERTAIN_SAVE = 'The save result is uncertain. Refresh the dataset and check it before retrying.';

@Component({
  selector: 'app-user-assistant',
  imports: [ReactiveFormsModule, FaIconComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-assistant.component.html',
  styles: [`
    /* Launcher: desktop pill / mobile edge tab. Layout comes from template utilities. */
    .assistant-launcher { right: 1.25rem; bottom: 1.25rem; z-index: 1050; gap: .55rem;
      padding: .6rem 1.1rem .6rem .6rem; background: linear-gradient(135deg, #0d6efd, #0747a6);
      border: 1px solid rgba(255, 255, 255, .22); border-radius: 999px; font-size: .875rem;
      box-shadow: 0 .5rem 1.5rem rgba(7, 71, 166, .32); cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      animation: launcher-in .24s cubic-bezier(.22, 1, .36, 1);
      transition: transform .24s cubic-bezier(.22, 1, .36, 1), box-shadow .24s cubic-bezier(.22, 1, .36, 1); }
    .assistant-launcher:hover { transform: translateY(-2px); box-shadow: 0 .75rem 1.75rem rgba(7, 71, 166, .4); }
    .assistant-launcher:active { transform: scale(.97); }
    .assistant-launcher:focus-visible { outline: 2px solid var(--bs-primary); outline-offset: 3px; }
    :host-context([data-bs-theme="dark"]) .assistant-launcher {
      background: linear-gradient(135deg, #2563eb, #1d4ed8); border-color: rgba(255, 255, 255, .16);
      box-shadow: 0 .5rem 1.625rem rgba(0, 0, 0, .55); }
    .assistant-edge-grip { display: none; }
    .assistant-icon-wrap { width: 1.5rem; height: 1.5rem; }
    .assistant-icon-wrap .assistant-icon { width: .95rem; height: .95rem; }
    .assistant-status-dot { top: -1px; right: -1px; width: 7px; height: 7px;
      background: #4ade80; border: 1.5px solid #0747a6; }
    :host-context([data-bs-theme="dark"]) .assistant-status-dot { border-color: #1d4ed8; }
    .assistant-label { white-space: nowrap; }

    @media screen and (max-width: 767.98px) {
      .assistant-launcher { top: 56%; right: -20px; bottom: auto; gap: 0; padding: .7rem .45rem;
        border-right: 0; border-radius: 16px 0 0 16px; transform: translateY(-50%);
        background: linear-gradient(160deg, rgba(13, 110, 253, .94), rgba(7, 71, 166, .96));
        -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
        box-shadow: -4px 6px 20px rgba(7, 71, 166, .28); animation-name: launcher-in-mobile; }
      .assistant-launcher:hover { transform: translateY(-50%); }
      .assistant-launcher:active { transform: translateY(-50%) scale(.97); }
      .assistant-edge-grip { display: block; flex: 0 0 auto; width: 3px; height: 22px;
        margin-right: .35rem; background: rgba(255, 255, 255, .55); }
      .assistant-icon-wrap { width: 1.65rem; height: 1.65rem; }
      .assistant-label { display: none; }
    }

    /* Panel: fixed placement/margins come from template utilities. */
    .assistant-panel { width: min(400px, calc(100vw - 2rem)); height: min(620px, calc(100dvh - 2rem));
      z-index: 1055; animation: panel-in .26s cubic-bezier(.22, 1, .36, 1); }
    .assistant-panel.is-closing { animation: panel-out .22s ease forwards; }
    @media screen and (max-width: 767.98px) {
      .assistant-panel { animation-name: panel-in-mobile; }
      .assistant-panel.is-closing { animation-name: panel-out-mobile; }
    }
    .assistant-panel .assistant-icon { color: var(--bs-primary); }
    .assistant-prompt { transition: border-color .15s ease; }
    .assistant-prompt:focus-within { outline: 2px solid var(--bs-primary); outline-offset: -1px; }
    .assistant-prompt.is-dragging-files { outline: 2px dashed var(--bs-primary); outline-offset: -2px; }
    .assistant-textarea { font-size: .875rem; resize: none; }
    .assistant-icon-button { width: 2rem; height: 2rem; color: var(--bs-secondary-color); background: transparent; }
    .assistant-icon-button:hover:not(:disabled) { color: var(--bs-body-color); background: var(--bs-secondary-bg); }
    .assistant-icon-button:disabled { opacity: .45; }
    .assistant-prompt-hint { font-size: .6875rem; }
    .assistant-file-chip { max-width: 100%; font-size: .7rem; }
    .assistant-file-chip .text-truncate { max-width: 9rem; }
    .assistant-message { white-space: pre-wrap; overflow-wrap: anywhere; }
    .assistant-review-table { overflow-wrap: anywhere; }
    .assistant-review-table td { white-space: pre-wrap; }
    .assistant-icon { width: 1.05em; height: 1.05em; flex: 0 0 auto; }

    @keyframes panel-in {
      from { opacity: 0; transform: translateY(16px) scale(.97); }
    }
    @keyframes panel-out {
      to { opacity: 0; transform: translateY(16px) scale(.97); }
    }
    @keyframes panel-in-mobile {
      from { opacity: 0; transform: translateX(24px) scale(.98); }
    }
    @keyframes panel-out-mobile {
      to { opacity: 0; transform: translateX(24px) scale(.98); }
    }
    @keyframes launcher-in {
      from { opacity: 0; transform: scale(.85) translateY(8px); }
    }
    @keyframes launcher-in-mobile {
      from { opacity: 0; transform: translateY(-50%) translateX(12px) scale(.92); }
    }
  `]
})
export class UserAssistantComponent {
  readonly appId = input.required<number>();
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly updates = inject(UserAssistantUpdatesService);
  private readonly runService = inject(RunService);

  readonly availability = signal<Availability | null>(null);
  readonly activeScreen = signal<ActiveScreen | null>(null);
  readonly opened = signal(false);
  /** True while the panel plays its exit animation after being closed. */
  readonly closing = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly contextNotice = signal('');
  readonly messages = signal<Message[]>([]);
  readonly prompt = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(MAX_INPUT_LENGTH)] });
  readonly pendingLookup = signal<LookupEntries | null>(null);
  readonly pendingLookupEdit = signal<PendingLookupChange | null>(null);
  readonly pendingLookupRemoval = signal<PendingLookupRemoval | null>(null);
  readonly pendingForm = signal<AssistantFormUpdate | null>(null);
  readonly pendingDataset = signal<DatasetEntries | null>(null);
  readonly pendingDatasetEdit = signal<PendingDatasetChange | null>(null);
  readonly pendingDatasetRemoval = signal<PendingDatasetRemoval | null>(null);
  readonly pendingNavigation = signal<NavigationMatch[]>([]);
  readonly pendingWorkflow = signal<WorkflowSuggestion[]>([]);
  readonly formReviewRows = computed(() => reviewRows(this.pendingForm()?.data));
  readonly lookupReviewRows = computed(() => entryReviewRows(this.pendingLookup()?.entries));
  readonly lookupEditReviewRows = computed(() => {
    const pending = this.pendingLookupEdit();
    if (!pending) return [];
    const rows: ReviewRow[] = [{ field: 'Entry', value: pending.entryName }];
    for (const field of ['name', 'code', 'extra'] as const) {
      const value = pending[field];
      if (value !== null && value !== undefined) rows.push({ field: field === 'extra' ? 'Extra' : capitalize(field), value });
    }
    return rows.concat(reviewRows(pending.data, 'Data'));
  });
  readonly lookupRemovalRows = computed<ReviewRow[]>(() => {
    const pending = this.pendingLookupRemoval();
    if (!pending) return [];
    const rows: ReviewRow[] = [{ field: 'Entry', value: pending.entryName }];
    if (pending.code && pending.code !== pending.entryName) rows.push({ field: 'Code', value: pending.code });
    return rows;
  });
  readonly datasetReviewRows = computed(() => entryReviewRows(this.pendingDataset()?.entries));
  readonly datasetEditReviewRows = computed<ReviewRow[]>(() => {
    const pending = this.pendingDatasetEdit();
    if (!pending) return [];
    return [{ field: 'Entry', value: pending.entryLabel }].concat(reviewRows(pending.data, 'Data'));
  });
  readonly datasetRemovalRows = computed<ReviewRow[]>(() => {
    const pending = this.pendingDatasetRemoval();
    return pending ? [{ field: 'Entry', value: pending.entryLabel }] : [];
  });
  /** Capabilities the server catalog allows on each screen type. */
  private readonly screenCapabilities = computed<Partial<Record<ResourceType, string[]>>>(() => {
    const published = this.availability()?.resourceCapabilities;
    if (!published) return DEFAULT_SCREEN_CAPABILITIES;
    const derived: Partial<Record<ResourceType, string[]>> = {};
    for (const [type, capabilities] of Object.entries(published)) {
      if (type in DEFAULT_SCREEN_CAPABILITIES) derived[type as ResourceType] = capabilities;
    }
    return derived;
  });
  /** True when at least one catalog capability is enabled for the given screen type. */
  readonly lookupActionsEnabled = computed(() =>
    (this.screenCapabilities()['lookup'] ?? []).some(capability => this.hasCapability(capability)));
  /** True when the assistant is enabled and allowed to work with the screen on display. */
  readonly screenEnabled = computed(() => {
    const availability = this.availability();
    const screen = this.activeScreen();
    if (!availability?.enabled) return false;
    if (this.hasCapability('resourceSearch') && this.hasCapability('resourceNavigate')) return true;
    if (this.hasCapability('workflowSuggest') && screen) return true;
    if (!screen) return false;
    // Mirrors the server check, so the launcher never shows where a request would be denied.
    const capabilities = availability.capabilities;
    if (!(this.screenCapabilities()[screen.type] ?? []).some(capability => capabilities?.[capability])) return false;
    return availability.resources?.[screen.type]?.includes(screen.id) ?? false;
  });
  /** True when the assistant can save or submit the form on display. */
  private canRunFormAction(action: 'save' | 'submit'): boolean {
    return this.hasCapability(action === 'save' ? 'formSave' : 'formSubmit');
  }
  readonly attachments = signal<File[]>([]);
  readonly draggingFiles = signal(false);
  readonly maxAttachments = MAX_ATTACHMENTS;
  readonly maxInputLength = MAX_INPUT_LENGTH;
  readonly attachmentAccept = ASSISTANT_ATTACHMENT_ACCEPT;
  readonly attachmentTypes = ASSISTANT_ATTACHMENT_TYPES;
  readonly paperclip = faPaperclip;
  readonly paperPlane = faPaperPlane;
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  /** Set by `onLogScroll`, so new content only follows the reader who is already at the end. */
  private logAtEnd = true;
  private navigationKey = '';
  private chatRequest: Subscription | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private contextVersion = 0;
  private navigationVersion = 0;

  /** Everything that changes the height of the transcript, so the pane can follow its end. */
  private readonly logContent = computed(() => [
    this.messages(), this.loading(), this.error(), this.contextNotice(),
    this.pendingNavigation(), this.pendingWorkflow(), this.pendingLookup(), this.pendingLookupEdit(),
    this.pendingLookupRemoval(), this.pendingForm(), this.pendingDataset(), this.pendingDatasetEdit(),
    this.pendingDatasetRemoval(),
  ]);

  constructor() {
    // Runs once the new message is in the DOM, so the pane can show the end of the reply.
    afterRenderEffect(() => {
      this.logContent();
      const log = this.log()?.nativeElement;
      if (log && this.logAtEnd) log.scrollTop = log.scrollHeight;
    });
    effect(onCleanup => {
      const appId = this.appId();
      this.availability.set(null);
      this.opened.set(false);
      this.contextVersion++;
      this.navigationVersion++;
      this.resetSession();
      const request = this.http.get<Availability>(`${baseApi}/app/${appId}/user-assistant/runtime`).subscribe({
        next: result => this.availability.set(result),
        error: error => console.error('Unable to load user assistant availability.', error),
      });
      onCleanup(() => {
        request.unsubscribe();
        this.chatRequest?.unsubscribe();
      });
    });
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.updateScreen());
    this.updateScreen();
    this.destroyRef.onDestroy(() => this.cancelClose());
  }

  open(): void {
    this.cancelClose();
    this.closing.set(false);
    this.opened.set(true);
  }

  close(): void {
    if (!this.opened()) return;
    this.cancelClose();
    this.opened.set(false);
    this.closing.set(true);
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      this.closing.set(false);
    }, 260);
  }

  private cancelClose(): void {
    if (this.closeTimer === null) return;
    clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }

  /** Clears everything that belongs to the screen the user was looking at. */
  private resetSession(): void {
    this.chatRequest?.unsubscribe();
    this.messages.set([]);
    this.clearLookupReviews();
    this.pendingForm.set(null);
    this.clearDatasetReviews();
    this.pendingNavigation.set([]);
    this.pendingWorkflow.set([]);
    this.attachments.set([]);
    this.draggingFiles.set(false);
    this.error.set('');
    this.contextNotice.set('');
    this.loading.set(false);
    this.logAtEnd = true;
  }

  /** Drops any lookup proposal waiting for confirmation. */
  private clearLookupReviews(): void {
    this.pendingLookup.set(null);
    this.pendingLookupEdit.set(null);
    this.pendingLookupRemoval.set(null);
  }

  /** Drops any dataset proposal waiting for confirmation. */
  private clearDatasetReviews(): void {
    this.pendingDataset.set(null);
    this.pendingDatasetEdit.set(null);
    this.pendingDatasetRemoval.set(null);
  }

  private updateScreen(): void {
    const snapshot = this.route.snapshot.firstChild;
    const types: { type: ResourceType; param: string }[] = [
      { type: 'form', param: 'formId' }, { type: 'dataset', param: 'datasetId' },
      { type: 'dashboard', param: 'dashboardId' }, { type: 'screen', param: 'screenId' },
      { type: 'lookup', param: 'lookupId' },
    ];
    const match = types.find(item => snapshot?.paramMap.has(item.param));
    const id = match ? Number(snapshot?.paramMap.get(match.param)) : 0;
    const isStart = this.router.url.split('?')[0].split('/').filter(Boolean).at(-1) === 'start';
    const urlSegments = this.router.url.split('?')[0].split('/').filter(Boolean);
    const runIndex = urlSegments.indexOf('run');
    const appId = runIndex >= 0 ? Number(urlSegments[runIndex + 1]) : 0;
    this.activeScreen.set(match && Number.isSafeInteger(id) && id > 0
      ? { type: match.type, id, action: snapshot?.paramMap.get('action') ?? null }
      : isStart && Number.isSafeInteger(appId) && appId > 0
        ? { type: 'start', id: appId, action: null }
        : null);
    if (this.navigationKey !== this.router.url) {
      this.navigationVersion++;
      this.navigationKey = this.router.url;
      this.resetSession();
    }
    if (!this.screenEnabled()) this.opened.set(false);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addAttachments(Array.from(input.files ?? []));
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.loading() ? 'none' : 'copy';
    this.draggingFiles.set(!this.loading());
  }

  onDragLeave(event: DragEvent): void {
    const container = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;
    this.draggingFiles.set(false);
  }

  onDrop(event: DragEvent): void {
    this.draggingFiles.set(false);
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (this.loading()) {
      this.error.set('Wait until the assistant finishes before adding attachments.');
      return;
    }
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) {
      this.error.set('No files could be read from the drop. Attach files rather than folders.');
      return;
    }
    this.addAttachments(files);
  }

  onPaste(event: ClipboardEvent): void {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const files = Array.from(clipboard.files);
    if (!files.length) {
      for (const item of Array.from(clipboard.items)) {
        const file = item.kind === 'file' ? item.getAsFile() : null;
        if (file) files.push(file);
      }
    }
    if (!files.length) return;
    if (!clipboard.types.includes('text/plain')) event.preventDefault();
    if (this.loading()) {
      this.error.set('Wait until the assistant finishes before adding attachments.');
      return;
    }
    this.addAttachments(files);
  }

  private addAttachments(selected: File[]): void {
    if (!selected.length || this.loading()) return;
    this.error.set('');
    const attachments = [...this.attachments()];
    let total = attachments.reduce((sum, file) => sum + file.size, 0);
    for (const file of selected) {
      if (!assistantAttachmentType(file)) {
        this.error.set(`${file.name} is not supported. Attach a ${ASSISTANT_ATTACHMENT_TYPES} file.`);
      } else if (!file.size || file.size > MAX_ATTACHMENT_BYTES) {
        this.error.set(`${file.name} is empty or exceeds the 4 MB per-file limit.`);
      } else if (attachments.length >= MAX_ATTACHMENTS) {
        this.error.set(`Attach no more than ${MAX_ATTACHMENTS} files.`);
        break;
      } else if (total + file.size > MAX_ATTACHMENT_TOTAL_BYTES) {
        this.error.set('Attachments cannot exceed 8 MB total.');
      } else {
        attachments.push(file);
        total += file.size;
      }
    }
    this.attachments.set(attachments);
  }

  removeAttachment(index: number): void {
    this.attachments.update(files => files.filter((_, i) => i !== index));
  }

  private withAttachments(send: (attachments: Attachment[]) => void): void {
    const files = this.attachments();
    if (!files.length) {
      send([]);
      return;
    }
    const navigationVersion = this.navigationVersion;
    const contextVersion = this.contextVersion;
    const prompt = this.prompt.value;
    this.loading.set(true);
    this.error.set('');
    Promise.all(files.map(readAttachment)).then(attachments => {
      if (navigationVersion !== this.navigationVersion || this.destroyRef.destroyed) return;
      this.loading.set(false);
      if (contextVersion !== this.contextVersion || prompt !== this.prompt.value) {
        this.error.set('The message or app changed. Please send it again.');
        return;
      }
      send(attachments);
    }, (error: unknown) => {
      if (navigationVersion !== this.navigationVersion || this.destroyRef.destroyed) return;
      this.loading.set(false);
      this.error.set(error instanceof Error ? error.message : 'Could not read the selected attachment.');
    });
  }

  canSend(): boolean {
    const screen = this.activeScreen();
    const navigationEnabled = this.hasCapability('resourceSearch') && this.hasCapability('resourceNavigate');
    const workflowEnabled = this.hasCapability('workflowSuggest') && !!screen;
    return (!!screen || navigationEnabled || workflowEnabled) && !this.loading() && !this.prompt.invalid && !!this.prompt.value.trim()
      && (!screen || screen.type !== 'lookup' || this.lookupActionsEnabled());
  }

  private hasDatasetIntent(): boolean {
    const allowed = this.screenCapabilities()['dataset'] ?? [];
    return ['datasetAdd', 'datasetImport', 'datasetEdit', 'datasetRemove']
      .some(capability => allowed.includes(capability) && this.hasCapability(capability));
  }

  /** Tracks whether the reader is at the end, so a reply only scrolls when they are. */
  onLogScroll(): void {
    const log = this.log()?.nativeElement;
    if (log) this.logAtEnd = atScrollEnd(log);
  }

  onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && this.canSend()) {
      event.preventDefault();
      this.send();
    }
  }

  send(): void {
    if (!this.canSend()) return;
    const prompt = this.prompt.value.trim();
    this.contextNotice.set('');
    this.pendingNavigation.set([]);
    this.sendPrompt(prompt, false);
  }

  /**
   * The form on an add or edit screen owns fill, save, and submit requests, so its intent is
   * resolved before navigation. Otherwise a destination pointing at the form already on display
   * absorbs a request such as "Fill the form with my info". Chat requests continue to navigation.
   */
  private sendPrompt(prompt: string, formIntentResolved: boolean): void {
    if (!formIntentResolved && this.resolveFormIntent(prompt, () => this.sendPrompt(prompt, true))) return;
    this.startNavigation(prompt, formIntentResolved);
  }

  /**
   * Asks the form on display which action the prompt means. Returns false when the screen cannot
   * act on it, so the caller sends the prompt elsewhere. `onChat` handles a chat answer.
   */
  private resolveFormIntent(prompt: string, onChat: () => void): boolean {
    const screen = this.activeScreen();
    if (screen?.type !== 'form' || !this.canUseFormIntent(screen.action)) return false;
    if (this.promptTooLong()) return true;
    const entryId = this.currentEntryId(screen.id, screen.action);
    if (entryId === undefined) return false;
    this.post<{ intent: FormIntent }>(
      `form/${screen.id}/intent`,
      { prompt, action: screen.action, entryId },
      result => {
        if (this.promptChanged(prompt)) return;
        if (result.intent === 'fill') {
          this.prepareForm();
        } else if (result.intent === 'save' || result.intent === 'submit') {
          this.runFormAction(result.intent);
        } else if (result.intent === 'chat') {
          onChat();
        } else {
          this.error.set(INTENT_UNKNOWN);
        }
      },
      INTENT_UNKNOWN,
    );
    return true;
  }

  private startNavigation(prompt: string, formIntentResolved: boolean): void {
    if (this.hasCapability('resourceSearch') && this.hasCapability('resourceNavigate')) {
      if (this.promptTooLong()) return;
      this.post<NavigationPlan>(
        'navigation/search',
        { prompt },
        result => {
          if (this.promptChanged(prompt)) return;
          if (result.navigation) {
            const matches = result.matches.filter(match => !this.isCurrentDestination(match));
            if (result.matches.length && !matches.length) {
              // Every destination was the screen already on display, so keep working on it.
              this.continueAfterNavigation(prompt, formIntentResolved);
              return;
            }
            this.messages.update(messages => [...messages, { role: 'user', content: prompt }]);
            this.prompt.reset();
            this.pendingNavigation.set(matches);
            if (!matches.length) {
              this.messages.update(messages => [...messages,
                assistantMessage('No permitted destination matched that request.')]);
            }
            return;
          }
          this.continueAfterNavigation(prompt, formIntentResolved);
        },
        'The assistant could not determine a destination.',
      );
      return;
    }
    this.continueAfterNavigation(prompt, formIntentResolved);
  }

  /** A destination that leads back to the current screen or record is not a navigation. */
  private isCurrentDestination(match: NavigationMatch): boolean {
    if (!match?.route) return false;
    const target = this.destinationKey(match.route);
    return !!target && target === this.destinationKey(this.router.url);
  }

  /** Screen path plus entry ID, so the same destination compares equal in any URL form. */
  private destinationKey(url: string): string {
    const [rawPath, query = ''] = (url ?? '').split('?');
    const path = rawPath.trim().replace(ROUTE_BASE_URL, '')
      .replace(/^\/run\/(?:\{appId\}|\d+)(?=\/|$)/, '')
      .replace(/(.)\/+$/, '$1');
    const params = new URLSearchParams(query);
    let entryId: string | null = params.get('entryId');
    const encoded = params.get('_');
    if (encoded) {
      try {
        const decoded: unknown = JSON.parse(atobUTF(encoded, 'u'));
        if (decoded && typeof decoded === 'object' && 'entryId' in decoded) {
          entryId = String(decoded.entryId);
        }
      } catch {
        // Not a runtime parameter; the path alone identifies the destination.
      }
    }
    return entryId ? `${path}#${entryId}` : path;
  }

  private continueAfterNavigation(prompt: string, formIntentResolved = false): void {
    if (this.hasCapability('workflowSuggest')) {
      this.suggestWorkflow(prompt, formIntentResolved);
      return;
    }
    this.continueSend(prompt, formIntentResolved);
  }

  private suggestWorkflow(prompt: string, formIntentResolved: boolean): void {
    const screen = this.activeScreen();
    const element = screen
      ? (document.getElementById(`${screen.type}-${screen.id}`)
        ?? (screen.type === 'start' ? document.getElementById('_viewport') : null))
      : null;
    const visibleText = element?.innerText?.slice(0, 20000) ?? '';
    this.post<WorkflowPlan>(
      'workflow/suggest',
      {
        prompt,
        resourceType: screen?.type ?? null,
        resourceId: screen?.id ?? null,
        visibleText,
      },
      result => {
        if (this.promptChanged(prompt)) return;
        if (result.workflow && result.suggestions.length) {
          this.messages.update(messages => [...messages, { role: 'user', content: prompt }]);
          this.prompt.reset();
          this.pendingNavigation.set([]);
          this.pendingWorkflow.set(result.suggestions);
          return;
        }
        this.continueSend(prompt, formIntentResolved);
      },
      'The assistant could not suggest next steps.',
    );
  }

  private continueSend(prompt: string, formIntentResolved = false): void {
    const screen = this.activeScreen();
    if (screen?.type === 'lookup') {
      if (!this.hasCapability('lookupEdit') && !this.hasCapability('lookupRemove')) {
        this.prepareLookup(this.hasCapability('lookupImport'));
        return;
      }
      if (this.promptTooLong()) return;
      this.post<{ intent: LookupIntent }>(
        `lookup/${screen.id}/intent`,
        { prompt },
        result => {
          if (this.promptChanged(prompt)) return;
          if (result.intent === 'save' || result.intent === 'import') {
            this.prepareLookup(result.intent === 'import');
          } else if (result.intent === 'edit') {
            this.prepareLookupEdit();
          } else if (result.intent === 'remove') {
            this.prepareLookupRemoval();
          } else {
            this.error.set(INTENT_UNKNOWN);
          }
        },
        INTENT_UNKNOWN,
      );
      return;
    }
    if (screen?.type === 'dataset' && this.hasDatasetIntent()) {
      if (this.promptTooLong()) return;
      this.post<{ intent: DatasetIntent }>(
        `dataset/${screen.id}/intent`,
        { prompt, importing: !this.hasCapability('datasetAdd') },
        result => {
          if (this.promptChanged(prompt)) return;
          if (result.intent === 'chat') {
            this.sendChat();
          } else if (result.intent === 'add' || result.intent === 'import') {
            this.prepareDataset(result.intent === 'import');
          } else if (result.intent === 'edit') {
            this.prepareDatasetEdit();
          } else if (result.intent === 'remove') {
            this.prepareDatasetRemoval();
          } else {
            this.error.set(INTENT_UNKNOWN);
          }
        },
        INTENT_UNKNOWN,
      );
      return;
    }
    if (!formIntentResolved && this.resolveFormIntent(prompt, () => this.sendChat())) return;
    this.sendChat();
  }

  navigateTo(match: NavigationMatch): void {
    if (!match?.route || this.loading()) return;
    this.pendingNavigation.set([]);
    void this.router.navigateByUrl(this.resolveRoute(match.route));
  }

  /**
   * A catalog destination is only the path inside the app (`/form/10/add`), because the backend
   * cannot tell the designer preview from the published runtime. `$preurl` is `/run/{appId}` in
   * the preview and empty once published, so the same route works in both. Templates saved by an
   * earlier version may still carry that prefix, so it is stripped before being applied again.
   */
  private resolveRoute(route: string): string {
    let path = (route ?? '').trim();
    if (path.startsWith('http')) return path;
    while (path.startsWith(ROUTE_BASE_URL)) {
      path = path.slice(ROUTE_BASE_URL.length).trim();
    }
    path = path.replace(/^\/run\/(?:\{appId\}|\d+)(?=\/|$)/, '');
    const preurl = this.runService.$preurl() ?? '';
    if (!path) return preurl || '/';
    if (preurl && (path === preurl || path.startsWith(`${preurl}/`))) return path;
    return `${preurl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  useWorkflowSuggestion(suggestion: WorkflowSuggestion): void {
    if (this.loading()) return;
    this.pendingWorkflow.set([]);
    if (suggestion.kind === 'navigate' && suggestion.route) {
      void this.router.navigateByUrl(this.resolveRoute(suggestion.route));
      return;
    }
    if (suggestion.kind === 'chat' && suggestion.prompt) {
      this.prompt.setValue(suggestion.prompt);
      this.continueSend(suggestion.prompt);
    }
  }

  /** The intent call is only worth making when a form capability can act on its result. */
  private canUseFormIntent(action: string | null): boolean {
    if (action !== 'add' && action !== 'edit') return false;
    return this.hasCapability('formFill') || this.canRunFormAction('save') || this.canRunFormAction('submit');
  }

  private sendChat(): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (!screen || screen.type === 'lookup' || !prompt || this.prompt.invalid || this.loading()) return;
    if (this.promptTooLong()) return;
    const formAction = screen.type === 'form' ? screen.action ?? 'view' : null;
    const entryId = formAction ? this.currentEntryId(screen.id, formAction) : null;
    if (entryId === undefined) return;

    const navigationKey = this.navigationKey;
    const contextVersion = this.contextVersion;
    const history = this.messages().slice(-10).map(message => ({
      role: message.role, content: message.content.slice(0, 4000),
    }));
    const viewport = document.getElementById('_viewport');
    const prefixes = screen.type === 'form' ? ['form', 'view'] : [screen.type];
    const screenElement = prefixes.map(prefix => viewport?.querySelector<HTMLElement>(`#${prefix}-${screen.id}`))
      .find(element => !!element)
      ?? (screen.type === 'start' ? viewport : undefined);
    if (!screenElement) {
      this.error.set('Screen context cannot be included while the screen is loading.');
      return;
    }
    let visibleText = '';
    this.contextNotice.set('');
    if (screen.type === 'form' && formAction === 'view' && screenElement.id === `view-${screen.id}`) {
      const currentEntry = screenElement.querySelector<HTMLElement>('.form-current > form-view');
      if (!currentEntry) {
        this.contextNotice.set('The current entry has no visible form content to include.');
      } else {
        const entry = visibleViewEntry(currentEntry);
        const content = entry.text ? `Visible current entry:\n${entry.text}` : '';
        visibleText = truncateContext(content, '\n[Screen content truncated.]');
        if (entry.hasEmbeddedResources) {
          this.contextNotice.set('Embedded resources were not included in the entry context.');
        } else if (!entry.text) {
          this.contextNotice.set('The current entry has no visible form content to include.');
        }
      }
    } else if (screenElement.querySelector('app-form, app-view, form-view, app-list, app-screen, app-dashboard, app-lookup')) {
      this.contextNotice.set('Screen context was not included because this screen contains embedded resources.');
    } else if (screen.type === 'dashboard') {
      const charts = this.updates.dashboardCharts(screen.id, screenElement);
      if (!charts.length) {
        this.contextNotice.set('Dashboard context was not included because no compatible chart data is available.');
      } else {
        const chartText = `Dashboard chart data (up to 100 rows per chart):\n${JSON.stringify(charts)}`;
        visibleText = truncateContext(chartText, '\n[Data truncated; this is not the complete dashboard.]');
      }
    } else {
      const values = screen.type === 'form' ? visibleFormValues(screenElement) : '';
      const content = values ? `Visible form values:\n${values}\n\nScreen text:\n${screenElement.innerText}` : screenElement.innerText;
      visibleText = truncateContext(content, '\n[Screen content truncated.]');
    }
    this.withAttachments(attachments => {
      this.messages.update(messages => [...messages, { role: 'user', content: [
        prompt, attachments.length ? `Attachments: ${attachments.map(file => file.name).join(', ')}` : '',
      ].filter(Boolean).join('\n\n') }]);
      this.prompt.reset();
      this.loading.set(true);
      this.error.set('');
      this.chatRequest = this.http.post<{ answer: string }>(`${baseApi}/app/${this.appId()}/user-assistant/runtime/chat`, {
        resourceType: screen.type, resourceId: screen.id, prompt, visibleText, history,
        includeProfile: true, attachments, formAction, entryId,
      }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => {
          if (navigationKey !== this.navigationKey) return;
          if (contextVersion !== this.contextVersion) {
            this.error.set(APP_CHANGED);
            if (!this.prompt.value) this.prompt.setValue(prompt);
            this.loading.set(false);
            return;
          }
          this.messages.update(messages => [...messages, assistantMessage(result.answer)]);
          this.attachments.set([]);
          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          if (navigationKey !== this.navigationKey) return;
          this.error.set(this.errorMessage(error, 'The assistant could not answer. Please try again.'));
          if (!this.prompt.value) this.prompt.setValue(prompt);
          this.loading.set(false);
        }
      });
    });
  }

  prepareForm(): void {
    const screen = this.activeScreen();
    const action = screen?.action;
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'form' || !this.hasCapability('formFill')
        || !prompt || this.prompt.invalid || this.loading()) return;
    if (prompt.length > MAX_PROMPT_LENGTH || (action !== 'add' && action !== 'edit')) {
      this.error.set(`Open an add or edit form and enter at most ${MAX_PROMPT_LENGTH} characters.`);
      return;
    }
    const entryId = this.currentEntryId(screen.id, action);
    if (entryId === undefined) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.pendingForm.set(null);
      this.post<{ data: Record<string, unknown> }>(
        `form/${screen.id}/extract`, { action, entryId, prompt, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          this.pendingForm.set({ formId: screen.id, action, entryId, data: result.data });
          this.reviewReady();
        },
        'Form data could not be extracted.',
      );
    });
  }

  applyForm(): void {
    const pending = this.pendingForm();
    if (!pending || this.loading()) return;
    this.post<{ data: Record<string, unknown> }>(
      `form/${pending.formId}/verify`,
      { action: pending.action, entryId: pending.entryId, data: pending.data },
      result => {
        if (this.updates.applyForm({ ...pending, data: result.data })) {
          this.pendingForm.set(null);
          this.messages.update(messages => [...messages,
            assistantMessage('Values applied. Review the form, then save or submit it.')]);
        } else {
          this.error.set('The form is unavailable or the proposed child rows exceed its limit. No values were applied.');
        }
      },
      'Form values could not be applied.',
    );
  }

  private runFormAction(action: 'save' | 'submit'): void {
    const screen = this.activeScreen();
    const published = this.updates.formActions();
    if (screen?.type !== 'form' || !published || published.formId !== screen.id
        || published.action !== screen.action) {
      this.error.set('The form is not ready for that action.');
      return;
    }
    this.error.set('');
    const blocked = published[action]();
    if (blocked) {
      this.error.set(blocked);
      return;
    }
    this.reviewReady();
    this.messages.update(messages => [...messages, assistantMessage(
      action === 'save' ? 'Saving the form with its own Save action.'
        : 'Submitting the form with its own Submit action.')]);
  }

  prepareLookup(importing: boolean): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'lookup' || !this.hasCapability(importing ? 'lookupImport' : 'lookupSave')
        || !prompt || this.prompt.invalid || this.loading()) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearLookupReviews();
      this.post<LookupEntries>(
        `lookup/${screen.id}/extract`, { prompt, importing, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          this.pendingLookup.set(result);
          this.reviewReady();
        },
        'Lookup data could not be extracted.',
      );
    });
  }

  saveLookup(): void {
    const screen = this.activeScreen();
    const pending = this.pendingLookup();
    if (screen?.type !== 'lookup' || !pending || this.loading()) return;
    this.post<{ saved: number }>(`lookup/${screen.id}/save`, pending, result => {
      this.pendingLookup.set(null);
      this.messages.update(messages => [...messages,
        assistantMessage(`${result.saved} lookup ${result.saved === 1 ? 'entry' : 'entries'} saved.`)]);
      this.updates.lookupChanged.next(screen.id);
    }, 'Lookup entries could not be saved.');
  }

  prepareLookupEdit(): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'lookup' || !this.hasCapability('lookupEdit')
        || !prompt || this.prompt.invalid || this.loading()) return;
    const candidates = this.lookupCandidates();
    if (candidates === undefined) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearLookupReviews();
      this.post<LookupChange>(
        `lookup/${screen.id}/edit/extract`, { prompt, candidates, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          const entry = candidates.find(candidate => candidate.id === result.entryId);
          this.pendingLookupEdit.set({ ...result, entryName: lookupEntryName(entry, result.entryId) });
          this.reviewReady();
        },
        'The lookup change could not be prepared.',
      );
    });
  }

  applyLookupEdit(): void {
    const screen = this.activeScreen();
    const pending = this.pendingLookupEdit();
    if (screen?.type !== 'lookup' || !pending || this.loading()) return;
    this.post<{ saved: number }>(
      `lookup/${screen.id}/edit/apply`,
      { entryId: pending.entryId, name: pending.name, code: pending.code, extra: pending.extra, data: pending.data },
      () => {
        this.pendingLookupEdit.set(null);
        this.messages.update(messages => [...messages,
          assistantMessage(`Lookup entry "${pending.entryName}" updated.`)]);
        this.updates.lookupChanged.next(screen.id);
      },
      'The lookup entry could not be updated.',
    );
  }

  prepareLookupRemoval(): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'lookup' || !this.hasCapability('lookupRemove')
        || !prompt || this.prompt.invalid || this.loading()) return;
    const candidates = this.lookupCandidates();
    if (candidates === undefined) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearLookupReviews();
      this.post<LookupRemoval>(
        `lookup/${screen.id}/remove/extract`, { prompt, candidates, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          const entry = candidates.find(candidate => candidate.id === result.entryId);
          this.pendingLookupRemoval.set({ ...result, entryName: lookupEntryName(entry, result.entryId) });
          this.reviewReady();
        },
        'The lookup entry to remove could not be identified.',
      );
    });
  }

  applyLookupRemoval(): void {
    const screen = this.activeScreen();
    const pending = this.pendingLookupRemoval();
    if (screen?.type !== 'lookup' || !pending || this.loading()) return;
    this.post<{ saved: number }>(
      `lookup/${screen.id}/remove/apply`, { entryId: pending.entryId },
      () => {
        this.pendingLookupRemoval.set(null);
        this.messages.update(messages => [...messages,
          assistantMessage(`Lookup entry "${pending.entryName}" removed.`)]);
        this.updates.lookupChanged.next(screen.id);
      },
      'The lookup entry could not be removed.',
    );
  }

  /** Entries the user can see; undefined when none are loaded yet. */
  private lookupCandidates(): AssistantLookupEntry[] | undefined {
    const screen = this.activeScreen();
    const entries = screen ? this.updates.lookupContext(screen.id)?.entries ?? [] : [];
    if (entries.length) return entries.slice(0, 60);
    this.error.set('The lookup entries are still loading. Try again once they appear.');
    return undefined;
  }

  private prepareDataset(importing: boolean): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'dataset' || !prompt || this.loading()) return;
    if (!this.hasCapability(importing ? 'datasetImport' : 'datasetAdd')) {
      this.error.set(importing ? 'Dataset import is not enabled for this assistant.'
        : 'Adding dataset entries is not enabled for this assistant.');
      return;
    }
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearDatasetReviews();
      this.post<DatasetEntries>(
        `dataset/${screen.id}/extract`, { prompt, importing, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          this.pendingDataset.set(result);
          this.reviewReady();
        },
        'Dataset data could not be extracted.',
      );
    });
  }

  saveDataset(): void {
    const screen = this.activeScreen();
    const pending = this.pendingDataset();
    if (screen?.type !== 'dataset' || !pending || this.loading()) return;
    this.post<{ saved: number }>(`dataset/${screen.id}/save`, pending, result => {
      this.pendingDataset.set(null);
      this.messages.update(messages => [...messages,
        assistantMessage(`${result.saved} draft ${result.saved === 1 ? 'entry' : 'entries'} saved.`)]);
      this.updates.datasetChanged.next(screen.id);
    }, 'Dataset entries could not be saved.', error => {
      if (error.status === 409 || error.status === 0 || error.status >= 500) {
        this.pendingDataset.set(null);
        this.updates.datasetChanged.next(screen.id);
        this.error.set(error.status === 409 ? this.errorMessage(error, UNCERTAIN_SAVE) : UNCERTAIN_SAVE);
      } else {
        this.error.set(this.errorMessage(error, 'Dataset entries could not be saved.'));
      }
    });
  }

  prepareDatasetEdit(): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'dataset' || !this.hasCapability('datasetEdit')
        || !prompt || this.prompt.invalid || this.loading()) return;
    const candidates = this.datasetCandidates();
    if (candidates === undefined) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearDatasetReviews();
      this.post<DatasetChange>(
        `dataset/${screen.id}/edit/extract`, { prompt, candidates, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          const entry = candidates.find(candidate => candidate.id === result.entryId);
          this.pendingDatasetEdit.set({ ...result, entryLabel: entry?.label ?? `#${result.entryId}` });
          this.reviewReady();
        },
        'The dataset change could not be prepared.',
      );
    });
  }

  applyDatasetEdit(): void {
    const screen = this.activeScreen();
    const pending = this.pendingDatasetEdit();
    if (screen?.type !== 'dataset' || !pending || this.loading()) return;
    this.post<{ saved: number }>(
      `dataset/${screen.id}/edit/apply`, { entryId: pending.entryId, data: pending.data },
      () => {
        this.pendingDatasetEdit.set(null);
        this.messages.update(messages => [...messages,
          assistantMessage(`Dataset entry "${pending.entryLabel}" updated.`)]);
        this.updates.datasetChanged.next(screen.id);
      },
      'The dataset entry could not be updated.',
    );
  }

  prepareDatasetRemoval(): void {
    const screen = this.activeScreen();
    const prompt = this.prompt.value.trim();
    if (screen?.type !== 'dataset' || !this.hasCapability('datasetRemove')
        || !prompt || this.prompt.invalid || this.loading()) return;
    const candidates = this.datasetCandidates();
    if (candidates === undefined) return;
    this.contextNotice.set('');
    const contextVersion = this.contextVersion;
    this.withAttachments(attachments => {
      this.clearDatasetReviews();
      this.post<DatasetRemoval>(
        `dataset/${screen.id}/remove/extract`, { prompt, candidates, includeProfile: true, attachments },
        result => {
          if (!this.sameContext(contextVersion)) return;
          const entry = candidates.find(candidate => candidate.id === result.entryId);
          this.pendingDatasetRemoval.set({ ...result, entryLabel: entry?.label ?? `#${result.entryId}` });
          this.reviewReady();
        },
        'The dataset entry to remove could not be identified.',
      );
    });
  }

  applyDatasetRemoval(): void {
    const screen = this.activeScreen();
    const pending = this.pendingDatasetRemoval();
    if (screen?.type !== 'dataset' || !pending || this.loading()) return;
    this.post<{ saved: number }>(
      `dataset/${screen.id}/remove/apply`, { entryId: pending.entryId },
      () => {
        this.pendingDatasetRemoval.set(null);
        this.messages.update(messages => [...messages,
          assistantMessage(`Dataset entry "${pending.entryLabel}" removed.`)]);
        this.updates.datasetChanged.next(screen.id);
      },
      'The dataset entry could not be removed.',
    );
  }

  /** Rows on the dataset screen the user can see; undefined when none are loaded yet. */
  private datasetCandidates(): AssistantDatasetEntry[] | undefined {
    const screen = this.activeScreen();
    const entries = screen ? this.updates.datasetContext(screen.id)?.entries ?? [] : [];
    if (entries.length) return entries.slice(0, 60);
    this.error.set('The dataset entries are still loading. Try again once they appear.');
    return undefined;
  }

  private post<T>(
    path: string, body: unknown, onNext: (result: T) => void, failure: string,
    onError?: (error: HttpErrorResponse) => void,
  ): void {
    this.error.set('');
    this.loading.set(true);
    this.chatRequest = this.http
      .post<T>(`${baseApi}/app/${this.appId()}/user-assistant/runtime/${path}`, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          this.loading.set(false);
          onNext(result);
        },
        error: (error: HttpErrorResponse) => {
          this.loading.set(false);
          if (onError) onError(error);
          else this.error.set(this.errorMessage(error, failure));
        },
      });
  }

  private hasCapability(capability: string): boolean {
    return !!this.availability()?.capabilities?.[capability];
  }

  private promptTooLong(): boolean {
    if (this.prompt.value.trim().length <= MAX_PROMPT_LENGTH) return false;
    this.error.set(PROMPT_TOO_LONG);
    return true;
  }

  /** True when the prompt was edited while the request was in flight. */
  private promptChanged(prompt: string): boolean {
    if (this.prompt.value.trim() === prompt) return false;
    this.error.set(MESSAGE_CHANGED);
    return true;
  }

  private sameContext(contextVersion: number): boolean {
    if (contextVersion === this.contextVersion) return true;
    this.error.set(APP_CHANGED);
    return false;
  }

  private reviewReady(): void {
    this.attachments.set([]);
    this.prompt.reset();
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    return typeof error.error === 'string' && error.error ? error.error : fallback;
  }

  private currentEntryId(formId: number, action: string): number | null | undefined {
    try {
      const context = this.updates.formContext(formId, action);
      if (context && !context.authorized) {
        this.error.set('The current form is still loading or you do not have access to it.');
        return undefined;
      }
      if (action === 'add') return null;
      let rawId: unknown = context?.entryId;
      if (!context) {
        const paramsMap = this.route.snapshot.firstChild?.queryParamMap;
        const encoded = paramsMap?.get('_');
        const params: unknown = encoded ? JSON.parse(atobUTF(encoded, 'u')) : null;
        rawId = params && typeof params === 'object' && 'entryId' in params
          ? params.entryId : paramsMap?.get('entryId');
      }
      if (rawId == null && action !== 'edit') return null;
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid entry ID');
      return id;
    } catch {
      this.error.set('The current entry cannot be identified.');
      return undefined;
    }
  }
}

function assistantMessage(content: string): Message {
  const markdown = content.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return {
    role: 'assistant',
    content,
    html: compileTpl('<x-markdown>{{markdown}}</x-markdown>', { markdown }, 'user-assistant'),
  };
}

/** Caps screen context sent with a prompt; the note tells the model the text is incomplete. */
function truncateContext(text: string, note: string): string {
  return text.length > MAX_CONTEXT_CHARS ? text.slice(0, MAX_CONTEXT_CHARS - note.length) + note : text;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function lookupEntryName(entry: AssistantLookupEntry | undefined, entryId: number): string {
  return entry?.name || entry?.code || `#${entryId}`;
}

/** One labelled block of review rows per proposed entry. */
function entryReviewRows(entries: unknown[] | undefined): ReviewRow[] {
  return (entries ?? []).flatMap((entry, index) => reviewRows(entry, `Entry ${index + 1}`));
}

function reviewRows(value: unknown, field = ''): ReviewRow[] {
  if (Array.isArray(value)) {
    if (!value.length) return [{ field, value: '(empty list)' }];
    return value.flatMap((item, index) => reviewRows(item, `${field} [${index + 1}]`));
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return field ? [{ field, value: '(empty object)' }] : [];
    return entries.flatMap(([key, item]) => reviewRows(item, field ? `${field} › ${key}` : key));
  }
  return field ? [{ field, value: value == null ? '—' : value === '' ? '(empty)' : String(value) }] : [];
}

function readAttachment(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const separator = dataUrl.indexOf(',');
      if (separator < 0) {
        reject(new Error(`Could not read ${file.name}.`));
        return;
      }
      resolve({ name: file.name, mimeType: assistantAttachmentType(file), dataBase64: dataUrl.slice(separator + 1) });
    };
    reader.readAsDataURL(file);
  });
}

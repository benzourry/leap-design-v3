import { Component, OnInit, input, model, ChangeDetectorRef, inject, signal, DestroyRef, viewChild, ElementRef, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppService } from '../../../service/app.service';
import { NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, NgbNavContent, NgbNavOutlet, NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { baseApi, domainBase, OAUTH } from '../../constant.service';
import { ScreenService } from '../../../service/screen.service';
import { of } from 'rxjs';
import { toHyphen, toSpaceCase } from '../../utils';
import { NgCmComponent } from '../../component/ng-cm/ng-cm.component';
import { UniqueAppPathDirective } from '../../app-path-validator';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { NgOptimizedImage } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../../service/platform.service';
import { ChangeDetectionStrategy } from '@angular/core';
import { EditCustomProviderComponent } from '../edit-custom-provider/edit-custom-provider.component';
import { FormService } from '../../../service/form.service';
import { newPrivacyId, newPrivacySettings, PrivacySettings } from '../../privacy';
import { normalizeSigninProviders, parseSigninIcon, setSigninLabel, SigninProvider, SIGNIN_PROVIDERS, signinLabel } from '../../signin';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import type { IconProp } from '@fortawesome/fontawesome-svg-core';
import { PreviewSignin, WelcomeTextPreviewComponent } from './welcome-text-preview/welcome-text-preview.component';
import { MenuStylePreviewComponent } from './menu-style-preview/menu-style-preview.component';

export interface SigninTile extends SigninProvider {
  custom?: boolean;
  source?: any;
  /** Label shown on the sign-in button, including any per-app override. */
  label: string;
}

@Component({
  selector: 'app-app-edit',
  templateUrl: './app-edit.component.html',
  styleUrls: ['./app-edit.component.scss'],
  imports: [FormsModule, NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, 
    NgbNavContent, NgOptimizedImage, FaIconComponent, UniqueAppPathDirective, NgCmComponent, NgbNavOutlet,
    EditCustomProviderComponent, DragDropModule, WelcomeTextPreviewComponent, MenuStylePreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppEditComponent implements OnInit {

  private appService = inject(AppService);
  private screenService = inject(ScreenService);
  private platformService = inject(PlatformService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef); // Inject for subscription cleanup
  private modalService = inject(NgbModal); // <-- Inject NgbModal
  private formService = inject(FormService);

  data = model<any>();
  _data: any = {};
  welcomeMode = signal<'editor' | 'preview'>('editor');
  menuMode = signal<'editor' | 'preview'>('editor');
  liveReviewRequested = false;
  liveReviewCancelled = false;
  liveSwitch = false;
  private initiallyLive = false;
  offline = input<boolean>(false);
  initialAppPath: string = "";
  user = input<any>();
  baseApi: string = baseApi;
  close = input<any>();
  dismiss = input<any>();
  otherAppList = signal<any[]>([]);
  checkLogin = (login: string) => OAUTH.SIGNIN_OPT.includes(login);

  customProviders = signal<any[]>([]);
  privacyForms = signal<{ id: number; title: string }[]>([]);
  privacyFormsError = signal(false);
  private privacyFormsLoaded = false;
  private initialPrivacy: string;
  editProviderData: any = {}; // <-- Hold data for the new provider

  readonly signinProviders = SIGNIN_PROVIDERS;
  providerSearch = '';
  private providerPickerRef?: NgbModalRef;
  /** Key of the provider whose name is being renamed inline. */
  editingSignin: string | null = null;
  renameValue = '';
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  constructor() {
    // Focus and select the label as soon as the inline editor renders.
    effect(() => this.renameInput()?.nativeElement.select());
  }

  themes: any[] = [
    { name: "BarBlue", color: "#0747a6" },
    { name: "Dark", color: "#212529" },
    { name: "Blue", color: "#0069d9" },
    { name: "Blue", color: "#2196F3" },
    { name: "Teal", color: "#009688" },
    { name: "Purple", color: "#673AB7" },
    { name: "Orange", color: "#F44336" },
    { name: "LightOrange", color: "#FF5722" },
    { name: "Indigo", color: "#3F51B5" },
    { name: "Green", color: "#4CAF50" },
    { name: "Brown", color: "#795548" },
    { name: "BlueGrey", color: "#37474F" },
    { name: "Cyan", color: "#00838F" },
    { name: "Pink", color: "#D81B60" },
    { name: "Lime", color: "#827717" },
    { name: "900Red", color: "#B71C1C" },
    { name: "900Green", color: "#1B5E20" },
    { name: "900Pink", color: "#880E4F" },
    { name: "900Cyan", color: "#006064" }
  ]

  file: any;

  // Modernized array checking with .includes()
  isPathTaken = (path: string) => 
    ['io', 'create', 'design', 'core'].includes(path) ? of(true) : this.appService.isPathTaken(path);

  appGroups = signal<any[]>([]);

  liveReviewTpl = viewChild('liveReviewTpl');
  editProviderTpl = viewChild('editProviderTpl');

  onLiveToggle(live: boolean) {
    this.liveSwitch = live;

    if (!live) {
      this._data.live = false;
      this.liveReviewRequested = false;
      this.liveReviewCancelled = true;
      return;
    }

    // Already live or already awaiting review: nothing new to confirm
    if (this.initiallyLive || this._data.reviewStatus === 'pending') {
      this.applyLiveReviewRequest();
      return;
    }

    this.modalService.open(this.liveReviewTpl()!, { size: 'sm', centered: true, ariaLabelledBy: 'live-review-title' })
      .result.then(
        () => this.applyLiveReviewRequest(),
        () => {
          this.liveSwitch = false;
          this.cdr.markForCheck();
        }
      );
  }

  private applyLiveReviewRequest() {
    this.liveSwitch = true;
    this._data.live = true;
    this.liveReviewRequested = !this.initiallyLive;
    this.liveReviewCancelled = false;
    this.cdr.markForCheck();
  }

  get isReviewPending() {
    return !this.liveReviewCancelled &&
      (this._data.reviewStatus === 'pending' || this.liveReviewRequested);
  }

  ngOnInit() {
    // DEEP COPY to prevent bleeding mutations to the parent model before "Save" is clicked
    this._data = this.data() ? JSON.parse(JSON.stringify(this.data())) : {};
    
    this.initialAppPath = this._data.appPath;
    this.initiallyLive = this._data.live;
    this.liveReviewRequested = false;
    this.liveReviewCancelled = false;
    this.liveSwitch = this.isReviewPending || !!this._data.live;
    
    if (!this._data.x) {
      this._data.x = {};
    }
    this.initialPrivacy = JSON.stringify(this._data.x.leapPrivacyV1 ?? null);
    normalizeSigninProviders(this._data);

    this.loadPages();
    this.loadScreen();
    this.loadCustomProviders();
    
    this.appService.getAppMyList({
      email: this.user().email,
      size: 999,
      sort: 'id,desc'
    })
    .pipe(takeUntilDestroyed(this.destroyRef))
    .subscribe(res => {
      this.otherAppList.set(res.content);
    });

    this.platformService.listAppGroup({ size: 9999, email: this.user().email })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.appGroups.set(res.content);
      });
  }

  pages = signal<any[]>([]);
  
  loadPages() {
    if (!this._data.id) return;
    this.appService.getPages(this._data.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.pages.set(res);
      });
  }
  
  screens = signal<any>([]);
  
  loadScreen() {
    if (!this._data.id) return;
    this.screenService.getScreenList(this._data.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.screens.set(res);
      });
  }

  loadCustomProviders() {
    if (!this._data.id) return;
    this.appService.getCustomProviders(this._data.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.customProviders.set(res);
        this.cdr.markForCheck();
      });
  }

  get enabledSignin(): string[] {
    return Array.isArray(this._data.enabledSignin) ? this._data.enabledSignin : [];
  }

  get signinTiles(): SigninTile[] {
    return this.enabledSignin
      .map(key => this.resolveSigninProvider(key))
      .filter((tile): tile is SigninTile => !!tile);
  }

  /** Providers rendered as buttons in the login preview; the email form is rendered separately. */
  get welcomePreviewProviders(): PreviewSignin[] {
    return this.signinTiles.filter(tile => tile.key !== 'local');
  }

  get emailSigninEnabled(): boolean {
    return this.enabledSignin.includes('local');
  }

  private resolveSigninProvider(key: string): SigninTile | null {
    const builtin = SIGNIN_PROVIDERS.find(provider => provider.key === key);
    if (builtin) {
      return this.isProviderAllowed(builtin) ? this.signinTile({ ...builtin }) : null;
    }

    const custom = this.customProviders().find(provider => provider.registrationId === key);
    if (custom) {
      return this.signinTile({
        key,
        name: custom.clientName || key,
        icon: parseSigninIcon(custom.icon),
        custom: true,
        source: custom
      });
    }

    return this.signinTile({ key, name: key, icon: ['fas', 'id-card'] as IconProp });
  }

  private signinTile(tile: Omit<SigninTile, 'label'>): SigninTile {
    return { ...tile, label: signinLabel(this._data, tile.key, tile.name) };
  }

  private isProviderAllowed(provider: SigninProvider): boolean {
    return !provider.restricted || this.checkLogin(provider.key);
  }

  isProviderAdded(key: string): boolean {
    return this.enabledSignin.includes(key);
  }

  filteredBuiltinProviders(): SigninProvider[] {
    const query = this.providerSearch.trim().toLowerCase();
    return SIGNIN_PROVIDERS.filter(provider =>
      this.isProviderAllowed(provider) && (!query || provider.name.toLowerCase().includes(query))
    );
  }

  filteredCustomProviders(): any[] {
    const query = this.providerSearch.trim().toLowerCase();
    return this.customProviders().filter(provider =>
      provider.registrationId &&
      (!query || (provider.clientName || '').toLowerCase().includes(query))
    );
  }

  showCustomProviderOption(): boolean {
    if (!this._data.id) return false;
    const query = this.providerSearch.trim().toLowerCase();
    return !query || 'custom oauth2'.includes(query);
  }

  addSigninProvider(key: string) {
    if (!key || this.isProviderAdded(key)) return;
    this._data.enabledSignin = [...this.enabledSignin, key];
    this.cdr.markForCheck();
  }

  addBuiltinProvider(key: string) {
    this.addSigninProvider(key);
    this.providerPickerRef?.close();
  }

  addExistingCustomProvider(provider: any) {
    this.addSigninProvider(provider?.registrationId);
    this.providerPickerRef?.close();
  }

  removeSigninProvider(key: string, event?: Event) {
    event?.stopPropagation();
    // The tile's ✕ doubles as the inline editor's cancel, so the instinctive click
    // closes the rename instead of silently deleting the provider.
    if (this.editingSignin === key) {
      this.cancelRename();
      return;
    }
    this._data.enabledSignin = this.enabledSignin.filter(id => id !== key);
    this.cdr.markForCheck();
  }

  moveSigninProvider(key: string, direction: number, event?: Event) {
    event?.stopPropagation();
    const list = [...this.enabledSignin];
    const index = list.indexOf(key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this._data.enabledSignin = list;
    this.cdr.markForCheck();
  }

  editCustomProvider(provider: any, event?: Event) {
    event?.stopPropagation();
    this.openCustomProvider(provider);
  }

  startRename(tile: SigninTile, event?: Event) {
    event?.stopPropagation();
    this.commitActiveRename();
    this.editingSignin = tile.key;
    this.renameValue = tile.label;
    this.cdr.markForCheck();
  }

  /**
   * Pressing the tile's ✕ keeps the caret in the input, so the blur-commit cannot
   * fire and the click is still seen as "cancel" rather than "remove".
   */
  holdRenameFocus(key: string, event: Event) {
    if (this.editingSignin === key) event.preventDefault();
  }

  commitRename(tile: SigninTile) {
    if (this.editingSignin !== tile.key) return;
    setSigninLabel(this._data, tile.key, this.renameValue, tile.name);
    this.editingSignin = null;
    this.cdr.markForCheck();
  }

  private commitActiveRename() {
    const active = this.signinTiles.find(tile => tile.key === this.editingSignin);
    if (active) this.commitRename(active);
  }

  cancelRename(event?: Event) {
    // Cancelling must not also close the dialog (ng-bootstrap listens for Escape on the modal window).
    event?.stopPropagation();
    this.editingSignin = null;
    this.cdr.markForCheck();
  }

  renameHint(tile: SigninTile): string {
    return tile.label === tile.name
      ? 'Click to rename'
      : `Renamed from ${tile.name} — click to rename`;
  }

  openProviderPicker(content: any) {
    this.providerSearch = '';
    this.providerPickerRef = this.modalService.open(content, {
      size: 'md',
      centered: true,
      ariaLabelledBy: 'provider-picker-title'
    });
    this.providerPickerRef.result.then(
      result => {
        if (result === 'custom') this.openCustomProvider();
      },
      () => {}
    );
  }

  chooseCustomProvider() {
    this.providerPickerRef?.close('custom');
  }

  dropSigninProvider(event: CdkDragDrop<SigninTile[]>) {
    const tiles = [...this.signinTiles];
    moveItemInArray(tiles, event.previousIndex, event.currentIndex);
    const order = tiles.map(tile => tile.key);
    // Keys that resolved to no tile (e.g. gated providers) are kept, just moved to the end.
    const hidden = this.enabledSignin.filter(key => !order.includes(key));
    this._data.enabledSignin = [...order, ...hidden];
    this.cdr.markForCheck();
  }

  uploadLogo($event: any) {
    if ($event.target.files && $event.target.files.length) {
      this.appService.uploadLogo($event.target.files[0], this._data.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(res => {
          this._data.logo = res.fileUrl;
          this.cdr.markForCheck();
        });
    }
  }

  clearLogo() {
    if (confirm("Are you sure you want to clear the app logo?")) {
      this.appService.clearLogo(this._data.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(res => {
          this._data.logo = null;
          this.cdr.markForCheck();
        });
    }
  }

  openCustomProvider(provider?: any) {
    const content = this.editProviderTpl();
    if (!content) return;

    // Reset for a new provider, or load the existing configuration for editing
    this.editProviderData = provider ? { ...provider } : {};

    this.modalService.open(content, { size: 'lg', backdrop: 'static' })
      .result.then(res => {
        this.appService.saveCustomProvider(this._data.id, res)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (savedProvider: any) => {
              const saved = savedProvider && typeof savedProvider === 'object'
                ? { ...res, ...savedProvider }
                : res;
              const regId = saved.registrationId;

              // Keep the tile in sync right away, then refresh from the server
              this.customProviders.update(list => [
                ...list.filter(item => item.id !== saved.id && item.registrationId !== regId),
                saved
              ]);
              this.loadCustomProviders();

              this.addSigninProvider(regId);
              this.cdr.markForCheck();
            }
          });
      }, () => {
        // Modal dismissed
      });
  }

  handleImageError(event: Event) {
    // Angular-safe fallback logic for broken images
    (event.target as HTMLImageElement).src = 'assets/img/blank_product.png';
  }

  get privacy(): PrivacySettings | undefined {
    return this._data.x.leapPrivacyV1;
  }

  setPrivacyEnabled(enabled: boolean) {
    if (!this.privacy) {
      this._data.x.leapPrivacyV1 = newPrivacySettings();
    }
    this.privacy.enabled = enabled;
    if (enabled) this.loadPrivacyForms();
  }

  loadPrivacyForms() {
    if (!this._data.id || this.privacyFormsLoaded) return;
    this.privacyFormsError.set(false);
    this.formService.getListBasic({ appId: this._data.id, size: 9999, page: 0, sort: 'id,asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.privacyForms.set(res.content);
          this.privacyFormsLoaded = true;
        },
        error: () => this.privacyFormsError.set(true)
      });
  }

  setPrivacyForm(formId: number, selected: boolean) {
    const formIds = this.privacy.formIds;
    this.privacy.formIds = selected ? [...formIds, formId] : formIds.filter(id => id !== formId);
  }

  addPrivacyPurpose() {
    this.privacy.purposes.push({ id: newPrivacyId(), en: '', ms: '' });
  }

  removePrivacyPurpose(id: string) {
    this.privacy.purposes = this.privacy.purposes.filter(purpose => purpose.id !== id);
  }

  done(data: any) {
    this.commitActiveRename();
    if (data) normalizeSigninProviders(data);
    if (this.privacy && JSON.stringify(this.privacy) !== this.initialPrivacy) {
      const previous: PrivacySettings | null = JSON.parse(this.initialPrivacy);
      if (previous?.version) {
        this.privacy.history = [...(previous.history || []), {
          version: previous.version,
          noticeEn: previous.noticeEn,
          noticeMs: previous.noticeMs,
          contact: previous.contact,
          purposes: previous.purposes
        }];
      }
      this.privacy.version = newPrivacyId();
    }
    this.data.set(data);
    this.close()?.(data);
  }

  toHyphen = toHyphen; 
  toSpaceCase = toSpaceCase; 
  getHost = () => window.location.host;
  parseSigninIcon = parseSigninIcon;

  domainBase = domainBase;

  compareByIdFn = (a: any, b: any): boolean => (a && a.id) === (b && b.id);

}
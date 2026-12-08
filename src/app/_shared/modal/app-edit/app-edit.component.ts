import { Component, OnInit, input, model, ChangeDetectorRef, inject, signal, DestroyRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppService } from '../../../service/app.service';
import { NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, NgbNavContent, NgbNavOutlet, NgbModal } from '@ng-bootstrap/ng-bootstrap';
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

@Component({
  selector: 'app-app-edit',
  templateUrl: './app-edit.component.html',
  styleUrls: ['./app-edit.component.scss'],
  imports: [FormsModule, NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, 
    NgbNavContent, NgOptimizedImage, FaIconComponent, UniqueAppPathDirective, NgCmComponent, NgbNavOutlet,
    EditCustomProviderComponent],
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

    // Default ensure standard string arrays initialization 
    if (!this._data.enabledSignin) {
      this._data.enabledSignin = [];
    }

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

  hasCustomProvider(regId: string): boolean {
    return this._data.enabledSignin?.includes(regId) || false;
  }

  toggleCustomProvider(regId: string, checked: boolean) {
    if (!this._data.enabledSignin) {
      this._data.enabledSignin = [];
    }

    if (checked) {
      if (!this._data.enabledSignin.includes(regId)) {
        this._data.enabledSignin.push(regId);
      }
    } else {
      this._data.enabledSignin = this._data.enabledSignin.filter((id: string) => id !== regId);
    }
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

  addCustomProvider(content: any) {
    this.editProviderData = {}; // Reset payload for a new provider
    
    this.modalService.open(content, { size: 'lg', backdrop: 'static' })
      .result.then(res => {
        // Save the new provider via API
        this.appService.saveCustomProvider(this._data.id, res)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (savedProvider: any) => {
              // Fallback to res.registrationId if backend doesn't return the entire object
              const regId = savedProvider?.registrationId || res.registrationId;
              
              // Refresh the list to show the new option
              this.loadCustomProviders();
              
              // Automatically check the box by pushing it to enabledSignin
              if (!this._data.enabledSignin) {
                this._data.enabledSignin = [];
              }
              if (regId && !this._data.enabledSignin.includes(regId)) {
                this._data.enabledSignin.push(regId);
              }
              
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

  domainBase = domainBase;

  compareByIdFn = (a: any, b: any): boolean => (a && a.id) === (b && b.id);

}
// Copyright (C) 2018 Razif Baital
// 
// This file is part of LEAP.
// 
// LEAP is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 2 of the License, or
// (at your option) any later version.
// 
// LEAP is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
// 
// You should have received a copy of the GNU General Public License
// along with LEAP.  If not, see <http://www.gnu.org/licenses/>.

import { Component, OnInit, ChangeDetectorRef, OnDestroy, input, output, effect, viewChild, forwardRef, signal, computed, ChangeDetectionStrategy, inject, DestroyRef, TemplateRef } from '@angular/core';
import { UserService } from '../../_shared/service/user.service';
import { Router, RouterLink } from '@angular/router';
import { NgbModal, NgbDateAdapter, NgbAccordionDirective, NgbAccordionItem, NgbAccordionHeader, NgbAccordionToggle, NgbAccordionButton, NgbCollapse, NgbAccordionCollapse, NgbAccordionBody, NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, NgbNavContent, NgbNavOutlet, NgbDropdown, NgbDropdownItem, NgbDropdownMenu, NgbDropdownToggle } from '@ng-bootstrap/ng-bootstrap';
import { base, baseApi } from '../../_shared/constant.service';
import { NgbUnixTimestampAdapter } from '../../_shared/service/date-adapter';
import { PlatformLocation, NgTemplateOutlet, NgStyle, DatePipe, NgClass } from '@angular/common';
import { HttpClient, HttpEventType, HttpResponse } from '@angular/common/http';
import { ToastService } from '../../_shared/service/toast-service';
import { LogService } from '../../_shared/service/log.service';
import { ServerDate, btoaUTF, compileTpl, createProxy, deepMerge, extractVariables, getFieldErrorMessages, getFileExt, hashObject, loadScript, resizeImage } from '../../_shared/utils';
import { debounceTime, distinctUntilChanged, first, map, shareReplay, switchMap, tap, catchError } from 'rxjs/operators';

import dayjs from 'dayjs';
import { Observable, Subject, lastValueFrom, throwError, of, Subscription, from } from 'rxjs';
import { ComponentCanDeactivate } from '../../_shared/service/can-deactivate-guard.service';
import { NgForm, FormsModule } from '@angular/forms';
import { ScreenComponent } from '../screen/screen.component';
import { ListComponent } from '../list/list.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { EditLookupEntryComponent } from '../../_shared/modal/edit-lookup-entry/edit-lookup-entry.component';
import { FieldEditComponent } from '../_component/field-edit-myds-ifta/field-edit.component';
import { FieldViewComponent } from '../_component/field-view.component';
import { FormViewComponent } from '../_component/form-view.component';
import { PageTitleComponent } from '../_component/page-title.component';
import { StepWizardComponent } from '../_component/step-wizard.component';
import { EntryService } from '../_service/entry.service';
import { AssistantFormUpdate, mergeAssistantFormData, UserAssistantUpdatesService } from '../user-assistant/user-assistant-updates.service';
import { LookupService } from '../_service/lookup.service';
import { RunService } from '../_service/run.service';
import { GroupByPipe } from '../../_shared/pipe/group-by.pipe';
import { PageTitleService } from '../../_shared/service/page-title-service';
import { IconSplitPipe } from '../../_shared/pipe/icon-split.pipe';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { consentForNewEntry, privacyForForm, saveWithPrivacy } from '../../_shared/privacy';

@Component({
  selector: 'app-form',
  templateUrl: './form.component.html',
  styleUrls: ['./form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NgbDateAdapter, useClass: NgbUnixTimestampAdapter }],
  imports: [FormsModule, PageTitleComponent, StepWizardComponent, FormViewComponent, NgbAccordionDirective, NgbAccordionItem,
    NgbAccordionHeader, NgbAccordionToggle, NgbAccordionButton, NgbCollapse, NgbAccordionCollapse, NgbAccordionBody,
    NgTemplateOutlet, NgbNav, NgbNavItem, NgbNavItemRole, NgbNavLink, NgbNavLinkBase, RouterLink, NgbNavContent, NgbNavOutlet,
    NgStyle, FaIconComponent, FieldViewComponent, FieldEditComponent,
    forwardRef(() => ListComponent), forwardRef(() => ScreenComponent),
    DatePipe, IconSplitPipe,
    NgbDropdown, NgbDropdownToggle, NgbDropdownMenu, NgbDropdownItem,
    EditLookupEntryComponent]
})
export class FormComponent implements OnInit, OnDestroy, ComponentCanDeactivate {

  // private isInitializing: boolean = false;

  private echartsRef: any = null;

  private popStateSubscription: () => void;
  private windowKey: string;
  private prevWindowKey: string;

  private destroyRef = inject(DestroyRef);
  private userService = inject(UserService);
  private runService = inject(RunService);
  private lookupService = inject(LookupService);
  private entryService = inject(EntryService);
  private modalService = inject(NgbModal);
  private toastService = inject(ToastService);
  private logService = inject(LogService);
  private router = inject(Router);
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);
  private location = inject(PlatformLocation);
  private pageTitleService = inject(PageTitleService);
  private assistantUpdates = inject(UserAssistantUpdatesService);

  user = computed<any>(() => this.runService.$user());
  app = computed<any>(() => this.runService.$app());
  lang = computed(() => this.app().x?.lang);
  angularLocale = computed(() => this.lang() === 'ms' ? 'ms-MY' : 'en-US');
  // appConfig: any = this.runService.appConfig;
  get appConfig(): any {
    return this.runService.appConfig;
  }
  Math: any = Math;
  form = signal<any>({});
  privacy = computed(() => privacyForForm(this.app()?.x?.leapPrivacyV1, this.form()?.id));
  privacyChoices = signal<Record<string, boolean>>({});
  privacyNoticeOpened = signal(false);
  lookupIds: any;
  baseApi: string = baseApi;
  base: string = base;
  baseUrl = computed<string>(() => this.runService.$baseUrl());
  preurl = computed<string>(() => this.runService.$preurl());
  hideTitle = input<boolean>(false);
  hideGroup = signal<any>({});
  pageSize = 15;
  accessToken = computed<string>(() => this.userService.getToken());
  
  entry = signal<any>({ currentStatus: 'drafted', data: {} });
  lookup = signal<any>({});
  saving = signal<boolean>(false);
  submitting = signal<boolean>(false);
  lookupKey = {};
  entryId = input<number>(); // PERLU CHECK

  saved = output<any>();
  updated = output<any>();
  submitted = output<any>();
  closed = output<any>();
  action = input<string>('');
  _action: string;

  formId = input<number>();
  asComp = input<boolean>();
  loading = signal<boolean>(false);
  param = input<any>({});
  _param: any = {};
  formLoaded = output<any>();

  prevId = signal<number>(null);
  prevEntry: any = null;
  prevLoading = signal<boolean>(false);

  dayjs = dayjs;
  ServerDate = ServerDate;

  isEmpty = inputObject => inputObject && Object.keys(inputObject).length === 0;

  prevSignalKey: string = '';

  _this = createProxy({}, () => this.cdr.markForCheck());
  _thisPrev = createProxy({}, () => this.cdr.markForCheck());

  readonly entryForm = viewChild<NgForm>('entryForm');

  defaultParam: string = "{'$prev$.$id':$.$id}";

  liveSubscription: any = {};

  watchList = new Map();
  watchListSection: any = {};
  reactiveCognaList: any = {};

  onInit: () => any;
  onSave: () => any;
  onSubmit: () => any;
  onView: () => any;

  invalidFacet = signal<boolean>(false);
  invalidFacetKey = signal<string>("");
  editWithoutId = signal<boolean>(false);

  sectionMap = signal<any>({});

  scopeId = computed<string>(() => {
    const action = this.action() || '';
    const sanitizedAction = action
      .replace(/[^a-zA-Z0-9_]/g, '_')  
      .replace(/^[0-9]/, '_$&')        
      .replace(/_+/g, '_')             
      .replace(/^_|_$/g, '');          

    return `form_${this.formId()}_${sanitizedAction}`;
  });

  constructor() {

    const self = this; // Capture 'this' for the getter
    const unregisterAssistant = this.assistantUpdates.registerForm(update => this.applyAssistantValues(update));
    this.destroyRef.onDestroy(unregisterAssistant);
    this.destroyRef.onDestroy(this.assistantUpdates.registerFormContext((formId, action) => {
      if (this.asComp() || Number(this.formId()) !== formId || this.action() !== action) return null;
      return {
        authorized: !this.loading() && !this.invalidFacet() && this.isAuthorized(),
        entryId: this.entry()?.id ?? null,
      };
    }));

    effect(() => {
      if (this.asComp()) {
        return;
      }
      this.assistantUpdates.formActions.set({
        formId: Number(this.formId()),
        action: this.action(),
        save: () => this.runForAssistant('save'),
        submit: () => this.runForAssistant('submit'),
      });
    });
    this.destroyRef.onDestroy(() => {
      const published = this.assistantUpdates.formActions();
      if (published && published.formId === Number(this.formId())) {
        this.assistantUpdates.formActions.set(null);
      }
    });

    this.activeEvalMethods = {
      $log$: this.log,
      $setAction$: this.setAction,
      $lookup$: this._getLookup,
      $http$: this.httpGet,
      $post$: this.httpPost,
      $upload$: this.uploadFile,
      $endpoint$: this.endpointGet,
      setTimeout: this._setTimeout,
      setInterval: this._setInterval,
      $digest$: this.$digest$,
      $loadjs$: this.loadScript,
      $activate$: this.setActive,
      $toast$: this.$toast$,
      $update$: this.updateField,
      $updateLookup$: this.updateLookup,
      get echarts() { return self.echartsRef; },
      $merge$: deepMerge,
      $web$: this.runService.web,
      $q$: this.$q,
      $showNav$: this.openNav,
      $live$: this.runService?.$live$(this.liveSubscription, this.$digest$),
    };


    this.popStateSubscription = this.location.onPopState(() => this.modalService.dismissAll(''));

    effect(() => {
      this._action = this.action();
      this._param = this.param();
      this._navIndex.set(this.navIndex());

      const key = `${this.formId()}|${this.entryId()}|${this._action}|${JSON.stringify(this._param)}`;

      if (this.formId() && this._param && this._action && this.user() && key != this.prevSignalKey) {
        this.prevSignalKey = key;
        this.privacyChoices.set({});
        this.privacyNoticeOpened.set(false);
        this.getForm(this.formId(), this.entryId(), this._action);
        this.getLookupIdList(this.formId());
      }
    })

    this.valueUpdate
      .pipe(
        debounceTime(150),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((obj: any) => {
        this.fieldChange(obj.event, obj.data, obj.field, obj.section);
      });
  }

  private applyAssistantValues(update: AssistantFormUpdate): boolean {
    const entry = this.entry();
    const formControl = this.entryForm();
    if (this.asComp() || this.loading() || !this.isAuthorized() || this.invalidFacet()
        || Number(this.formId()) !== update.formId || this.action() !== update.action
        || (entry?.id ?? null) !== update.entryId || !entry?.data || !formControl?.form) return false;
    const data = mergeAssistantFormData(entry.data, update.data, this.form().sections);
    if (!data) return false;
    this.form().sections?.forEach(section => {
      const rows = data[section.code];
      if (section.type !== 'list' || !Array.isArray(rows)) return;
      rows.forEach(row => this.evalAllSection(row, section));
    });
    this.runAssistantPostScripts(data, update.data);
    this.evalAll(data);
    this.entry.set({ ...entry, data });
    formControl.form.markAsDirty();
    this.filterTabs();
    this.filterItems();
    return true;
  }

  /**
   * Runs the post scripts of the fields the assistant supplied, so an applied value goes through
   * the same transformation as a typed one. Dataset writes never reach this code.
   */
  private runAssistantPostScripts(data: any, proposed: Record<string, unknown>): void {
    const form = this.form();
    form.sections?.forEach(section => {
      const fields = (section.items ?? [])
        .map((sectionItem: { code: string }) => form.items?.[sectionItem.code])
        .filter(Boolean);
      if (section.type === 'list') {
        const added = Array.isArray(proposed[section.code]) ? proposed[section.code] as any[] : [];
        const rows = Array.isArray(data[section.code]) ? data[section.code] as any[] : [];
        rows.filter(row => added.includes(row)).forEach(row => fields.forEach(field => {
          if (field.post && Object.hasOwn(row, field.code)) this.executeFieldAction(field.post, 'post', row, field, section);
        }));
        return;
      }
      fields.forEach(field => {
        if (field.post && Object.hasOwn(proposed, field.code)) {
          this.executeFieldAction(field.post, 'post', data, field, null);
        }
      });
    });
  }

  formInactive = computed(() => {
    const form = this.form();
    return (form.startDate && form.startDate > Date.now()) || (form.endDate && form.endDate < Date.now());
  });

  ngOnInit() {
    // this.appConfig = this.runService?.appConfig;
    
    this.entry.update(e => {
      e.email = this.user()?.email;
      return { ...e };
    });

    this.rcognaSubject.pipe(
      debounceTime(1000), 
      distinctUntilChanged((prev, curr) => prev.value == curr.value), 
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((obj: any) => this.triggerDependentCognaFields(obj.code));
  }

  dsChanged(ev, fieldCode) {
    this._this[fieldCode] = ev;
    this.fieldChange(ev, this.entry()?.data, this.form().items[fieldCode], false)
  }

  toggleHideGroup(eCode: string, listKey: string): void {
    const key = eCode + listKey;

    this.hideGroup.update((currentGroup) => ({
      ...currentGroup,
      [key]: !currentGroup[key], 
    }));
  }

  private activeFormReq?: Subscription;

  getForm(formId, entryId, action) {

    if (this.activeFormReq) {
      this.activeFormReq.unsubscribe();
    }

    this.watchList.clear();
    this.watchListSection = {};
    this.reactiveCognaList = {};

    this.loading.set(true);

    this.activeFormReq = this.runService.getRunForm(formId).pipe(
      takeUntilDestroyed(this.destroyRef),
      switchMap((form: any) => {
        const needsEcharts = JSON.stringify(form).includes('echarts');
        
        if (needsEcharts && !this.echartsRef) {
          return from(import('echarts')).pipe(
            tap(echartsModule => this.echartsRef = echartsModule),
            map(() => form)
          );
        }
        
        return of(form); 
      }),
      tap(form => {
        this.windowKey = this.setupWindowProxy(
          this.windowKey, 
          '_this_' + this.scopeId(), 
          this._this
        );


        this.formLoaded.emit(form);
        this.form.set(form);


        // --- NEW: Map for fast label lookup ---
        const idToField: Record<number, any> = {};
        if (form.items) {
          Object.values(form.items).forEach((item: any) => {
            idToField[item.id] = item; 
          });
        }
        this.idToFieldMap = idToField;

        let formTab = form.nav != 'simple' ? form.tabs : [{}]

        if (form.nav != 'simple') {
          this.sectionMap.update(sm => ({
            ...sm,
            [-1]: this.filterSection(form.sections, ['section', 'list'], -1),
            [-999]: this.filterSection(form.sections, ['section', 'list'], -999)
          }));
        }

        formTab.forEach(tab => {
          this.sectionMap.update(sm => ({
            ...sm,
            [tab?.id]: this.filterSection(form.sections, ['section', 'list'], tab?.id)
          }));
        });

        this.entry.set({ currentStatus: 'drafted', data: {} });
        
        this.onInit = () => this.initForm(form.f, this.entry().data, form);
        this.onView = () => this.initForm(form.onView, this.entry().data, form);
        this.onSave = () => this.initForm(form.onSave, this.entry().data, form);
        this.onSubmit = () => this.initForm(form.onSubmit, this.entry().data, form);

        form.sections.forEach(s => {
          if (['section'].indexOf(s.type) > -1) { 
            s.items.forEach(item => {
              let field = form.items[item.code];
              if (field.type == 'eval') {
                this.watchList.set(item.code, field.f)
              }
              if (field.x?.rtxtcls || field.x?.rtxtgen || field.x?.rimggen) {
                let extracted = extractVariables(["$"], field.x?.rcognaTpl)
                this.reactiveCognaList[item.code] = { sources: extracted?.["$"], data: this.entry()?.data };
              }
            });
          } else if (s.type == 'list') { 
            this.watchListSection[s.code] = new Map();
            s.items.forEach(item => {
              let field = form.items[item.code];
              if (field.type == 'eval') {
                this.watchListSection[s.code].set(item.code, field.f)
              }
              if (field.x?.rtxtcls || field.x?.rtxtgen || field.x?.rimggen) {
                let extracted: any = extractVariables(["$"], field.x?.rcognaTpl);
                this.reactiveCognaList[item.code] = { sources: extracted?.$, data: this.entry()?.data?.[s.code] };
              }
            });
          }
        });
      }),
      switchMap(form => {
        let dataStream$: Observable<any> = of(null);

        if (action == 'edit') {
          if (entryId || !this.isEmpty(this._param || {})) {
            dataStream$ = this.getDataObs(entryId, form);
          } else {
            if (form.single) {
              dataStream$ = this.getDataSingleObs(form);
            } else {
              this.editWithoutId.set(true); 
            }
          }
        } else if (action == 'edit-single') {
          dataStream$ = this.getDataSingleObs(form);
        } else if (action == 'prev') {
          dataStream$ = this.getPrevDataObs(entryId, this._param, form.prev);
        } else if (action == 'add') {
          // No fetch needed
        } else if (form.x?.facet?.includes(action)) {
          if (entryId || !this.isEmpty(this._param || {})) {
            dataStream$ = this.getDataObs(entryId, form);
          }
        } else {
          this.invalidFacet.set(true); 
          this.invalidFacetKey.set(action); 
        }

        return dataStream$.pipe(map(() => form));
      })
    ).subscribe({
      next: (form) => {
        // this.isInitializing = true;
 
        // 1. Evaluate base data
        this.evalAll(this.entry().data);
        
        // 2. Compute initial field/section visibility synchronously
        this.filterTabs();
        this.filterItems();

        // 3. Remove the loading spinner to expose the form wrapper
        this.loading.set(false);

        // 4. Force Angular to synchronously paint the elements (so getElementById works)
        this.cdr.detectChanges();

        // 5. Execute user's onInit script (which can now safely grab DOM elements)
        // If this script alters data, initForm automatically runs filterItems() again at the end.
        this.initForm(form.f, this.entry().data, form);

        // 6. Post actions
        this.tabPostAction(this._navIndex());
        // this.runAllCognaField(); // NO NEED TO RUN ON INITIAL LOADING (ON EDIT)

        // setTimeout(() => {
        //   this.isInitializing = false;
        //   this.entryForm()?.form?.markAsPristine(); // Bonus: Clean up form state!
        // }, 500);
      },
      error: err => {
        this.logService.log(`Error fetching form: ${err.message}`);
        this.loading.set(false);
      }
    });
  }

  idToFieldMap: Record<number, any> = {};
  sectionErrorExpanded: Record<string, boolean> = {};

  toggleSectionError(sectionId: string, event: Event) {
    event.stopPropagation(); // Prevents triggering the section collapse
    this.sectionErrorExpanded[sectionId] = !this.sectionErrorExpanded[sectionId];
  }

// Add 'section: any' to the parameters
  getSectionErrors(sForm: any, section: any): { label: string, errors: string[] }[] {
    if (!sForm?.control?.controls) return [];

    const controls = sForm.control.controls;
    const errorList: { label: string, errors: string[] }[] = [];

    for (const key in controls) {
      const control = controls[key];
      
      if (control.invalid && control.errors) {
        // NEW: Catch the hidden section validation input explicitly
        if (key.endsWith('-section')) {
          const label = section?.title + ' Section' || 'Section';
          // Use a mock field object to utilize your existing error message translator
          const errMsgs = getFieldErrorMessages(control.errors, { label, code: section?.code }, this.lang());
          errorList.push({ label, errors: errMsgs });
          continue;
        }

        // EXISTING FIELD LOGIC
        const match = key.match(/^fn-(\d+)-/);
        if (match) {
          const fieldId = Number(match[1]);
          // Grab the field object from our new map
          const field = this.idToFieldMap[fieldId];
          const label = field?.label || field?.code || 'Unknown Field';

          // CALL OUR BRAND NEW DRY FUNCTION!
          const errMsgs = getFieldErrorMessages(control.errors, field, this.lang());

          // Deduplicate if multiple items in a list have the exact same error
          const existing = errorList.find(e => e.label === label);
          if (existing) {
            errMsgs.forEach(msg => { if (!existing.errors.includes(msg)) existing.errors.push(msg); });
          } else {
            errorList.push({ label, errors: errMsgs });
          }
        }
      }
    }
    return errorList;
  }

  getInvalidFieldLabels(sForm: any): string {
    if (!sForm?.control?.controls) {
      return this.lang() === 'ms' ? 'Seksi mengandungi medan tidak sah' : 'Section contains fields with invalid input';
    }

    const controls = sForm.control.controls;
    const invalidLabels = new Set<string>();

    for (const key in controls) {
      if (controls[key].invalid) {
        // Extract the field ID from the control name (e.g., 'fn-123-0')
        const match = key.match(/^fn-(\d+)-/);
        if (match) {
          const fieldId = Number(match[1]);
          const field = this.idToFieldMap[fieldId];
          const label = field?.label || field?.code;
          if (label) {
            invalidLabels.add(label);
          }
        }
      }
    }

    if (invalidLabels.size > 0) {
      const title = this.lang() === 'ms' ? 'Medan tidak sah:' : 'Invalid fields:';
      return `${title}\n` + Array.from(invalidLabels).map(l => '• ' + l).join('\n');
    }

    return this.lang() === 'ms' ? 'Seksi mengandungi medan tidak sah' : 'Section contains fields with invalid input';
  }

  getDataObs(id: number, form: any): Observable<any> {
    let fetch$: Observable<any>;
    if (id) {
      fetch$ = this.entryService.getEntry(id, form.id);
    } else {
      fetch$ = this.entryService.getFirstEntryByParam(this._param, form.id);
    }

    return fetch$.pipe(
      switchMap(res => {
        this.entry.update(e => { this.replaceValue(e, res); return { ...e }; });

        this.getDataFiles('data', res.id);

        if (form.prev) { 
          return this.getPrevDataObs(res.prev?.$id, {}, form.prev).pipe(
            catchError(() => of(null)) 
          );
        } else {
          this.prevId.set(null);
          this.prevEntry = null;
          this.entry.update(e => { delete e.prev; return { ...e }; });
          return of(null);
        }
      })
    );
  }

  getDataSingleObs(form: any): Observable<any> {
    const singleQuery = this._eval({}, form.singleQ, form);
    return this.entryService.getFirstEntryByParam(singleQuery, form.id).pipe(
      switchMap(res => {     
        this.entry.update(e => { this.replaceValue(e, res); return { ...e }; });

        if (form.prev) { 
          const prevId = res.prev?.$id;
          const prevQuery = prevId ? {} : this.getPrevParam(singleQuery);
          
          return this.getPrevDataObs(prevId, prevQuery, form.prev).pipe(
            catchError(() => of(null))
          );
        }
        return of(res);
      }),
      catchError(err => {
        if (form.prev) {
          const prevQuery = this.getPrevParam(singleQuery);
          return this.getPrevDataObs(null, prevQuery, form.prev).pipe(
            catchError(() => of(null))
          );
        }
        return of(null); 
      })
    );
  }

  getPrevDataObs(id: number, params: any, form: any): Observable<any> {
    this.prevLoading.set(true);
    let fetch$: Observable<any> = id 
      ? this.entryService.getEntry(id, form?.id) 
      : this.entryService.getFirstEntryByParam(params, form?.id);

    return fetch$.pipe(
      tap(res => {
        if (res) {
          this.prevId.set(res.id);
          this.prevEntry = res;
          this.entry.update(e => ({ ...e, prev: res.data }));
          this.getDataFiles('prev', res.id);

          this.prevWindowKey = this.setupWindowProxy(
            this.prevWindowKey, 
            '_this_' + this.scopeId() + '_formview', 
            this._thisPrev
          );

          // this.initForm(form?.onView, res.data, form, res);
          this.initForm(
            form?.onView, 
            res.data, 
            form, 
            res, 
            { 
              $this$: this._thisPrev, 
              $_: res, 
              $action$: this._action + '_formview' 
            }, 
            this.scopeId() + '_formview'
          );
        }
        this.prevLoading.set(false);
      }),
      catchError(err => {
        this.prevLoading.set(false);
        this.prevId.set(null);
        this.prevEntry = null;
        this.entry.update(e => { delete e.prev; return { ...e }; });
        return throwError(() => err);
      })
    );
  }

  private rcognaLoading = signal<any>({});
  private rcognaSubject = new Subject<any>();

  // USED TO TRIGGER COGNA ON INITIAL DATA LOAD
  // runAllCognaField(): void {
  //   const filtered = Object.keys(this.reactiveCognaList).filter(key =>
  //     this.reactiveCognaList[key].sources.some(source => this.entry().data[source] !== null && this.entry().data[source] !== undefined)
  //   );
  //   filtered.forEach(key => {
  //     this.runCognaField(key);
  //   })
  // }

  triggerDependentCognaFields(code: string): void {
    const list = Object.keys(this.reactiveCognaList)
      .filter(key => this.reactiveCognaList[key]?.sources?.includes(code));
    for (const key of list) {
      this.runCognaField(key);
    }
  }

  private activeCognaSubs = new Map<string, Subscription>();

  runCognaField(fieldCode) {
    const item = this.form().items[fieldCode];
    const tpl = this.compileTpl(item.x?.rcognaTpl, {});
    const email = this.user().email;

    const handleCognaResponse = (key: string, res: { data: unknown }) => {
      if (item.x?.rtxtgenMode == 'summarize') {
        this.reactiveCognaList[key].data[key] = (res.data as []).join('\n');
      } else {
        this.reactiveCognaList[key].data[key] = res.data;
      }
      this.$digest$();
      this.rcognaLoading.update(l => ({ ...l, [key]: false }));
    };

    const handleCognaError = (key: string) => {
      this.rcognaLoading.update(l => ({ ...l, [key]: false }));
    };

    const runCogna = (
      obs$: Observable<{ data: unknown }>
    ) => {
      if (this.activeCognaSubs.has(fieldCode)) {
        this.activeCognaSubs.get(fieldCode).unsubscribe();
      }
      this.rcognaLoading.update(l => ({ ...l, [fieldCode]: true }));
      const sub = obs$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: res => handleCognaResponse(fieldCode, res),
        error: () => handleCognaError(fieldCode)
      });

      this.activeCognaSubs.set(fieldCode, sub);
    };

    if (item.x?.rtxtcls) {
      runCogna(this.runService.cognaClassifyField(item.id, tpl, false, email));
    }
    if (item.x?.rtxtgen) {
      runCogna(this.runService.cognaTxtGenField(item.id, tpl, item.x?.rtxtgenMode, false, email));
    }
    if (item.x?.rimggen) {
      runCogna(this.runService.cognaImgGenField(item.id, tpl, false, email));
    }
  }

  // 1. Create a single computed source of truth for form authorization
  authorization = computed(() => {
    const form = this.form();
    const user = this.user();
    const entry = this.entry();
    const lang = this.app()?.x?.lang || 'en';
    const action = this.action();

    let state = { isAuthorized: true, msg: "" };

    if (!form?.x?.restrictAccess) return state;

    const userGroups = Object.keys(user?.groups || {});
    const accessList = form.accessList || [];

    const hasGroupAccess = accessList.some(v => userGroups.includes(v + ''));
    const isAddNoGroup = ['add', 'prev'].includes(action) && accessList.length === 0;
    const isSingleForm = !entry?.id && form.single;

    let approverAuthorized = false;
    let userAuthorized = false;
    let condAuthorized = false;

    // Check record-level access constraints
    if (entry?.id) {
      if (form.x?.accessByApprover) {
        const authorizer = Object.values(entry.approver || {}).join(',');
        approverAuthorized = authorizer.includes(user?.email);
      }
      if (form.x?.accessByUser) {
        userAuthorized = entry.email === user?.email;
      }
      if (form.x?.accessByCond) {
        condAuthorized = this.preCheckStr(form.x?.accessByCond, entry);
      }
    }

    const hasRecordAccess = approverAuthorized || userAuthorized || condAuthorized;

    // Final authorization evaluation
    state.isAuthorized = hasGroupAccess || hasRecordAccess || isAddNoGroup || isSingleForm;

    // Apply the correct message ONLY if they are genuinely unauthorized
    if (!state.isAuthorized) {
      if (entry?.id) {
        state.msg = lang === 'ms' ? 'Anda tidak mempunyai akses kepada maklumat ini' : 'You are not authorized to access this information';
      } else {
        state.msg = lang === 'ms' ? 'Anda tidak mempunyai akses kepada borang ini' : 'You are not authorized to access this form';
      }
    }

    return state;
  });

  // 2. Project them safely to the template
  isAuthorized = computed<boolean>(() => this.authorization().isAuthorized);
  unAuthorizedMsg = computed<string>(() => this.authorization().msg);

  getLookupIdList(id) {
    this.lookupService.getInForm(id, ['section', 'list'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.lookupIds = res;
        this.lookupIds.forEach(key => {
          this.lookupKey[key.code] = {
            ds: key.dataSource,
            type: key.type,
            skipLoadSource: key.skipLoadSource,
            initLoadSource: key.initLoadSource
          }

          if (key.initLoadSource || (['select', 'text'].indexOf(key.type) == -1 && !key.skipLoadSource)) {
            this.getLookup(key.code, key.dataSourceInit, this.entry().data);
          }
        });
      });
  }

  lookupLoading = signal<any>({});

  private entryProxy = this.buildReactiveProxy(
    (prop) => this.entry()[prop],
    (prop, value) => this.entry.update(e => ({ ...e, [prop]: value })),
    (prop) => this.entry.update(e => {
      const updated = { ...e };
      delete updated[prop];
      return updated;
    })
  );

  private lookupProxy = this.buildReactiveProxy(
    (prop) => this.lookup()[prop],
    (prop, value) => this.lookup.update(l => ({ ...l, [prop]: value })),
    (prop) => this.lookup.update(l => {
      const updated = { ...l };
      delete updated[prop];
      return updated;
    })
  );

  private fileProxy = this.buildReactiveProxy(
    (prop) => this.filesMap()[prop],
    (prop, value) => this.filesMap.update(fm => ({ ...fm, [prop]: value })),
    (prop) => this.filesMap.update(fm => {
      const updated = { ...fm };
      delete updated[prop];
      return updated;
    })
  );

  private formProxyCache = new WeakMap<any, any>();

  private getFormProxy(targetForm: any) {
    if (!targetForm) return undefined;
    if (this.formProxyCache.has(targetForm)) return this.formProxyCache.get(targetForm);

    const proxy = this.buildReactiveProxy(
      // GETTER
      (prop) => {
        // Route 'items' down to the highly optimized $el$ proxy
        if (prop === 'items') return this.getElProxy(targetForm);
        return targetForm[prop];
      },
      // SETTER
      (prop, value) => {
        targetForm[prop] = value;
        
        // Only trigger Angular Signal if we are mutating the active form
        if (targetForm.id === this.form()?.id) {
          this.form.update(f => ({ ...f, [prop]: value }));
        }
      }
    );

    this.formProxyCache.set(targetForm, proxy);
    return proxy;
  }

// Caches proxies based on the specific form object to prevent memory leaks
// Caches proxies based on the specific form object to prevent memory leaks
  private elProxyCache = new WeakMap<any, any>();

  private getElProxy(targetForm: any) {
    if (!targetForm || !targetForm.items) return undefined;

    if (this.elProxyCache.has(targetForm)) {
      return this.elProxyCache.get(targetForm);
    }

    const proxy = this.buildReactiveProxy(
      // GETTER: Fires on $el$.field_code
      (prop) => {
        const rootField = targetForm.items[prop];
        if (!rootField) return undefined;

        // Recursive function to wrap nested objects (like .v or .x) in a proxy
        const createDeepProxy = (targetObj: any) => {
          if (typeof targetObj !== 'object' || targetObj === null) {
            return targetObj;
          }

          return new Proxy(targetObj, {
            get: (target, key) => {
              const value = target[key];
              // If the script reads a nested object, wrap it in a proxy too!
              if (typeof value === 'object' && value !== null) {
                return createDeepProxy(value);
              }
              return value;
            },
            set: (target, key, value) => {
              target[key] = value; // Apply the mutation

              // Trigger Angular Signal for the ROOT field, no matter how deep the change was
              if (targetForm.id === this.form()?.id) {
                this.form.update(f => {
                  if (f.items) {
                    // Creating a new memory reference for the root field triggers <field-edit>
                    f.items = { ...f.items, [prop]: { ...rootField } };
                  }
                  return { ...f };
                });
              }
              return true;
            }
          });
        };

        return createDeepProxy(rootField);
      },
      // SETTER: Fires on $el$.field_code = { ... }
      (prop, value) => {
        targetForm.items[prop] = value;
        
        if (targetForm.id === this.form()?.id) {
          this.form.update(f => {
            if (f.items) f.items = { ...f.items, [prop]: value };
            return { ...f };
          });
        }
      },
      // DELETER: Fires on delete $el$.field_code
      (prop) => {
        delete targetForm.items[prop];

        if (targetForm.id === this.form()?.id) {
          this.form.update(f => {
            if (f.items) {
              const newItems = { ...f.items };
              delete newItems[prop];
              f.items = newItems;
            }
            return { ...f };
          });
        }
      }
    );

    this.elProxyCache.set(targetForm, proxy);
    return proxy;
  }

  lookupDataObs: any = {}
  _getLookup = (code, param, cb?, err?, force?: boolean) => {
    if (code) {
      this.lookupLoading.update(l => ({ ...l, [code]: true }));
      this._getLookupObs(code, param, cb, err, force)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: res => {
            this.lookup.update(l => ({ ...l, [code]: res }));
            this.lookupLoading.update(l => ({ ...l, [code]: false }));
          }, error: err => {
            this.lookupLoading.update(l => ({ ...l, [code]: false }));
          }
        })
    }
  }

  _getLookupObs(code, param, cb?, err?, force?: boolean): Observable<any> {

    var cacheId = 'key_' + btoaUTF(this.lookupKey[code].ds + hashObject(param ?? {}), null);
    if (this.lookupDataObs[cacheId] && !force) {
      return this.lookupDataObs[cacheId]
    }
    // start loading
    if (this.lookupKey[code].type == 'modelPicker') {
      param = Object.assign(param || {}, { email: this.user().email });
      this.lookupDataObs[cacheId] = this.entryService.getListByDatasetData(this.lookupKey[code].ds, param ? param : null)
        .pipe(
          tap({ next: cb, error: err }), first(), shareReplay(1)
        )
    } else {
      param = Object.assign(param || {}, {});
      this.lookupDataObs[cacheId] = this.lookupService.getByKey(this.lookupKey[code].ds, param ? param : null)
        .pipe(
          tap({ next: cb, error: err }), first(),
          map((res: any) => res.content), shareReplay(1)
        )
    }
    return this.lookupDataObs[cacheId];
  }

  getLookup = (code, dsInit: string, dataV?: any, force?: boolean) => {
    if (this.lookupKey[code]?.ds && !this.lookupKey[code].skipLoadSource) {
      if (!dataV) {
        dataV = this.entry().data;
      }
      var param = null;
      try {
        param = this._eval(dataV, dsInit, this.form());
      } catch (e) { this.logService.log(`{form-lookup-${code}-dsInit}-${e}`) }
      this._getLookup(code, param, null, null, force);
    }
  }

  getLookupSearch = (event, code, dsInit: string, dataV?: any) => {
    if (dsInit && dsInit.indexOf('$search$') > -1) {
      dsInit = dsInit.replace('$search$', event.term);
      this.getLookup(code, dsInit, dataV);
    }
  }

  httpGet = (url, callback, error) => lastValueFrom(this.runService.httpGet(url, callback, error).pipe(tap(() => this.$digest$())));
  httpPost = (url, body, callback, error) => lastValueFrom(this.runService.httpPost(url, body, callback, error).pipe(tap(() => this.$digest$())));
  endpointGet = (code, params, callback, error) => lastValueFrom(this.runService.endpointGet(code, this.form().appId, params, callback, error).pipe(tap(() => this.$digest$())))

  uploadFile = (obj, callback, error) => lastValueFrom(this.entryService.uploadAttachmentOnce(obj.file, obj.itemId, obj.bucketId, this.app()?.id, obj.file.name)
    .pipe(tap({ next: callback, error: error }), first()));

  navIndex = input<number>(0);
  _navIndex = signal<number>(0);
  navOutlet = viewChild<any>('nav')

  setActive = (index) => {
    this._navIndex.set(index);
    if (['tabs', 'pills'].indexOf(this.form().nav) > -1) {
      this.navOutlet().select(this._action + index);
    } else if (this.form().nav == 'accordions') {
      this.navOutlet().toggle(this._action + index);
    }
  }

  filteredTabs = signal<any>({});
  disabledTabs = signal<any>({});

  filterTabs() {
    let filteredTabs = this.form().tabs.filter(t => this.preCheckStr(t.pre) && !(t.x?.facet?.[this._action] == 'none'));
    this.filteredTabs.set(filteredTabs);
    let disabledTabs = {};
    this.filteredTabs().forEach((t) => disabledTabs[t.id] = (this.preCheckStr(t.x?.enableCond, false)) && (t.x?.facet?.[this._action] != 'disabled'))
    this.disabledTabs.set(disabledTabs);
  }

  groupByPipe = new GroupByPipe();

  getPathForGrouping(code) {
    let fieldPath = code;
    if (code) {
      let field = this.form().items[code];
      if (['select', 'radio'].indexOf(field?.type) > -1) {
        fieldPath += '.name';
      } else if (['modelPicker'].indexOf(field?.type) > -1) {
        fieldPath += '.' + field?.bindLabel;
      } else if (['date'].indexOf(field?.type) > -1) {
        fieldPath += `|date:${field.format || 'yyyy-MM-dd'}:'':${this.angularLocale()}`;
      }
    }
    return fieldPath;
  }

  timestamp = signal<number>(Date.now());
  preItem = signal<any>({});
  dynDefaultValue = signal<any>({});
  preSection = signal<any>({})
  classSection = signal<any>({})
  preCompFilter = signal<any>({})
  groupedChildList = signal<any>({})

  filterItems() {
    let preItem = {};
    let dynDefaultValue = {};
    let preSection = {};
    let classSection = {};
    let preCompFilter = {};
    let groupedChildList = {};

    this.form().sections.forEach(s => {
      // 1. ADD GUARD CLAUSE: Only evaluate for 'section' and 'list'
      if (!['section', 'list'].includes(s.type)) return;

      preSection[s.id] = this.preCheckStr(s.pre);
      classSection[s.id] = this.compileTpl(s.style ?? '', {})
      if (preSection[s.id]) {
        if (s.type === 'section') { 
          s.items.forEach(i => this.processItemConditions(
            i.code, 
            this.entry()?.data, 
            this.entry()?.data, 
            preItem, 
            dynDefaultValue, 
            preCompFilter
          ));
        } else if (s.type === 'list') {
          preItem[s.code] = [];
          dynDefaultValue[s.code] = [];
          if (this.sectionSort()[s.code] || s.x?.sortable) {
            let sort = this.sectionSort()[s.code] ?? (s.x?.defSort ? {
              label: this.form().items[s.x?.defSort].label,
              field: s.x?.defSort,
              dir: s.x?.defSortDir
            } : {});
            this.sortChild(s.code, sort.field, sort.label, sort.dir);
          }
          if (this.entry().data && Array.isArray(this.entry().data[s.code])) {
            groupedChildList[s.code] = this.groupByPipe.transform(this.entry().data[s.code], this.getPathForGrouping(s.x?.defGroupField));

            var idx = 0;
            groupedChildList[s.code].forEach((ge, index_g) => {
              ge.value.forEach((child, index_c) => {
                child.$index = idx++; // re-assign index
                var index = index_g + '-' + index_c;
                preItem[s.code][index] = {}
                dynDefaultValue[s.code][index] = {}

                s.items.forEach(i => this.processItemConditions(
                  i.code, 
                  child, 
                  this.entry()?.data, 
                  preItem[s.code][index], 
                  dynDefaultValue[s.code][index], 
                  preCompFilter
                ));
              })
            })

            this.entry().data[s.code]?.forEach((child, index) => {
              child.$index = index; // re-assign index
              preItem[s.code][index] = {}
              dynDefaultValue[s.code][index] = {}
              s.items.forEach(i => this.processItemConditions(
                i.code, 
                child, 
                this.entry()?.data, 
                preItem[s.code][index], 
                dynDefaultValue[s.code][index], 
                preCompFilter
              ));
            })
          }
        }
      }
    })    
    this.preItem.set(preItem);
    this.dynDefaultValue.set(dynDefaultValue);
    this.preSection.set(preSection);
    this.classSection.set(classSection);
    this.preCompFilter.set(preCompFilter);
    this.groupedChildList.set(groupedChildList);
    this.timestamp.set(Date.now());
  }

  private processItemConditions(
    itemCode: string, 
    rowContext: any, 
    rootContext: any, 
    outPreItem: any, 
    outDynDefault: any, 
    outPreCompFilter: any
  ) {
    const field = this.form().items[itemCode];
    if (!field) return;

    outPreItem[itemCode] = this.preCheckStr(field.pre, rowContext); 
    
    try { 
      outDynDefault[itemCode] = this._eval(rootContext, field.x?.dyn_default, this.form()); 
    } catch (e) { }
    
    if (['dataset', 'screen'].includes(field.type)) {
      try { 
        outPreCompFilter[itemCode] = this._prePassive(rootContext, field.dataSourceInit || this.defaultParam); 
      } catch (e) { }
    }
    
    if (['checkboxOption', 'radio'].includes(field.type)) {
      try { 
        this.getLookup(itemCode, field.dataSourceInit, rowContext); 
      } catch (e) { }
    }
  }

  preChildItem = signal<any>({})
  childDynDefaultValue = signal<any>({});

  filterChildItems(data, section) {
    let preChildItem = {}
    let childDynDefaultValue = {}
    section.items.forEach(i => {
      preChildItem[i.code] = this.preCheckStr(this.form().items[i.code].pre, data)
      try {
        childDynDefaultValue[i.code] = this._eval(this.entry()?.data, this.form().items[i.code]?.x?.dyn_default, this.form());
      } catch (e) { }
    })
    this.preChildItem.set(preChildItem);
    this.childDynDefaultValue.set(childDynDefaultValue);
  }

  sectionSort = signal<any>({})

  onSortChild(sectionKey, field, label, dir) {
    this.sortChild(sectionKey, field, label, dir);
    this.filterItems();
  }

  sortChild(sectionKey, field, label, dir) {
    this.sectionSort.update(s =>
    ({
      ...s,
      [sectionKey]: { label: label, field: field, dir: dir }
    })
    );
    
    this.entry.update(e => {
      let childs = e.data[sectionKey];
      if (childs) {
        if (dir == 'desc') {
          childs.sort((a, b) => (b[field] > a[field]) ? 1 : ((a[field] > b[field]) ? -1 : 0))
        } else {
          childs.sort((a, b) => (a[field] > b[field]) ? 1 : ((b[field] > a[field]) ? -1 : 0))
        }
        e.data[sectionKey] = childs;
      }
      return { ...e };
    });
  }

  valueUpdate = new Subject<any>();

  debFieldChange($event, data, field, section, index) {
    if (field.x?.extractor) {
      if (!field.x?.stopWord || $event?.toLowerCase().includes(field.x?.stopWord?.toLowerCase())) {
        this.extractData(field, field.x?.extractor, [], $event, data, index);
      }
    }
    this.valueUpdate.next({ event: $event, data: data, field: field, section: section })
  }

  fieldChange($event, data, field, section) {
    this.executeFieldAction(field.post, 'post', data, field, section, $event);
  }

  onPrefixClick(data: any, field: any, section: any) {
    if (field.x?.prefixPost) {
      this.executeFieldAction(field.x.prefixPost, 'prefixPost', data, field, section);
    }
  }

  onSuffixClick(data: any, field: any, section: any) {
    if (field.x?.suffixPost) {
      this.executeFieldAction(field.x.suffixPost, 'suffixPost', data, field, section);
    }
  }

  private executeFieldAction(script: string | undefined, logLabel: string, data: any, field: any, section: any, $event?: any) {
    if (script) {
      let postTxt = this.compileTpl(script, {});
      try {
        this._eval(data, postTxt, this.form());
      } catch (e) { 
        this.logService.log(`{form-${field.code}-${logLabel}}-${e}`); 
      }
    }

    if (!section) {
      this.evalAll(data);
    } else {
      this.evalAllSection(data, section);
      this.evalAll(this.entry().data);
      this.filterChildItems(data, section);
    }

    this.filterTabs();
    this.filterItems();

    // console.log(`Field Change: ${field.code}, isInit: ${isInit}, isInitializing: ${this.isInitializing}`);
    // if (this.isInitializing || isInit) {
    // console.log('########Compare:'+field.code,data[field.code], $event,data[field.code] == $event)
    // if (data[field.code] == $event) {
    //   return; 
    // }

    // console.log("########Still execute:"+field.code)

    if ($event !== undefined) {
      this.rcognaSubject.next({ code: field.code, value: $event });
    }
  }

  submit = (resubmit: boolean) => {
    this.executeSaveTask((res) => {
      this.entry.update(e => { this.replaceValue(e, res); return { ...e }; });
      this.submitting.set(true);

      this.entryService.submit(res.id, this.user().email, resubmit)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: submitRes => {
            this.entry.update(e => { this.replaceValue(e, submitRes); return { ...e }; });

            if (this.form().onSubmit) {
              try {
                this.onSubmit();
              } catch (e) { this.logService.log(`{form-${this.form().title}-onSubmit}-${e}`) }
            }
            this.toastService.show(this.lang() == 'ms' ? "Entry berjaya dihantar" : "Entry submitted successfully", { classname: 'bg-success text-light' });
            this.submitting.set(false);
            if (this.asComp()) {
              this.submitted.emit(submitRes);
            } else {
              if (!(this.form().x && this.form().x.submitAndStay)) {
                this.router.navigate([this.preurl(), "form", this.form().id, "view"], { queryParams: { entryId: submitRes.id } });
              }
            }
          }, error: err => {
            this.submitting.set(false);
            this.toastService.show(this.lang() == 'ms' ? "Entry tidak berjaya dihantar" : "Entry submission failed", { classname: 'bg-danger text-light' });
          }
        })
    });
  }

  getPrevParam = (p: any) => {
    let obj = {};
    Object.keys(p).forEach(k => {
      if (k.includes('$prev$.')) {
        obj[k.replace('$prev$.', '$.')] = p[k];
      }
    })
    return obj;
  };

  filterSection = (sectionList, type, tab) => sectionList && sectionList.filter(s => type.indexOf(s.type) > -1 && (!tab || s.parent == tab));

  filesMap = signal<any>({});
  
  getDataFiles(holder, id) {
    if (id) {
      this.entryService.getEntryFiles(id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(res => {
          this.filesMap.update(fm => {
            const hMap = fm[holder] || {};
            res.content?.forEach(ea => hMap[ea.fileUrl] = ea);
            return { ...fm, [holder]: hMap };
          });
        })
    }
  }

  progBack(index) {
    this.executeSaveTask(() => this.progTo(index - 1));
  }

  progNext(index) {
    this.executeSaveTask(() => this.progTo(index + 1));
  }

  progTo(index) {
    this.tabPostAction(index);
    this.setActive(index); // utk tukar tab
  }

  private executeSaveTask(onSuccess: (res: any) => void) {
    this.saving.set(true);
    this._save(this.form())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.saving.set(false);
          onSuccess(res);
        },
        error: err => this._handleSavingError(err)
      });
  }

  _handleSavingError(err) {
    this.saving.set(false);
    let errorText = "";
    if (err.error) {
      const errorTitle = err.error?.message || "An error occurred";
      const errorList = err.error?.errors?.length > 0
        ? err.error.errors.map((str) =>
          str.replace(/\$\.(.*?):/, (_, key) =>
            this.form().items[key] ? `${this.form().items[key].label}: ` : ""
          )
        ).join("<br/>")
        : "";
      errorText = errorList ? `${errorTitle} <hr> ${errorList}` : errorTitle;
    } else {
      errorText = err.message || "An unknown error occurred";
    }
    this.toastService.show("Problem saving: " + errorText, { classname: 'bg-danger text-light' });
  }

  tabPostAction(index) {
    var curTab = this.filteredTabs()[index];
    if (curTab && curTab?.x?.post) {
      let postTxt = this.compileTpl(curTab?.x?.post, {})
      try {
        this._eval(this.entry().data, postTxt, this.form());
      } catch (e) { this.logService.log(`{form-${this.form().title}-onSave}-${e}`) }
    }
  }

  saveOnly = () => {
    this.executeSaveTask(() => {
      this.toastService.show(this.lang() == 'ms' ? "Entry berjaya disimpan" : "Entry saved successfully", { classname: 'bg-success text-light' });
    });
  }

  save = () => {
    this.executeSaveTask((res) => {
      this.entry.update(e => { this.replaceValue(e, res); return { ...e }; });
      
      if (this.form().onSave) {
        try { this.onSave(); } catch (e) { this.logService.log(`{form-${this.form().title}-onSave}-${e}`) }
      }
      
      this.toastService.show(this.lang() == 'ms' ? "Entry berjaya disimpan" : "Entry saved successfully", { classname: 'bg-success text-light' });

      if (!(this.form().x?.saveAndStay)) {
        if (this.asComp()) this.saved.emit(res);
        else this.router.navigate([this.preurl(), "form", this.form().id, "view"], { queryParams: { entryId: this.entry().id } });
      } else {
        this.updated.emit(res);
      }
    });
  }

  /** Runs the form's own save or submit for the assistant, returning why it was blocked. */
  runForAssistant = (action: 'save' | 'submit'): string | null => {
    if (this.loading() || this.invalidFacet() || this.formInactive() || !this.isAuthorized()) {
      return 'The form is still loading or you do not have access to it.';
    }
    if (this.saving() || this.submitting()) {
      return 'The form is already being saved.';
    }
    const invalid = !!this.entryForm()?.invalid;
    if (action === 'submit' && invalid) {
      return 'Fix the highlighted fields before submitting the form.';
    }
    if (action === 'save' && this.form()?.validateSave && invalid) {
      return 'Fix the highlighted fields before saving the form.';
    }
    if (action === 'submit') this.submit(false);
    else this.save();
    return null;
  };

  _save = (form) => {
    let userKey = this.user().email;
    if (form?.x?.userKey) {
      userKey = this.compileTpl(form?.x?.userKey, {})
    }

    if (form?.prev && !this.prevId()) {
      return throwError(() => new Error(this.lang() == 'ms' ? "Entri sebelumnya diperlukan" : "Previous entry is required"));
    }

    const privacy = privacyForForm(this.app()?.x?.leapPrivacyV1, form.id);
    let entry = this.entry();
    const consent = consentForNewEntry(privacy, entry.id, this.lang() === 'ms' ? 'ms' : 'en', this.privacyChoices());
    if (consent) {
      entry = { ...entry, privacyConsent: consent };
    }

    return saveWithPrivacy(consent, () => this.entryService.privacyCapabilities(),
      () => this.entryService.save(form.id, entry, this.prevId(), userKey)).pipe(
      tap({
        next: (e) => {
          this.entry.update(curr => { this.replaceValue(curr, e); return { ...curr }; });
          this.filterItems();
          this.linkFiles(e);
          this.entryForm().form.markAsPristine();
        }
      }), first()
    )
  }

  setPrivacyChoice(id: string, checked: boolean) {
    this.privacyChoices.update(choices => ({ ...choices, [id]: checked }));
  }

  openPrivacyNotice(content: TemplateRef<unknown>): void {
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, {
      backdrop: 'static', size: 'lg', ariaLabelledBy: this.scopeId() + '-privacy-heading'
    });
    this.privacyNoticeOpened.set(true);
  }

  linkFiles(e) {
    this.entryService.linkFiles(e.id, this.entryFiles(), this.user().email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => { });
  }

  preCheckStr(code, dataV?: any) {
    let res = undefined;
    try {
      if (!dataV) {
        dataV = this.entry().data;
      }
      res = this._prePassive(dataV, code);
    } catch (e) { this.logService.log(`{form-precheck}-:${code}:${e}`) }
    return !code || res;
  }

  timeoutList: any[] = [];
  _setTimeout = (functionRef, delay, ...param) => {
    let timeoutId = setTimeout(() => {
      functionRef();
      this.$digest$();
    }, delay, ...param)
    this.timeoutList.push(timeoutId);
  }

  intervalList: any[] = [];
  _setInterval = (functionRef, delay, ...param) => {
    let intervalId = setInterval(() => {
      functionRef();
      this.$digest$();
    }, delay, ...param)
    this.intervalList.push(intervalId);
  }

  evalAll(data) {
    this.watchList.forEach((value, key) => {
      data[key] = this.changeEval(data, value, key);
    })
  }

  evalAllSection(data, section) {
    this.watchListSection[section.code]?.forEach((value, key) => {
      data[key] = this.changeEval(data, value, section?.code + "." + key);
    })
  }

  changeEval(data, js, key?) {
    let res = undefined;
    try {
      res = this._eval(data, js, this.form());
    } catch (e) { this.logService.log(`{form-${this.form().id}:${key}-change}-${e}:${js}`) }
    return res;
  }

  $digest$ = () => {
    // Force signal emission for in-place object mutations done by user scripts ($['field'] = '...')
    this.entry.update(e => ({ ...e }));
    this.evalAll(this.entry().data);
    this.filterTabs();
    this.filterItems();
  }

  // async initForm(js, data, form, entryWrapper = this.entry()) {
  //   let res = undefined;
  //   let jsTxt = this.compileTpl(js, {})
  //   try {
  //     res = await this._eval(data, jsTxt, form, entryWrapper); 
  //   } catch (e) { this.logService.log(`{form-${this.form().title}-initForm}-${e}`) }
  //   this.filterTabs();
  //   this.filterItems();
  //   return res;
  // }

  async initForm(js, data, form, entryWrapper = this.entryProxy as any, additionalData: any = {}, sId: string = this.scopeId()) {
    let res = undefined;
    let jsTxt = this.compileTpl(js, additionalData, sId); 
    try {
      res = await this._eval(data, jsTxt, form, entryWrapper, additionalData); 
    } catch (e) { this.logService.log(`{form-${this.form().title}-initForm}-${e}`) }
    this.filterTabs();
    this.filterItems();
    return res;
  }

  loadScript = loadScript;
  log = (log) => this.logService.log(JSON.stringify(log));
  $toast$ = (content, opt) => this.toastService.show(content, opt);
  $q = (el) => document.querySelector(el);
  openNav = (opened: boolean) => {
    this.pageTitleService.open(opened);
  }

  private activeEvalMethods: any;

  getEvalContext = (entry: any, data: any, approval: any, form: any, includeActive: boolean = false, additionalData: any = {}) => {
    
    const targetForm = form || this.form();

    const passive = {
      $editable$: additionalData?.$editable$ ?? true,
      $app$: this.app(),
      $_: entry,
      $: data,
      $$_: approval,
      $$: Object.values(approval || {}).map((appr: any) => appr?.data),
      $prev$_: this.prevEntry,
      $prev$: entry?.prev,
      $user$: this.user(),
      $conf$: this.appConfig,
      $action$: this._action,
      // $el$: form?.items || this.form()?.items,
      // $el$: this.elProxy,
      $el$: this.getElProxy(targetForm),
      // $form$: form || this.form(),
      $form$: this.getFormProxy(targetForm),
      // though this._this is here, it will be overridden with additionalData in other part (ie: initForm)
      $this$: this._this,
      $param$: this.param(),
      $base$: this.base,
      $baseUrl$: this.baseUrl(),
      $baseApi$: this.baseApi,
      $ngForm$: this.entryForm(),
      $lookupList$: this.lookupProxy,
      dayjs,
      ServerDate,
      $token$: this.accessToken(),
      $file$: this.fileProxy,
      $activeIndex$: this._navIndex(),
    };

    if (!includeActive) return { ...passive, ...additionalData };

    return {
      ...passive,
      ...this.activeEvalMethods,
      $saveAndView$: () => {
        if (form && form.id !== this.form().id) return this.logService.log('Blocked $saveAndView$');
        this.save();
      },
      $save$: () => {
        if (form && form.id !== this.form().id) return this.logService.log('Blocked $save$');
        return this._save(form || this.form());
      },
      $submit$: (resubmit: boolean) => {
        if (form && form.id !== this.form().id) return this.logService.log('Blocked $submit$');
        this.submit(resubmit);
      },
      onInit: () => this.onInit && this.onInit(),
      onSave: () => this.onSave && this.onSave(),
      onSubmit: () => this.onSubmit && this.onSubmit(),
      onView: () => this.onView && this.onView(),
      ...additionalData
    };
  }

  private compiledEvalCache = new Map<string, Function>();

  // _eval = (data: any, v: string, form: any, entryWrapper = this.entryProxy as any) => {
  //   const bindings = this.getEvalContext(entryWrapper, data, entryWrapper?.approval, form, true, {});
  //   const argNames = Object.keys(bindings);
    
  //   const cacheKey = `${argNames.join(',')}_${v}`;
    
  //   let fn = this.compiledEvalCache.get(cacheKey);
  //   if (!fn) {
  //     fn = new Function(...argNames, `return ${v}`);
  //     this.compiledEvalCache.set(cacheKey, fn);
  //   }  
  //   return fn(...Object.values(bindings));
  // }

  _eval = (data: any, v: string, form: any, entryWrapper = this.entryProxy as any, additionalData: any = {}) => {
    // Pass additionalData into the context builder!
    const bindings = this.getEvalContext(entryWrapper, data, entryWrapper?.approval, form, true, additionalData);
    const argNames = Object.keys(bindings);
    
    const cacheKey = `${argNames.join(',')}_${v}`;
    
    let fn = this.compiledEvalCache.get(cacheKey);
    if (!fn) {
      fn = new Function(...argNames, `return ${v}`);
      this.compiledEvalCache.set(cacheKey, fn);
    }  
    return fn(...Object.values(bindings));
  }
    
  private prePassiveCache = new Map<string, Function>();
  _prePassive = (data: any, v: string): any => {
    if (!v) return undefined; 

    const bindings = this.getEvalContext(this.entry(), data, this.entry()?.approval, this.form(), false, {});
    const argNames = Object.keys(bindings);
    const argValues = Object.values(bindings);

    let fn = this.prePassiveCache.get(v);
    
    if (!fn) {
        fn = new Function(...argNames, `return ${v}`);
        this.prePassiveCache.set(v, fn);
    }

    return fn(...argValues); 
  }

  setAction = (action) => this._action = action;

  updateField = (entryId, value, callback, error) => {
    return lastValueFrom(this.entryService.updateField(entryId, value, this.form().appId)
      .pipe(
        tap({ next: callback, error: error }),
        tap(() => {
          this.$digest$();
          if (this.asComp()) {
            this.updated.emit(this.entry()); 
          }
        }),
        first()
      ));
  }

  updateLookup = (entryId, value, callback, error) => {
    return lastValueFrom(this.entryService.updateLookup(entryId, value, this.form().appId)
      .pipe(
        tap({ next: callback, error: error }),
        tap(() => this.filterItems()),
        first()
      ));
  }

  collapseSection(section){
    if (!section.x) {
      section.x = {};
    }
    section.x.collapsed = !section.x.collapsed;
  }

  editChildData: any;
  editChildItems: any;
  editChild(content, section, data, isNew) {
    this.editChildData = data;
    this.editChildItems = { section: section }

    this.editChildData['$index'] ??= this.entry().data[section.code] ? this.entry().data[section.code].length : 0;

    this.filterChildItems(data, section);

    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(res => {
        if (res) {
          this.entry.update(e => {
            if (isNew) {
              if (!e.data[section.code]) {
                e.data[section.code] = []
              }
              e.data[section.code].push(res);
            } else {
              const index = res.__index;
              e.data[section.code][index] = res;
            }
            return { ...e };
          });
        }
        this.entryForm().form.markAsDirty();
        this.evalAll(this.entry().data);
        this.filterItems();
      }, err => { });
  }

  removeChild(section, $index) {
    if (section.confirmable) {
      if (confirm(this.lang() == 'ms' ? "Anda pasti untuk menghapus data ini?" : "Are you sure you want to remove this data?")) {
        this.entry.update(e => {
          e.data[section.code].splice($index, 1);
          return { ...e };
        });
        this.entryForm().form.markAsDirty();
      }
    } else {
      this.entry.update(e => {
        e.data[section.code].splice($index, 1);
        return { ...e };
      });
      this.entryForm().form.markAsDirty();
    }
    this.$digest$();
  }

  onFileClear($event, data, f, evalEntryData, index, index_child) {
    var fileList = f.subType.indexOf('multi') > -1 ? $event : [$event];
    this.entryService.deleteAttachment($event)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(res => {
        this.uploadProgress.update((currentProgress) => {
          const { [f.code + (index ?? '') + (index_child ?? '')]: _, ...updatedProgress } = currentProgress;
          return updatedProgress;
        });
        this.fieldChange($event, data, f, evalEntryData);
        
        this.entryFiles.update(ef => {
          fileList.forEach(file => {
            const idx = ef.indexOf(file);
            if(idx > -1) ef.splice(idx, 1);
          });
          return [...ef];
        });

        this.filesMap.update(fm => {
          fileList.forEach(file => delete fm[file]);
          return { ...fm };
        });

        if (this.entry()?.id) {
          this.updateField(this.entry().id, { [f.code]: null }, () => {
            this.toastService.show(this.lang() == 'ms' ? "Fail berjaya dibuang" : "File successfully removed", { classname: 'bg-success text-light' });
          }, err => {
            this.toastService.show(this.lang() == 'ms' ? "Fail tidak berjaya dibuang" : "File removal failed", { classname: 'bg-danger text-light' });
          });
        }
      });
  }

  entryFiles = signal<any[]>([]);
  uploadProgress = signal<any>({});

  onUpload(fileList, data, f, evalEntryData, index, index_child) {

    if (fileList && fileList.length) {
      var totalSize = fileList.reduce((total, i) => total + i.size, 0);
      var progressSize = 0;
      if (['image', 'imagemulti'].indexOf(f.subType) > -1) {

        if (f.subType == 'imagemulti') {
          var list = [];
          for (var i = 0; i < fileList.length; i++) {
            let file = fileList[i];
            resizeImage({
              file: file,
              maxSize: f.v.max
            }).then(resizedImage => {
              let filename = this.generateFilename(file, f);
              this.entryService.uploadAttachment(resizedImage, f.id, f.x?.bucket, this.form().appId, filename)
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe({
                  next: res => {
                    this.processUpload(res, data, fileList, evalEntryData, progressSize, f, totalSize, index, index_child, true, list);
                  }, error: err => {
                    this.toastService.show(this.lang() == 'ms' ? "File tidak berjaya dimuatnaik" : "File upload failed", { classname: 'bg-danger text-light' }); 
                    console.error(err);
                  }
                })
            }).catch((err) => {
              console.error(err);
            });
          }
        } else {
          resizeImage({
            file: fileList[0],
            maxSize: f.v.max
          }).then(resizedImage => {
            let filename = this.generateFilename(fileList[0], f);
            this.entryService.uploadAttachment(resizedImage, f.id, f.x?.bucket, this.form().appId, filename)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: res => {
                  this.processUpload(res, data, fileList, evalEntryData, progressSize, f, totalSize, index, index_child, false, list);
                }, error: err => {
                  this.toastService.show(this.lang() == 'ms' ? "File tidak berjaya dimuatnaik" : "File upload failed", { classname: 'bg-danger text-light' }); 
                }
              })
          }).catch((err) => {
            console.error(err);
          });
        }
      } else {
        if (f.subType == 'othermulti') {
          var list = [];
          for (var i = 0; i < fileList.length; i++) {
            var file = fileList[i];
            if (f.v.max && file.size > f.v.max * 1024 * 1024) {
              return;
            }
            let filename = this.generateFilename(file, f);
            this.entryService.uploadAttachment(file, f.id, f.x?.bucket, this.form().appId, filename)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: res => {
                  this.processUpload(res, data, fileList, evalEntryData, progressSize, f, totalSize, index, index_child, true, list);
                },
                error: err => {
                  this.toastService.show(this.lang() == 'ms' ? "File tidak berjaya dimuatnaik" : "File upload failed", { classname: 'bg-danger text-light' }); 
                }
              })
          }
        } else {
          var file = fileList[0];
          if (f.v.max && file.size > f.v.max * 1024 * 1024) {
            return;
          }
          let filename = this.generateFilename(file, f);
          this.entryService.uploadAttachment(file, f.id, f.x?.bucket, this.form().appId, filename)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: res => {
                this.processUpload(res, data, fileList, evalEntryData, progressSize, f, totalSize, index, index_child, false, list);
              },
              error: err => {
                this.uploadProgress.update(curr => ({ ...curr, [f.code + (index ?? '') + (index_child ?? '')]: 0 }));
                this.toastService.show(this.lang() == 'ms' ? "File tidak berjaya dimuatnaik" : "File upload failed", { classname: 'bg-danger text-light' }); 
              }
            })
        }
      }
    }
  }

  private generateFilename(file: File, f: any): string {
    let filename = file.name;
    if (f.x?.filenameTpl && f.x?.bucket) {
      let ext = getFileExt(filename);
      filename = this.compileTpl(f.x?.filenameTpl, { $unique$: Date.now(), $file$: file }) + ext;
    }
    return filename;
  }

  processUpload(res, data, fileList, evalEntryData, progressSize, f, totalSize, index, index_child, multi, list) {
    if (res.type === HttpEventType.UploadProgress) {
      progressSize = res.loaded;
      this.uploadProgress.update(curr => ({ ...curr, [f.code + (index ?? '') + (index_child ?? '')]: Math.max(10, Math.round(100 * progressSize / totalSize)) }));
    } else if (res instanceof HttpResponse) {
      if (res.body?.success) {
        this.uploadProgress.update(curr => ({ ...curr, [f.code + (index ?? '') + (index_child ?? '')]: 100 }));
        if (multi) {
          list.push(res.body.fileUrl)
          data[f.code] = list
        } else {
          data[f.code] = res.body.fileUrl;
        }
        
        this.filesMap.update(fm => ({ ...fm, [res.body.fileUrl]: res.body }));
        this.fieldChange(fileList, data, f, evalEntryData);
        this.entryFiles.update(ef => [...ef, res.body.fileUrl]);

        if (f.x?.extractor) {
          this.extractData(f, f.x?.extractor, [res.body.fileUrl], null, data, index);
        }
        if (f.x?.imgcls) {
          this.imgclsData(f, f.x?.imgcls, [res.body.fileUrl], data, index);
        }
      } else {
        this.toastService.show(res.body?.message, { classname: 'bg-danger text-light' });
      }
    }
  }


  onBlur($event, data, field, section, index) {
    if (field.x?.extractor) {
      this.extractData(field, field.x?.extractor, [], data[field.code], data, index);
    }
  }

  editLookupItem: any = {};
  editLookupEntryData: any = {};
  editLookupEntry(content, field, entryData, value) {
    this.lookupService.getLookup(field.dataSource)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(lookup => {
        this.editLookupItem = lookup;
        this.editLookupEntryData = value;
        history.pushState(null, null, window.location.href);
        this.modalService.open(content, { backdrop: 'static' })
          .result.then(data => {
            if (lookup.x?.codeHidden) {
              data.code = data.name
            }
            this.lookupService.saveEntry(lookup.id, data)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: (res) => {
                  this.getLookup(field.code, field.dataSourceInit, entryData, true);
                  if (['select', 'radio', 'checkboxOption'].includes(field.type)) {
                    if (field.subType === 'multiple' || field.type === 'checkboxOption') {
                      entryData[field.code] ??= [];
                      entryData[field.code].push(res);
                    } else {
                      entryData[field.code] = res;
                    }
                  }
                  this.toastService.show(this.lang() == 'ms' ? "Entri berjaya disimpan" : "Entry successfully saved", { classname: 'bg-success text-light' });
                }, error: (err) => {
                  this.toastService.show(this.lang() == 'ms' ? "Entri tidak berjaya disimpan" : "Entry saving failed", { classname: 'bg-danger text-light' });
                }
              })
          }, res => { })
      })
  }

  extractLoading = signal<any>({});
  extractData(field, cognaId, docList, text, data, index) {
    this.extractLoading.update(curr => ({ ...curr, [field.code + (index ?? '')]: true }));
    this.runService.cognaExtract(cognaId, text, docList, false, this.user().email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          var rval = res[0];
          delete rval[field.code];
          data = deepMerge(data, rval);
          this.evalAll(data);
          this.filterItems();
          this.extractLoading.update(curr => ({ ...curr, [field.code + (index ?? '')]: false }));
        },
        error: err => {
          this.extractLoading.update(curr => ({ ...curr, [field.code + (index ?? '')]: false }));
        }
      });
  }

  imgclsLoading = signal<any>({})
  imgclsVal: any = {}
  imgclsModel: any = {}
  imgclsData(field, cognaId, docList, data, indexChild) {
    this.imgclsLoading.update(curr => ({ ...curr, [field.code + (indexChild ?? '')]: true }));
    this.runService.cognaImgCls(cognaId, docList, false, this.user().email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          let txtList = [];
          Object.keys(res).forEach(k => {
            let txt = ""
            txt += k + "\n"
            res[k].forEach((pred, index) => {
              txt += ((index + 1) + ") " + pred.desc + " (" + pred.score + ")\n");
            })
            txtList.push(txt);
          })
          data[field.x?.imgclsTarget] = txtList.join("\n\n");
          this._this[field.code + (indexChild ?? '')] = { imgcls: res }
          this.filterItems();
          this.imgclsLoading.update(curr => ({ ...curr, [field.code + (indexChild ?? '')]: false }));
          if (field?.v?.imgcls) {
            var imgclsres = Object.values(res).map(predictions => predictions.map(prediction => prediction.desc).join(",")).join(",");
            this.imgclsVal[field.code + (indexChild ?? '')] = (imgclsres ?? '').includes(field?.v?.imgcls) ? true : false;
          }
        },
        error: err => {
          this.imgclsLoading.update(curr => ({ ...curr, [field.code + (indexChild ?? '')]: false }));
        }
      });
  }

  // compileTpl = (code, additionalData) => {
  //   let obj = Object.assign(additionalData, {
  //     $user$: this.user(), $: this.entry()?.data, $_: this.entry(),
  //     $prev$: this.entry()?.prev, $base$: this.base, $baseUrl$: this.baseUrl(), $baseApi$: this.baseApi,
  //     $this$: this._this, $param$: this._param, $ngForm$: this.entryForm()
  //   });
  //   return compileTpl(code, obj, this.scopeId())
  // }

  compileTpl = (code: string, additionalData: any = {}, sId: string = this.scopeId()) => {
    let obj = Object.assign({
      $user$: this.user(), $: this.entry()?.data, $_: this.entryProxy,
      $prev$: this.entry()?.prev, $base$: this.base, $baseUrl$: this.baseUrl(), $baseApi$: this.baseApi,
      $this$: this._this, $param$: this._param, $ngForm$: this.entryForm()
    }, additionalData); // <-- additionalData overrides defaults here!
    
    // Safely binds the dynamic key using whichever $this$ won the merge
    obj[`_this_${sId}`] = obj.$this$;
    obj['_conf'] = this.appConfig;
    
    return compileTpl(code, obj, sId);
  }

  // reorder(items, index, op) {
  //   items[index + op].altClass = 'swapStart';
  //   items[index].altClass = 'swapStart';
  //   this.$digest$();

  //   items.forEach((i, $index) => {
  //     i.sortOrder = $index;
  //   }); 

  //   const temp = { ...items[index + op] };
  //   var tempSortOrder = items[index + op].sortOrder;
  //   items[index + op].sortOrder = items[index].sortOrder;
  //   items[index + op] = Object.assign({}, items[index]); 

  //   items[index].sortOrder = tempSortOrder;
  //   items[index] = temp;
  //   setTimeout(() => {
  //     items[index + op].altClass = 'swapEnd';
  //     items[index].altClass = 'swapEnd';
  //     this.$digest$();
  //   }, 500);
  // }

  reorder(items, index, op) {
    // 1. Mark elements for animation
    this.entry.update(e => {
      items[index + op].altClass = 'swapStart';
      items[index].altClass = 'swapStart';
      return { ...e };
    });
    this.filterItems(); // Update UI instantly

    // 2. Perform the swap immutably
    this.entry.update(e => {
      const targetIndex = index + op;
      
      // Preserve sort orders
      const tempSortOrder = items[targetIndex].sortOrder;
      items[targetIndex].sortOrder = items[index].sortOrder;
      items[index].sortOrder = tempSortOrder;

      // Swap the objects in the array
      const temp = items[targetIndex];
      items[targetIndex] = items[index];
      items[index] = temp;
      
      // Re-apply index tracking
      items.forEach((i, $index) => i.sortOrder = $index);

      return { ...e };
    });
    this.filterItems();

    // 3. Complete animation
    setTimeout(() => {
      this.entry.update(e => {
        items[index + op].altClass = 'swapEnd';
        items[index].altClass = 'swapEnd';
        return { ...e };
      });
      this.filterItems();
    }, 500);
  }

  buildCompileData(dataContext: any, formRef: NgForm) {
    return { 
      $app$: this.app(), 
      $_: this.entry(), 
      $: dataContext, 
      $$_: {}, 
      $$: {}, 
      $prev$: this.entry()?.prev, 
      $user$: this.user(), 
      $conf$: this.appConfig, 
      $action$: this._action, 
      $el$: this.form()?.items, 
      $form$: this.form(), 
      $this$: this._this, 
      $param$: this._param, 
      $base$: this.base, 
      $baseUrl$: this.baseUrl(), 
      $baseApi$: this.baseApi, 
      $ngForm$: formRef, // <--- Passed from template to guarantee it exists!
      $lookupList$: this.lookup(), 
      dayjs: dayjs, 
      ServerDate: ServerDate, 
      $token$: this.accessToken(), 
      $file$: this.filesMap(), 
      $activeIndex$: this._navIndex(), 
      timestamp: this.timestamp() 
    };
  }

  replaceValue = (target: any, source: any) => {
    if (!target) return source;
    if (!source) return target;

    const originalDataRef = target.data || {};

    if (source.data) {
      Object.assign(originalDataRef, source.data);
    }

    Object.assign(target, source);

    target.data = originalDataRef;
    
    return target;
  };

  private buildReactiveProxy(
    getter: (prop: string) => any, 
    setter: (prop: string, value: any) => void,
    deleter?: (prop: string) => void
  ) {
    return new Proxy({}, {
      get: (target, prop) => {
        if (typeof prop !== 'string') return Reflect.get(target, prop);
        return getter(prop);
      },
      set: (target, prop, value) => {
        if (typeof prop !== 'string') return Reflect.set(target, prop, value);
        setter(prop, value);
        return true;
      },
      deleteProperty: (target, prop) => {
        if (typeof prop !== 'string') return Reflect.deleteProperty(target, prop);
        if (deleter) {
          deleter(prop);
        }
        return true;
      }
    });
  }

  private setupWindowProxy(currentKey: string, newKey: string, proxyObj: any): string {
    // 1. Clean up old window key if it changed, ensuring we only delete our own instance
    if (currentKey && currentKey !== newKey) {
      if ((window as any)[currentKey] === proxyObj) {
        Reflect.deleteProperty(window, currentKey);
      }
    }

    // 2. Clear out the proxy object's existing keys
    Object.keys(proxyObj).forEach(key => delete proxyObj[key]);

    // 3. Define the new key on the global window object
    Reflect.defineProperty(window, newKey, {
      get: () => proxyObj,
      configurable: true,
    });

    return newKey; // Return the new key so we can save it to the component state
  }

  private cleanupWindowProxy(windowKey: string, proxyObj: any) {
    // Safely delete the window property on component destroy
    if (windowKey && (window as any)[windowKey] === proxyObj) {
      const deleted = Reflect.deleteProperty(window, windowKey);
      if (!deleted) {
        (window as any)[windowKey] = undefined; // Fallback for older browsers
      }
    }
  }

  canDeactivate() {
    return !(this.form()?.x?.askNavigate && this.entryForm()?.dirty); 
  }

  ngOnDestroy() {
    Object.keys(this.liveSubscription).forEach(key => this.liveSubscription[key].unsubscribe());
    this.intervalList.forEach(i => clearInterval(i));
    this.timeoutList.forEach(i => clearTimeout(i));
    this.rcognaSubject.unsubscribe();
    this.valueUpdate.unsubscribe();

    if (this.popStateSubscription) {
      this.popStateSubscription();
    }

    // DRY Cleanup!
    this.cleanupWindowProxy(this.windowKey, this._this);
    this.cleanupWindowProxy(this.prevWindowKey, this._thisPrev);

  }
}
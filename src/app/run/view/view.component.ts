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

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, computed, effect, forwardRef, inject, input, output, signal, viewChild, untracked, Signal } from '@angular/core';
import { UserService } from '../../_shared/service/user.service';
import { NgbAccordionDirective, NgbModal, NgbNav } from '@ng-bootstrap/ng-bootstrap';
import { RouterLink } from '@angular/router';
import { base, baseApi } from '../../_shared/constant.service';
import { UtilityService } from '../../_shared/service/utility.service';
import { HttpClient, HttpEventType, HttpResponse } from '@angular/common/http';
import { ToastService } from '../../_shared/service/toast-service';
import { LogService } from '../../_shared/service/log.service';
import { catchError, first, map, share, switchMap, tap } from 'rxjs/operators';
import { ServerDate, btoaUTF, compileTpl, createProxy, deepEqual, deepMerge, getFileExt, hashObject, loadScript, resizeImage } from '../../_shared/utils';
import dayjs from 'dayjs';
import { echartsUsedIn, getEcharts, loadEcharts } from '../../_shared/echarts-loader';
import { KeyValue, NgClass, DatePipe, KeyValuePipe, JsonPipe } from '@angular/common';
import { from, lastValueFrom, Observable, of, Subscription } from 'rxjs';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { InitDirective } from '../_directive/init.directive';
import { FormsModule, NgModel } from '@angular/forms';
import { FieldEditComponent } from '../_component/field-edit-myds-ifta/field-edit.component';
import { FieldViewComponent } from '../_component/field-view.component';
import { FormViewComponent } from '../_component/form-view.component';
import { PageTitleComponent } from '../_component/page-title.component';
import { EntryService } from '../_service/entry.service';
import { LookupService } from '../_service/lookup.service';
import { RunService } from '../_service/run.service';
import { PageTitleService } from '../../_shared/service/page-title-service';
import { ListComponent } from '../list/list.component';
import { ScreenComponent } from '../screen/screen.component';
import { UserAssistantUpdatesService } from '../user-assistant/user-assistant-updates.service';

@Component({
    selector: 'app-view',
    templateUrl: './view.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush, // mcm ok
    styleUrls: ['./view.component.scss'],
    imports: [PageTitleComponent, FormsModule, FormViewComponent, NgClass, InitDirective,
      FieldEditComponent, FaIconComponent, FieldViewComponent, RouterLink, DatePipe, KeyValuePipe,
      forwardRef(() => ListComponent), ScreenComponent]
})
export class ViewComponent implements OnInit, OnDestroy {

  private userService = inject(UserService);
  private modalService = inject(NgbModal);
  private entryService = inject(EntryService);
  private lookupService = inject(LookupService);
  private runService = inject(RunService);
  private utilityService = inject(UtilityService);
  private http = inject(HttpClient);
  private toastService = inject(ToastService);
  private logService = inject(LogService);
  private cdr = inject(ChangeDetectorRef);
  private pageTitleService = inject(PageTitleService);
  private assistantUpdates = inject(UserAssistantUpdatesService);
  private destroyRef = inject(DestroyRef);

  lookupIds: any[];
  user = computed<any>(() => this.runService.$user());
  baseApi: string = baseApi;
  base: string = base;
  prevEntry: any = createProxy({ data: {} }, () => this.cdr.markForCheck());
  
  entry: any = createProxy({ data: {} }, () => this.cdr.markForCheck());
  form = signal<any>({ tiers: [] });

  appId: number;
  entryId = input<number>();
  _entryId: number;

  formId = input<number>();
  _formId: number;
  asComp = input<boolean>();
  action = input<string>();
  approved = output<any>()
  closed = output<any>();
  submitted = output<any>();
  isEmpty = (inputObject) => inputObject && Object.keys(inputObject).length === 0;
  param = input<any>({});
  _param: any = {};
  app = computed<any>(() => this.runService.$app());
  lang = computed(() => this.app().x?.lang);
  angularLocale = computed(() => this.lang() === 'ms' ? 'ms-MY' : 'en-US');
  baseUrl = computed<string>(() => this.runService.$baseUrl());
  preurl = computed<string>(() => this.runService.$preurl());
  accessToken = computed<string>(() => this.userService.getToken());

  navIndex = input<number>(0);
  _navIndex = signal<number>(0);

  hideTitle = input<boolean>(false);

  offline = signal<boolean>(false);

  prevSignalKey: string = '';

  // appConfig: any = this.runService.appConfig;
  get appConfig(): any {
    return this.runService.appConfig;
  }

  // scopeId = computed<string>(() => "form_"+this.formId()+'_'+this.action());
  scopeId = computed<string>(() => {
    const action = this.action() || '';
    const sanitizedAction = action
      .replace(/[^a-zA-Z0-9_]/g, '_')  // Replace non-alphanumeric with underscore
      .replace(/^[0-9]/, '_$&')        // Prefix numbers with underscore
      .replace(/_+/g, '_')             // Replace multiple underscores with single
      .replace(/^_|_$/g, '');          // Remove leading/trailing underscores
    
    return `form_${this.formId()}_${sanitizedAction}`;
  });

  filesMap: any = {}
  liveSubscription: any = {};

  
  dayjs = dayjs;
  ServerDate = ServerDate;

  constructor() {
    this.destroyRef.onDestroy(this.assistantUpdates.registerFormContext((formId, action) => {
      if (this.asComp() || Number(this.formId()) !== formId || action !== 'view') return null;
      return { authorized: !this.loading() && this.isAuthorized(), entryId: this.entry?.id ?? null };
    }));
    this.utilityService.testOnline$().subscribe(online => this.offline.set(!online));

    effect(() => {

      if (this.formId() && this._formId != this.formId()){
        this.getLookupIdList(this.formId());
      }

      this._entryId = this.entryId();
      this._formId = this.formId();

      const key = `${this._formId}|${this._entryId}|${this.user()?.email}`;

      if (this._formId && this.user() && (this.prevSignalKey != key || !deepEqual(this._param, this.param()))){ // kadang2 without entryId and use param instead
        this.prevSignalKey = key;
        this._param = this.param();
        this.getForm(this._formId, this._entryId);
      }

      this._navIndex.set(this.navIndex());
    })
  }

  
  ngOnInit() {
    // this.appConfig = this.runService.appConfig;
    this.timestamp.set(Date.now());
  }

  appr: any = {}; // placeholder for approval form data
  loading = signal<boolean>(true);

  // Caches parameters for <app-list> and <app-screen>
  listScreenParams = signal<Record<string, any>>({});

  // Caches context data for <field-edit> and <field-view>
  tierFieldContexts = signal<Record<string, any>>({});

  filterSection = (sectionList, type, tab) => sectionList && sectionList.filter(s => type.indexOf(s.type) > -1 && (!tab || s.parent == tab));

  preCheckStr(code, dataV?: any) {
    let res = undefined;
    try {
      if (!dataV) {
        dataV = this.entry.data;
      }
      res = this._pre(dataV, code);
    } catch (e) { this.logService.log(`{view-precheckStr}-:${code}:${e}`) }
    return !code || res;
  }

  preCheckAppr(code, appr: any) { // approval object, ie: {data:{}}
    let res = undefined;
    try {
      res = this._preAppr(appr, code);
    } catch (e) { this.logService.log(`{view-${code}-precheckAppr}-${e}`) }
    return !code || res;
  }

  getQrURL(code: string){
    return baseApi + '/form/qr?code=' + encodeURIComponent(code);
  }

  watchList = new Map();
  watchListSection: any = {};
  evalAllApproval(appr) { // should be {data:{}} structure, ie: approval, entry
    this.watchList.forEach((value, key) => {
      if (!appr) {
        appr = { data: {} }
      }
      appr.data[key] = this.changeEval(this.entry, this.entry?.data, appr, value);
    })
  }

  // evalAllSection(entry, data, appr, section) {
  //   this.watchListSection[section.code].forEach((value, key) => {
  //     data[key] = this.changeEval(entry, data, appr, value);
  //   })
  // }

  timestamp = signal<number>(0);

  changeEval(entry, data, appr, js) {
    let res;
    try {
      res = this._eval(entry, data, appr, js, this.form());
    } catch (e) { this.logService.log(`{view-${this.form().title}-changeEval}-${e}`) }
    return res;
  }

  lookup: any = {};

  lookupKey: any = {};

  getLookupIdList(id: number) {
    this.lookupService.getInForm(id, ['approval'])
      .subscribe(res => {
        this.lookupIds = res;
        this.lookupIds.forEach((key) => {
          this.lookupKey[key.code] = {
            ds: key.dataSource,
            type: key.type,
            dsInit: key.dataSourceInit
          }
          if (['select', 'text'].indexOf(res.type) == -1) {
            this.getLookup(key.code, {}, key.dataSourceInit);
          }
        });
      });
  }

  lookupLoading: any = {}
  lookupDataObs: any = {}

  private activeLookupSubs = new Map<string, Subscription>();
  _getLookup = (code, param, cb?, err?) => {
    if (code) {
      // 1. Cancel previous pending search for this specific dropdown
      if (this.activeLookupSubs.has(code)) {
        this.activeLookupSubs.get(code).unsubscribe();
      }

      this.lookupLoading[code] = true;
      const sub = this._getLookupObs(code, param, cb, err)
        .subscribe({
          next: res => {
            this.lookup[code] = res;
            this.lookupLoading[code] = false;
          }, error: err => {
            this.lookupLoading[code] = false;
          }
        })
      this.activeLookupSubs.set(code, sub);
    }
  }

  _getLookupObs(code, param, cb?, err?): Observable<any> {

    var cacheId = 'key_' + btoaUTF(this.lookupKey[code].ds + hashObject(param ?? {}), null);
    // masalah nya loading ialah async... so, mun simultaneous load, cache blom diset
    // bleh consider cache observable instead of result.
    // tp bila pake observable.. request dipolah on subscribe();
    // settle with share()
    if (this.lookupDataObs[cacheId]) {
      return this.lookupDataObs[cacheId]
    }
    // start loading
    if (this.lookupKey[code].type == 'modelPicker') {
      param = Object.assign(param || {}, { email: this.user().email });
      this.lookupDataObs[cacheId] = this.entryService.getListByDatasetData(this.lookupKey[code].ds, param ? param : null)
        .pipe(
          tap({ next: cb, error: err }), first(), share()
        )
    } else {
      param = Object.assign(param || {}, {});
      this.lookupDataObs[cacheId] = this.lookupService.getByKey(this.lookupKey[code].ds, param ? param : null)
        .pipe(
          tap({ next: cb, error: err }), first(),
          map((res: any) => res.content), share()
        )
    }
    return this.lookupDataObs[cacheId];
  }


  // need appr data sebab perlu eval dgn appr value via $$.
  getLookup = (code, appr?, dsInit?: string) => {
    let param = null;
    try {
      param = this._eval(this.entry, this.entry.data, appr, dsInit, this.form());
    } catch (e) { this.logService.log(`view-{${code}-dsInit}-${e}`) }

    if (code && this.lookupKey[code]) {
      this._getLookup(code, param);
    }
  }

  getLookupSearch = (event, code, appr, dsInit: string) => {
    if (dsInit.indexOf('$search$') > -1) {
      dsInit = dsInit.replace('$search$', event.term);
      this.getLookup(code, appr, dsInit);
    }
  }

  $toast$ = (content, opt) => this.toastService.show(content, opt);

  // httpGet = this.runService.httpGet;
  // httpPost = this.runService.httpPost;
  // endpointGet = (code, params, callback, error) => this.runService.endpointGet(code, this.form().appId, params, callback, error)
  // must run digest/filterItems to ensure rerun pre..
  httpGet = (url, callback, error) => lastValueFrom(this.runService.httpGet(url, callback, error).pipe(tap(() => this.$digest$())));
  httpPost = (url, body, callback, error) => lastValueFrom(this.runService.httpPost(url, body, callback, error).pipe(tap(() => this.$digest$())));
  endpointGet = (code, params, callback, error) => lastValueFrom(this.runService.endpointGet(code, this.form().appId, params, callback, error).pipe(tap(() => this.$digest$())))
  
  uploadFile = (obj, callback, error) => lastValueFrom(this.entryService.uploadAttachmentOnce(obj.file, obj.itemId, obj.bucketId, this.app()?.id, obj.file.name)
    .pipe(tap({ next: callback, error: error }), first()));



  loadScript = loadScript;

  private digestTimer: any;

  $digest$ = () => {
    // Clear any pending digests
    if (this.digestTimer) {
      clearTimeout(this.digestTimer);
    }
    
    // Schedule the digest for the next tick
    this.digestTimer = setTimeout(() => {
      this.timestamp.set(Date.now()); // setting new value for timestamp will force effect in field-view
      // 2. Pre-calculate all template objects
      this.buildTemplateContexts();

      this.cdr.detectChanges();
    }, 0); // 0ms delay moves it outside the current synchronous cycle
  }

  readonly navOutlet = viewChild<NgbNav | NgbAccordionDirective>('nav');
  setActive = (index) => {
    this._navIndex.set(index);
    const navOutlet = this.navOutlet();
    if (navOutlet instanceof NgbNav) {
      navOutlet.select('view' + index);
    } else if (navOutlet instanceof NgbAccordionDirective) {
      navOutlet.expand('view' + index);
    }
  }

  updateField = (entryId, value, callback, error) => {
    return lastValueFrom(this.entryService.updateField(entryId, value, this.form().appId)
      .pipe(
        // tap({ next: callback, error: error }),
        tap({
          next: (res: any) => {
            if (res?.id == this.entry?.id) {
              this.entry = deepMerge(this.entry, res);
            }
            if (callback) {
              callback();
            }
          }, error: error
        }),
        first()
      ));
  }

  updateLookup = (entryId, value, callback, error) => {
    return lastValueFrom(this.entryService.updateLookup(entryId, value, this.form().appId)
      .pipe(
        tap({ next: callback, error: error }), first()
      ));
  }

  dsChanged(ev: any, appr, fieldCode: string) {
    this._this[fieldCode] = ev;
    this.fieldChange(ev, appr, this.form().items[fieldCode], false);
  }

  fieldChange($event, appr, f, section) { // appr should be {data:{}} structure, ie: approval, entry
    if (f.post) {
      this._eval(this.entry, this.entry?.data, appr, f.post, this.form())
    }
    // if (!section) {
      this.evalAllApproval(appr);
    // } else {
    //   this.evalAllSection(appr.data, section);
    //   this.evalAll(this.entry)
    // }
    // this.evalAll(appr);
    this.$digest$();
  }

  log = (log) => this.logService.log(JSON.stringify(log));

  elMap: any = {}

  $q = (el) => {
    if (!this.elMap[el]) {
      this.elMap[el] = document.querySelector(el);
    }
    return this.elMap[el];
  }

  openNav = (opened: boolean) => {
    this.pageTitleService.open(opened);
  }

  getKeys(obj: any): string[] {
    return obj ? Object.keys(obj) : [];
  }


  _this: any = createProxy({}, () => this.$digest$());
  
  _thisPrev: any = createProxy({}, () => this.$digest$());

  getEvalContext = (entry: any, data: any, appr: any, form: any, includeActive: boolean = false, additionalData: any = {}) => {

    let passive = {
      // READ ONLY CONTEXT
      $editable$: Boolean(appr?.$editable$ || additionalData?.$editable$),
      // CAN BE USED IN TEMPLATE
      $app$: this.app(),
      // $screen$: this.screen,
      $_: entry,
      $: data,
      $$_: appr ?? {},
      $$: appr?.data ?? {},
      $prev$_: this.prevEntry,
      $prev$: entry?.prev,
      $user$: this.user(),
      $conf$: this.appConfig,

      $action$: this.action(),

      $el$: form?.items || this.form()?.items,
      $form$: form || this.form(),
      $this$: this._this,

      $param$: this.param(),

      $base$: this.base,
      $baseUrl$: this.baseUrl(),
      $baseApi$: this.baseApi,        
      // $ngForm$: this.entryForm(),
      $lookupList$: this.lookup,

      dayjs,
      ServerDate,
      $token$: this.accessToken(),
      $file$: this.filesMap,
      $activeIndex$: this._navIndex(),
    }
    
    let active = {
      $log$: this.log,
      $lookup$: this._getLookup,
      $http$: this.httpGet,
      $post$: this.httpPost,
      $upload$: this.uploadFile,
      $endpoint$: this.endpointGet,
      setTimeout: this._setTimeout,
      setInterval: this._setInterval,
      $digest$: this.$digest$,

      // $saveAndView$: this.save,
      // $save$: () => this._save(this.entry, form || this.form()),
      // $submit$: (resubmit: boolean) => this.submit(resubmit, this.entry, form || this.form()),
      $save$: () => {
        if (entry !== this.entry) return this.logService.log('Blocked $save$ from historical context');
        return this._save(this.entry, form || this.form());
      },
      $submit$: (resubmit: boolean) => {
        if (entry !== this.entry) return this.logService.log('Blocked $submit$ from historical context');
        this.submit(resubmit, this.entry, form || this.form());
      },
      
      $loadjs$: this.loadScript,
      $activate$: this.setActive,
      $toast$: this.$toast$,
      $update$: this.updateField,
      $updateLookup$: this.updateLookup,

      // Resolved lazily: the module is fetched only for forms that use echarts.
      get echarts() { return getEcharts(); },

      $live$: this.runService?.$live$(this.liveSubscription, this.$digest$),
      $merge$: deepMerge,
      $web$: this.runService.web,

      onInit: this.onInit,
      onSave: this.onSave,
      onSubmit: this.onSubmit,
      onView: this.onView,
      // $go: this.goObj,
      // $popup: this.popObj, 
      $q$: this.$q,
      $showNav$: this.openNav,
    };

    return includeActive ? {...passive, ...active, ...additionalData} : {...passive, ...additionalData};
  }

// Cache for compiled dynamic functions to drastically improve Change Detection performance
  private compiledFuncCache = new Map<string, Function>();

  _eval = (entry: any, data: any, appr: any, v: string, form: any) => { 
    const bindings = this.getEvalContext(entry, data, appr, form, true, {});
    const argNames  = Object.keys(bindings);
    
    const cacheKey = `${argNames.join(',')}_${v}`;
    let fn = this.compiledFuncCache.get(cacheKey);
    if (!fn) {
      fn = new Function(...argNames, `return ${v}`);
      this.compiledFuncCache.set(cacheKey, fn);
    }
    
    return fn(...Object.values(bindings));
  }

  _pre = (data: any, v: string) => { 
    const bindings = this.getEvalContext(this.entry, data, this.entry.approval, this.form(), false, {});
    const argNames  = Object.keys(bindings);
    
    const cacheKey = `${argNames.join(',')}_${v}`;
    let fn = this.compiledFuncCache.get(cacheKey);
    if (!fn) {
      fn = new Function(...argNames, `return ${v}`);
      this.compiledFuncCache.set(cacheKey, fn);
    }
    
    return fn(...Object.values(bindings));
  }

  _preAppr = (appr: any, v: string) => { 
    const bindings = this.getEvalContext(this.entry, this.entry?.data, appr, this.form(), false, {});
    const argNames  = Object.keys(bindings);
    
    const cacheKey = `${argNames.join(',')}_${v}`;
    let fn = this.compiledFuncCache.get(cacheKey);
    if (!fn) {
      fn = new Function(...argNames, `return ${v}`);
      this.compiledFuncCache.set(cacheKey, fn);
    }
    
    return fn(...Object.values(bindings));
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

  onInit: () => any;
  onSave: () => any;
  onSubmit: () => any;
  onView: () => any;

  private registeredScopeId: string | null = null;

  getForm(formId: number, entryId: number) {
    // 1. Clear previous proxy keys to prevent state leakage
    if (this._this) {
      Object.keys(this._this).forEach(key => delete this._this[key]);
    }

    // 2. Safely unregister previous window property if scope changed
    if (this.registeredScopeId) {
      const oldKey = '_this_' + this.registeredScopeId;
      if (!Reflect.deleteProperty(window, oldKey)) {
        (window as any)[oldKey] = undefined;
      }
    }

    this.registeredScopeId = this.scopeId();

    // 3. Register global window reference using Reflect
    Reflect.defineProperty(window, '_this_' + this.scopeId(), {
      get: () => this._this,
      configurable: true,
    });

    this.runService.getRunForm(formId)
      .pipe(
        // ECharts (~2.5MB) is only downloaded for forms whose config references it.
        switchMap((res: any) => echartsUsedIn(res)
          ? from(loadEcharts()).pipe(map(() => res))
          : of(res))
      )
      .subscribe(res => {
        if (formId == res.id) { // check if the returned form is current formId, to solve twice firing
          this.form.set(res);
          this.getData(entryId, this.form());

          // just to initialize this.appr
          this.form().tiers.forEach(t => {
            this.appr[t.id] = { data: {}, list: [], tierId: t.id, $editable$: true }
          });
        }
      });
  }

  initForm(f: string, entry: any, form: any) {
    let res = undefined;

    let fTxt = this.compileTpl(f, {});
    
    try {
      res = this._eval(entry, entry.data, entry.approval, fTxt, form);// new Function('$', '$prev$', '$user$', '$http$', 'return ' + f)(this.entry.data, this.entry && this.entry.prev, this.user, this.httpGet);
    } catch (e) { this.logService.log(`{view-${form.title}-initForm}-${e}`) }
    this.timestamp.set(Date.now());

    return res;
  }

  bagS: any = {}
  updateWatchList(section: any, appr: any) {
   if (!this.bagS[section.id]) {
      this.bagS[section.id] = true;
      section.items.forEach((i) => {
        if (this.form().items[i.code].type == 'eval') {
          this.watchList.set(i.code, this.form().items[i.code].f)
        }
      })
      this.evalAllApproval(appr);
    }
  }

  sortOrder = (a: KeyValue<string, any>, b: KeyValue<string, any>): number => {
    return a.value.sortOrder - b.value.sortOrder;
  }

  getDataFiles(holder, id) {
    if (id) {
      this.filesMap[holder] = {};
      this.entryService.getEntryFiles(id)
        .subscribe(res => {
          res.content?.forEach(ea => this.filesMap[holder][ea.fileUrl] = ea);
        })
    }
  }

  trails = signal<any[]>([]);
  prevLoading = signal<boolean>(false);
  
  private activeDataReq?: Subscription;
  getData(id, form) {
    if (this.activeDataReq) {
      this.activeDataReq.unsubscribe();
    }

    this.loading.set(true);

    this.activeDataReq = this.getDataObs(id, form).pipe(
      // tap() allows us to run side-effects with the first response
      tap((res) => {
        // this.entry = res;
        this.replaceValue(this.entry, res);
        this.loading.set(false);
        this.runCheckTier();
        this.getDataFiles('data', res.id);

        this.onInit = () => this.initForm(form.f, this.entry, form);
        this.onView = () => this.initForm(form.onView, this.entry, form);
        this.onSave = () => this.initForm(form.onSave, this.entry, form);
        this.onSubmit = () => this.initForm(form.onSubmit, this.entry, form);

        this.entryService.getEntryApprovalTrail(res.id)
          .subscribe(trail => { this.trails.set(trail.content); });
      }),
      // switchMap handles chaining the next API call
      switchMap((res) => {
        if (form.prev) {
          this.prevLoading.set(true);
          return this.getDataObs(res.prev?.$id, form.prev).pipe(
            tap((prevEntry) => {
              this.prevEntry = prevEntry;
              this.getDataFiles('prev', res.prev?.$id);

                  // 3. Register global window reference using Reflect
              Reflect.defineProperty(window, '_this_' + this.scopeId() + '_formview', {
                get: () => this._thisPrev,
                configurable: true,
              });

              this.initForm(form.prev?.onView, this.prevEntry, form.prev);
              this.prevLoading.set(false);
            }),
            // If prev entry fails, catch it, turn off loading, and pass an empty observable to continue the flow
            catchError((err) => {
              this.prevLoading.set(false);
              return of(null); 
            })
          );
        } else {
          this.prevEntry = undefined;
          delete this.entry.prev;
          return of(null); // No prev entry, just pass along
        }
      })
    ).subscribe({
      // This next block ONLY fires once the entire chain (main entry + prev entry) is completely resolved.
      next: () => {
        this.onView(); 

        this.$digest$();
      },
      error: (err) => {
        this.loading.set(false);
      }
    });
  }
  
  // 1. Create a single computed source of truth for VIEW authorization
  authorization = computed(() => {
    const form = this.form();
    const user = this.user();
    const entry = this.entry; // ViewComponent uses a Proxy, NOT a signal! No () needed.
    const lang = this.app()?.x?.lang || 'en';

    let state = { isAuthorized: true, msg: "" };

    if (!form?.x?.restrictAccess) return state;

    const userGroups = Object.keys(user?.groups || {});
    const accessList = form.accessList || [];

    const hasGroupAccess = accessList.some(v => userGroups.includes(v + ''));
    const formSingle = !entry?.id && form.single; // ViewComponent fallback

    let approverAuthorized = false;
    let userAuthorized = false;
    let condAuthorized = false;

    if (entry?.id) {
      if (form.x?.accessByApprover) {
        const authorizer = Object.values(entry.approver || {}).join(',');
        approverAuthorized = authorizer.includes(user?.email);
      }
      if (form.x?.accessByUser) {
        userAuthorized = entry.email === user?.email;
      }
      if (form.x?.accessByCond) {
        // ViewComponent passes entry.data, unlike FormComponent which passes entry
        condAuthorized = this.preCheckStr(form.x?.accessByCond, entry.data);
      }
    }

    const hasRecordAccess = approverAuthorized || userAuthorized || condAuthorized;

    // ViewComponent does NOT check for 'add' actions
    state.isAuthorized = hasGroupAccess || hasRecordAccess || formSingle;

    if (!state.isAuthorized) {
      state.msg = entry?.id 
        ? (lang === 'ms' ? 'Anda tidak mempunyai akses kepada maklumat ini' : 'You are not authorized to access this information')
        : (lang === 'ms' ? 'Anda tidak mempunyai akses kepada borang ini' : 'You are not authorized to access this form');
    }

    return state;
  });

  // 2. Project them safely
  isAuthorized = computed<boolean>(() => this.authorization().isAuthorized);
  unAuthorizedMsg = computed<string>(() => this.authorization().msg);

  getDataObs(id, form): Observable<any> {

    if (id) {
      return this.entryService.getEntry(id, form.id)
    } else {
      if (this.form().single) {
        var f = this._eval({}, {}, {}, this.form().singleQ, this.form());
        var params = deepMerge(f, this._param);
        return this.entryService.getFirstEntryByParam(params, form.id)
      } else {

        if (!this.isEmpty(this._param)) {
          return this.entryService.getFirstEntryByParam(this._param, form.id)
        } else {
            return of({});
        }
      }      
    }
  }

  // isMine(tier) {
  //   return this.entry.approver?.[tier.id]?.indexOf(this.user().email) > -1
  // }
  isMine(tier) {
    const approvers = this.entry.approver?.[tier.id];
    return approvers ? approvers.split(',').some(e => e.trim().toLowerCase() === this.user().email.trim().toLowerCase()) : false;
  }

  tierCheckStatus: any = {};
  runCheckTier() {
    this.form().tiers.forEach(t => {
      this.tierCheckStatus[t.id] = this.checkTier(t);
    })
  }
  editTier: any = {};
  // checkTier(tier) {
  //   return this.entry && this.entry.approver[tier.id]
  //     && (
  //       (tier.type == 'ALL' || this.entry.approver[tier.id]?.indexOf(this.user().email) > -1)
  //       // check if this tier is current tier
  //       && tier.sortOrder == this.entry.currentTier
  //       // check if this tier is not decided with action curTier (ie:stop)
  //       && (!this.entry.approval[tier.id] || tier.actions[this.entry.approval[tier.id].status]?.action != 'curTier' || ["submitted", "resubmitted"].indexOf(this.entry.currentStatus) > -1)
  //       // check if current allow user edit
  //       && !this.entry.currentEdit //tier ccurrently pending edit from user
  //     );
  // }
checkTier(tier) {
    const userEmail = this.user().email?.trim().toLowerCase();
    const approval = this.entry?.approval?.[tier.id];

    return Boolean(
      this.entry?.approver?.[tier.id] &&
      !this.entry.currentEdit &&
      tier.sortOrder == this.entry.currentTier &&
      (tier.type == 'ALL' || this.entry.approver[tier.id].split(',').some(email => email.trim().toLowerCase() === userEmail)) &&
      (!approval || tier.actions?.[approval.status]?.action != 'curTier' || ["submitted", "resubmitted"].includes(this.entry.currentStatus))
    );
  }

  // checkTier(tier) {
  //   const userEmail = this.user().email?.trim().toLowerCase();
  //   const approval = this.entry?.approval?.[tier.id];

  //   return Boolean(
  //     this.entry?.approver?.[tier.id] &&
  //     !this.entry.currentEdit &&
  //     tier.sortOrder == this.entry.currentTier &&
  //     (tier.type == 'ALL' || this.entry.approver[tier.id].some(email => email?.trim().toLowerCase() === userEmail)) &&
  //     (!approval || tier.actions?.[approval.status]?.action != 'curTier' || ["submitted", "resubmitted"].includes(this.entry.currentStatus))
  //   );
  // }

  cancelEntry() {
    this.entryService.cancel(this.entry.id, this.user().email)
      .subscribe({
        next: res => {
          this.getData(this.entry.id, this.form());
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran entri berjaya dibatalkan" : "Entry cancelled successfully", { classname: 'bg-success text-light' });
        }, error: err => {
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran entri tidak berjaya dibatalkan" : "Entry cancellation failed", { classname: 'bg-danger text-light' });
        }
      })
  }

  submitApproval(approval) {
    var tier = this.form().tiers[this.entry.currentTier];
    approval['tier'] = tier;

    this.entryService.action(this.entry.id, this.user().email, approval)
      .subscribe({
        next: res => {
          this.getData(this.entry.id, this.form());
          if (tier.post) {
            try {
              this._eval(this.entry, this.entry?.data, res.approval[tier.id], tier.post, this.form());
            } catch (e) { this.logService.log(`{view-${tier.name}-post}-${e}`) }
          }
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan berjaya" : "Approval submission success", { classname: 'bg-success text-light' });
          if (this.asComp()) {
            this.approved.emit(res);
          }
        }, error: err => {
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan tidak berjaya" : "Approval submission failed", { classname: 'bg-danger text-light' });
        }
      })
  }

  editApproval(approval, tier) {
    this.editTier[tier.id] = true;
    this.appr[tier.id] = { ...approval, $editable$: true };
  }

  cancelApproval(approval, tier) {
    this.editTier[tier.id] = false;
    this.appr[tier.id] = { data: {}, $editable$: true };
    if (this.action() == 'approve') {
      this.closed.emit(approval);
    }
  }

  saveApproval(approval, tier) {
    approval['tier'] = tier;
    this.entryService.saveApproval(this.entry.id, this.user().email, approval)
      .subscribe(res => {
        this.getData(this.entry.id, this.form());
        if (tier.post) {
          try {
            this._eval(this.entry, this.entry?.data, res.approval[tier.id], tier.post, this.form());
          } catch (e) { this.logService.log(`{view-${tier.name}-post}-${e}`) }
        }
        this.editTier[tier.id] = false;
        this.entry = res;
        this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan berjaya" : "Approval update success", { classname: 'bg-success text-light' });
        this.runCheckTier();
        if (this.asComp()) {
          this.approved.emit(res);
        }
      })
  }
  
  removeApproval(tier) {
    this.entryService.removeApproval(this.entry.id, tier.id)
      .subscribe(res => {
        this.getData(this.entry.id, this.form());
        this.editTier[tier.id] = false;
        this.entry = res;
        this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan berjaya" : "Approval successfully removed", { classname: 'bg-success text-light' });
        this.runCheckTier();
        if (this.asComp()) {
          this.approved.emit(res);
        }
      })
  }

  onFileClear(event, data, f, e) {
    this.entryService.deleteAttachment(event)
      .subscribe(res => {
        // Clear progress
        this.uploadProgress.update(curr => {
          const updated = { ...curr };
          delete updated[f.code];
          return updated;
        });
        // FIX: Trigger the field change to update local state
        this.fieldChange(event, data, f, e);
        this.cdr.markForCheck();
      });
  }

  file: any = {};
  uploading = {};
  uploadProgress = signal<Record<string, number>>({});
  entryFiles: any[] = [];
  onUpload(fileList, appr, f, section) {
    if (fileList && fileList.length) {
      var totalSize = fileList.reduce((total, i) => total + i.size, 0);
      var progressSize = 0;
      if (['image', 'imagemulti'].indexOf(f.subType) > -1) {

        // optimize image file here (ie: resize, compress)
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
                .subscribe(res => {
                  if (res.type === HttpEventType.UploadProgress) {
                    progressSize = res.loaded;
                    this.uploadProgress.update(curr => ({ 
                      ...curr, 
                      [f.code]: Math.round(100 * progressSize / totalSize) 
                    }));

                  } else if (res instanceof HttpResponse) {
                    list.push(res.body.fileUrl);
                    appr.data[f.code] = list;
                    this.uploadProgress.update(curr => ({ 
                      ...curr, 
                      [f.code]: 100
                    }));
                    this.fieldChange(fileList, appr, f, section);
                    this.entryFiles.push(res.body.fileUrl);
                  }                 
                  this.cdr.markForCheck();
                })
            }).catch((err) => { console.error(err); });
          }
        } else {
          resizeImage({
            file: fileList[0],
            maxSize: f.v.max
          }).then(resizedImage => {
            let filename = this.generateFilename(fileList[0], f);
            this.entryService.uploadAttachment(resizedImage, f.id, f.x?.bucket, this.form().appId, filename)
              .subscribe(res => {
                if (res.type === HttpEventType.UploadProgress) {
                  progressSize = res.loaded;
                  this.uploadProgress.update(curr => ({ 
                    ...curr, 
                    [f.code]: Math.round(100 * progressSize / totalSize) 
                  }));


                } else if (res instanceof HttpResponse) {
                  appr.data[f.code] = res.body.fileUrl;
                  this.uploadProgress.update(curr => ({ 
                    ...curr, 
                    [f.code]: 100
                  }));
                  this.fieldChange(fileList, appr, f, section);
                  this.entryFiles.push(res.body.fileUrl);
                }
                this.cdr.markForCheck();
              })
          }).catch((err) => { console.error(err); });
        }
      } else {
        if (f.subType == 'othermulti') {
          var list = [];
          for (var i = 0; i < fileList.length; i++) {
            var file = fileList[i];
            if (f.v.max && file.size > f.v.max * 1024 * 1024) return;
            
            let filename = this.generateFilename(file, f);
            this.entryService.uploadAttachment(file, f.id, f.x?.bucket, this.form().appId, filename)
              .subscribe(res => {
                if (res.type === HttpEventType.UploadProgress) {
                  progressSize = res.loaded;
                  this.uploadProgress.update(curr => ({ 
                    ...curr, 
                    [f.code]: Math.round(100 * progressSize / totalSize) 
                  }));


                } else if (res instanceof HttpResponse) {
                  list.push(res.body.fileUrl);
                  appr.data[f.code] = list;
                  this.uploadProgress.update(curr => ({ 
                    ...curr, 
                    [f.code]: 100
                  }));
                  this.fieldChange(fileList, appr, f, section);
                  this.entryFiles.push(res.body.fileUrl);
                }
                this.cdr.markForCheck();
              })
          }
        } else {
          var file = fileList[0];
          if (f.v.max && file.size > f.v.max * 1024 * 1024) return;
          
          let filename = this.generateFilename(file, f);

          this.entryService.uploadAttachment(file, f.id, f.x?.bucket, this.form().appId, filename)
            .subscribe(res => {
              if (res.type === HttpEventType.UploadProgress) {
                progressSize = res.loaded;
                this.uploadProgress.update(curr => ({ 
                  ...curr, 
                  [f.code]: Math.round(100 * progressSize / totalSize) 
                }));



              } else if (res instanceof HttpResponse) {
                appr.data[f.code] = res.body.fileUrl;
                this.uploadProgress.update(curr => ({ 
                    ...curr, 
                    [f.code]: 100
                  }));
                this.fieldChange(fileList, appr, f, section);
                this.entryFiles.push(res.body.fileUrl);
              }              
              this.cdr.markForCheck();
            })
        }
      }
    }
  }

  editApprovalData: any = {};
  approver;

  assignApprover(content, tier) {
    this.editApprovalData = tier;
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(res => {
        this.entryService.assign(this.entry.id, tier.id, res.approver)
          .subscribe({
            next: res => {
              this.getForm(this.form().id, this.entry.id);
              this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan berjaya" : "Approver successfully assigned", { classname: 'bg-success text-light' });
            }, error: err => {
              this.toastService.show(this.lang() == 'ms' ? "Penghantaran pengesahan tidak berjaya" : "Approver assignment failed", { classname: 'bg-danger text-light' });
            }
          })
      }, res => { });
  }

  printReport() {
    try {
      window.print();
    } catch (e) {}
  }

  // problem mn list
  getVal(field, appr, child?) {
    var value = "";
    var achild = child || appr?.data;
    if (field && achild) {
      value = achild[field.code];
      if (field.type == 'eval' && value == null) {
        if (field.f) {
          try {
            value = this._eval(this.entry, this.entry?.data, appr, field.f, this.form());
          } catch (e) { this.logService.log(`{view-${field.code}-f}-${e}`) }
        }
      }
    }
    return value;
  }

  viewTrail(content) {
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(res => {
      }, res => { });
  }

  viewTxHash(content) {
    history.pushState(null, null, window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(res => {
      }, res => { });
  }

  _save = (entry, form) => {
    let userKey = this.user().email;
    if (form?.x?.userKey) {
      userKey = this.compileTpl(form?.x?.userKey, 
        { $: entry?.data, $_: entry, $prev$: entry?.prev })
    }
    return this.entryService.save(form.id, entry, entry?.prev?.id, userKey)
      .pipe(
        tap({
          next: (e) => {
            this.replaceValue(entry, e);
            // entry = deepMerge(entry, e);
          }
        }), first()
      )
  }

  submit = (resubmit: boolean, entry, form) => {
    this.entryService.submit(entry.id, this.user().email, resubmit)
      .subscribe({
        next: res => {
          if (form.onSubmit) {
            try {
              this._eval(entry, entry.data, entry.approval, form.onSubmit, form);
            } catch (e) { this.logService.log(`{form-${form.title}-onSubmit}-${e}`) }
          }
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran entri berjaya" : "Entry submitted successfully", { classname: 'bg-success text-light' });
          if (this.asComp()) {
            this.submitted.emit(res);
          }
          this.entry = deepMerge(entry, res);
          this.$digest$();
        }, error: err => {
          this.toastService.show(this.lang() == 'ms' ? "Penghantaran entri tidak berjaya" : "Entry submission failed", { classname: 'bg-danger text-light' });
        }
      })
  }

  compileTpl = (code, additionalData) => {
    let obj = Object.assign( additionalData, this.getEvalContext(this.entry, this.entry?.data, this.entry?.approval, this.form(), false, {}))
    return compileTpl(code, obj, this.scopeId())
  }

  tierVisibility = signal<Record<string, boolean>>({});
  actionVisibility = signal<Record<string, boolean>>({});

  buildTemplateContexts() {
    const form = this.form();
    if (!form || !form.tiers) return;

    const newParams: Record<string, any> = {};
    const newContexts: Record<string, any> = {};
    const newTierVisibility: Record<string, boolean> = {}; // 1. Create a temporary object
    const newActionVisibility: Record<string, boolean> = {};
    const currentTs = this.timestamp();

    form.tiers.forEach(tier => {

      newTierVisibility[tier.id] = this.preCheckStr(tier.pre);

      if (tier.actions) {
        Object.keys(tier.actions).forEach(actionCode => {
          const action = tier.actions[actionCode];
          const cacheKey = `${tier.id}_${actionCode}`;
          newActionVisibility[cacheKey] = this.preCheckStr(action.pre);
        });
      }

      // 1. Get both the "editing" approval and "saved" approval states
      const tierAppr = this.appr[tier.id];
      const entryAppr = this.entry?.approval?.[tier.id];

      // 2. Build Contexts for <field-edit> (edit) and <field-view> (view)
      newContexts[`edit_${tier.id}`] = this.getEvalContext(
        this.entry, this.entry?.data, tierAppr, form, false, { timestamp: currentTs }
      );
      
      newContexts[`view_${tier.id}`] = this.getEvalContext(
        this.entry, this.entry?.data, entryAppr, form, false, { timestamp: currentTs }
      );

      // 3. Build Parameters for <app-list> and <app-screen>
      if (tier.section?.items) {
        tier.section.items.forEach(f => {
          const field = form.items[f.code];
          
          if (field && (field.type === 'screen' || field.type === 'dataset')) {
            // Pre-calculate for Edit Mode (readOnly: false)
            newParams[`edit_${tier.id}_${f.code}`] = {
              readOnly: false,
              ...this.changeEval(this.entry, this.entry?.data, tierAppr, field.dataSourceInit)
            };

            // Pre-calculate for View Mode (readOnly: true)
            newParams[`view_${tier.id}_${f.code}`] = {
              readOnly: true,
              ...this.changeEval(this.entry, this.entry?.data, entryAppr, field.dataSourceInit)
            };
          }
        });
      }
    });

    // 4. Update the signals
    this.tierFieldContexts.set(newContexts);
    this.listScreenParams.set(newParams);
    this.tierVisibility.set(newTierVisibility); // 3. Set the signal
    this.actionVisibility.set(newActionVisibility);
  }

  refreshTxHash(){
    this.entryService.getTxHashOnly(this.entry.id).subscribe(hash => {
      this.entry.txHash = hash;
      this.cdr.markForCheck();
    });
  }

  dismissAll(){
    this.modalService.dismissAll();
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

  private generateFilename(file: File, f: any): string {
    let filename = file.name;
    if (f.x?.filenameTpl && f.x?.bucket) {
      let ext = getFileExt(filename);
      filename = this.compileTpl(f.x?.filenameTpl, { $unique$: Date.now(), $file$: file }) + ext;
    }
    return filename;
  }

  ngOnDestroy() {
    Object.keys(this.liveSubscription).forEach(key => this.liveSubscription[key].unsubscribe());//.forEach(sub => sub.unsubscribe());
    this.intervalList.forEach(i => clearInterval(i));
    this.timeoutList.forEach(i => clearTimeout(i));

    // 1. Remove window reference safely using Reflect with fallback
    if (this.registeredScopeId) {
      const key = '_this_' + this.registeredScopeId;
      if (!Reflect.deleteProperty(window, key)) {
        (window as any)[key] = undefined;
      }
     const keyPrev = '_this_' + this.registeredScopeId +'_formview';
      if (!Reflect.deleteProperty(window, keyPrev)) {
        (window as any)[keyPrev] = undefined;
      }
    }

    // 2. Clear proxy state keys to release memory
    if (this._this) {
      Object.keys(this._this).forEach(key => delete this._this[key]);
    }
    // 2. Clear proxy state keys to release memory
    if (this._thisPrev) {
      Object.keys(this._thisPrev).forEach(key => delete this._thisPrev[key]);
    }
    
    // Safety cleanup of memory leak proxy
    // delete window['_this_' + this.scopeId()];
    // Reflect.deleteProperty(window, '_this_' + this.scopeId()); 
    this.elMap = {};
    
    // Clear the compiled function cache to free up memory
    this.compiledFuncCache.clear();
  }
}
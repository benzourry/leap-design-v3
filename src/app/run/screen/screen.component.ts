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

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, TemplateRef, computed, effect, forwardRef, inject, input, output, signal, viewChild, DestroyRef, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UserService } from '../../_shared/service/user.service';
import { NgbDateAdapter, NgbModal, NgbTimeAdapter, NgbPagination, NgbPaginationFirst, NgbPaginationLast, NgbDropdown, NgbDropdownButtonItem, NgbDropdownItem, NgbDropdownMenu, NgbDropdownToggle, NgbPaginationPrevious, NgbPaginationNext } from '@ng-bootstrap/ng-bootstrap';
import { NavigationExtras, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { ToastService } from '../../_shared/service/toast-service';
import { UtilityService } from '../../_shared/service/utility.service';
import { compileTpl, deepMerge, splitAsList, loadScript, btoaUTF, hashObject, ServerDate, linkify, deepEqual, createProxy, forceModalCd } from '../../_shared/utils';
import { base, baseApi } from '../../_shared/constant.service';
import { LogService } from '../../_shared/service/log.service';
import { first, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import dayjs from 'dayjs';
import { echartsUsedIn, getEcharts, loadEcharts } from '../../_shared/echarts-loader';
import { NgbUnixTimestampAdapter } from '../../_shared/service/date-adapter';
import { NgbUnixTimestampTimeAdapter } from '../../_shared/service/time-adapter';
import { EMPTY, Observable, Subscription, expand, from, lastValueFrom, of, reduce } from 'rxjs';
import { ScanComponent } from './scan/scan.component';
import { PageTitleService } from '../../_shared/service/page-title-service';
import { SafePipe } from '../../_shared/pipe/safe.pipe';
import { NgSelectModule } from '@ng-select/ng-select';
import { formatDate, NgClass } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { FormsModule } from '@angular/forms';
import { ChatbotComponent } from './chatbot/chatbot.component';
import { FormComponent } from '../form/form.component';
import { ViewComponent } from '../view/view.component';
import { BucketComponent } from './bucket/bucket.component';
import { MailboxComponent } from './mailbox/mailbox.component';
import { CombinedComponent } from './combined/combined.component';
import { NgLeafletComponent } from '../_component/ng-leaflet/ng-leaflet.component';
import { ScreenCalendarComponent } from '../_component/screen-calendar/screen-calendar.component';
import { PageTitleComponent } from '../_component/page-title.component';
import { UserEntryFilterComponent } from '../_component/user-entry-filter/user-entry-filter.component';
import { EntryService } from '../_service/entry.service';
import { LookupService } from '../_service/lookup.service';
import { RunService } from '../_service/run.service';
import { MorphHtmlDirective } from '../../_shared/directive/morph-html.directive';
import { ListComponent } from '../list/list.component';
import { PullToRefreshDirective } from '../_directive/pull-to-refresh.directive';

@Component({
  selector: 'app-screen',
  templateUrl: './screen.component.html',
  styleUrls: ['./screen.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NgbDateAdapter, useClass: NgbUnixTimestampAdapter },
  { provide: NgbTimeAdapter, useClass: NgbUnixTimestampTimeAdapter }],
  imports: [PageTitleComponent, FormsModule, FaIconComponent, NgClass, UserEntryFilterComponent, ScanComponent,
    ChatbotComponent, NgbPagination, NgbPaginationFirst, NgbPaginationPrevious, NgbPaginationNext, NgbPaginationLast, ScreenCalendarComponent,
    forwardRef(() => FormComponent), forwardRef(() => ViewComponent), forwardRef(() => ScreenComponent), forwardRef(() => ListComponent),
    NgSelectModule, SafePipe, NgbDropdown, NgbDropdownToggle, PullToRefreshDirective,
    MorphHtmlDirective,
    NgbDropdownMenu, NgbDropdownItem, NgbDropdownButtonItem, BucketComponent, NgLeafletComponent, MailboxComponent, CombinedComponent]
})
export class ScreenComponent implements OnInit, OnDestroy {

  private destroyRef = inject(DestroyRef);

  private userService = inject(UserService);
  public runService = inject(RunService);
  private entryService = inject(EntryService);
  private lookupService = inject(LookupService);
  private router = inject(Router);
  private utilityService = inject(UtilityService);
  private modalService = inject(NgbModal);
  private toastService = inject(ToastService);
  private logService = inject(LogService);
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);
  private pageTitleService = inject(PageTitleService);

  ScreenComponent = ScreenComponent;

  offline = signal<boolean>(false);
  user = computed<any>(() => this.runService.$user());
  app = signal<any>(null);
  lang = computed(() => this.app().x?.lang);
  preurl: string = '';
  screen = signal<any>(null);
  entryListLoading = signal<boolean>(false);
  form = signal<any>({});
  lookupIds: any;
  lookupKey: any = {};
  lookup: any = {};
  base: string = base;
  baseApi: string = baseApi;
  baseUrl: string = '';
  filtersData = signal<any>({});
  dataset = signal<any>({});
  cogna: any = {};
  screenId = input<number>();
  _screenId: number;
  entryId = input<number>();
  // _entryId: number; 
  _startTimestamp: number = 0;
  asComp = input<boolean>();
  hideTitle = input<boolean>(false);
  param = input<any>();
  closed = output<any>();
  changed = output<any>();
  screenLoaded = output<any>();
  accessToken: string = "";
  inPopTpl = viewChild<TemplateRef<any>>('inPopTpl')

  // Create a single source of truth for the incoming ID
  resolvedEntryId = computed(() => 
    this.entryId() ?? this.param()?.['entryId'] ?? this.param()?.['$.$id']
  );

  activeEntryId = signal<number | null>(null);
  
  // These now automatically rebuild whenever activeEntryId changes!
  goObj = computed(() => this.buildGo(this.activeEntryId(), true));
  goObjWParam = computed(() => this.buildGo(this.activeEntryId()));
  popObj = computed(() => this.buildPop(this.activeEntryId(), true));

  prevSignalKey: string = '';

  // STATIC CACHE
  private static screenCache = new Map<number, Observable<any>>();

  get appConfig(): any {
    return this.runService.appConfig;
  }
  
  dayjs = dayjs;
  ServerDate = ServerDate;

  scopeId = computed<string>(() => "screen_" + this.screenId());

  private registeredScopeId: string | null = null;


  constructor() {

    this.utilityService.testOnline$()
      .pipe(takeUntilDestroyed())
      .subscribe(online => this.offline.set(!online));

    effect(() => {
      this.activeEntryId.set(this.resolvedEntryId());
      // this._entryId = this.resolvedEntryId();
      this._screenId = this.screenId();

      const key = `${this._screenId}|${this.activeEntryId()}`;

      if (this._screenId && this.user() && this.prevSignalKey != key) {
        this.prevSignalKey = key;
        this.getScreen(this.screenId());
      }
    })

    effect(() => {
      if (this.user()) {
        const startTimestamp = this.runService.$startTimestamp();
        const param = this.param()

        if (!deepEqual(this._param, param) || (this._startTimestamp !== startTimestamp && this.hasConfPresetFilters())) {
          this._param = this.param();
          this._startTimestamp = startTimestamp;

          if (this._param){
            if (this._param['$prev$.$id']) {
              this.prevId = this._param['$prev$.$id'];
            }

            // if (this._param['$.$id']) {
            //   this._entryId = this._param['$.$id'];
            // }

            // if (this._param['entryId']) {
            //   this._entryId = this._param['entryId'];
            // }
          }

          // this._entryId = this.resolvedEntryId();
          this.activeEntryId.set(this.resolvedEntryId());
          
          untracked(() => {
            // 2. Rebuild navigation/popup objects in case the entryId changed dynamically
            // !IMPORTANT!!!
            // Previous issue when popup the same screen, only first got param.
            // if (this.screen()) {
            //   this.goObj = this.buildGo(this._entryId, true);
            //   this.goObjWParam = this.buildGo(this._entryId);
            //   this.popObj = this.buildPop(this._entryId, true);
            // }

            if (this.screen()?.dataset) {
              this.loadDatasetEntry(this.screen().dataset, this.pageNumber(), this.sort());
            }else if (this.screen()?.type === 'page' && this.screen()?.form?.id) {
              // console.log("entry reload>>", this._entryId)
              this.loadFormEntry(this.screen().form.id);
            }
          })
        }
      }
    })
  }

  _param: any = {}
  liveSubscription: any = {};

  ngOnInit() {
    this.app.set(this.runService.$app());
    this.baseUrl = this.runService.$baseUrl();
    this.preurl = this.runService.$preurl();
    this.accessToken = this.userService.getToken();

    // 1. Eagerly initialize inputs to prevent race conditions with cached observables
    // !IMPORTANT!!!
    // Previous issue when popup the same screen, only first got param.
    // this._entryId = this.resolvedEntryId();
    this.activeEntryId.set(this.resolvedEntryId() ?? null);
    this._screenId = this.screenId();

    const param = this.param();
    if (param) {
      this._param = param;
      if (this._param['$prev$.$id']) {
        this.prevId = this._param['$prev$.$id'];
      }
      // if (this._param['$.$id']) {
      //   this._entryId = this._param['$.$id'];
      // }
      // if (this._param['entryId']) {
      //   this._entryId = this._param['entryId'];
      // }
    }
  }

  reloadScreenConfig() {
    const id = this.screenId();
    if (id) {
      // 1. Delete the static cache to force a fresh network request
      ScreenComponent.screenCache.delete(id);
      
      // 2. Fetch the screen config again
      this.getScreen(id);
      
      // Optional: Tiny native-feeling feedback
      // this.toastService.show(this.lang() === 'ms' ? 'Mengemas kini...' : 'Refreshing...', { classname: 'bg-dark text-light', delay: 1500 });
    }
  }

  private activeCalReq?: Subscription;
  private calEntryMap = new Map<string, any>();

  /**
   * Opt-in calendar settings stored in `screen.data.calendar`.
   * Screens that do not define it keep the legacy calendar behaviour.
   */
  calConfig(): any {
    return this.screen()?.data?.calendar ?? {};
  }

  populateCalendarEvent() {
    const data = this.screen()?.data ?? {};
    const cfg = this.calConfig();
    // Range cache belongs to this options instance, so a screen refresh never serves stale events.
    const rangeCache = new Map<string, any[]>();

    this.calOptions = {
      initialView: data.defaultView,
      weekends: cfg.weekends ?? true,
      weekNumbers: !!cfg.weekNumbers,
      nowIndicator: !!cfg.nowIndicator,
      headerToolbar: cfg.viewSwitch
        ? {
          start: 'prev,next today',
          center: 'title',
          end: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek'
        }
        : {
          start: 'prev,next',
          center: 'title',
          end: 'today'
        },
      buttonText: {
        today: 'Today',
        month: 'Month',
        week: 'Week',
        day: 'Day',
        list: 'list'
      },
      height: 640,
      dateClick: cfg.clickToAdd ? (arg: any) => this.calendarAddEntry(arg.date) : undefined,
      events: (info: any, success: any, failure: any) => {
        var ds = this.screen().dataset;
        const rangeKey = info.start?.valueOf() + ':' + info.end?.valueOf();

        if (rangeCache.has(rangeKey)) {
          success(rangeCache.get(rangeKey));
          return;
        }

        let filtersAll: any = {};

        var calFilter: any = {};
        if (data.start) {
          calFilter['$.' + data.start + '~between'] = info.start.valueOf() + ',' + info.end.valueOf();
        }
        if (data.end) {
          calFilter['$.' + data.end + '~between'] = info.start.valueOf() + ',' + info.end.valueOf();
        }

        filtersAll = Object.assign(filtersAll, this.filtersData(), calFilter, this._param);

        const size = cfg.pageSize ?? 999;
        const maxEvents = cfg.maxEvents ?? 5000;

        let params: any = {
          email: this.user().email,
          searchText: this.searchText(),
          filters: JSON.stringify(filtersAll),
          size: size
        };


        // utk handle $conf$, if ada $conf$, override dengan value dari frontend
        if (ds.presetFilters) {
          Object.keys(ds.presetFilters)
            .filter(k => (ds.presetFilters[k] + "").includes("$conf$"))
            .forEach(k => {
              params[k] = this.compileTpl(ds.presetFilters[k] ?? '', { $user$: this.user(), $conf$: this.appConfig, $: {}, $_: {}, $prev$: {}, $base$: this.base, $baseUrl$: this.baseUrl, $baseApi$: this.baseApi, $this$: this._this, $param$: this._param })
            })
        }

        params = Object.assign(params, this._pre({}, ds.x?.initParam, false));

        params['@cond'] = "OR";

        const fetchPage = (page: number) => this.entryService.getListByDataset(ds.id, Object.assign({}, params, { page: page, size: size }));

        if (this.activeCalReq) this.activeCalReq.unsubscribe();

        this.activeCalReq = fetchPage(0)
          .pipe(
            expand((res: any) => {
              const page = res?.page?.number ?? 0;
              const totalPages = res?.page?.totalPages ?? 1;
              return page + 1 < totalPages && (page + 1) * size < maxEvents ? fetchPage(page + 1) : EMPTY;
            }),
            reduce((acc: any[], res: any) => acc.concat(res?.content ?? []), [] as any[]),
            takeUntilDestroyed(this.destroyRef)
          )
          .subscribe({
            next: (content: any[]) => {
              this.entryList.set(content);
              const events = this.buildCalendarEvents(content, cfg);
              rangeCache.set(rangeKey, events);
              success(events);
              this.initScreen(this.screen().data.f);
              this.loading.set(false);
            },
            error: (err: any) => {
              this.loading.set(false);
              if (failure) failure(err);
            }
          })
      },
      eventClick: this.eventClick.bind(this)
    }

    this.loading.set(false);
  }

  private buildCalendarEvents(content: any[], cfg: any): any[] {
    const data = this.screen()?.data ?? {};
    this.calEntryMap.clear();

    return content
      .filter(e => e.data?.[data.start])
      .map(e => {
        this.calEntryMap.set('' + e.id, e);

        const allDay = cfg.allDay === true || (!!cfg.allDayField && !!e.data?.[cfg.allDayField]);

        var eventObj: any = {
          title: data?.titleTpl ?
            this.compileTpl(data.titleTpl, { $: e.data, $prev$: e.prev, $_: e, $go: this.buildGo(e.id), $popup: this.buildPop(e.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi })
            : formatDate(e.data[data.start], 'hmma', 'en-US') + " " + e.data[data.title],
          start: e.data[data.start],
          end: this.calendarEventEnd(e, allDay),
          id: e.id,
          backgroundColor: this.calendarEventColor(e, cfg)
        };

        if (allDay) {
          eventObj.allDay = true;
        }
        if (!data?.titleTpl) {
          eventObj.display = 'block'
        }
        return eventObj;
      });
  }

  private calendarEventEnd(e: any, allDay: boolean) {
    const data = this.screen()?.data ?? {};
    if (!data.end) return e.data[data.start];

    // FullCalendar treats an all-day end as exclusive, so shift it by one day.
    return allDay && e.data[data.end] ?
      dayjs(e.data[data.end]).add(1, 'day').valueOf() :
      (e.data[data.end] ? e.data[data.end] : e.data[data.start]);
  }

  private calendarEventColor(e: any, cfg: any) {
    if (cfg.randomColor) return this.randomHsl();

    let hash = 0;
    const key = String(cfg.colorField ? (e.data?.[cfg.colorField] ?? '') : (e.id ?? ''));
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return `hsla(${Math.abs(hash) % 360}, 60%, 40%, 1)`;
  }

  private calendarAddEntry(date: Date) {
    const form = this.form();
    const data = this.screen()?.data ?? {};

    if (!this.dataset()?.x?.canAdd) {
      this.toastService.show(this.lang() == 'ms' ? "Tambah entri tidak dibenarkan" : "Adding entries is not allowed", { classname: 'bg-warning text-dark' });
      return;
    }
    if (!form?.data?.id) return;

    const params: any = Object.assign({}, this._param);
    if (data.start) {
      params['$.' + data.start] = date.valueOf();
    }

    this.runAction('/form/' + form.data.id + '/' + (form.prev ? 'prev' : 'add'), this.dataset()?.x?.inpopAdd, this.inPopTpl(), this.prevId, form.data.id, 'form', form.prev ? 'prev' : 'add', params);
  }

  options: any = {}

  private activeScreenReq?: Subscription;
  getScreen(screenId: any) {
    if (this.activeScreenReq) this.activeScreenReq.unsubscribe();
    this.loading.set(true);

    this.screen.set(null);
    this.dataset.set({});
    this.entry.set({});

    // 🚀 STATIC CACHE LOGIC
    if (!ScreenComponent.screenCache.has(screenId)) {
      const request$ = this.runService.getRunScreen(screenId).pipe(
        // ECharts (~2.5MB) is only downloaded for screens whose config references it.
        switchMap((res: any) => echartsUsedIn(res)
          ? from(loadEcharts()).pipe(map(() => res))
          : of(res)),
        shareReplay(1)
      );
      ScreenComponent.screenCache.set(screenId, request$);
    }

    this.activeScreenReq = ScreenComponent.screenCache.get(screenId)!
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.screen.set(res);
          this.dataset.set({});
          this.entry.set({});
          this.screenLoaded.emit(res);
          this.loading.set(false);

          // this.goObj = this.buildGo(this._entryId, true);
          // this.goObjWParam = this.buildGo(this._entryId);
          // this.popObj = this.buildPop(this._entryId, true);

          if (this.registeredScopeId) {
            const popupKey = '_popup_' + this.registeredScopeId;
            const thisKey = '_this_' + this.registeredScopeId;

            if (!Reflect.deleteProperty(window, popupKey)) {
              (window as any)[popupKey] = undefined;
            }
            if (!Reflect.deleteProperty(window, thisKey)) {
              (window as any)[thisKey] = undefined;
            }
          }
          
          this.registeredScopeId = this.scopeId();

          Reflect.defineProperty(window, '_popup_' + this.scopeId(), {
            get: () => this.popObj(),
            configurable: true
          });

          Reflect.defineProperty(window, '_this_' + this.scopeId(), {
            get: () => this._this,
            configurable: true
          });

          this.refreshScreen();
          this.cdr.detectChanges();
        },
        error: () => {
          ScreenComponent.screenCache.delete(screenId); // Remove failed requests from cache
          this.loading.set(false);
        }
      });
  }

  refreshScreen() {
    if (['list', 'map'].indexOf(this.screen().type) > -1) {
      this.dataset.set(this.screen().dataset);
      this.form.set({
        data: this.dataset().form,
        prev: this.dataset().form.prev || null
      })

      this.getLookupInFilter();

      // loadDatasetEntry + strtListenFilter cause double loading and flicker
      this.loadDatasetEntry(this.dataset(), this.pageNumber());

    } else if (this.screen().type == 'calendar') {
      this.dataset.set(this.screen().dataset);
      this.form.set({
        data: this.dataset().form,
        prev: this.dataset().form.prev || null
      })
      this.getLookupInFilter();
      this.populateCalendarEvent();

    } else if (this.screen().type == 'page') {
      this.form.set({
        data: this.screen().form,
        prev: this.screen().form.prev
      })
      this.loadFormEntry(this.screen().form.id);

    } else if (this.screen().type == 'static') {
      this.entry.set({ id: this.activeEntryId(), data: {} })
      // this execute tooo early. html not yet available. problem when get dom reference

      this.initScreen(this.screen().data.f);

    } else if (this.screen().type == 'combine') {
      this.initScreen(this.screen().data.f);

    } else if (this.screen().type == 'chatbot') {
      this.initScreen(this.screen().data.f);
      
    }
  }

  async initScreen(js: string) {
    let jsTxt = this.compileTpl(js, { $: this.entry()?.data, $prev$: this.entry()?.prev, $_: this.entry(), $go: this.buildGo(this.entry()?.id), $popup: this.buildPop(this.entry()?.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi })

    let res = undefined;
    try {
      res = await this._eval(this.entry(), jsTxt);
    } catch (e) { this.logService.log(`{screen-${this.screen().title}-initScreen}-${e}`) }
    return res;
  }

  loadScript = loadScript;

  $toast$ = (content: any, opt: any) => this.toastService.show(content, opt);

  log = (log: any) => this.logService.log(JSON.stringify(log));

  elMap: any = {}
  $q = (el: string) => {
    if (!this.elMap[el]) {
      this.elMap[el] = document.querySelector(el);
    }
    return this.elMap[el];
  }

  openNav = (opened: boolean) => {
    this.pageTitleService.open(opened);
  }

  _this = createProxy({}, () => this.cdr.markForCheck());

  // --- DRY Caching and Context Engine ---

  private compiledEvalCache = new Map<string, Map<string, Function>>();
  private compiledQrEvalCache = new Map<string, Map<string, Function>>();
  private preCache = new Map<string, Map<string, Function>>();

  private executeEval(code: string, bindings: Record<string, any>, cache: Map<string, Map<string, Function>>) {
    if (!code) return undefined;
    
    const argNames = Object.keys(bindings);
    // Two level lookup: the binding signature is a short, stable key, so the
    // potentially long `code` string is only hashed against its own signature.
    const signature = argNames.join(',')
    let signatureCache = cache.get(signature);
    if (!signatureCache) {
      signatureCache = new Map<string, Function>();
      cache.set(signature, signatureCache);
    }

    let fn = signatureCache.get(code);
    if (!fn) {
      fn = new Function(...argNames, `return ${code}`);
      signatureCache.set(code, fn);
    }
    
    // SAFE EVAL FIX: Guarantees arguments map correctly to object keys
    return fn(...argNames.map(key => bindings[key]));
  }

  getEvalContext = (entry: any, data: any, isPassive: boolean = false, additionalParams: any = {}) => {
    const passive = {
      $app$: this.app(),
      $screen$: this.screen(),
      $_: entry,$: data,
      $prev$: entry?.prev,
      $user$: this.user(),
      $conf$: this.runService?.appConfig,
      $this$: this._this,
      $param$: this._param,
      $log$: this.log,
      $base$: this.base,
      $baseUrl$: this.baseUrl,
      $baseApi$: this.baseApi,
      dayjs,
      ServerDate,
      $token$: this.accessToken,
      ...additionalParams
    };

    if (isPassive) return passive;

    return {
      ...passive,
      setTimeout: this._setTimeout,
      setInterval: this._setInterval,
      $prev$_: this.prevEntry(),
      $http$: this.httpGet,
      $post$: this.httpPost,
      $upload$: this.uploadFile,
      $endpoint$: this.endpointGet,
      $reload$: this.refreshScreen.bind(this),
      $el$: this.form()?.data?.items,
      $form$: this.form().data,
      $loadjs$: this.loadScript,
      $digest$: this.$digest$,
      $toast$: this.$toast$,
      $update$: this.updateField,
      $updateLookup$: this.updateLookup,
      // Resolved lazily: the module is fetched only for screens that use echarts.
      get echarts() { return getEcharts(); },
      $live$: this.runService?.$live$(this.liveSubscription, this.$digest$),
      $merge$: deepMerge,
      $web$: this.runService.web,
      $go: this.goObj(),
      $popup: this.popObj(),
      $q$: this.$q,
      $showNav$: this.openNav,
    };
  }

  _eval = (data: any, v: string) => {
    // Note: Parameter 'data' is passed by original code but logic expects this.entry() details
    const bindings = this.getEvalContext(this.entry(), this.entry()?.data, false);
    return this.executeEval(v, bindings, this.compiledEvalCache);
  }

  _qrEval = (code: string, v: string) => {
    const bindings = this.getEvalContext(this.entry(), this.entry()?.data, false, { $code$: code });
    return this.executeEval(v, bindings, this.compiledQrEvalCache);
  }

  _pre = (entry: any, code: string, bulk: any) => {
    const bindings = this.getEvalContext(entry, entry?.data, true, { 
      $maps$: this.mapList(), 
      $lookupList$: this.lookup, 
      $bulk$: bulk 
    });
    return this.executeEval(code, bindings, this.preCache);
  }

  // --- End DRY Engine ---

  httpGet = (url: string, callback: any, error: any) => lastValueFrom(this.runService.httpGet(url, callback, error).pipe(tap(() => this.$digest$())));
  httpPost = (url: string, body: any, callback: any, error: any) => lastValueFrom(this.runService.httpPost(url, body, callback, error).pipe(tap(() => this.$digest$())));
  endpointGet = (code: string, params: any, callback: any, error: any) => lastValueFrom(this.runService.endpointGet(code, this.screen().appId, params, callback, error).pipe(tap(() => this.$digest$())))

  uploadFile = (obj: any, callback: any, error: any) => lastValueFrom(this.entryService.uploadAttachmentOnce(obj.file, obj.itemId, obj.bucketId, this.app()?.id, obj.file.name)
    .pipe(tap({ next: callback, error: error }), first()));

  $digest$ = () => {
    // markForCheck() also flags ancestor views (appshell is OnPush), so bindings
    // like `app()?.x?.noframe` on the parent shell are re-evaluated.
    this.cdr.markForCheck();
    this.cdr.detectChanges()
  }

  updateField = (entryId: number, value: any, callback: any, error: any) => {
    return lastValueFrom(this.entryService.updateField(entryId, value, this.screen()?.appId)
      .pipe(
        tap({ next: callback, error: error }), first()
      ));
  }

  updateLookup = (entryId: number, value: any, callback: any, error: any) => {
    return lastValueFrom(this.entryService.updateLookup(entryId, value, this.screen()?.appId)
      .pipe(
        tap({ next: callback, error: error }), first()
      ));
  }

  timeoutList: any[] = [];
  _setTimeout = (functionRef: Function, delay: number, ...param: any[]) => {
    let timeoutId = setTimeout(() => {
      functionRef();
      this.$digest$();
    }, delay, ...param)
    this.timeoutList.push(timeoutId);
  }

  intervalList: any[] = [];
  _setInterval = (functionRef: Function, delay: number, ...param: any[]) => {
    let intervalId = setInterval(() => {
      functionRef();
      this.$digest$();
    }, delay, ...param)
    this.intervalList.push(intervalId);
  }

  // goObj: any = {};
  // goObjWParam: any = {};
  // popObj: any = {};
  popObjWParam: any = {};

  buildGo(entryId: any, noParam?: boolean) {
    const obj: any = {};
    const basePath = `#${this.preurl}`;
    const queryStr = noParam ? '' : `?entryId=${entryId || ''}`;

    // Obfuscate the query string instead of using clear text
    // let queryStr = '';
    // if (!noParam) {
    //   const encodedSpace = btoaUTF(JSON.stringify({ entryId: entryId || '' }), 'u');
    //   queryStr = `?_=${encodedSpace}`;
    // }

    this.screen().actions?.forEach((ac: any) => {
      const next = ac.next;
      let path = '';

      // 2. Use a switch statement to group identical routing patterns
      switch (ac.nextType) {
        
        // --- Form Routes WITH query parameters ---
        case 'view':
        case 'edit':
        case 'prev':
          path = `/form/${next}/${ac.nextType}${queryStr}`;
          break;
        case 'facet':
          path = `/form/${next}/${ac.x?.nextFacet}${queryStr}`;
          break;

        // --- Form Routes WITHOUT query parameters ---
        case 'form':
          path = `/form/${next}/add`;
          break;
        case 'view-single':
        case 'edit-single':
          path = `/form/${next}/${ac.nextType}`;
          break;

        // --- Screen Routes ---
        case 'screen':
          path = `/screen/${next}${queryStr}`;
          break;
        case 'static':
          path = `/screen/${next}`;
          break;

        // --- Direct Resource Routes (dataset, dashboard, lookup, user) ---
        case 'dataset':
        case 'dashboard':
        case 'lookup':
        case 'user':
          path = `/${ac.nextType}/${next}`;
          break;
      }

      // 3. Assign to the object if a valid path was generated
      if (path) {
        obj[ac.id] = `${basePath}${path}`;
      }
    });

    return obj;
  }

  buildPop(eId: any, noHash?: boolean, noParam?: boolean) {
    const pop: any = {};

    // Use optional chaining in case actions is undefined
    this.screen().actions?.forEach(ac => {
      
      let type: string;
      let facet: string | null = null;
      let requiresParam = false;

      switch (ac.nextType) {
        case 'view':
          type = 'view';
          facet = 'view';
          requiresParam = true;
          break;
        case 'edit':
        case 'prev':
          type = 'form';
          facet = ac.nextType; 
          requiresParam = true;
          break;
        case 'facet':
          type = 'form';
          facet = ac.x?.nextFacet;
          requiresParam = true;
          break;
        case 'form':
          type = 'form';
          facet = 'add';
          break;
        case 'view-single':
          type = 'view';
          facet = 'view-single';
          break;
        case 'edit-single':
          type = 'form';
          facet = 'edit-single';
          break;
        case 'screen':
          type = 'screen';
          requiresParam = true;
          break;
        case 'static':
          type = 'screen';
          break;
        case 'dataset':
        case 'dashboard':
        case 'lookup':
        case 'user':
          type = ac.nextType;
          break;
        default:
          return; 
      }

      pop[ac.id] = (param?: any) => {
        let params: any = {};
        let targetEntryId = eId; 

        // If the passed parameter is an object, use it directly as the params
        if (param !== null && typeof param === 'object' && !Array.isArray(param)) {
          params = param;
          targetEntryId = param.entryId ?? eId; // Extract entryId if it exists inside the object
        } 
        // If the passed parameter is a primitive (like a number or string)
        else if (param !== undefined) {
          targetEntryId = param;
          params = requiresParam && !noParam ? { entryId: param } : {};
        } 
        // If no parameter is passed at all
        else {
          params = requiresParam && !noParam ? { entryId: eId } : {};
        }

        return this.inPop(this.inPopTpl(), targetEntryId, ac, type, facet, params);
      };
    });

    return pop;
  }

  inPopEntryId = signal<number>(null);
  inPopType = signal<string>('');
  inPopFacet = signal<string>('');
  inPopFormId = signal<number>(null);
  inPopParams = signal<any>({});
  // tpl, entryId, formId, 'form','prev'
  inPop(content: any, entryId: any, action: any, type: string, facet: string, params: any) {
    this.inPopEntryId.set(entryId);
    this.inPopType.set(type);
    this.inPopFacet.set(facet);
    
    // FIX: Fallback to using 'action' directly if it doesn't have a '.next' property (i.e., it's a direct formId)
    this.inPopFormId.set(action?.next !== undefined ? action.next : action);

    // FIX: Safely check for action.params
    const resolvedParams = action?.params ? this._pre(this.entry(), action.params, false) : params;

    if (resolvedParams !== null && resolvedParams !== undefined) {
      const finalParams = { ...resolvedParams, entryId: entryId };
      this.inPopParams.set(finalParams);
    }

    history.pushState(null, '', window.location.href);

    const modalInstance = this.modalService.open(content, { backdrop: 'static', size: 'lg' });
    
    forceModalCd(modalInstance, this.cdr);

    const promiseChain = modalInstance.result.then(res => {
      return res;
    }, err => {
    }).finally(() => {
    });

    this.cdr.detectChanges();

    return promiseChain;
  }

  // runAction(url: string, inpop: boolean, content: any, entryId: any, formId: any, type: string, facet: string, params: any) {
  //   if (inpop) {
  //     this.inPop(content, entryId, { next: formId }, type, facet, params)
  //   } else {
  //     let navigationExtras: NavigationExtras = {
  //       queryParams: deepMerge({ entryId: entryId }, params),
  //     };
  //     this.router.navigate([this.preurl + url], navigationExtras);
  //     this.modalService.dismissAll();
  //   }
  // }

  runAction(url: string, inpop: boolean, content: any, entryId: any, formId: any, type: string, facet: string, params: any) {
    if (inpop) {
      this.inPop(content, entryId, formId, type, facet, params);
    } else {
      // 1. Merge all query parameters
      const mergedParams = deepMerge({ entryId: entryId }, params);
      
      // 2. Encode to Base64 string
      const encodedSpace = btoaUTF(JSON.stringify(mergedParams),'u');

      // 3. Navigate with the encoded 'space' parameter instead of clear text
      this.router.navigate([this.preurl + url], { 
        queryParams: { _: encodedSpace } 
      });
      
      this.modalService.dismissAll();
    }
  }  


  entry = signal<any>({});
  prevEntry = signal<any>({});
  entryParams: any;
  loading = signal<boolean>(false);

  private activeEntryReq?: Subscription;
  loadFormEntry(fId: any) {
    if (this.activeEntryReq) this.activeEntryReq.unsubscribe();
    // if (this._entryId) {
    if (this.activeEntryId()) {
      this.loading.set(true);
      this.activeEntryReq = this.entryService.getEntry(this.activeEntryId(), fId).pipe(
        takeUntilDestroyed(this.destroyRef),
        switchMap(res => {
          this.entry.set(res);

          if (this.form().prev && res.prev) {
            return this.entryService.getEntry(res.prev?.$id, this.form().prev?.id).pipe(
              tap(resPrev => this.prevEntry.set(resPrev)),
              map(() => res)
            );
          }
          return of(res);
        })
      ).subscribe(res => {
        this.initScreen(this.screen().data.f);
        this.loading.set(false);

        this.cdr.detectChanges();
      });
    } else {
      this.loading.set(true);
      this.activeEntryReq = this.entryService.getFirstEntryByParam(this.entryParams, fId).pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe(res => {
        // this._entryId = res.id;
        this.activeEntryId.set(res.id);
        this.entry.set(res);
        this.initScreen(this.screen().data.f);
        this.loading.set(false);

        this.cdr.detectChanges();
      });
    }
  }

  // 1. Create a single computed source of truth for authorization
  authorization = computed(() => {
    const screen = this.screen();
    const user = this.user();
    const entry = this.entry();
    const lang = this.lang();
    
    let state = { isAuthorized: true, msg: "" };

    if (!screen || !user || !screen?.data?.restrictAccess) return state;

    let groupAuthorized = false;
    let approverAuthorized = false;
    let userAuthorized = false;
    let condAuthorized = false;

    let intercept = screen?.accessList?.filter((v: any) => Object.keys(user?.groups || {}).includes(v + ""));
    if (intercept?.length > 0) {
      groupAuthorized = true;
    } else {
      state.msg = lang == 'ms' ? "Anda tidak mempunyai akses kepada skrin ini" : "You are not authorized to access this screen";
    }

    if (entry?.id) {
      if (screen?.data?.accessByApprover) {
        let authorizer = Object.values(entry.approver || {}).join(",")
        approverAuthorized = authorizer.includes(user?.email)
      }
      if (screen?.data?.accessByUser) {
        userAuthorized = entry.email == user?.email
      }
      if (screen?.data?.accessByCond) {
        condAuthorized = this.preCheck(screen?.data?.accessByCond, entry, false);
      }
      if (!(approverAuthorized || userAuthorized || condAuthorized)) {
        state.msg = lang == 'ms' ? "Anda tidak mempunyai akses kepada maklumat ini" : "You are not authorized to access this information";
      }
    }

    state.isAuthorized = groupAuthorized || approverAuthorized || userAuthorized || condAuthorized;
    return state;
  });

  // 2. Project them safely
  isAuthorized = computed<boolean>(() => this.authorization().isAuthorized);
  unAuthorizedMsg = computed<string>(() => this.authorization().msg);

  // unAuthorizedMsg: string = "";
  // isAuthorized = computed<boolean>(() => this.checkAuthorized(this.screen(), this.user(), this.entry()));
  // // userUnauthorized by default is false
  // checkAuthorized = (screen, user, entry) => {
  //   if (!screen || !user) return true;

  //   if (screen?.data?.restrictAccess) {
  //     let groupAuthorized = false;
  //     let approverAuthorized = false;
  //     let userAuthorized = false;
  //     let condAuthorized = false;

  //     let intercept = screen?.accessList?.filter((v: any) => Object.keys(user?.groups || {}).includes(v + ""));
  //     if (intercept.length > 0) {
  //       groupAuthorized = true;
  //     } else {
  //       this.unAuthorizedMsg = this.lang() == 'ms' ? "Anda tidak mempunyai akses kepada skrin ini" : "You are not authorized to access this screen";
  //     }
  //     if (entry?.id) {
  //       if (screen?.data?.accessByApprover) {
  //         let authorizer = Object.values(entry.approver).join(",")
  //         approverAuthorized = authorizer.includes(user?.email)
  //       }
  //       if (screen?.data?.accessByUser) {
  //         userAuthorized = entry.email == user?.email
  //       }
  //       if (screen?.data?.accessByCond) {
  //         condAuthorized = this.preCheck(screen?.data?.accessByCond, entry, false);
  //       }
  //       if (!(approverAuthorized || userAuthorized || condAuthorized)) {
  //         this.unAuthorizedMsg = this.lang() == 'ms' ? "Anda tidak mempunyai akses kepada maklumat ini" : "You are not authorized to access this information";
  //       }
  //     }
  //     return groupAuthorized || approverAuthorized || userAuthorized || condAuthorized;
  //   } else {
  //     return true;
  //   }
  // }

  sortDir: any = {};
  sortField = signal<number>(null);
  sortFieldName = signal<string>(null);
  sortByField(id: number, name: string, field: string, dir: boolean) {
    this.sortField.set(id);
    this.sortFieldName.set(name);
    this.loadDatasetEntry(this.dataset(), this.pageNumber(), field + '~' + (dir ? 'asc' : 'desc'));
  }

  onSavedInit() {
    if (this.dataset().id) {
      this.loadDatasetEntry(this.dataset(), this.pageNumber(), this.sort());
    }
  }

  readonly hasConfPresetFilters = computed(() => {
    const dataset = this.dataset();
    return dataset?.presetFilters && Object.keys(dataset.presetFilters).some(k => String(dataset.presetFilters[k]).includes('$conf$'));
  });

  prevId: number;

  entryList = signal<any[]>([]);
  entryTotal = signal<number>(0);
  filtersEncoded = computed(() => encodeURIComponent(JSON.stringify({ ...this.filtersData(), ...this.param() })));
  confValueEncoded = computed(() => {
    const filters = this.dataset()?.presetFilters;
    
    if (!filters) return '';

    const scopeId = this.scopeId();
    const params: Record<string, string> = {}; 

    for (const [k, v] of Object.entries(filters)) {
      if (typeof v === 'string' && v.includes("$conf$")) {
        params[k] = compileTpl(v, {}, scopeId);
      }
    }

    return new URLSearchParams(params).toString();
  });
  searchText = signal<string>('');
  searchTextEncoded = computed(() => encodeURIComponent(this.searchText()));

  pageSize = signal<number>(25);
  pageNumber = signal<number>(1);
  numberOfElements = signal<number>(null);
  sort = signal<string | null>(null);
  entryPages = signal<number>(0);
  filtersByUserAndStorage: any = {};

  private activeListReq?: Subscription;
  loadDatasetEntry(ds: any, pageNumber: number, sort?: any) {
    if (ds) {
      if (this.activeListReq) this.activeListReq.unsubscribe();
      this.sort.set(sort);
      this.loading.set(true);
      let filtersAll: any = {};

      filtersAll = Object.assign(filtersAll, this.filtersData(), this._param);

      this.entryList.set([]);

      let params: any = {
        email: this.user().email,
        searchText: this.searchText(),
        filters: JSON.stringify(filtersAll),
        page: pageNumber - 1,
        size: this.screen().data.paginate ? this.pageSize() : 999999
      }

      // utk handle $conf$, if ada $conf$, override dengan value dari frontend
      if (ds.presetFilters) {
        Object.keys(ds.presetFilters)
          .filter(k => (ds.presetFilters[k] + "").includes("$conf$"))
          .forEach(k => {
            params[k] = this.compileTpl(ds.presetFilters[k] ?? '', { $user$: this.user(), $conf$: this.appConfig, $: {},$_: {}, $prev$: {}, $base$: this.base, $baseUrl$: this.baseUrl, $baseApi$: this.baseApi, $this$: this._this, $param$: this._param })
          })
      }

      params = Object.assign(params, this._pre({}, ds.x?.initParam, false));

      if (this.sort()) {
        params['sorts'] = this.sort();
      }
      params['@cond'] = this.filtersCond;

      if (this.screen().type == 'calendar') {
        this.populateCalendarEvent();
      } else {
        this.activeListReq = this.entryService.getListByDataset(ds.id, params)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: res => {

              // Add this pre-calculation map:
              const content = (res.content || []).map(e => {
                  e._go = this.buildGo(e.id);
                  e._pop = this.buildPop(e.id);
                  return e;
              });
              
              this.entryList.set(content);
              this.entryTotal.set(res.page?.totalElements);
              this.entry.set({ list: content });
              this._this._list = content;
              this.numberOfElements.set(content?.length);
              this.entryPages.set(res.page?.totalPages);

              this.initScreen(this.screen().data.f);

              try {
                this.changed.emit(res);
              } catch (e) { }

              if (this.screen().type == 'map') {
                // this.processForMap();
                this.timestamp.set(Date.now());
              }

              this.loading.set(false);

              this.cdr.detectChanges();
            },
            error: err => {
              this.loading.set(false);
            }
          })
      }
    }
  }

  timestamp = signal<number>(0);
  // mapList: any[];
  // processForMap() {
  //   this.mapList = this.entryList()
  //     .filter(e => e.data?.[this.screen().data?.coord] || (e.data?.[this.screen().data?.lat] && e.data?.[this.screen().data?.lng]))
  //     .map(e => {
  //       let longitude, latitude;
  //       if (!this.screen()?.data?.coord) {
  //         latitude = e.data[this.screen()?.data?.lat];
  //         longitude = e.data[this.screen()?.data?.lng];
  //       } else {
  //         latitude = e.data[this.screen()?.data?.coord]?.latitude;
  //         longitude = e.data[this.screen()?.data?.coord]?.longitude;
  //       }
  //       return {
  //         id: e.id,
  //         latitude: latitude,
  //         longitude: longitude,
  //         title: this.compileTpl(this.screen()?.data?.popupTpl, { $: e.data, $prev$: e.prev, $_: e, $go: this.buildGo(e.id),$popup: this.buildPop(e.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi }),
  //         marker: this.compileTpl(this.screen()?.data?.icon, { $: e.data, $prev$: e.prev, $_: e, $go: this.buildGo(e.id),$popup: this.buildPop(e.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi })
  //       }
  //     })
  //   this.timestamp.set(Date.now());
  // }

  mapList = computed(() => {
    const list = this.entryList();
    const screenData = this.screen()?.data;
    
    if (!list?.length || !screenData) return [];

    return list
      .filter(e => e.data?.[screenData?.coord] || (e.data?.[screenData?.lat] && e.data?.[screenData?.lng]))
      .map(e => {
        let longitude, latitude;
        if (!screenData?.coord) {
          latitude = e.data[screenData?.lat];
          longitude = e.data[screenData?.lng];
        } else {
          latitude = e.data[screenData?.coord]?.latitude;
          longitude = e.data[screenData?.coord]?.longitude;
        }
        return {
          id: e.id,
          latitude: latitude,
          longitude: longitude,
          title: this.compileTpl(screenData?.popupTpl, { $: e.data, $prev$: e.prev, $_: e, $go: this.buildGo(e.id),$popup: this.buildPop(e.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi }),
          marker: this.compileTpl(screenData?.icon, { $: e.data, $prev$: e.prev, $_: e, $go: this.buildGo(e.id),$popup: this.buildPop(e.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi })
        }
      });
  });

  calOptions: any;

  calEventHtml = signal<string>('');
  calEventId = signal<any>(null);
  readonly calEventTpl = viewChild<TemplateRef<any>>('calEventTpl');

  eventClick(info: any) {
    var event = info.event;
    if (event?.id) {
      if (this.screen()?.data?.popupTpl) {
        this.openCalendarEvent(event.id);
        return;
      }
      this.runCalendarEventActions(event.id);
    }
  }

  private openCalendarEvent(entryId: any) {
    const entry = this.calEntryMap.get('' + entryId);
    if (!entry) {
      this.runCalendarEventActions(entryId);
      return;
    }

    this.calEventId.set(entryId);
    this.calEventHtml.set(this.compileTpl(this.screen()?.data?.popupTpl, { $: entry.data, $prev$: entry.prev, $_: entry, $go: this.buildGo(entry.id), $popup: this.buildPop(entry.id), $param$: this._param, $this$: this._this, $user$: this.user(), $conf$: this.appConfig, $base$: base, $baseUrl$: this.baseUrl, $baseApi$: baseApi }));

    history.pushState(null, null, window.location.href);
    const modalRef = this.modalService.open(this.calEventTpl(), { size: 'lg' });
    forceModalCd(modalRef, this.cdr);
    this.cdr.detectChanges();
  }

  runCalendarEventActions(entryId: any) {
    var actions = this.screen()?.actions;
    if (actions?.length > 0) {
      this.actionLinks.set([]);
      let actionLinks: any[] = [];

      actions.forEach((action: any) => {
        let url = this.goObj()[action.id]?.replace("#", "");
        let param = action.params ? JSON.parse(action.params.replace("$code$", entryId)) : {};
        param.entryId = entryId;

        actionLinks.push({
          action: action,
          inpop: action.x?.inpop,
          url: url,
          param: param,
          label: action.label
        });
      })
      this.actionLinks.set(actionLinks);

      if (actionLinks.length == 0) {
        this.router.navigate([`${this.preurl}`, 'form', this.screen()?.dataset?.form?.id, 'view'], { queryParams: { entryId: entryId } })
      } else if (actionLinks.length == 1) {
        // If only 1 action, decide whether to open a popup or navigate based on inpop
        let link = actionLinks[0];

        if (link.inpop && this.popObj()[link.action.id]) {
          // 1. Open via Popup using popObj()
          this.popObj()[link.action.id](link.param);
        } else if (this.goObj()[link.action.id]) {
          // 2. Navigate via goObj() directly (bypassing router.navigate)
          let queryParams = new URLSearchParams(link.param).toString();
          let goUrl = this.goObj()[link.action.id];

          // Append parameters securely handling whether a '?' already exists
          window.location.href = goUrl + (goUrl.includes('?') ? '&' : '?') + queryParams;
        } else {
          // Fallback just in case goObj() fails to generate
          this.router.navigate([link.url], { queryParams: link.param });
        }
      } else {
        // if more than 1, show options
        this.showActionOptions()
      }
    } else {
      this.toastService.show("No action specified for calendar", { classname: 'bg-warning text-dark' });
    }
  }

  randomHsl = () => `hsla(${Math.random() * 360}, 60%, 40%, 1)`;

  runEntry(entryId: any) {
    // this._entryId = entryId;
    this.activeEntryId.set(entryId);
    this.loadFormEntry(this.screen()?.form?.id);
    this.router.navigate([this.preurl, 'screen', this.screen().id], { queryParams: { entryId: entryId } });
  }

  readonly scanner = viewChild<ScanComponent>('scanner');
  showActions: boolean = false;
  actionLinks = signal<any[]>([]);
  
  qrValueChange(code: any, screen: any) {
    if (code) {
      var actions = screen?.actions;
      if (actions?.length > 0) {

        this.actionLinks.set([]);
        let actionLinks: any[] = [];
        
        actions.forEach((action: any) => {
          let url = this.goObj()[action.id]?.replace("#", "");
          let param = action.params ? JSON.parse(action.params.replace("$code$", code)) : {};
          
          if (action.nextType == 'function') {
            actionLinks.push({ type: 'fn', url: url, f: action.f, label: action.label });
          } else {
            actionLinks.push({ type: 'nav', url: url, param: param, label: action.label });
          }
        });
        
        this.actionLinks.set(actionLinks);

        if (actionLinks.length == 1) {
          // if only 1 action, immediately navigate
          if (actionLinks[0].type == 'fn') {
            this._qrEval(code, actionLinks[0].f);
            this.scanner().resume(); 
          } else {
            // Safety check just in case goObj() hasn't loaded properly
            if (actionLinks[0].url) {
              this.router.navigate([actionLinks[0].url], { queryParams: actionLinks[0]?.param });
            }
          }
        } else {
          this.showActionOptions();
        }

      } else {
        alert("No action found for QR scanner :" + screen.title);
        this.scanner().resume(); // Unlock the scanner so they can try again
      }
    }
  }

  printReport() {
    window.print();
  }

  trackById(index: number, d: any): string {
    return d.id;
  }

  editFilterItems: any;
  filtersCond: string = "AND";
  editFilter(content: any, data: any) {
    this.filtersData.set({ ...data });
    history.pushState(null, null, window.location.href);

    const modalRef = this.modalService.open(content, { backdrop: 'static' });

    forceModalCd(modalRef, this.cdr);
    
    modalRef.result.then(res => {
      this.filtersData.set({ ...res });
      this.loadDatasetEntry(this.screen().dataset, 1);
    }, res => { });
      
    this.cdr.detectChanges(); // <--- ADD THIS
  }

  readonly optTpl = viewChild<TemplateRef<any>>('showOptTpl');
  readonly viewport = viewChild<any>('screenviewport');
  showActionOptions() {
    history.pushState(null, null, window.location.href);
    const modalRef = this.modalService.open(this.optTpl(), {
      modalDialogClass: 'modal-dialog-centered modal-no-footer',
      windowClass: '',
      container: '#screen-' + this.screen().id
    });

    forceModalCd(modalRef, this.cdr);

    modalRef.result.then(res => {
    }, res => {
      if (this.screen().type == 'qr') {
        this.scanner().ngOnInit();
      }
    });

    this.cdr.detectChanges(); // <--- ADD THIS
  }

  // filterIsEmpty = computed(() => Object.keys(this.filtersData()).length === 0 && this.filtersData().constructor === Object)
  filterSize = computed(() => Object.keys(this.filtersData()||{}).length);
  filterIsEmpty = computed(() => this.filterSize() === 0);

  getAsList = splitAsList;
  compileTpl(html: string, data: any) {
    delete data.$popup;
    var f = "";
    try {
      f = compileTpl(html, data, this.scopeId());
    } catch (e) {
      this.logService.log(`{screen-${this.screen()?.title}-compiletpl}-${e}`)
    }
    return f;
  }

  preCheck(entry: any, code: string, bulk: any) {
    let res = undefined;
    try {
      res = this._pre(entry, code, bulk);
    } catch (e) { this.logService.log(`{list}-${e.message}`) }
    return !code || res;
  }

  getLookupInFilter() {
    this.dataset().filters?.forEach((f: any) => {
      let ds = this.form()[f.root]?.items[f.code]?.dataSource;
      let dsInit = this.form()[f.root]?.items[f.code]?.dataSourceInit;
      let type = this.form()[f.root]?.items[f.code]?.type;
      if (ds) { 
        this.lookupKey[f.code] = {
          ds: ds,
          type: type
        }
        var param = null;
        try {
          param = new Function('$user$', 'return ' + dsInit)(this.user())
        } catch (e) { this.logService.log(`{list-${f.code}-dataSourceInit}-${e.message}`) }
        this._getLookup(f.code, dsInit ? param : null);
      }
    })
  }

  private activeLookupSubs = new Map<string, Subscription>();

  _getLookup = (code: string, param: any, cb?: any, err?: any) => {
    if (code) {
      if (this.activeLookupSubs.has(code)) {
        this.activeLookupSubs.get(code)!.unsubscribe();
      }

      const sub = this._getLookupObs(code, param, cb, err)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: res => {
            this.lookup[code] = res;
            
            // 2. Force the UI to update the dropdown list instantly
            this.cdr.detectChanges();
          }, error: err => {
          }
        });
        
      this.activeLookupSubs.set(code, sub);
    }
  }

  lookupDataObs: any = {}
  _getLookupObs(code: string, param: any, cb?: any, err?: any): Observable<any> {

    var cacheId = 'key_' + btoaUTF(this.lookupKey[code].ds + hashObject(param ?? {}), null);
    // masalah nya loading ialah async... so, mun simultaneous load, cache blom diset
    // bleh consider cache observable instead of result.
    // tp bila pake observable.. request dipolah on subscribe();
    // settle with shareReplay(1) -> keeps memory cache for late subscribers
    if (this.lookupDataObs[cacheId]) {
      return this.lookupDataObs[cacheId]
    }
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

  formLoadedFn(form: any) { 
    // this.inPopTitle.set(form?.title || 'Form'); 
    this.cdr.detectChanges();
  }
  screenLoadedFn(screen: any) { 
    // this.inPopTitle.set(screen?.title); 
    this.cdr.detectChanges();
  }
  datasetLoadedFn(screen: any) { 
    // this.inPopTitle.set(screen?.title); 
    this.cdr.detectChanges();
  }

  linkify = linkify;

  public static clearCache() {
    this.screenCache.clear();
  }

  ngOnDestroy() {
    Object.keys(this.liveSubscription).forEach(key => this.liveSubscription[key].unsubscribe());
    this.intervalList.forEach(i => clearInterval(i));
    this.timeoutList.forEach(i => clearTimeout(i));



    // Use the tracker to delete the exact properties we registered
    if (this.registeredScopeId) {
      Reflect.deleteProperty(window, '_popup_' + this.registeredScopeId);
      Reflect.deleteProperty(window, '_this_' + this.registeredScopeId);
    }

    this.elMap = {};

    // Problem delete $popup and $this$ from global because this is delayed. 
    // It will delete the newly created $popup and $this$ when loading other screen.
    // console.log("delete $popup and $this$ from global")
    // delete (window as any).$popup;
    // delete (window as any).$this;
  }
}
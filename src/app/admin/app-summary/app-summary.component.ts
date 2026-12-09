import { DecimalPipe, NgStyle, PlatformLocation, SlicePipe } from '@angular/common';
import { Component, OnInit, ChangeDetectorRef, ChangeDetectionStrategy, inject } from '@angular/core';
import { ActivatedRoute, Params, RouterLink } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { UserService } from '../../_shared/service/user.service';
import { UtilityService } from '../../_shared/service/utility.service';
import { AppService } from '../../service/app.service';
import { NgxEchartsDirective, provideEcharts } from 'ngx-echarts';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { base, baseApi, domainBase } from '../../_shared/constant.service';
import { deepMerge, splitAsList } from '../../_shared/utils';
import { hasSigninProvider } from '../../_shared/signin';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MetaTrailViewerComponent } from '../../_shared/modal/meta-trail-viewer/meta-trail-viewer.component';
import { ToastService } from '../../_shared/service/toast-service';

@Component({
  selector: 'app-app-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, NgStyle, NgxEchartsDirective, SlicePipe, FaIconComponent, RouterLink, FormsModule, MetaTrailViewerComponent],
  templateUrl: './app-summary.component.html',
  providers:[provideEcharts()],
  styleUrl: './app-summary.component.scss'
})
export class AppSummaryComponent implements OnInit {

  private userService = inject(UserService);
  private route = inject(ActivatedRoute);
  // private bucketService = inject(BucketService);
  private modalService = inject(NgbModal);
  private location = inject(PlatformLocation);
  // private router = inject(Router);
  // private runService = inject(RunService);
  private appService = inject(AppService);
  private utilityService = inject(UtilityService);
  private toastService = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  private http = inject(HttpClient);

  constructor() {
    this.location.onPopState(() => this.modalService.dismissAll(''));
    this.utilityService.testOnline$().subscribe(online => this.offline = !online);
  }

  baseApi = baseApi;
  base = base;

  offline: boolean = false;
  user: any;
  appId: any;

  summary:any = {}
  app:any = {}
  reviewReason = '';
  reviewProcessing = false;

  userMonthlyOpt:any;
  userMonthlyCumulativeOpt:any;

  entryMonthlyOpt:any;
  entryMonthlyCumulativeOpt:any;

  attachmentMonthlyOpt:any;
  attachmentMonthlyCumulativeOpt:any;
  attachmentSizeMonthlyOpt:any;
  attachmentSizeMonthlyCumulativeOpt:any;

  entryMonthIsCumulative:boolean = true;
  userMonthIsCumulative:boolean = true;
  attachmentMonthIsCumulative:boolean = true;
  attachmentSizeMonthIsCumulative:boolean = true;

  commonOpt:any = {
    legend: {
      type: 'scroll'
    },
    tooltip:{
      trigger: 'axis'
    },
    grid: {containLabel: true},
    xAxis: {
      type: 'category', axisLabel: {interval:0, rotate:45}
    },
    yAxis: {},
    series: [{type:'line',label:{position:'outer',normal:{show:true}}}],
    dataZoom: [ { type: 'inside'},{ show: true, type: 'slider'}]
  }

  platformView:boolean = false;

  ngOnInit() {
    this.userService.getCreator()
      .subscribe((user) => {
        this.user = user;
        this.cdr.detectChanges();

        this.route.data
        .subscribe(v => {
          this.platformView = v.platform;
          this.cdr.detectChanges();
        });

        this.route.parent.params
        // NOTE: I do not use switchMap here, but subscribe directly
        .subscribe((params: Params) => {
          this.appId = params['appId'];
          this.cdr.detectChanges();


          if (this.appId) {
            // let params = { email: user.email }

            this.appService.getApp(this.appId).subscribe((app) => {
              this.app = app;
              this.cdr.detectChanges();
            });

            this.appService.getSummary(this.appId).subscribe((data) => { 
              this.summary = data;
              this.summary.appId = this.appId;

              // deepMerge(Object.assign({},data)) because deepMerge is mutable because it might used as mutable in user script
              this.userMonthlyOpt = deepMerge({},this.commonOpt, {series:[{name:'Unique user count'}], dataset: { source: this.summary.users?.monthlyCount }});
              this.userMonthlyCumulativeOpt = deepMerge({},this.commonOpt, {series:[{name:'Unique user count'}], dataset: { source: this.summary.users?.monthlyCountCumulative }});
              this.entryMonthlyOpt = deepMerge({},this.commonOpt, {series:[{name:'Entry count'}],dataset: { source: this.summary.entry?.monthlyCount }});
              this.entryMonthlyCumulativeOpt = deepMerge({},this.commonOpt, {series:[{name:'Entry count'}], dataset: { source: this.summary.entry?.monthlyCountCumulative }});
              // this.attachmentMonthlyOpt = Object.assign({}, this.commonOpt, {dataset: { source: this.summary.attachment?.monthlyCount }});
              this.attachmentMonthlyOpt = deepMerge({},this.commonOpt, {series:[{name:'File count'}], dataset: { source: this.summary.attachment?.monthlyCount.map(kv=>{
                // kv.value = Math.floor(kv.value/1000);
                return kv;
              }) }});
              this.attachmentMonthlyCumulativeOpt = deepMerge({},this.commonOpt, {series:[{name:'File count'}], dataset: { source: this.summary.attachment?.monthlyCountCumulative.map(kv=>{
                // kv.value = Math.floor(kv.value/1000);
                return kv;
              }) }});
              this.attachmentSizeMonthlyOpt = deepMerge({},this.commonOpt, {series:[{name:'Size (MiB)'}], dataset: { source: this.summary.attachment?.monthlySize.map(kv=>{
                kv.value = Math.floor(kv.value/(1024*1024));
                return kv;
              }) }});
              this.attachmentSizeMonthlyCumulativeOpt = deepMerge({},this.commonOpt, {series:[{name:'Size (MiB)'}], dataset: { source: this.summary.attachment?.monthlySizeCumulative.map(kv=>{
                kv.value = Math.floor(kv.value/(1024*1024));
                return kv;
              }) }});

              this.cdr.detectChanges();
            });
          }
        });

      });
  }

  bucketTypeSizeLimit:number=5;

  entryFormCountLimit:number=5;

  exportMetadata(appId: string) {
    const url = `${this.baseApi}/app/${appId}/export`;
    
    // Optional: If you aren't using an HttpInterceptor, get your token and set headers manually
    // const token = this.userService.getToken(); // Retrieve your token
    // const headers = new HttpHeaders().set('Authorization', `Bearer ${token}`);

    this.http.get(url, {
      // headers: headers, // <-- Uncomment if manually attaching token
      responseType: 'blob' // <-- Crucial: tells Angular to expect a file, not JSON
    }).subscribe({
      next: (blob: Blob) => {
        // Create a temporary URL for the Blob and trigger the download
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        
        // You can extract the filename from the Content-Disposition header if provided by the backend,
        // or set a default one here:
        link.download = `app-metadata-${appId}.json`; 
        
        link.click();
        window.URL.revokeObjectURL(downloadUrl); // Clean up memory
      },
      error: (err) => {
        console.error('Export failed', err);
        // Handle error (e.g., show toast notification)
      }
    });
  }

  
  selectColor(number) {
    const hue = number * 137.508; // use golden angle approximation
    return `hsl(${hue},50%,75%)`;
  }
  
  getUrl(app) {
    let separator = app?.live?'.':'--dev.';
    // let note = app?.live?'':'* Please note that this app is currently in DEV mode';
    let url = app.appPath ? app.appPath + separator + domainBase : domainBase + "/#/run/" + app.id;
    return 'https://'+url;
  }

  approveReview() {
    if (!confirm(`Approve "${this.app.title}" for public access?`)) return;
    this.reviewProcessing = true;
    this.appService.approveReview(this.app.id).subscribe({
      next: app => {
        this.app = app;
        this.reviewReason = '';
        this.reviewProcessing = false;
        this.toastService.show('Application approved and published live.', { classname: 'bg-success text-light' });
        this.cdr.detectChanges();
      },
      error: err => {
        this.reviewProcessing = false;
        this.toastService.show('Approval failed: ' + (err.error?.message || 'Unknown error'), { classname: 'bg-danger text-light' });
        this.cdr.detectChanges();
      }
    });
  }

  rejectReview() {
    const reason = this.reviewReason.trim();
    if (!reason) {
      this.toastService.show('Please provide a rejection reason.', { classname: 'bg-danger text-light' });
      return;
    }
    this.reviewProcessing = true;
    this.appService.rejectReview(this.app.id, reason).subscribe({
      next: app => {
        this.app = app;
        this.reviewReason = '';
        this.reviewProcessing = false;
        this.toastService.show('Application review rejected. The creator has been notified.', { classname: 'bg-success text-light' });
        this.cdr.detectChanges();
      },
      error: err => {
        this.reviewProcessing = false;
        this.toastService.show('Rejection failed: ' + (err.error?.message || 'Unknown error'), { classname: 'bg-danger text-light' });
        this.cdr.detectChanges();
      }
    });
  }


  
  splitAsList = splitAsList

  hasSigninProvider = hasSigninProvider;

  checkLogin(app, prop){
    return app[prop];
  }
  
      // ==========================================
    // META TRAILS LOGIC
    // ==========================================
    currentMetaTrailScope: string = "";
    currentMetaTrailAppId: number;
    currentObj: any = null;

    viewMetaTrails(content: any, scope: string, appId?: number, currentObj?: any) {
        this.currentMetaTrailScope = scope;
        this.currentMetaTrailAppId = appId;
        this.currentObj = currentObj;
        history.pushState(null, '', window.location.href);
        this.modalService.open(content, { backdrop: 'static', size: 'lg' }).result.then(() => {}, () => {});
    }

    onTrailReverted(modalCloseFn: any) {
        // Refresh the lambda data when a revert happens
        // this.loadApp(this.app.id); 
    }

}

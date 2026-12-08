import { NgClass, PlatformLocation } from '@angular/common';
import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { base, domainBase } from '../../_shared/constant.service';
import { PlatformService } from '../../service/platform.service';
import { FormsModule } from '@angular/forms';
import { NgbModal, NgbNavModule } from '@ng-bootstrap/ng-bootstrap';
import { FilterPipe } from '../../_shared/pipe/filter.pipe';
import { ToastService } from '../../_shared/service/toast-service';
import { UserService } from '../../_shared/service/user.service';
import { splitAsList } from '../../_shared/utils';
import { NgCmComponent } from '../../_shared/component/ng-cm/ng-cm.component';

@Component({
  selector: 'app-admin-config',
  imports: [RouterLink, RouterLinkActive, NgClass, FaIconComponent, FormsModule, NgbNavModule, FilterPipe, NgCmComponent],
  templateUrl: './admin-config.component.html',
  styleUrl: './admin-config.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminConfigComponent implements OnInit {

  base: string = base;

  bgClassName: string = domainBase.replace(/\./g, '-');
  
  // Converted state variables to Signals
  appProps = signal<any[]>([]);
  platformProps = signal<any[]>([]);
  appGroups = signal<any[]>([]);

  appPropsFilter = signal<string>("");
  playtformPropsFilter = signal<string>("");
  appGroupsFilter = signal<string>("");
  
  user = signal<any>(null);
  
  // MetaTrail Signals
  metaTrailAppId = signal<number | null>(null);
  metaTrailScope = signal<string>("");
  isInitializingMetaTrail = signal<boolean>(false);
  isClearingMetaTrail = signal<boolean>(false);

  splitAsList = splitAsList;

  editPropsData: any = {};
  editAppGroupData: any = {};
  expandedPropRows = signal<Set<string>>(new Set());

  hasMoreThanTenLines(value: unknown): boolean {
    return String(value ?? '').split(/\r\n|\r|\n/).length > 10;
  }

  countDisabled(items: any[] | null | undefined): number {
    return (items ?? []).filter(item => !item?.enabled).length;
  }

  isPropValueExpanded(item: any): boolean {
    return this.expandedPropRows().has(this.propRowKey(item));
  }

  togglePropValue(item: any): void {
    const key = this.propRowKey(item);
    this.expandedPropRows.update(rows => {
      const updatedRows = new Set(rows);
      if (updatedRows.has(key)) updatedRows.delete(key);
      else updatedRows.add(key);
      return updatedRows;
    });
  }

  private propRowKey(item: any): string {
    return `${item.group ?? ''}:${item.id ?? item.key ?? ''}`;
  }

  private modalService = inject(NgbModal);
  private location = inject(PlatformLocation);
  private toastService = inject(ToastService);
  private userService = inject(UserService);
  private platformService = inject(PlatformService);

  constructor() {
    this.location.onPopState(() => this.modalService.dismissAll(''));
  }

  ngOnInit(): void {
    this.userService.getCreator()
      .subscribe((user) => {
        this.user.set(user);

        this.loadPlatformProps();
        this.loadAppProps();
        this.loadAppGroups();
      });
  }

  loadPlatformProps(){
    this.platformService.valueByGroup('platform')
      .subscribe((res) => {
        this.platformProps.set(res);
      });
  }

  loadAppProps() {  
    this.platformService.valueByGroup('app.prop')
      .subscribe((res) => {
        this.appProps.set(res);
      });
  }

  loadAppGroups() {  
    this.platformService.listAppGroup({size:9999})
      .subscribe((res) => {
        this.appGroups.set(res.content);
      });
  }

  editProps(content: any, item: any) {
    this.editPropsData = item;
    history.pushState(null, '', window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(data => {

        this.platformService.saveValue(data)
        .subscribe({
          next: (res) => {
            Object.assign(item, res);
            this.modalService.dismissAll();
            this.toastService.show("Property successfully saved", { classname: 'bg-success text-light' });
            this.loadAppProps();
            this.loadPlatformProps();
          }, error: (err) => {
            this.modalService.dismissAll();
            this.toastService.show("Property saving failed", { classname: 'bg-danger text-light' });
          }
        })
      }, res => { })
  }

  removeProps(id: any){
    if (confirm("Are you sure to delete this property?")) {
      this.platformService.removeValue(id)
      .subscribe({
        next: (res) => {
          this.toastService.show("Property successfully deleted", { classname: 'bg-success text-light' });
          this.loadAppProps();
          this.loadPlatformProps();
        }, error: (err) => {
          this.toastService.show("Property deleting failed", { classname: 'bg-danger text-light' });
        }
      })
    }
  }

  editAppGroup(content: any, item: any) {
    this.editAppGroupData = item;
    history.pushState(null, '', window.location.href);
    this.modalService.open(content, { backdrop: 'static' })
      .result.then(data => {

        this.platformService.saveAppGroup(data)
        .subscribe({
          next: (res) => {
            Object.assign(item, res);
            this.modalService.dismissAll();
            this.toastService.show("App Group successfully saved", { classname: 'bg-success text-light' });
            this.loadAppGroups();
          }, error: (err) => {
            this.modalService.dismissAll();
            this.toastService.show("App Group saving failed", { classname: 'bg-danger text-light' });
          }
        })
      }, res => { })
  }

  removeAppGroup(id: any){
    if (confirm("Are you sure to delete this app group?")) {
      this.platformService.removeAppGroup(id)
      .subscribe({
        next: (res) => {
          this.toastService.show("App Group successfully deleted", { classname: 'bg-success text-light' });
          this.loadAppGroups();
        }, error: (err) => {
          this.toastService.show("App Group deleting failed", { classname: 'bg-danger text-light' });
        }
      })
    }
  }

  initializeMetaTrail() {
    let targetDesc = "the entire platform";
    if (this.metaTrailAppId() || this.metaTrailScope()) {
      targetDesc = `${this.metaTrailAppId() ? 'App ID: ' + this.metaTrailAppId() : ''} ${this.metaTrailScope() ? 'Scope: ' + this.metaTrailScope() : ''}`.trim();
    }

    if (confirm(`Are you sure you want to initialize the MetaTrail baseline for ${targetDesc}? This process will run in the background.`)) {
      this.isInitializingMetaTrail.set(true);

      // Using the PlatformService method instead of raw HttpClient
      this.platformService.initMetaTrail(this.metaTrailAppId(), this.metaTrailScope()).subscribe({
        next: (res) => {
          this.isInitializingMetaTrail.set(false);
          
          if (res.success) {
             this.toastService.show(res.message, {classname: 'bg-success text-light'});
          } else {
             this.toastService.show(res.message, {classname: 'bg-danger text-light'});
          }
        },
        error: (err) => {
          this.isInitializingMetaTrail.set(false);
          this.toastService.show('Failed to trigger MetaTrail initialization. ' + err.message, {classname: 'bg-danger text-light'});
        }
      });
    }
  }

  clearMetaTrails() {
    if (!this.metaTrailAppId() && !this.metaTrailScope()) {
      this.toastService.show('App ID or Scope is required to clear records.', {classname: 'bg-warning text-dark'});
      return;
    }

    const targetDesc = `${this.metaTrailAppId() ? 'App ID: ' + this.metaTrailAppId() : ''} ${this.metaTrailScope() ? 'Scope: ' + this.metaTrailScope() : ''}`.trim();

    if (confirm(`Are you absolutely sure you want to CLEAR the MetaTrail records for ${targetDesc}? This cannot be undone.`)) {
      this.isClearingMetaTrail.set(true);
      
      // Using the PlatformService method instead of raw HttpClient
      this.platformService.clearMetaTrail(this.metaTrailAppId(), this.metaTrailScope()).subscribe({
        next: (res) => {
          this.isClearingMetaTrail.set(false);
          if (res.success) {
             this.toastService.show(res.message, {classname: 'bg-success text-light'});
          } else {
             this.toastService.show(res.message, {classname: 'bg-danger text-light'});
          }
        },
        error: (err) => {
          this.isClearingMetaTrail.set(false);
          this.toastService.show('Failed to clear MetaTrail records. ' + err.message, {classname: 'bg-danger text-light'});
        }
      });
    }
  }
}
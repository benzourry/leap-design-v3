import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { NgbModal, NgbModalConfig } from '@ng-bootstrap/ng-bootstrap';
import { of, Subject, throwError } from 'rxjs';
import { SharedModule } from '../../_shared/shared.module';
import { ToastService } from '../../_shared/service/toast-service';
import { UtilityService } from '../../_shared/service/utility.service';
import { LookupService } from '../_service/lookup.service';
import { RunService } from '../_service/run.service';
import { UserAssistantUpdatesService } from '../user-assistant/user-assistant-updates.service';
import { LookupComponent } from './lookup.component';

describe('LookupComponent', () => {
  let lookups: jasmine.SpyObj<LookupService>;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(async () => {
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['getEntryList']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['show']);
    await TestBed.configureTestingModule({
      imports: [LookupComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { params: of({}) } },
        { provide: LookupService, useValue: lookups },
        { provide: RunService, useValue: { $user: signal({}), $app: signal({ x: {} }) } },
        { provide: ToastService, useValue: toast },
        { provide: UtilityService, useValue: { testOnline$: () => of(true) } },
        { provide: UserAssistantUpdatesService, useValue: {
          lookupChanged: new Subject<number>(), registerLookupContext: () => () => {}
        } }
      ]
    }).compileComponents();
    new SharedModule(TestBed.inject(FaIconLibrary));
    TestBed.inject(NgbModalConfig).animation = false;
  });

  it('loads single and multiple lookup options without losing synchronous or asynchronous responses', () => {
    const later = new Subject<{ content: { name: string }[] }>();
    lookups.getEntryList.and.callFake((id: number) =>
      id === 1 ? of({ content: [{ name: 'First' }] }) : later);
    const component = TestBed.createComponent(LookupComponent).componentInstance;

    const fields = component.fieldsAsList('one:lookup:1,two:multiplelookup:2,other:lookup:1');
    expect(fields.map(field => field.opts)).toEqual([1, 2, 1]);
    expect(component.lookupListMap()[1]).toEqual([{ name: 'First' }]);
    later.next({ content: [{ name: 'Second' }] });
    expect(component.lookupListMap()[2]).toEqual([{ name: 'Second' }]);
    expect(lookups.getEntryList).toHaveBeenCalledTimes(2);
  });

  it('ignores stale option responses and reports failures for the current editor', () => {
    const stale = new Subject<{ content: { name: string }[] }>();
    lookups.getEntryList.and.callFake((id: number) =>
      id === 1 ? stale : throwError(() => new Error('unavailable')));
    const component = TestBed.createComponent(LookupComponent).componentInstance;

    component.fieldsAsList('old:lookup:1');
    component.fieldsAsList('new:lookup:2');
    stale.next({ content: [{ name: 'Old' }] });
    expect(component.lookupListMap()[1]).toBeUndefined();
    expect(toast.show).toHaveBeenCalledWith('Failed to load lookup options for 2', jasmine.any(Object));
  });

  it('shows loaded choices in both additional-data dropdowns', async () => {
    const options = new Subject<{ content: { code: string; name: string }[] }>();
    lookups.getEntryList.and.returnValue(options);
    const fixture = TestBed.createComponent(LookupComponent);
    const component = fixture.componentInstance;
    component.lookupLoading.set(false);
    component.lookup.set({ sourceType: 'db', x: {}, dataEnabled: true,
      dataFields: 'single:lookup:7,multiple:multiplelookup:7' });
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.toolbar button')!.click();
    fixture.detectChanges();
    options.next({ content: [{ code: 'a', name: 'Available option' }] });
    fixture.detectChanges();
    await fixture.whenStable();

    const selects = document.querySelectorAll<HTMLElement>('ngb-modal-window ng-select');
    expect(selects.length).toBe(2);
    for (const select of Array.from(selects)) {
      select.querySelector<HTMLElement>('.ng-select-container')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();
      expect(select.querySelector('.ng-option')?.textContent).toContain('Available option');
      select.querySelector<HTMLElement>('.ng-arrow-wrapper')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();
    }
    TestBed.inject(NgbModal).dismissAll();
  });

  it('shows the entry name even when its code is absent', () => {
    const fixture = TestBed.createComponent(LookupComponent);
    const component = fixture.componentInstance;
    component.lookupLoading.set(false);
    component.lookup.set({ sourceType: 'rest', x: {}, dataEnabled: false });
    component.lookupEntryList.set([{ name: 'Visible name' }]);
    component.hasLoadList.set(true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.lookup-name')?.textContent).toContain('Visible name');
  });
});

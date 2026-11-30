import { provideHttpClient } from '@angular/common/http';
import { ApplicationRef, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { firstValueFrom, of } from 'rxjs';
import { SharedModule } from '../../../_shared/shared.module';
import { ToastService } from '../../../_shared/service/toast-service';
import { LookupService } from '../../../run/_service/lookup.service';
import { DashboardService } from '../../../service/dashboard.service';
import { DatasetService } from '../../../service/dataset.service';
import { LambdaService } from '../../../service/lambda.service';
import { SignaService } from '../../../service/signa.service';
import { LambdaEditDialogComponent } from './lambda-edit-dialog.component';
import { LambdaEditDialogService } from './lambda-edit-dialog.service';
import { LambdaEditorComponent } from './lambda-editor.component';

@Component({ template: '' })
class HostComponent {}

describe('LambdaEditDialogService', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideHttpClient(),
        { provide: DatasetService, useValue: { getDatasetList: () => of([{ id: 1, title: 'Dataset' }]) } },
        { provide: DashboardService, useValue: { getDashboardList: () => of([{ id: 2, title: 'Dashboard' }]) } },
        { provide: LookupService, useValue: { getLookupList: () => of({ content: [{ id: 3, name: 'Lookup' }] }) } },
        { provide: SignaService, useValue: { getSignaList: () => of({ content: [{ id: 4, name: 'Signature' }] }) } },
        { provide: LambdaService, useValue: {
          isCodeTaken: () => of(false),
          getLibraries: () => of([
            { id: 5, name: 'Current', appId: 1, platformWide: false },
            { id: 6, name: 'Staff library', appId: 1, platformWide: false },
            { id: 7, name: 'Shared', appId: 2, platformWide: true }
          ])
        } },
        { provide: ToastService, useValue: { show: jasmine.createSpy('show') } }
      ]
    }).compileComponents();
    new SharedModule(TestBed.inject(FaIconLibrary));
    spyOn(history, 'pushState');
  });

  it('opens the actual dialog with bindings, signatures and validation, and closes without navigation', async () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const modal = TestBed.inject(NgbModal);
    const open = spyOn(modal, 'open').and.callThrough();
    const result = TestBed.inject(LambdaEditDialogService).open(1, 'creator@example.test', {
      data: { digisign: true }, content: 'first<br/>second'
    });
    const reference = open.calls.mostRecent().returnValue;
    const dialog: LambdaEditDialogComponent = reference.componentInstance;
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();

    expect(dialog.appId()).toBe(1);
    expect(dialog.editLambdaData().content).toBe('first\nsecond');
    expect(dialog.editLambdaData().email).toBe('creator@example.test');
    expect(dialog.bindingSrcs).toEqual(jasmine.arrayContaining([
      { name: 'Dataset', type: 'dataset', srcId: 1 },
      { name: 'Dashboard', type: 'dashboard', srcId: 2 },
      { name: 'Lookup', type: 'lookup', srcId: 3 },
      { name: 'Staff library', type: 'lambda', srcId: 6 },
      { name: 'Shared (Platform)', type: 'lambda', srcId: 7 }
    ]));
    const windowElement = document.querySelector<HTMLElement>('ngb-modal-window')!;
    expect(windowElement.querySelector('#platformLibrary')).toBeNull();
    expect(windowElement.querySelector('select[name=signa]')?.textContent).toContain('Signature');
    expect(windowElement.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.disabled).toBeTrue();
    windowElement.querySelector<HTMLElement>('ng-select[name=binds] .ng-select-container')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    TestBed.inject(ApplicationRef).tick();
    const groups = Array.from(windowElement.querySelectorAll<HTMLElement>('.ng-optgroup'));
    expect(groups.map(group => group.textContent?.trim())).toEqual([
      'Services', 'Datasets', 'Dashboards', 'Lookups', 'Lambda libraries'
    ]);
    const options = Array.from(windowElement.querySelectorAll<HTMLElement>('.ng-option'));
    const libraryOption = options.find(option => option.textContent?.includes('Staff library'))!;
    const datasetOption = options.find(option => option.textContent?.includes('Dataset'))!;
    let libraryGroup = libraryOption.previousElementSibling;
    while (libraryGroup && !libraryGroup.classList.contains('ng-optgroup')) {
      libraryGroup = libraryGroup.previousElementSibling;
    }
    expect(libraryGroup).toBe(groups[4]);
    expect(datasetOption.previousElementSibling).toBe(groups[1]);
    expect(libraryOption.querySelector('[data-icon=book]')).not.toBeNull();
    expect(libraryOption.querySelector('.visually-hidden')?.textContent).toContain('Library');
    expect(datasetOption.querySelector('[data-icon=book]')).toBeNull();
    libraryOption.click();
    expect(dialog.editLambdaData().binds).toEqual([{ name: 'Staff library', type: 'lambda', srcId: 6 }]);
    const previousUrl = window.location.href;
    windowElement.querySelector<HTMLInputElement>('#library')!.click();
    const rejection = expectAsync(result).toBeRejected();
    const hidden = firstValueFrom(reference.hidden);
    windowElement.querySelector<HTMLButtonElement>('.modal-footer .btn-round')!.click();
    await rejection;
    await hidden;
    expect(dialog.editLambdaData().data?.library).toBeUndefined();
    expect(window.location.href).toBe(previousUrl);
  });

  it('shows the platform-wide option to managers and clears it when the library is disabled', async () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const modal = TestBed.inject(NgbModal);
    const open = spyOn(modal, 'open').and.callThrough();
    const result = TestBed.inject(LambdaEditDialogService).open(1, 'creator@example.test', {
      id: 5, name: 'Existing', lang: 'js', code: 'existing', data: { library: true, platformLibrary: true }
    }, true);
    const reference = open.calls.mostRecent().returnValue;
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();
    const platform = document.querySelector<HTMLInputElement>('#platformLibrary')!;
    expect(platform.checked).toBeTrue();
    platform.click();
    expect(platform.checked).toBeFalse();
    platform.click();
    expect(platform.checked).toBeTrue();
    const library = document.querySelector<HTMLInputElement>('#library')!;
    library.click();
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();
    expect(platform.disabled).toBeTrue();
    library.click();
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();
    expect(platform.disabled).toBeFalse();
    expect(platform.checked).toBeTrue();
    library.click();
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();
    const hidden = firstValueFrom(reference.hidden);
    document.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.click();
    const saved = await result;
    expect(saved.data?.platformLibrary).toBeFalse();
    await hidden;
  });

  it('converts edited content back when the dialog is saved', async () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const modal = TestBed.inject(NgbModal);
    const open = spyOn(modal, 'open').and.callThrough();
    const result = TestBed.inject(LambdaEditDialogService).open(1, 'creator@example.test', {
      id: 5, name: 'Existing', lang: 'js', code: 'existing', content: 'first<br/>second', data: {}
    });

    const reference = open.calls.mostRecent().returnValue;
    const dialog: LambdaEditDialogComponent = reference.componentInstance;
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    TestBed.inject(ApplicationRef).tick();
    expect(dialog.bindingSrcs).not.toContain({ name: 'Current', type: 'lambda', srcId: 5 });
    document.querySelector<HTMLInputElement>('#library')!.click();
    const hidden = firstValueFrom(reference.hidden);
    document.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.click();
    const saved = await result;
    expect(saved.content).toBe('first<br/>second');
    expect(saved.data?.library).toBeTrue();
    await hidden;
  });

  it('saves scoped library bindings and clears the option when the library is disabled', async () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const modal = TestBed.inject(NgbModal);
    const open = spyOn(modal, 'open').and.callThrough();
    const result = TestBed.inject(LambdaEditDialogService).open(1, 'creator@example.test', {
      id: 5, name: 'Existing', lang: 'js', code: 'existing', data: { library: true }
    });
    const reference = open.calls.mostRecent().returnValue;
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    const scoped = document.querySelector<HTMLInputElement>('#scopedLibraryBindings')!;
    expect(scoped.disabled).toBeFalse();
    scoped.click();
    const hidden = firstValueFrom(reference.hidden);
    document.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.click();
    const saved = await result;
    expect(saved.data?.scopedLibraryBindings).toBeTrue();
    await hidden;

    const secondResult = TestBed.inject(LambdaEditDialogService).open(1, 'creator@example.test', saved);
    const secondReference = open.calls.mostRecent().returnValue;
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    document.querySelector<HTMLInputElement>('#library')!.click();
    TestBed.inject(ApplicationRef).tick();
    await host.whenStable();
    expect(document.querySelector<HTMLInputElement>('#scopedLibraryBindings')!.disabled).toBeTrue();
    const secondHidden = firstValueFrom(secondReference.hidden);
    document.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.click();
    const secondSaved = await secondResult;
    expect(secondSaved.data?.scopedLibraryBindings).toBeFalse();
    await secondHidden;
  });

  it('offers the preserved library variable after an app import', () => {
    const editor: LambdaEditorComponent = Object.create(LambdaEditorComponent.prototype);
    editor.lambda = { binds: [
      { type: 'lambda', srcId: 20, params: 'lambda_2', name: 'Imported' },
      { type: 'lambda', srcId: 30, name: 'New' }
    ] };
    editor.extraAutoComplete = [];

    editor.populateAutoComplete();

    const labels = editor.extraAutoComplete.map(item => item.label);
    expect(labels).toEqual(jasmine.arrayContaining(['lambda_2', 'lambda_30']));
    expect(labels).not.toContain('lambda_20');
  });
});

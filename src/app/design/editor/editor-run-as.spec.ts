import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { of, throwError } from 'rxjs';
import { SharedModule } from '../../_shared/shared.module';
import { LoadingService } from '../../_shared/service/loading.service';
import { UserService } from '../../_shared/service/user.service';
import { UtilityService } from '../../_shared/service/utility.service';
import { ViewportService } from '../../_shared/service/viewport.service';
import { AppService } from '../../service/app.service';
import { AssistantStatusService } from './assistant/assistant-status.service';
import { EditorSearchService } from './editor-search.service';
import { EditorComponent } from './editor.component';

describe('Editor Run As dialog', () => {
  const appId = '987654321';
  const historyKey = `debugEmailHistory-${appId}`;
  const legacyKey = `debugEmail-${appId}`;
  const keys = [historyKey, legacyKey, 'debugAppId'];
  let saved: (string | null)[];
  let getUserDebug: jasmine.Spy;

  beforeEach(async () => {
    saved = keys.map(key => localStorage.getItem(key));
    keys.forEach(key => localStorage.removeItem(key));
    getUserDebug = jasmine.createSpy('getUserDebug').and.returnValue(of({}));
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([{ path: 'design/:appId', component: EditorComponent }]),
        { provide: UserService, useValue: { getCreator: () => of({ email: 'creator@example.test' }), getUserDebug } },
        { provide: AppService, useValue: {
          getApp: () => of({ id: Number(appId), title: 'App', email: ['creator@example.test'] }),
          getCopyRequestList: () => of({ content: [] })
        } },
        { provide: UtilityService, useValue: { testOnline$: () => of(true) } },
        { provide: ViewportService, useValue: { isMobile: signal(false) } },
        { provide: LoadingService, useValue: { isLoadingSignal: signal(false) } },
        { provide: AssistantStatusService, useValue: { available: signal(false), check: () => {} } }
      ]
    }).overrideComponent(EditorComponent, {
      set: { providers: [{ provide: EditorSearchService, useValue: { items: signal([]), load: () => {} } }] }
    }).compileComponents();
    new SharedModule(TestBed.inject(FaIconLibrary));
  });

  afterEach(() => {
    TestBed.inject(NgbModal).dismissAll();
    keys.forEach((key, index) => {
      if (saved[index] === null) localStorage.removeItem(key);
      else localStorage.setItem(key, saved[index]!);
    });
  });

  async function openDialog() {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/design/${appId}`, EditorComponent);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    (harness.routeNativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-success')!.click();
    harness.detectChanges();
    return { harness, navigate };
  }

  it('shows previous emails with photos and runs the clicked user', async () => {
    localStorage.setItem(historyKey, JSON.stringify(['first@example.test', 'other+tag@example.test']));
    localStorage.setItem(legacyKey, 'last@example.test');
    localStorage.setItem('debugAppId', appId);
    const { harness, navigate } = await openDialog();
    const dialog = document.querySelector<HTMLElement>('.modal')!;
    const entries = dialog.querySelectorAll<HTMLButtonElement>('.list-group-item > button:first-child');
    expect(entries.length).toBe(2);
    expect(dialog.querySelector<HTMLInputElement>('#run-as-email')!.value).toBe('last@example.test');
    expect(entries[1].querySelector('img')!.getAttribute('src')).toContain(`/user/${appId}/photo/other%2Btag%40example.test`);

    entries[1].click();
    await harness.fixture.whenStable();
    expect(getUserDebug).toHaveBeenCalledWith('other+tag@example.test', appId);
    expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual([
      'other+tag@example.test', 'first@example.test'
    ]);
    expect(navigate).toHaveBeenCalledWith(['run', appId]);
  });

  it('migrates the previously stored email for this app', async () => {
    localStorage.setItem(legacyKey, 'last@example.test');
    localStorage.setItem('debugAppId', 'another-app');
    const { harness } = await openDialog();
    const dialog = document.querySelector<HTMLElement>('.modal')!;
    expect(dialog.querySelector('.list-group-item')!.textContent).toContain('last@example.test');
    expect(dialog.querySelector<HTMLInputElement>('#run-as-email')!.value).toBe('creator@example.test');
    expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(['last@example.test']);
    harness.detectChanges();
  });

  it('accepts a new email, trims it, and avoids duplicate history entries', async () => {
    localStorage.setItem(historyKey, JSON.stringify(['Person@example.test']));
    const { harness } = await openDialog();
    const input = document.querySelector<HTMLInputElement>('#run-as-email')!;
    input.value = ' person@example.test ';
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    document.querySelector<HTMLFormElement>('.modal form')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
    expect(getUserDebug).toHaveBeenCalledWith('person@example.test', appId);
    expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(['person@example.test']);
  });

  it('removes an email from the Run As history without running it', async () => {
    localStorage.setItem(historyKey, JSON.stringify(['first@example.test', 'other@example.test']));
    const { harness, navigate } = await openDialog();
    const removeButtons = document.querySelectorAll<HTMLButtonElement>('.modal [aria-label^="Remove"]');
    expect(removeButtons.length).toBe(2);

    removeButtons[1].click();
    harness.detectChanges();

    expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(['first@example.test']);
    expect(document.querySelectorAll('.modal [aria-label^="Remove"]').length).toBe(1);
    expect(getUserDebug).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not save failed attempts or run when the dialog is cancelled', async () => {
    getUserDebug.and.callFake((email: string) => {
      localStorage.setItem(legacyKey, email);
      return throwError(() => new Error('not found'));
    });
    spyOn(window, 'alert');
    const { harness, navigate } = await openDialog();
    document.querySelector<HTMLFormElement>('.modal form')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
    expect(window.alert).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();

    (harness.routeNativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-success')!.click();
    harness.detectChanges();
    expect(document.querySelector('.modal .list-group-item')).toBeNull();
    document.querySelector<HTMLButtonElement>('.modal .btn-close')!.click();
    await harness.fixture.whenStable();
    expect(getUserDebug).toHaveBeenCalledTimes(1);
  });
});

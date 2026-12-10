import { provideHttpClient } from '@angular/common/http';
import { Component, forwardRef, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { NgbModal, NgbModalRef, NgbNavConfig } from '@ng-bootstrap/ng-bootstrap';
import { of } from 'rxjs';
import { AppService } from '../../../service/app.service';
import { PlatformService } from '../../../service/platform.service';
import { ScreenService } from '../../../service/screen.service';
import { FormService } from '../../../service/form.service';
import { NgCmComponent } from '../../component/ng-cm/ng-cm.component';
import { SharedModule } from '../../shared.module';
import { AppEditComponent, SigninTile } from './app-edit.component';

@Component({
  selector: 'app-cm',
  template: '',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => EditorStubComponent), multi: true }]
})
class EditorStubComponent implements ControlValueAccessor {
  linenumber = input<unknown>();
  writeValue(): void {}
  registerOnChange(): void {}
  registerOnTouched(): void {}
}

describe('AppEditComponent', () => {
  let fixture: ComponentFixture<AppEditComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppEditComponent],
      providers: [
        provideHttpClient(),
        { provide: AppService, useValue: {
          getPages: () => of([]),
          getCustomProviders: () => of([{ id: 1, registrationId: 'corp', clientName: 'Corp SSO' }]),
          getAppMyList: () => of({ content: [] }),
          isPathTaken: (path: string) => of(path === 'taken')
        } },
        { provide: ScreenService, useValue: { getScreenList: () => of([]) } },
        { provide: FormService, useValue: { getListBasic: () => of({ content: [{ id: 12, title: 'Registration' }] }) } },
        { provide: PlatformService, useValue: { listAppGroup: () => of({ content: [] }) } }
      ]
    })
      .overrideComponent(AppEditComponent, {
        remove: { imports: [NgCmComponent] },
        add: { imports: [EditorStubComponent] }
      })
      .compileComponents();
    new SharedModule(TestBed.inject(FaIconLibrary));
    TestBed.inject(NgbNavConfig).animation = false;
    fixture = TestBed.createComponent(AppEditComponent);
    fixture.componentRef.setInput('user', { email: 'test@example.invalid' });
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', layout: 'sidemenu', status: 'local', x: {}
    });
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
  });

  it('uses the modal background rather than the surface token for tab content', () => {
    host.style.setProperty('--bs-modal-bg', 'rgb(23, 45, 67)');
    host.style.setProperty('--reka-bg-surface', 'rgb(89, 90, 91)');
    const outlet = host.querySelector<HTMLElement>('.tab-content')!;
    expect(getComputedStyle(outlet).backgroundColor).toBe('rgb(23, 45, 67)');
  });

  it('lets the modal grow with tall tab content instead of scrolling the pane', () => {
    const pane = host.querySelector<HTMLElement>('.single-pane')!;
    const extraContent = document.createElement('div');
    extraContent.style.height = '120vh';
    pane.appendChild(extraContent);

    expect(pane.getBoundingClientRect().height).toBeGreaterThan(window.innerHeight);
    expect(pane.clientHeight).toBe(pane.scrollHeight);
    expect(getComputedStyle(pane).overflowY).toBe('visible');
  });

  it('updates layout and live review state', async () => {
    spyOn(TestBed.inject(NgbModal), 'open')
      .and.returnValue({ result: Promise.resolve(true) } as NgbModalRef);
    for (const id of ['topnav', 'appXLive']) {
      host.querySelector<HTMLInputElement>(`#${id}`)!.click();
      fixture.detectChanges();
    }
    await fixture.whenStable();
    fixture.detectChanges();
    const data = fixture.componentInstance._data;
    expect(data.layout).toBe('topnav');
    expect(fixture.componentInstance.isReviewPending).toBeTrue();
    expect(host.querySelector('.alert-warning')).not.toBeNull();
  });

  it('adds, reorders and removes sign-in providers from the tile row', () => {
    const component = fixture.componentInstance;
    expect(component._data.enabledSignin).toEqual([]);
    expect(host.querySelectorAll('.signin-tiles > .provider-tile').length).toBe(0);
    expect(host.querySelectorAll('.add-provider-tile').length).toBe(1);

    component.addBuiltinProvider('google');
    component.addExistingCustomProvider({ registrationId: 'corp' });
    fixture.detectChanges();

    const tileNames = () => Array.from(
      host.querySelectorAll<HTMLElement>('.signin-tiles > .provider-tile .tile-name')
    ).map(name => name.textContent?.trim());
    expect(tileNames()).toEqual(['Google Account', 'Corp SSO']);
    expect(component._data.enabledSignin).toEqual(['google', 'corp']);
    // Only custom providers can be edited
    expect(host.querySelectorAll('.tile-edit-btn').length).toBe(1);

    // The first tile's move-right button swaps it with the next tile
    host.querySelectorAll<HTMLButtonElement>('.tile-toolbar .tile-action-btn')[1]!.click();
    fixture.detectChanges();
    expect(component._data.enabledSignin).toEqual(['corp', 'google']);
    expect(tileNames()).toEqual(['Corp SSO', 'Google Account']);

    host.querySelector<HTMLButtonElement>('.tile-remove-btn')!.click();
    fixture.detectChanges();
    expect(component._data.enabledSignin).toEqual(['google']);
    expect(tileNames()).toEqual(['Google Account']);
  });

  it('renames a sign-in provider inline into x.signinLbl', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.signin-tiles .tile-name')!.click();
    fixture.detectChanges();

    const input = host.querySelector<HTMLInputElement>('.signin-tiles input.form-control')!;
    expect(input.placeholder).toBe('Google Account');
    // the editor must fit inside the tile's own cell instead of widening it
    expect(input.getBoundingClientRect().width)
      .toBeLessThanOrEqual((input.closest('.signin-tile') as HTMLElement).clientWidth);
    // typing can start immediately, which also makes blur-to-commit reliable
    expect(document.activeElement).toBe(input);
    input.value = 'Google Workspace';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(component._data.x.signinLbl).toEqual({ google: 'Google Workspace' });
    expect(host.querySelector('.signin-tiles .tile-name')!.textContent?.trim()).toBe('Google Workspace');

    // Clearing the label falls back to the catalog name
    host.querySelector<HTMLButtonElement>('.signin-tiles .tile-name')!.click();
    fixture.detectChanges();
    const cleared = host.querySelector<HTMLInputElement>('.signin-tiles input.form-control')!;
    cleared.value = '';
    cleared.dispatchEvent(new Event('input'));
    cleared.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(component._data.x.signinLbl).toBeUndefined();
    expect(host.querySelector('.signin-tiles .tile-name')!.textContent?.trim()).toBe('Google Account');
  });

  it('cancels an inline rename on escape', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.signin-tiles .tile-name')!.click();
    fixture.detectChanges();
    const input = host.querySelector<HTMLInputElement>('.signin-tiles input.form-control')!;
    input.value = 'Discarded';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(component._data.x.signinLbl).toBeUndefined();
    expect(host.querySelector('.signin-tiles .tile-name')!.textContent?.trim()).toBe('Google Account');
  });

  it('treats the tile remove button as cancel while renaming', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.signin-tiles .tile-name')!.click();
    fixture.detectChanges();

    const remove = host.querySelector<HTMLButtonElement>('.tile-remove-btn')!;
    expect(remove.title).toBe('Cancel rename');

    remove.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    remove.click();
    fixture.detectChanges();

    expect(component.editingSignin).toBeNull();
    expect(component._data.enabledSignin).toEqual(['google']);
    expect(host.querySelector('.signin-tiles .tile-name')!.textContent?.trim()).toBe('Google Account');

    // Once the editor is closed the same button removes the provider again.
    host.querySelector<HTMLButtonElement>('.tile-remove-btn')!.click();
    fixture.detectChanges();
    expect(component._data.enabledSignin).toEqual([]);
  });

  it('commits an open rename when another tile is renamed', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    component.addBuiltinProvider('github');
    fixture.detectChanges();

    host.querySelectorAll<HTMLButtonElement>('.signin-tiles .tile-name')[0].click();
    fixture.detectChanges();
    const input = host.querySelector<HTMLInputElement>('.signin-tiles input.form-control')!;
    input.value = 'Google Workspace';
    input.dispatchEvent(new Event('input'));

    host.querySelectorAll<HTMLButtonElement>('.signin-tiles .tile-name')[0].click();
    fixture.detectChanges();

    expect(component._data.x.signinLbl).toEqual({ google: 'Google Workspace' });
    expect(component.editingSignin).toBe('github');
  });

  it('keeps an open rename when the dialog is confirmed', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.signin-tiles .tile-name')!.click();
    fixture.detectChanges();
    const input = host.querySelector<HTMLInputElement>('.signin-tiles input.form-control')!;
    input.value = 'Google Workspace';
    input.dispatchEvent(new Event('input'));

    component.done(component._data);

    expect(component._data.x.signinLbl).toEqual({ google: 'Google Workspace' });
  });

  it('drops labels of providers that are no longer enabled', () => {
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', enabledSignin: ['google'],
      x: { signinLbl: { google: 'Google Workspace', github: 'GitHub Enterprise' } }
    });
    fixture.componentInstance.ngOnInit();

    expect(fixture.componentInstance._data.x.signinLbl).toEqual({ google: 'Google Workspace' });
  });

  it('reorders sign-in providers dropped onto a new position', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    component.addBuiltinProvider('github');
    component.addBuiltinProvider('local');
    fixture.detectChanges();

    // The tile row is a CDK drop list; only provider tiles are draggable
    expect(host.querySelector('.signin-tiles')!.classList).toContain('cdk-drop-list');
    expect(host.querySelectorAll('.signin-tiles > .cdk-drag').length).toBe(3);
    expect(host.querySelector('.add-provider-tile')!.closest('.cdk-drag')).toBeNull();

    const dragEvent = { previousIndex: 0, currentIndex: 2 } as CdkDragDrop<SigninTile[]>;
    component.dropSigninProvider(dragEvent);
    fixture.detectChanges();

    expect(component._data.enabledSignin).toEqual(['github', 'local', 'google']);
    const tileNames = Array.from(
      host.querySelectorAll<HTMLElement>('.signin-tiles > .provider-tile .tile-name')
    ).map(name => name.textContent?.trim());
    expect(tileNames[2]).toBe('Google Account');
  });

  it('previews the App Welcome Text with the runtime login layout', () => {
    const component = fixture.componentInstance;
    component.addBuiltinProvider('google');
    component.addBuiltinProvider('local');
    component._data.x.welcomeText = '<style>app-login{background:url(bg.png)}</style><div>Welcome to Test</div>';
    fixture.detectChanges();

    host.querySelector<HTMLInputElement>('#welcomeModePreview')!.click();
    fixture.detectChanges();

    const frame = host.querySelector<HTMLIFrameElement>('app-welcome-text-preview iframe')!;
    expect(frame).not.toBeNull();
    expect(frame.srcdoc).toContain('Welcome to Test');
    expect(frame.srcdoc).toContain('app-login{background:url(bg.png)}');
    expect(frame.srcdoc).toContain('id="btn-login-google"');
    expect(frame.srcdoc).toContain('id="input-signup-email"');
    expect(frame.srcdoc).toContain('overscroll-behavior: auto');
    expect(host.querySelector('app-cm[name="welcomeText"]')).toBeNull();

    host.querySelector<HTMLInputElement>('#welcomeModeEditor')!.click();
    fixture.detectChanges();
    expect(host.querySelector('app-cm[name="welcomeText"]')).not.toBeNull();
  });

  it('previews the Custom Menu Style CSS on the runtime navigation panel', () => {
    const component = fixture.componentInstance;
    component._data.title = 'Test App';
    component._data.theme = '#123456';
    component._data.x.menuCss = 'background: url(bg.png) no-repeat;\nbackground-size: cover;';
    fixture.detectChanges();

    host.querySelector<HTMLInputElement>('#menuModePreview')!.click();
    fixture.detectChanges();

    const frame = host.querySelector<HTMLIFrameElement>('app-menu-style-preview iframe')!;
    expect(frame).not.toBeNull();
    expect(frame.srcdoc).toContain('background: url(bg.png) no-repeat;');
    expect(frame.srcdoc).toContain('background-color: #123456;');
    expect(frame.srcdoc).toContain('class="app-nav"');
    expect(frame.srcdoc).toContain('Test App');
    expect(frame.srcdoc).toContain('svg-inline--fa');
    expect(frame.srcdoc).toContain('overscroll-behavior: auto');
    expect(frame.style.zoom).toBe('0.75');
    expect(host.querySelector('app-cm[name="menuCss"]')).toBeNull();

    host.querySelector<HTMLInputElement>('#menuModeEditor')!.click();
    fixture.detectChanges();
    expect(host.querySelector('app-cm[name="menuCss"]')).not.toBeNull();
  });

  it('stores sign-in providers only in enabledSignin', () => {
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', useGoogle: true, useEmail: true, useUnimas: true, x: {}
    });
    fixture.componentInstance.ngOnInit();
    const data = fixture.componentInstance._data;

    expect(data.enabledSignin).toEqual(['unimas', 'google', 'local']);
    expect(data.useGoogle).toBeUndefined();
    expect(data.useEmail).toBeUndefined();
    expect(data.useUnimas).toBeUndefined();
  });

  it('asks for review confirmation before switching a dev app to live', async () => {
    let confirm!: (value: boolean) => void;
    const openSpy = spyOn(TestBed.inject(NgbModal), 'open')
      .and.returnValue({ result: new Promise<boolean>(resolve => confirm = resolve) } as NgbModalRef);
    const component = fixture.componentInstance;

    host.querySelector<HTMLInputElement>('#appXLive')!.click();
    fixture.detectChanges();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(component._data.live).toBeFalsy();
    expect(component.isReviewPending).toBeFalse();

    confirm(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component._data.live).toBeTrue();
    expect(component.isReviewPending).toBeTrue();
    expect(host.querySelector('.alert-warning')).not.toBeNull();
  });

  it('keeps a dev app unchanged when the review confirmation is dismissed', async () => {
    spyOn(TestBed.inject(NgbModal), 'open')
      .and.returnValue({ result: Promise.reject() } as NgbModalRef);
    const component = fixture.componentInstance;

    host.querySelector<HTMLInputElement>('#appXLive')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component._data.live).toBeFalsy();
    expect(component.isReviewPending).toBeFalse();
    expect(host.querySelector('.alert-warning')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('#appXLive')!.checked).toBeFalse();
  });

  it('does not ask for review confirmation when turning live off', async () => {
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', layout: 'sidemenu', status: 'local', live: true,
      reviewStatus: 'approved', x: {}
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    const openSpy = spyOn(TestBed.inject(NgbModal), 'open');
    const toggle = host.querySelector<HTMLInputElement>('#appXLive')!;
    expect(toggle.checked).toBeTrue();

    toggle.click();
    fixture.detectChanges();

    expect(openSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance._data.live).toBeFalse();
    expect(fixture.componentInstance.isReviewPending).toBeFalse();
  });

  it('edits the existing cookie banner setting in Privacy independently of form privacy', async () => {
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', layout: 'sidemenu', status: 'local', x: { cookieBanner: true }
    });
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim() === 'Privacy')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cookieBanner = host.querySelector<HTMLInputElement>('.tab-pane.active #cookieBanner')!;
    expect(cookieBanner.checked).toBeTrue();
    expect(fixture.componentInstance._data.x.leapPrivacyV1).toBeUndefined();
    cookieBanner.click();
    fixture.detectChanges();
    expect(fixture.componentInstance._data.x.cookieBanner).toBeFalse();
    cookieBanner.click();
    fixture.detectChanges();
    fixture.componentInstance.done(fixture.componentInstance._data);
    expect(fixture.componentInstance._data.x.cookieBanner).toBeTrue();
    expect(fixture.componentInstance._data.x.leapPrivacyV1).toBeUndefined();

    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim() === 'Advanced')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('.tab-pane.active #cookieBanner')).toBeNull();
  });

  it('keeps privacy disabled until enabled and saves a versioned form selection', async () => {
    expect(fixture.componentInstance._data.x.leapPrivacyV1).toBeUndefined();
    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim() === 'Privacy')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLInputElement>('#privacyEnabled')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLInputElement>('#privacyForm12')!.click();
    fixture.detectChanges();
    fixture.componentInstance.done(fixture.componentInstance._data);
    const privacy = fixture.componentInstance._data.x.leapPrivacyV1;
    expect(privacy.enabled).toBeTrue();
    expect(privacy.formIds).toEqual([12]);
    expect(privacy.version).toBeTruthy();
  });

  it('retains the previous notice when privacy settings change', () => {
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('data', {
      id: 1, title: 'Test', appPath: 'test', layout: 'sidemenu',
      x: { leapPrivacyV1: { enabled: true, version: 'v1', noticeEn: 'Original', noticeMs: 'Asal',
        contact: 'privacy@example.invalid', purposes: [], formIds: [], history: [] } }
    });
    component.ngOnInit();
    component._data.x.leapPrivacyV1.noticeEn = 'Updated';
    component.done(component._data);
    expect(component._data.x.leapPrivacyV1.version).not.toBe('v1');
    expect(component._data.x.leapPrivacyV1.history[0].noticeEn).toBe('Original');
  });

  it('keeps status and role-dependent options functional', async () => {
    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim() === 'Advanced')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('#secret')).toBeNull();
    host.querySelector<HTMLInputElement>('#status-published')!.click();
    host.querySelector<HTMLInputElement>('#reg')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('#secret')).not.toBeNull();
    host.querySelector<HTMLInputElement>('#regTypeOnly')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance._data.x.regType).toBe('one');
    host.querySelector<HTMLInputElement>('#reg')!.click();
    fixture.detectChanges();
    expect(host.querySelector('#regTypeOnly')).toBeNull();
  });

  it('retains app path validation after editing the field', async () => {
    const path = host.querySelector<HTMLInputElement>('#appPath')!;
    path.value = 'taken';
    path.dispatchEvent(new Event('input'));
    path.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.textContent).toContain('is already taken');
    expect(host.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.disabled).toBeTrue();

    path.value = 'available';
    path.dispatchEvent(new Event('input'));
    path.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.textContent).toContain('is available');
    expect(host.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!.disabled).toBeFalse();
  });

  it('keeps switches within their rows at modal widths and adapts inputs to the theme', async () => {
    const title = host.querySelector<HTMLInputElement>('#appTitle')!;
    host.setAttribute('data-bs-theme', 'light');
    const lightBackground = getComputedStyle(title).backgroundColor;
    host.setAttribute('data-bs-theme', 'dark');
    expect(getComputedStyle(title).backgroundColor).not.toBe(lightBackground);

    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim() === 'Advanced')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    for (const width of [460, 300]) {
      host.style.width = `${width}px`;
      for (const id of ['reg', 'topgap', 'devInData', 'mailbox']) {
        const toggle = host.querySelector<HTMLInputElement>(`#${id}`)!;
        const row = toggle.closest<HTMLElement>('.switch-row')!;
        const label = host.querySelector<HTMLLabelElement>(`label[for="${id}"]`)!;
        expect(toggle.getBoundingClientRect().right).withContext(id).toBeLessThanOrEqual(row.getBoundingClientRect().right);
        expect(toggle.getBoundingClientRect().left).withContext(id).toBeGreaterThanOrEqual(label.getBoundingClientRect().right);
      }
    }
  });
});

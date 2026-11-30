import { DatePipe, NgStyle, NgTemplateOutlet } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgbAccordionModule, NgbCollapseModule, NgbDropdownModule, NgbModal, NgbModalConfig, NgbNavModule } from '@ng-bootstrap/ng-bootstrap';
import { IconSplitPipe } from '../../_shared/pipe/icon-split.pipe';
import { newPrivacySettings } from '../../_shared/privacy';
import { RunService } from '../_service/run.service';
import { FormComponent } from './form.component';

describe('FormComponent privacy notice', () => {
  let fixture: ComponentFixture<FormComponent>;
  let host: HTMLElement;
  const app = signal({
    x: {
      lang: 'en',
      leapPrivacyV1: {
        ...newPrivacySettings(), enabled: true, formIds: [12], noticeEn: 'English notice',
        noticeMs: 'Notis Bahasa Malaysia', contact: 'privacy@example.invalid',
        purposes: [{ id: 'updates', en: 'Updates', ms: 'Kemaskini' }]
      }
    }
  });

  beforeEach(async () => {
    TestBed.overrideComponent(FormComponent, {
      set: {
        imports: [FormsModule, NgTemplateOutlet, NgStyle, DatePipe, RouterLink, IconSplitPipe,
          NgbAccordionModule, NgbCollapseModule, NgbDropdownModule, NgbNavModule],
        schemas: [NO_ERRORS_SCHEMA]
      }
    });
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: RunService, useValue: {
          $app: app, $user: signal({ email: 'user@example.invalid' }), $preurl: signal(''),
          $baseUrl: signal(''), $live$: () => ({}), appConfig: {}, web: {}
        } }
      ]
    }).compileComponents();
    TestBed.inject(NgbModalConfig).animation = false;
    fixture = TestBed.createComponent(FormComponent);
    fixture.componentRef.setInput('hideTitle', true);
    fixture.componentRef.setInput('formId', 12);
    fixture.componentInstance.form.set({ id: 12, x: {}, sections: [], tabs: [], items: {}, hideStatus: true });
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(NgbModal).dismissAll();
    fixture.destroy();
    host.remove();
    app.update(value => ({ ...value, x: { ...value.x, lang: 'en' } }));
  });

  it('shows a reminder until the notice is opened and preserves optional choices', async () => {
    expect(host.textContent).not.toContain('English notice');
    expect(host.querySelector('.form-check-input')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Please review your choices');
    host.querySelector<HTMLButtonElement>('.privacy-link')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = document.querySelector<HTMLElement>('ngb-modal-window')!;
    expect(dialog.getAttribute('aria-labelledby')).toBe('form_12_-privacy-heading');
    expect(dialog.textContent).toContain('English notice');
    expect(dialog.textContent).toContain('privacy@example.invalid');
    expect(host.querySelector('[role="status"]')).toBeNull();
    const choice = dialog.querySelector<HTMLInputElement>('.form-check-input')!;
    expect(choice.checked).toBeFalse();
    choice.click();
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.modal-footer button')!.click();
    await fixture.whenStable();
    expect(document.querySelector('ngb-modal-window')).toBeNull();
    expect(fixture.componentInstance.privacyChoices()['updates']).toBeTrue();
    host.querySelector<HTMLButtonElement>('.privacy-link')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.querySelector<HTMLInputElement>('ngb-modal-window .form-check-input')!.checked).toBeTrue();
  });

  it('allows the notice to be closed without choosing consent', async () => {
    host.querySelector<HTMLButtonElement>('.privacy-link')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = document.querySelector<HTMLElement>('ngb-modal-window')!;
    expect(dialog.querySelector<HTMLInputElement>('.form-check-input')!.checked).toBeFalse();
    dialog.querySelector<HTMLButtonElement>('.modal-footer button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(fixture.componentInstance.privacyChoices()['updates']).toBeUndefined();
  });

  it('shows the Bahasa Malaysia notice and choices', async () => {
    app.update(value => ({ ...value, x: { ...value.x, lang: 'ms' } }));
    fixture.detectChanges();
    expect(host.textContent).toContain('Sila semak pilihan anda');
    host.querySelector<HTMLButtonElement>('.privacy-link')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.querySelector('ngb-modal-window')!.textContent).toContain('Notis Bahasa Malaysia');
    expect(document.querySelector('ngb-modal-window')!.textContent).toContain('Kemaskini');
  });

  it('does not show a choice reminder for an existing entry', () => {
    fixture.componentInstance.entry.set({ id: 1, data: {} });
    fixture.detectChanges();
    expect(host.querySelector('[role="status"]')).toBeNull();
  });
});

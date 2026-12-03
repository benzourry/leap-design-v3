import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { baseApi } from '../../../../_shared/constant.service';
import { AssistantContextService } from '../../assistant/assistant-context.service';
import { UserAssistantConfigComponent } from './user-assistant-config.component';

describe('UserAssistantConfigComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    const appRoute = {
      snapshot: { paramMap: convertToParamMap({ appId: '5' }) },
      paramMap: of(convertToParamMap({ appId: '5' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { pathFromRoot: [appRoute] } },
        { provide: AssistantContextService, useValue: {
          listPromptEntityOptions: () => of([{ id: 7, label: 'Resource' }]),
        } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('saves selected scopes and clears the entered key after success', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    component.form.patchValue({
      enabled: true, apiBaseUrl: 'https://example.com/v1', model: 'model', apiKey: 'secret',
      profileFields: 'name, email, department',
    });
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.addEventListener('change', event => {
      component.setCapability('formFill', event);
      component.setResource('form', 7, event);
    });
    checkbox.dispatchEvent(new Event('change'));
    component.save();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant`);
    expect(request.request.body.settings.capabilities.formFill).toBeTrue();
    expect(request.request.body.settings.resources.form).toEqual([7]);
    expect(request.request.body.settings.profileFields).toEqual(['name', 'email', 'department']);
    request.flush({ settings: request.request.body.settings, apiKeyConfigured: true });
    expect(component.form.controls.apiKey.value).toBe('');
    expect(component.apiKeyConfigured()).toBeTrue();
  });

  it('keeps the form available when saving fails', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    component.save();
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush('Save failed', { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(component.loaded()).toBeTrue();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(component.error()).toBe('Save failed');
  });

  it('keeps the runtime assistant notice collapsed until the About panel is opened', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector('.assistant-about__header') as HTMLButtonElement;
    const body = fixture.nativeElement.querySelector('#assistant-about-body') as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(body.hidden).toBeTrue();
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.hidden).toBeFalse();
    expect(body.textContent).toContain('Full dataset lists are not fetched.');
  });
});

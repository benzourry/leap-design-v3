import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { baseApi } from '../../../../_shared/constant.service';
import { ToastService } from '../../../../_shared/service/toast-service';
import { AssistantContextService } from '../../assistant/assistant-context.service';
import { UserAssistantConfigComponent } from './user-assistant-config.component';

const ALL_TYPES = ['form', 'dataset', 'dashboard', 'screen', 'lookup', 'start'];
const CATALOG = [
  { key: 'resourceSearch', group: 'Navigation', label: 'Search allowed resources and records', kind: 'NAVIGATE', resourceTypes: ALL_TYPES, requires: [] },
  { key: 'resourceNavigate', group: 'Navigation', label: 'Navigate to resources and records', kind: 'NAVIGATE', resourceTypes: ALL_TYPES, requires: ['resourceSearch'] },
  { key: 'workflowSuggest', group: 'Workflows', label: 'Suggest next steps for completing a task', kind: 'SUGGEST', resourceTypes: ALL_TYPES, requires: [] },
  { key: 'formFill', group: 'Forms', label: 'Fill forms', kind: 'EXTRACT', resourceTypes: ['form'], requires: [] },
  { key: 'formSave', group: 'Forms', label: 'Save forms', kind: 'EXECUTE', resourceTypes: ['form'], requires: ['formFill'] },
  { key: 'formSubmit', group: 'Forms', label: 'Submit forms', kind: 'EXECUTE', resourceTypes: ['form'], requires: ['formFill'] },
  { key: 'formSummarize', group: 'Forms', label: 'Summarize forms', kind: 'READ', resourceTypes: ['form'], requires: [] },
  { key: 'datasetList', group: 'Datasets', label: 'List and summarize datasets', kind: 'READ', resourceTypes: ['dataset'], requires: [] },
  { key: 'datasetAdd', group: 'Datasets', label: 'Add dataset entries', kind: 'EXTRACT', resourceTypes: ['dataset'], requires: [] },
  { key: 'datasetImport', group: 'Datasets', label: 'Import dataset entries', kind: 'EXTRACT', resourceTypes: ['dataset'], requires: [] },
  { key: 'datasetEdit', group: 'Datasets', label: 'Edit dataset entries', kind: 'MUTATE', resourceTypes: ['dataset'], requires: [] },
  { key: 'datasetRemove', group: 'Datasets', label: 'Remove dataset entries', kind: 'MUTATE', resourceTypes: ['dataset'], requires: [] },
  { key: 'dashboardSummarize', group: 'Dashboards', label: 'Summarize dashboards', kind: 'READ', resourceTypes: ['dashboard'], requires: [] },
  { key: 'screenRead', group: 'Custom screens', label: 'Read custom screens', kind: 'READ', resourceTypes: ['screen'], requires: [] },
  { key: 'startRead', group: 'Start page', label: 'Read start tiles', kind: 'READ', resourceTypes: ['start'], requires: [] },
  { key: 'lookupSave', group: 'Lookups', label: 'Save lookup entries', kind: 'EXTRACT', resourceTypes: ['lookup'], requires: [] },
  { key: 'lookupImport', group: 'Lookups', label: 'Import lookup entries', kind: 'EXTRACT', resourceTypes: ['lookup'], requires: [] },
  { key: 'lookupEdit', group: 'Lookups', label: 'Edit lookup entries', kind: 'MUTATE', resourceTypes: ['lookup'], requires: [] },
  { key: 'lookupRemove', group: 'Lookups', label: 'Remove lookup entries', kind: 'MUTATE', resourceTypes: ['lookup'], requires: [] },
];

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

  function flushCatalog(): void {
    http.expectOne(`${baseApi}/app/5/user-assistant/catalog`).flush(CATALOG);
  }

  it('saves selected scopes and clears the entered key after success', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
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
    expect(TestBed.inject(ToastService).toasts().map(toast => toast.textOrTpl))
      .toContain('Assistant settings saved.');
  });

  it('splits profile fields on newlines and commas and drops duplicates', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
    component.form.patchValue({
      enabled: true, apiBaseUrl: 'https://example.com/v1', model: 'model', apiKey: 'secret',
      profileFields: 'name\nstaff.department\n name ,\n\nrealm_access.roles\n',
    });
    component.save();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant`);
    expect(request.request.body.settings.profileFields)
      .toEqual(['name', 'staff.department', 'realm_access.roles']);
    request.flush({ settings: request.request.body.settings, apiKeyConfigured: true });
  });

  it('restores the default profile fields after saving an empty list', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
    component.form.patchValue({
      enabled: true, apiBaseUrl: 'https://example.com/v1', model: 'model',
      profileFields: ' \n ',
    });
    component.save();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant`);
    expect(request.request.body.settings.profileFields).toEqual([]);
    request.flush({
      settings: { ...request.request.body.settings, profileFields: ['name', 'email'] },
      apiKeyConfigured: false,
    });
    expect(component.form.controls.profileFields.value).toBe('name, email');
  });

  it('restores a saved preset provider after refresh despite URL formatting differences', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({
      settings: {
        enabled: true,
        name: 'Assistant',
        greeting: '',
        instructions: '',
        apiBaseUrl: 'https://api.openai.com/v1/chat/completions/',
        model: 'gpt-4o',
        capabilities: {},
        resources: {},
        profileFields: ['name', 'email'],
      },
      apiKeyConfigured: true,
    });
    flushCatalog();
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('#assistant-provider') as HTMLSelectElement;
    expect(component.provider()).toBe('https://api.openai.com/v1');
    expect(component.form.controls.apiBaseUrl.value).toBe('https://api.openai.com/v1');
    expect(select.value).toBe('https://api.openai.com/v1');
  });

  it('exposes a capability entry for every option and sends the full capability set', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
    component.form.patchValue({ enabled: true, apiBaseUrl: 'https://example.com/v1', model: 'model' });
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.addEventListener('change', event => component.setCapability('lookupRemove', event));
    checkbox.dispatchEvent(new Event('change'));
    component.save();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant`);
    const capabilities = request.request.body.settings.capabilities;
    expect(Object.keys(capabilities).sort())
      .toEqual(component.capabilityOptions().map(option => option.key).sort());
    expect(Object.keys(capabilities).length).toBe(CATALOG.length);
    expect(capabilities.lookupRemove).toBeTrue();
    expect(capabilities.lookupEdit).toBeFalse();
    request.flush({ settings: request.request.body.settings, apiKeyConfigured: false });
  });

  it('drops stored capabilities that are no longer in the catalog', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({
      settings: {
        enabled: true, name: 'Assistant', greeting: '', instructions: '',
        apiBaseUrl: 'https://api.openai.com/v1', model: 'gpt-4o',
        capabilities: { formFill: true, retiredCapability: true }, resources: {},
        profileFields: [],
      },
      apiKeyConfigured: true,
    });
    flushCatalog();
    component.save();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant`);
    expect(request.request.body.settings.capabilities.formFill).toBeTrue();
    expect(request.request.body.settings.capabilities.retiredCapability).toBeUndefined();
    request.flush({ settings: request.request.body.settings, apiKeyConfigured: true });
  });

  it('groups capability options by component', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
    fixture.componentInstance.form.controls.enabled.setValue(true);
    fixture.detectChanges();

    const groups = Array.from(
      fixture.nativeElement.querySelectorAll('.assistant-capability-group')
    ) as HTMLElement[];

    expect(groups.map(group => group.querySelector('legend')?.textContent?.trim()))
      .toEqual(['Navigation', 'Workflows', 'Forms', 'Datasets', 'Dashboards', 'Custom screens', 'Start page', 'Lookups']);
    expect(groups[2].textContent).toContain('Fill forms');
    expect(groups[3].textContent).toContain('Import dataset entries');
    expect(groups[3].textContent).toContain('Remove dataset entries');
    expect(groups[7].textContent).toContain('Remove lookup entries');
  });

  it('selects and unselects all capabilities and resources', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
    component.resources.set({
      form: [{ id: 1, label: 'Form one' }],
      dataset: [{ id: 2, label: 'Dataset one' }],
      dashboard: [{ id: 3, label: 'Dashboard one' }],
      screen: [{ id: 4, label: 'Screen one' }],
      lookup: [{ id: 5, label: 'Lookup one' }],
      start: [{ id: 5, label: 'Start tiles' }],
    });

    component.setAllCapabilities(true);
    expect(Object.values(component.capabilities()).every(Boolean)).toBeTrue();
    component.setAllCapabilities(false);
    expect(Object.values(component.capabilities()).every(value => !value)).toBeTrue();

    component.setAllResources(true);
    expect(component.selectedResources()).toEqual({
      form: [1], dataset: [2], dashboard: [3], screen: [4], lookup: [5], start: [5],
    });
    component.setAllResources(false);
    expect(component.selectedResources()).toEqual({
      form: [], dataset: [], dashboard: [], screen: [], lookup: [], start: [],
    });
  });

  it('keeps the form available when saving fails', () => {
    const fixture = TestBed.createComponent(UserAssistantConfigComponent);
    const component = fixture.componentInstance;
    http.expectOne(`${baseApi}/app/5/user-assistant`).flush({ settings: null, apiKeyConfigured: false });
    flushCatalog();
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
    flushCatalog();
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

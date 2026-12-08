import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, NavigationEnd, ParamMap, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { baseApi } from '../../_shared/constant.service';
import { btoaUTF } from '../../_shared/utils';
import { RunService } from '../_service/run.service';
import { UserAssistantComponent } from './user-assistant.component';
import { UserAssistantUpdatesService } from './user-assistant-updates.service';

describe('UserAssistantComponent', () => {
  const events = new Subject<NavigationEnd>();
  const route: { snapshot: { firstChild: { paramMap: ParamMap; queryParamMap?: ParamMap } } } =
    { snapshot: { firstChild: { paramMap: convertToParamMap({ datasetId: '12' }) } } };
  const router = {
    events,
    url: '/run/5/dataset/12',
    navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true),
  };
  let http: HttpTestingController;
  let viewport: HTMLElement;

  beforeEach(() => {
    viewport = document.createElement('div');
    viewport.id = '_viewport';
    const dataset = document.createElement('div');
    dataset.id = 'dataset-12';
    dataset.innerText = 'Visible dataset';
    viewport.appendChild(dataset);
    document.body.appendChild(viewport);
    router.url = '/run/5/dataset/12';
    router.navigateByUrl.calls.reset();
    route.snapshot.firstChild = { paramMap: convertToParamMap({ datasetId: '12' }) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    viewport.remove();
  });

  it('does not render a launcher when the assistant is disabled', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('renders the launcher only on screens the assistant is enabled for', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { datasetList: true, lookupSave: true },
      resources: { dataset: [12], lookup: [23] },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')?.getAttribute('title')).toBe('Helper');

    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    events.next(new NavigationEnd(1, router.url, router.url));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')?.getAttribute('title')).toBe('Helper');

    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '24' }) };
    router.url = '/run/5/lookup/24';
    events.next(new NavigationEnd(2, router.url, router.url));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')).toBeNull();

    route.snapshot.firstChild = { paramMap: convertToParamMap({ datasetId: '13' }) };
    router.url = '/run/5/dataset/13';
    events.next(new NavigationEnd(3, router.url, router.url));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')).toBeNull();
  });

  it('searches permitted destinations and requires the user to choose before navigation', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { resourceSearch: true, resourceNavigate: true },
      resources: { dataset: [12] },
    });
    fixture.detectChanges();

    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Open the application for Alice');
    fixture.componentInstance.send();
    const search = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/navigation/search`);
    expect(search.request.body.prompt).toBe('Open the application for Alice');
    search.flush({
      navigation: true,
      matches: [{
        type: 'record',
        id: 88,
        label: 'Applications: APP-88',
        route: '/form/19/view?entryId=88',
        description: 'name: Alice',
      }],
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.pendingNavigation().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Choose a destination');
    expect(fixture.nativeElement.textContent).toContain('APP-88');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/chat`);
    fixture.componentInstance.navigateTo(fixture.componentInstance.pendingNavigation()[0]);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/form/19/view?entryId=88');
  });

  it('shows workflow suggestions and lets the user navigate or use a suggested question', () => {
    router.navigateByUrl.calls.reset();
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: {
        resourceSearch: false,
        resourceNavigate: false,
        workflowSuggest: true,
        datasetList: true,
      },
      resources: { dataset: [12] },
    });
    fixture.detectChanges();

    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('What should I do next?');
    fixture.componentInstance.send();
    const workflow = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/workflow/suggest`);
    expect(workflow.request.body.resourceType).toBe('dataset');
    expect(workflow.request.body.resourceId).toBe(12);
    workflow.flush({
      workflow: true,
      suggestions: [
        {
          title: 'Review overdue records',
          description: 'Open the dataset and filter the status column.',
          kind: 'navigate',
          route: '/dataset/12',
          prompt: null,
        },
        {
          title: 'Explain the current data',
          description: 'Ask the assistant to summarize visible records.',
          kind: 'chat',
          route: null,
          prompt: 'Summarize the visible records and highlight items needing attention',
        },
      ],
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.pendingWorkflow().length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Suggested next steps');
    fixture.componentInstance.useWorkflowSuggestion(fixture.componentInstance.pendingWorkflow()[0]);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/dataset/12');
  });

  it('adds the runtime prefix of the app to a catalog destination', () => {
    router.navigateByUrl.calls.reset();
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { resourceNavigate: true },
      resources: { form: [10] },
    });
    fixture.detectChanges();

    const create = {
      type: 'form', id: 10, label: 'Leave: create', route: '/form/10/add',
      description: null, destination: 'Create a new entry',
    };

    const runService = TestBed.inject(RunService);
    runService.$preurl.set('/run/5');
    fixture.componentInstance.navigateTo(create);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/run/5/form/10/add');

    runService.$preurl.set('');
    fixture.componentInstance.navigateTo(create);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/form/10/add');
  });

  it('does not repeat a runtime prefix stored in an older route template', () => {
    router.navigateByUrl.calls.reset();
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { resourceNavigate: true },
      resources: { lookup: [6] },
    });
    fixture.detectChanges();

    const runService = TestBed.inject(RunService);
    runService.$preurl.set('/run/3');
    fixture.componentInstance.navigateTo({
      type: 'lookup', id: 6, label: 'Leave types', route: '/run/{appId}/lookup/6',
      description: null, destination: 'Open lookup',
    });
    fixture.componentInstance.navigateTo({
      type: 'lookup', id: 6, label: 'Leave types', route: '/run/3/lookup/6',
      description: null, destination: 'Open lookup',
    });
    fixture.componentInstance.navigateTo({
      type: 'lookup', id: 6, label: 'Leave types', route: '$baseUrl$/run/{appId}/lookup/6',
      description: null, destination: 'Open lookup',
    });
    expect(router.navigateByUrl.calls.argsFor(0)[0]).toBe('/run/3/lookup/6');
    expect(router.navigateByUrl.calls.argsFor(1)[0]).toBe('/run/3/lookup/6');
    expect(router.navigateByUrl.calls.argsFor(2)[0]).toBe('/run/3/lookup/6');
  });

  it('continues normal chat when resource navigation is disabled for the prompt', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { resourceSearch: true, resourceNavigate: true, datasetList: true },
      resources: { dataset: [12] },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Summarize this page');
    fixture.componentInstance.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/navigation/search`)
      .flush({ navigation: false, matches: [] });
    const chat = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(chat.request.body.prompt).toBe('Summarize this page');
    chat.flush({ answer: 'Summary' });
  });

  it('fills the open form before offering navigation destinations', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { formFill: true, resourceSearch: true, resourceNavigate: true },
      resources: { form: [19] },
    });
    fixture.componentInstance.prompt.setValue('Fill the form with my info');
    fixture.componentInstance.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/navigation/search`);
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    expect(intent.request.body).toEqual({ prompt: 'Fill the form with my info', action: 'add', entryId: null });
    intent.flush({ intent: 'fill' });
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`);
    expect(extraction.request.body.includeProfile).toBeTrue();
    extraction.flush({ data: { name: 'Alice' } });
    expect(fixture.componentInstance.pendingForm()?.data).toEqual({ name: 'Alice' });
  });

  it('searches destinations when the open form has no matching action', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    viewport.innerHTML = '<div id="form-19">New entry</div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { formFill: true, resourceSearch: true, resourceNavigate: true },
      resources: { form: [19] },
    });
    fixture.componentInstance.prompt.setValue('Open the leave application for Alice');
    fixture.componentInstance.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`).flush({ intent: 'chat' });
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/navigation/search`)
      .flush({ navigation: false, matches: [] });
    const chat = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(chat.request.body.prompt).toBe('Open the leave application for Alice');
    chat.flush({ answer: 'No matching application.' });
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
  });

  it('does not offer the screen already on display as a destination', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'view' }) };
    router.url = '/run/5/form/19/view';
    viewport.innerHTML = '<div id="form-19">Current entry</div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { resourceSearch: true, resourceNavigate: true },
      resources: { form: [19] },
    });
    fixture.componentInstance.prompt.setValue('Summarize my application');
    fixture.componentInstance.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/navigation/search`).flush({
      navigation: true,
      matches: [{
        type: 'form',
        id: 19,
        label: 'Maklumat Pemohon',
        route: '/form/19/view',
        description: null,
        destination: 'Open form',
      }],
    });
    expect(fixture.componentInstance.pendingNavigation().length).toBe(0);
    expect(fixture.nativeElement.textContent).not.toContain('Choose a destination');
    const chat = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(chat.request.body.prompt).toBe('Summarize my application');
    chat.flush({ answer: 'Summary' });
  });

  it('renders and sends chat context on the Start tiles page', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({}) };
    router.url = '/run/5/start';
    viewport.innerHTML = '<div id="tiles"><h4>My app</h4><div>Leave requests</div></div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true,
      name: 'Helper',
      capabilities: { startRead: true },
      resources: { start: [5] },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')).not.toBeNull();

    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('What tiles are available?');
    fixture.componentInstance.send();
    const chat = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(chat.request.body.resourceType).toBe('start');
    expect(chat.request.body.resourceId).toBe(5);
    expect(chat.request.body.visibleText).toContain('Leave requests');
    chat.flush({ answer: 'Leave requests is available.' });
  });

  it('hides the launcher while the availability payload carries no resource scopes', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { datasetList: true },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assistant-launcher')).toBeNull();
  });

  it('accepts selected, dropped, and pasted files while preserving pasted text and enforcing limits', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    const component = fixture.componentInstance;
    const picker = document.createElement('input');
    picker.type = 'file';
    const selected = new DataTransfer();
    selected.items.add(new File(['one'], 'one.pdf', { type: 'application/pdf' }));
    picker.files = selected.files;
    picker.addEventListener('change', event => component.onFilesSelected(event));
    picker.dispatchEvent(new Event('change'));
    const dropped = new DataTransfer();
    dropped.items.add(new File(['two'], 'two.png', { type: 'image/png' }));
    const drop = new DragEvent('drop', { dataTransfer: dropped, cancelable: true });
    component.onDrop(drop);
    expect(drop.defaultPrevented).toBeTrue();
    const pasted = new DataTransfer();
    pasted.items.add(new File(['three'], 'three.jpg', { type: 'image/jpeg' }));
    pasted.setData('text/plain', 'hello');
    const paste = new ClipboardEvent('paste', { clipboardData: pasted, cancelable: true });
    component.onPaste(paste);
    expect(paste.defaultPrevented).toBeFalse();
    expect(component.attachments().map(file => file.name)).toEqual(['one.pdf', 'two.png', 'three.jpg']);
    component.removeAttachment(1);
    expect(component.attachments().map(file => file.name)).toEqual(['one.pdf', 'three.jpg']);
    const invalid = new DataTransfer();
    invalid.items.add(new File(['x'], 'bad.txt', { type: 'text/plain' }));
    component.onDrop(new DragEvent('drop', { dataTransfer: invalid, cancelable: true }));
    expect(component.error()).toContain('not supported');
    const oversized = new DataTransfer();
    oversized.items.add(new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    component.onDrop(new DragEvent('drop', { dataTransfer: oversized, cancelable: true }));
    expect(component.error()).toContain('4 MB');
    expect(component.attachments().length).toBe(2);
    const extras = new DataTransfer();
    for (let i = 0; i < 3; i++) extras.items.add(new File(['x'], `${i}.png`, { type: 'image/png' }));
    component.onDrop(new DragEvent('drop', { dataTransfer: extras, cancelable: true }));
    expect(component.attachments().length).toBe(4);
    expect(component.error()).toContain('no more than 4');
  });

  it('accepts Word, Excel, and PowerPoint attachments', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    const component = fixture.componentInstance;
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['doc'], 'legacy.doc', { type: 'application/msword' }));
    dataTransfer.items.add(new File(['docx'], 'leave.docx', { type: '' }));
    dataTransfer.items.add(new File(['xlsx'], 'budget.xlsx', { type: 'application/octet-stream' }));

    component.onDrop(new DragEvent('drop', { dataTransfer, cancelable: true }));

    expect(component.error()).toBe('');
    expect(component.attachments().map(file => file.name)).toEqual(['legacy.doc', 'leave.docx', 'budget.xlsx']);
  });

  it('sends an attached image with chat and retains it if the provider fails', async () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    const component = fixture.componentInstance;
    const read = spyOn(FileReader.prototype, 'readAsDataURL').and.callThrough();
    component.attachments.set([new File(['image'], 'photo.png', { type: 'image/png' })]);
    component.prompt.setValue('Summarize');
    component.send();
    const reader = read.calls.mostRecent().object as FileReader;
    await new Promise<void>(resolve => reader.addEventListener('loadend', () => resolve()));
    await Promise.resolve();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.attachments).toEqual([{ name: 'photo.png', mimeType: 'image/png', dataBase64: 'aW1hZ2U=' }]);
    request.flush('Provider unavailable', { status: 502, statusText: 'Bad Gateway' });
    expect(component.attachments().length).toBe(1);
    expect(component.error()).toContain('Provider unavailable');
    expect(component.prompt.value).toBe('Summarize');
  });

  it('does not send a file after navigating away while it is being read', async () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    const component = fixture.componentInstance;
    const read = spyOn(FileReader.prototype, 'readAsDataURL').and.stub();
    component.attachments.set([new File(['image'], 'photo.png', { type: 'image/png' })]);
    component.prompt.setValue('Summarize');
    component.send();
    const reader = read.calls.mostRecent().object as FileReader;
    route.snapshot.firstChild = { paramMap: convertToParamMap({ datasetId: '13' }) };
    router.url = '/run/5/dataset/13';
    events.next(new NavigationEnd(1, router.url, router.url));
    route.snapshot.firstChild = { paramMap: convertToParamMap({ datasetId: '12' }) };
    router.url = '/run/5/dataset/12';
    events.next(new NavigationEnd(2, router.url, router.url));
    Object.defineProperty(reader, 'result', { value: 'data:image/png;base64,aW1hZ2U=' });
    reader.dispatchEvent(new ProgressEvent('load'));
    await Promise.resolve();
    await Promise.resolve();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(component.attachments()).toEqual([]);
    expect(component.loading()).toBeFalse();
  });

  it('sends attachments to reviewed form and lookup extraction, not the intent classifier', async () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { formFill: true, lookupSave: true, lookupImport: true },
    });
    const component = fixture.componentInstance;
    const read = spyOn(FileReader.prototype, 'readAsDataURL').and.callThrough();
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    component.attachments.set([file]);
    component.prompt.setValue('Fill this form');
    component.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    expect(intent.request.body.attachments).toBeUndefined();
    intent.flush({ intent: 'fill' });
    await new Promise<void>(resolve => (read.calls.mostRecent().object as FileReader).addEventListener('loadend', () => resolve()));
    await Promise.resolve();
    const form = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`);
    expect(form.request.body.attachments[0].name).toBe('photo.png');
    expect(form.request.body.includeProfile).toBeTrue();
    form.flush({ data: { name: 'Alice' } });
    expect(component.pendingForm()?.data).toEqual({ name: 'Alice' });
    expect(component.attachments()).toEqual([]);
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    events.next(new NavigationEnd(1, router.url, router.url));
    component.attachments.set([file]);
    component.prompt.setValue('Import these');
    component.send();
    await new Promise<void>(resolve => (read.calls.mostRecent().object as FileReader).addEventListener('loadend', () => resolve()));
    await Promise.resolve();
    const lookup = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
    expect(lookup.request.body.attachments[0].dataBase64).toBe('aW1hZ2U=');
    expect(lookup.request.body.includeProfile).toBeTrue();
    expect(lookup.request.body.importing).toBeTrue();
    lookup.flush({ importing: true, entries: [{ name: 'Alice', code: 'A' }] });
    expect(component.pendingLookup()?.entries.length).toBe(1);
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/save`);
  });

  it('automatically sends the active screen and configured profile fields', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: 'Hello' });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.resourceType).toBe('dataset');
    expect(request.request.body.resourceId).toBe(12);
    expect(request.request.body.visibleText).toBe('Visible dataset');
    expect(request.request.body.includeProfile).toBeTrue();
    request.flush({ answer: 'Summary' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Summary');
    expect(fixture.nativeElement.querySelector('#user-assistant-profile')).toBeNull();
    expect(fixture.nativeElement.querySelector('#user-assistant-screen')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('configured AI provider');
  });

  it('renders assistant Markdown without evaluating response templates or rendering injected HTML', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true });
    const component = fixture.componentInstance;
    component.opened.set(true);
    component.prompt.setValue('Question <img src=x>');
    component.send();
    const response = '**Summary**\n\n- First\n- Second\n\n> Note\n\n| A | B |\n| --- | --- |\n| 1 | 2 |'
      + '\n\n{{globalThis.__assistantTest = 1}}\n\n</x-markdown><img src=x>';
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`).flush({ answer: response });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.assistant-markdown strong')?.textContent).toBe('Summary');
    expect(root.querySelectorAll('.assistant-markdown li').length).toBe(2);
    expect(root.querySelector('.assistant-markdown blockquote')?.textContent).toContain('Note');
    expect(root.querySelector('.assistant-markdown table td')?.textContent).toBe('1');
    expect(root.querySelector('.assistant-markdown')?.textContent).toContain('{{globalThis.__assistantTest = 1}}');
    expect(root.querySelector('.assistant-markdown img')).toBeNull();
    expect(root.querySelector('.bg-primary-subtle')?.textContent).toContain('<img src=x>');
    expect(root.querySelector('.bg-primary-subtle img')).toBeNull();
    expect(Reflect.get(globalThis, '__assistantTest')).toBeUndefined();
    component.prompt.setValue('Another question');
    component.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.history[1].content).toBe(response);
    request.flush({ answer: 'Done' });
  });

  it('shows extracted form fields and nested child rows in a review table without changing the proposal', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, capabilities: { formFill: true } });
    const component = fixture.componentInstance;
    component.opened.set(true);
    component.prompt.setValue('Fill');
    component.prepareForm();
    const data = { name: 'Alice', count: 0, accepted: false, children: [{ name: 'Bob' }, { name: '<img>' }], note: null };
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`).flush({ data });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const rows = Array.from(root.querySelectorAll('tbody tr')).map(row => row.textContent?.trim());
    expect(rows).toEqual(['nameAlice', 'count0', 'acceptedfalse', 'children [1] › nameBob',
      'children [2] › name<img>', 'note—']);
    expect(root.querySelector('tbody img')).toBeNull();
    expect(root.querySelector('pre')).toBeNull();
    component.applyForm();
    const verify = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/verify`);
    expect(verify.request.body.data).toEqual(data);
    verify.flush('Cannot verify', { status: 403, statusText: 'Forbidden' });
  });

  it('shows lookup entries and their nested data in a review table', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, capabilities: { lookupImport: true } });
    const component = fixture.componentInstance;
    component.opened.set(true);
    component.prompt.setValue('Import');
    component.send();
    const entries = [{ name: 'Alice', code: 'A', data: { office: 'North' } }, { name: 'Bob', code: 'B' }];
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`).flush({ importing: true, entries });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const rows = Array.from(root.querySelectorAll('tbody tr')).map(row => row.textContent?.trim());
    expect(rows).toEqual(['Entry 1 › nameAlice', 'Entry 1 › codeA', 'Entry 1 › data › officeNorth',
      'Entry 2 › nameBob', 'Entry 2 › codeB']);
    expect(root.querySelector('pre')).toBeNull();
    component.saveLookup();
    const save = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/save`);
    expect(save.request.body.entries).toEqual(entries);
    save.flush({ saved: 2 });
  });

  it('extracts an attached dataset entry for review and saves only after confirmation', async () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetAdd: true },
    });
    const component = fixture.componentInstance;
    component.opened.set(true);
    component.prompt.setValue('Add this entry');
    component.attachments.set([new File(['pdf'], 'entry.pdf', { type: 'application/pdf' })]);
    const reader = spyOn(FileReader.prototype, 'readAsDataURL').and.callThrough();
    const refresh = jasmine.createSpy('refresh');
    const subscription = TestBed.inject(UserAssistantUpdatesService).datasetChanged.subscribe(refresh);
    component.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`);
    expect(intent.request.body.importing).toBeFalse();
    intent.flush({ intent: 'add' });
    await new Promise<void>(resolve => (reader.calls.mostRecent().object as FileReader).addEventListener('loadend', () => resolve()));
    await Promise.resolve();
    const extract = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/extract`);
    expect(extract.request.body.attachments[0].name).toBe('entry.pdf');
    expect(extract.request.body.includeProfile).toBeTrue();
    extract.flush({ importing: false, formId: 19, entries: [{ name: 'Alice' }] });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Alice');
    expect(fixture.nativeElement.textContent).toContain('Saving creates drafts');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/save`);
    component.saveDataset();
    const save = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/save`);
    expect(save.request.body).toEqual({ importing: false, formId: 19, entries: [{ name: 'Alice' }] });
    save.flush({ saved: 1 });
    expect(component.pendingDataset()).toBeNull();
    expect(component.messages()[0].content).toContain('1 draft entry saved');
    expect(refresh).toHaveBeenCalledOnceWith(12);
    subscription.unsubscribe();
  });

  it('supports dataset imports without enabling single-entry add and respects capability boundaries', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetImport: true },
    });
    const component = fixture.componentInstance;
    component.prompt.setValue('Import these');
    component.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`);
    expect(intent.request.body.importing).toBeTrue();
    intent.flush({ intent: 'add' });
    expect(component.error()).toContain('Adding dataset entries is not enabled');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/extract`);
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'import' });
    const extract = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/extract`);
    expect(extract.request.body.importing).toBeTrue();
    extract.flush({ importing: true, formId: 19, entries: [{ name: 'Alice' }, { name: 'Bob' }] });
    component.saveDataset();
    const save = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/save`);
    expect(save.request.body.entries.length).toBe(2);
    save.flush('Access revoked', { status: 403, statusText: 'Forbidden' });
    expect(component.pendingDataset()?.entries.length).toBe(2);
    expect(component.error()).toBe('Access revoked');
  });

  it('applies a dataset edit only after the user confirms the visible row', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetEdit: true },
    });
    const component = fixture.componentInstance;
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const unregister = updates.registerDatasetContext(id =>
      id === 12 ? { datasetId: 12, entries: [{ id: 7, label: 'Alice · North' }] } : null);
    const refresh = jasmine.createSpy('refresh');
    const subscription = updates.datasetChanged.subscribe(refresh);
    component.opened.set(true);
    component.prompt.setValue('Rename Alice');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'edit' });
    const extract = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/edit/extract`);
    expect(extract.request.body.candidates).toEqual([{ id: 7, label: 'Alice · North' }]);
    expect(extract.request.body.includeProfile).toBeTrue();
    extract.flush({ entryId: 7, data: { name: 'Alicia' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Alice · North');
    expect(fixture.nativeElement.textContent).toContain('Alicia');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/edit/apply`);
    component.applyDatasetEdit();
    const apply = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/edit/apply`);
    expect(apply.request.body).toEqual({ entryId: 7, data: { name: 'Alicia' } });
    apply.flush({ saved: 1 });
    expect(component.pendingDatasetEdit()).toBeNull();
    expect(component.messages().at(-1)?.content).toContain('"Alice · North" updated');
    expect(refresh).toHaveBeenCalledOnceWith(12);
    subscription.unsubscribe();
    unregister();
  });

  it('removes a visible dataset entry only after explicit confirmation', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetRemove: true },
    });
    const component = fixture.componentInstance;
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const unregister = updates.registerDatasetContext(id =>
      id === 12 ? { datasetId: 12, entries: [{ id: 7, label: 'Alice' }] } : null);
    component.opened.set(true);
    component.prompt.setValue('Remove Alice');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'remove' });
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/remove/extract`).flush({ entryId: 7 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cannot be undone');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/remove/apply`);
    component.applyDatasetRemoval();
    const apply = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/remove/apply`);
    expect(apply.request.body).toEqual({ entryId: 7 });
    apply.flush({ removed: 1 });
    expect(component.pendingDatasetRemoval()).toBeNull();
    expect(component.messages().at(-1)?.content).toContain('"Alice" removed');
    unregister();
  });

  it('refuses to prepare a dataset change without visible rows to reference', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetEdit: true },
    });
    const component = fixture.componentInstance;
    component.prompt.setValue('Update the first entry');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'edit' });
    expect(component.error()).toContain('still loading');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/edit/extract`);
  });

  it('keeps dataset add and remove behind their own capabilities', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetEdit: true },
    });
    const component = fixture.componentInstance;
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const unregister = updates.registerDatasetContext(id =>
      id === 12 ? { datasetId: 12, entries: [{ id: 7, label: 'Alice' }] } : null);
    component.prompt.setValue('Add a new entry');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'add' });
    expect(component.error()).toContain('Adding dataset entries is not enabled');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/extract`);
    component.prompt.setValue('Remove Alice');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'remove' });
    expect(component.pendingDatasetRemoval()).toBeNull();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/dataset/12/remove/extract`);
    unregister();
  });

  it('clears an uncertain dataset save and refreshes instead of offering a duplicate retry', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetImport: true },
    });
    const component = fixture.componentInstance;
    component.pendingDataset.set({ importing: true, formId: 19, entries: [{ name: 'Alice' }, { name: 'Bob' }] });
    const refresh = jasmine.createSpy('refresh');
    const subscription = TestBed.inject(UserAssistantUpdatesService).datasetChanged.subscribe(refresh);
    component.saveDataset();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/save`)
      .flush('1 entry saved; check the dataset before retrying.', { status: 409, statusText: 'Conflict' });
    expect(component.pendingDataset()).toBeNull();
    expect(component.error()).toContain('check the dataset');
    expect(refresh).toHaveBeenCalledOnceWith(12);
    subscription.unsubscribe();
  });

  it('continues to answer dataset questions when dataset adding is enabled', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { datasetAdd: true, datasetList: true },
    });
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/dataset/12/intent`).flush({ intent: 'chat' });
    const chat = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(chat.request.body.visibleText).toBe('Visible dataset');
    chat.flush({ answer: 'Summary' });
  });

  it('sends from the button without submitting a browser form', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: '' });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Hello');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = Array.from(root.querySelectorAll('button'))
      .find(element => element.textContent?.trim() === 'Send')!;
    expect(root.querySelector('button[aria-label="Attach files"]')).not.toBeNull();
    expect(root.textContent).not.toContain('Extract form values');
    expect(root.textContent).not.toContain('Extract entry');
    expect(button.type).toBe('button');
    expect(button.closest('form')).toBeNull();
    button.click();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.prompt).toBe('Hello');
    request.flush({ answer: 'Hello' });
  });

  it('clears conversation and cancels a pending request when the screen changes', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: '' });
    fixture.componentInstance.prompt.setValue('Question');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19' }) };
    router.url = '/run/5/form/19/view';
    events.next(new NavigationEnd(1, router.url, router.url));
    expect(request.cancelled).toBeTrue();
    expect(fixture.componentInstance.messages()).toEqual([]);
    expect(fixture.componentInstance.activeScreen()).toEqual({ type: 'form', id: 19, action: null });
  });

  it('sends visible text automatically', () => {
    viewport.replaceChildren();
    const dataset = document.createElement('div');
    dataset.id = 'dataset-12';
    dataset.innerText = 'Visible dataset';
    viewport.appendChild(dataset);
    try {
      const fixture = TestBed.createComponent(UserAssistantComponent);
      fixture.componentRef.setInput('appId', 5);
      fixture.detectChanges();
      http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: '' });
      fixture.componentInstance.prompt.setValue('Summarize');
      fixture.componentInstance.send();
      const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
      expect(request.request.body.visibleText).toBe('Visible dataset');
      request.flush({ answer: 'Summary' });
    } finally {
      viewport.remove();
    }
  });

  it('automatically includes visible form values while excluding passwords', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'view' }) };
    router.url = '/run/5/form/19/view';
    viewport.innerHTML = '<div id="form-19"><div class="field-edit"><span class="surface-label">Name</span>'
      + '<input value="Alice"></div><div class="field-edit"><span class="surface-label">Password</span>'
      + '<input type="password" value="secret"></div></div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.visibleText).toContain('Name: Alice');
    expect(request.request.body.visibleText).not.toContain('secret');
    expect(request.request.body.includeProfile).toBeTrue();
    request.flush({ answer: 'Summary' });
  });

  it('does not automatically include text from embedded resources', () => {
    viewport.innerHTML = '<div id="dataset-12"><app-screen>Embedded content</app-screen></div>';
    try {
      const fixture = TestBed.createComponent(UserAssistantComponent);
      fixture.componentRef.setInput('appId', 5);
      fixture.detectChanges();
      http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: '' });
      fixture.componentInstance.prompt.setValue('Summarize');
      fixture.componentInstance.send();
      const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
      expect(request.request.body.visibleText).toBe('');
      expect(fixture.componentInstance.contextNotice()).toContain('embedded resources');
      request.flush({ answer: 'No screen context' });
    } finally {
      viewport.remove();
    }
  });

  it('automatically sends chart data only for the active dashboard', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ dashboardId: '8' }) };
    router.url = '/run/5/dashboard/8';
    viewport.innerHTML = '<div id="dashboard-8">Hidden dashboard text</div>';
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const unregister = updates.registerChart(() => ({ dashboardId: 8, title: 'Sales', values: [{ name: 'Jan', value: 42 }] }));
    const unregisterOther = updates.registerChart(() => ({ dashboardId: 9, title: 'Other', values: [999] }));
    try {
      const fixture = TestBed.createComponent(UserAssistantComponent);
      fixture.componentRef.setInput('appId', 5);
      fixture.detectChanges();
      http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper', greeting: '' });
      fixture.componentInstance.prompt.setValue('Summarize');
      fixture.componentInstance.send();
      const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
      expect(request.request.body.visibleText).toContain('"value":42');
      expect(request.request.body.visibleText).not.toContain('999');
      expect(request.request.body.visibleText).not.toContain('Hidden dashboard text');
      request.flush({ answer: 'Summary' });
    } finally {
      unregister();
      unregisterOther();
      viewport.remove();
    }
  });

  it('notifies the user when dashboard chart context is unavailable', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ dashboardId: '8' }) };
    router.url = '/run/5/dashboard/8';
    viewport.innerHTML = '<div id="dashboard-8">Dashboard</div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    fixture.componentInstance.prompt.setValue('Hello');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.visibleText).toBe('');
    expect(fixture.componentInstance.contextNotice()).toContain('not included');
    request.flush({ answer: 'Hello' });
  });

  it('reviews extracted lookup data before saving', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', greeting: '', capabilities: { lookupImport: true },
    });
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.componentInstance.send();
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
    expect(extraction.request.body.importing).toBeTrue();
    extraction.flush({ importing: true, entries: [{ code: 'A', name: 'Alice' }] });
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/save`);
    expect(fixture.componentInstance.pendingLookup()?.entries.length).toBe(1);
    fixture.componentInstance.saveLookup();
    const save = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/save`);
    expect(save.request.body.entries[0].name).toBe('Alice');
    save.flush({ saved: 1 });
    expect(fixture.componentInstance.pendingLookup()).toBeNull();
    expect(fixture.componentInstance.messages()[0].content).toContain('1 lookup entry saved');
  });

  it('uses single-entry extraction when lookup import is disabled', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupSave: true, lookupImport: false },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('Extract entry');
    expect(root.textContent).not.toContain('Extract import');
    const send = root.querySelector<HTMLButtonElement>('.assistant-send-button')!;
    send.click();
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
    expect(extraction.request.body.importing).toBeFalse();
    extraction.flush({ importing: false, entries: [{ code: 'A', name: 'Alice' }] });
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/save`);
  });

  it('routes lookup edits through intent, review, and apply', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const changed: number[] = [];
    updates.lookupChanged.subscribe(id => changed.push(id));
    const unregister = updates.registerLookupContext(id => id === 23
      ? { lookupId: id, entries: [{ id: 100, name: 'Alice', code: 'A', extra: null }] } : null);
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupEdit: true },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('set the age of Alice to 31');
    fixture.componentInstance.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/intent`);
    expect(intent.request.body.prompt).toBe('set the age of Alice to 31');
    intent.flush({ intent: 'edit' });
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/edit/extract`);
    expect(extraction.request.body.candidates).toEqual([{ id: 100, name: 'Alice', code: 'A', extra: null }]);
    extraction.flush({ entryId: 100, name: null, code: null, extra: null, data: { age: 31 } });
    expect(fixture.componentInstance.pendingLookupEdit()?.entryName).toBe('Alice');
    expect(fixture.componentInstance.lookupEditReviewRows().map(row => row.field))
      .toEqual(['Entry', 'Data › age']);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Update entry');
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
    fixture.componentInstance.applyLookupEdit();
    const apply = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/edit/apply`);
    expect(apply.request.body).toEqual({ entryId: 100, name: null, code: null, extra: null, data: { age: 31 } });
    apply.flush({ saved: 1 });
    expect(fixture.componentInstance.pendingLookupEdit()).toBeNull();
    expect(fixture.componentInstance.messages()[0].content).toContain('"Alice" updated');
    expect(changed).toEqual([23]);
    unregister();
  });

  it('confirms a lookup removal before deleting the entry', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const unregister = updates.registerLookupContext(id => id === 23
      ? { lookupId: id, entries: [{ id: 100, name: 'Alice', code: 'A', extra: null }] } : null);
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupRemove: true },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('remove Alice');
    fixture.componentInstance.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/intent`).flush({ intent: 'remove' });
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/remove/extract`)
      .flush({ entryId: 100, name: 'Alice', code: 'A' });
    fixture.detectChanges();
    expect(fixture.componentInstance.pendingLookupRemoval()?.entryName).toBe('Alice');
    expect(fixture.nativeElement.textContent).toContain('This cannot be undone');
    expect(fixture.nativeElement.querySelector('.btn-danger')).toBeTruthy();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/remove/apply`);
    fixture.componentInstance.applyLookupRemoval();
    const apply = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/remove/apply`);
    expect(apply.request.body).toEqual({ entryId: 100 });
    apply.flush({ saved: 1 });
    expect(fixture.componentInstance.pendingLookupRemoval()).toBeNull();
    expect(fixture.componentInstance.messages()[0].content).toContain('"Alice" removed');
    unregister();
  });

  it('keeps the direct lookup extraction when only save or import is enabled', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupSave: true },
    });
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.componentInstance.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/intent`);
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`)
      .flush({ importing: false, entries: [{ code: 'A', name: 'Alice' }] });
    expect(fixture.componentInstance.pendingLookup()?.entries.length).toBe(1);
  });

  it('disables lookup send when neither lookup capability is enabled', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.detectChanges();
    const send = fixture.nativeElement.querySelector('.assistant-send-button') as HTMLButtonElement;
    expect(send.disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Lookup actions are not enabled');
    fixture.componentInstance.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
  });

  it('enables a screen action the catalog adds without a code change', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupMerge: true },
      resourceCapabilities: { lookup: ['lookupMerge'] },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.detectChanges();
    expect(fixture.componentInstance.lookupActionsEnabled()).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('Lookup actions are not enabled');
  });

  it('treats the published catalog as authoritative for a screen type', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ lookupId: '23' }) };
    router.url = '/run/5/lookup/23';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { lookupSave: true, lookupImport: true },
      resourceCapabilities: { lookup: [] },
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('A: Alice');
    fixture.detectChanges();
    expect(fixture.componentInstance.lookupActionsEnabled()).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Lookup actions are not enabled');
    fixture.componentInstance.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/lookup/23/extract`);
  });

  it('sends with Ctrl+Enter without submitting the browser form', () => {
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true, name: 'Helper' });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Hello');
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    const event = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true });
    textarea.dispatchEvent(event);
    expect(event.defaultPrevented).toBeTrue();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`).flush({ answer: 'Hello' });
  });

  it('routes a fill request to form extraction with configured profile fields', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { formFill: true }, profileFields: ['name', 'email'],
    });
    fixture.componentInstance.opened.set(true);
    fixture.componentInstance.prompt.setValue('Fill in the form with my info');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = Array.from(root.querySelectorAll('button'))
      .find(element => element.textContent?.trim() === 'Send')!;
    button.click();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    expect(intent.request.body.action).toBe('add');
    expect(intent.request.body.entryId).toBeNull();
    intent.flush({ intent: 'fill' });
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`);
    expect(request.request.body.includeProfile).toBeTrue();
    request.flush({ data: { name: 'Alice' } });
    expect(fixture.componentInstance.pendingForm()?.data).toEqual({ name: 'Alice' });
  });

  it('sends the active entry ID for restricted edit-form authorization', () => {
    route.snapshot.firstChild = {
      paramMap: convertToParamMap({ formId: '19', action: 'edit' }),
      queryParamMap: convertToParamMap({ entryId: '55' }),
    };
    router.url = '/run/5/form/19/edit?entryId=55';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { formFill: true },
    });
    fixture.componentInstance.prompt.setValue('Fill my details');
    fixture.componentInstance.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    expect(intent.request.body.action).toBe('edit');
    expect(intent.request.body.entryId).toBe(55);
    intent.flush({ intent: 'fill' });
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`);
    expect(extraction.request.body.entryId).toBe(55);
    extraction.flush({ data: { name: 'Alice' } });
  });

  it('sends view action and encoded entry ID for record authorization', () => {
    route.snapshot.firstChild = {
      paramMap: convertToParamMap({ formId: '19' }),
      queryParamMap: convertToParamMap({ _: btoaUTF(JSON.stringify({ entryId: 55 }), 'u') }),
    };
    router.url = '/run/5/form/19/view';
    viewport.innerHTML = '<div id="view-19">Visible entry</div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true });
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.formAction).toBe('view');
    expect(request.request.body.entryId).toBe(55);
    request.flush({ answer: 'Summary' });
  });

  it('sends the visible current entry but excludes hidden fields and embedded resources', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19' }) };
    router.url = '/run/5/form/19/view';
    viewport.innerHTML = '<div id="view-19"><div class="form-previous"><form-view>Previous secret</form-view></div>'
      + '<div class="form-current"><form-view><div>Applicant</div><div>Name</div><field-view>Alice</field-view>'
      + '<div hidden>Hidden value</div><div style="opacity:0">Invisible value</div>'
      + '<app-list>Other dataset secret</app-list><app-screen>Other screen secret</app-screen>'
      + '</form-view></div></div>';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true });
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.visibleText).toContain('Applicant\nName\nAlice');
    expect(request.request.body.visibleText).not.toContain('Hidden value');
    expect(request.request.body.visibleText).not.toContain('Invisible value');
    expect(request.request.body.visibleText).not.toContain('Previous secret');
    expect(request.request.body.visibleText).not.toContain('Other dataset secret');
    expect(request.request.body.visibleText).not.toContain('Other screen secret');
    expect(fixture.componentInstance.contextNotice()).toContain('Embedded resources');
    request.flush({ answer: 'Summary' });
  });

  it('uses the loaded view entry and blocks sending when the runtime denies access', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19' }) };
    router.url = '/run/5/form/19/view-single';
    viewport.innerHTML = '<div id="view-19">Visible entry</div>';
    const updates = TestBed.inject(UserAssistantUpdatesService);
    let authorized = true;
    const unregister = updates.registerFormContext((formId, action) =>
      formId === 19 && action === 'view' ? { authorized, entryId: 57 } : null);
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({ enabled: true });
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    const request = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(request.request.body.formAction).toBe('view');
    expect(request.request.body.entryId).toBe(57);
    request.flush({ answer: 'Summary' });
    authorized = false;
    fixture.componentInstance.prompt.setValue('Summarize');
    fixture.componentInstance.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/chat`);
    expect(fixture.componentInstance.error()).toContain('do not have access');
    unregister();
  });

  it('uses the loaded edit entry when it was resolved without an entry ID in the URL', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'edit' }) };
    router.url = '/run/5/form/19/edit';
    const unregister = TestBed.inject(UserAssistantUpdatesService).registerFormContext((formId, action) =>
      formId === 19 && action === 'edit' ? { authorized: true, entryId: 57 } : null);
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, capabilities: { formFill: true },
    });
    fixture.componentInstance.prompt.setValue('Fill my details');
    fixture.componentInstance.send();
    const intent = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    expect(intent.request.body.entryId).toBe(57);
    intent.flush({ intent: 'fill' });
    const extraction = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`);
    expect(extraction.request.body.entryId).toBe(57);
    extraction.flush({ data: { name: 'Alice' } });
    unregister();
  });

  it('rechecks permission before applying reviewed form values', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', greeting: '', capabilities: { formFill: true },
    });

    const handler = jasmine.createSpy('applyForm').and.returnValue(true);
    const unregister = TestBed.inject(UserAssistantUpdatesService).registerForm(handler);
    fixture.componentInstance.prompt.setValue('Name is Alice');
    fixture.componentInstance.prepareForm();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/extract`).flush({ data: { name: 'Alice' } });
    expect(handler).not.toHaveBeenCalled();
    fixture.componentInstance.applyForm();
    const verify = http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/verify`);
    expect(handler).not.toHaveBeenCalled();
    verify.flush({ data: { name: 'Alice' } });
    expect(handler).toHaveBeenCalledWith({ formId: 19, action: 'add', entryId: null, data: { name: 'Alice' } });
    expect(fixture.componentInstance.pendingForm()).toBeNull();
    unregister();
  });

  it('acts on save and submit requests through the open form instead of its own buttons', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { formSave: true, formSubmit: true },
    });
    const save = jasmine.createSpy('save').and.returnValue(null);
    const submit = jasmine.createSpy('submit').and.returnValue(null);
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const component = fixture.componentInstance;
    component.opened.set(true);

    component.prompt.setValue('Submit the form');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`).flush({ intent: 'submit' });
    expect(submit).not.toHaveBeenCalled();
    expect(component.error()).toContain('not ready');

    updates.formActions.set({ formId: 19, action: 'add', save, submit });
    component.prompt.setValue('Save the form');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`).flush({ intent: 'save' });
    expect(save).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    expect(component.error()).toBe('');
    expect(component.messages().at(-1)?.content).toBe('Saving the form with its own Save action.');
    expect(component.prompt.value).toBe('');

    submit.and.returnValue('Fix the highlighted fields before submitting the form.');
    component.prompt.setValue('Submit the form');
    component.send();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`).flush({ intent: 'submit' });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(component.error()).toBe('Fix the highlighted fields before submitting the form.');
    updates.formActions.set(null);
  });

  it('keeps save and submit prompts on the chat path when the form capabilities are disabled', () => {
    route.snapshot.firstChild = { paramMap: convertToParamMap({ formId: '19', action: 'add' }) };
    router.url = '/run/5/form/19/add';
    const fixture = TestBed.createComponent(UserAssistantComponent);
    fixture.componentRef.setInput('appId', 5);
    fixture.detectChanges();
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime`).flush({
      enabled: true, name: 'Helper', capabilities: { formSummarize: true },
    });
    const updates = TestBed.inject(UserAssistantUpdatesService);
    const actions = { formId: 19, action: 'add', save: () => null, submit: () => null };
    updates.formActions.set(actions);
    viewport.innerHTML = '<div id="form-19">New entry</div>';
    const component = fixture.componentInstance;
    component.opened.set(true);
    component.prompt.setValue('Submit the form');
    component.send();
    http.expectNone(`${baseApi}/app/5/user-assistant/runtime/form/19/intent`);
    http.expectOne(`${baseApi}/app/5/user-assistant/runtime/chat`).flush({ answer: 'Please submit it.' });
    updates.formActions.set(null);
  });
});

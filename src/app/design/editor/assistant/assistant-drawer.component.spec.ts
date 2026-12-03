import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCode } from '@fortawesome/free-solid-svg-icons';
import { throwError } from 'rxjs';
import { CommService } from '../../_service/comm.service';
import { AssistantContextService } from './assistant-context.service';
import { AssistantDrawerComponent } from './assistant-drawer.component';
import { AssistantExecutorService } from './assistant-executor.service';
import { AssistantService } from './assistant.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantPlanCardComponent } from './assistant-plan-card.component';

describe('AssistantPlanCardComponent Krypta review', () => {
  it('displays the proposed source before applying', () => {
    TestBed.inject(FaIconLibrary).addIcons(faCode);
    const fixture = TestBed.createComponent(AssistantPlanCardComponent);
    const source = 'pragma solidity 0.8.19;\ncontract Registry {}';
    fixture.componentRef.setInput('actions', [{
      id: 'contract', kind: 'create_krypta_contract', payload: { name: 'Registry', source },
    }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Create Krypta contract');
    expect(fixture.nativeElement.querySelector('code').textContent).toBe(source);
    expect(fixture.nativeElement.textContent).toContain('without compiling or deploying');
  });

  describe('AssistantDrawerComponent Krypta refresh', () => {
    it('refreshes contract lists and search after a successful creation', async () => {
      const executor = jasmine.createSpyObj<AssistantExecutorService>('AssistantExecutorService', ['apply']);
      executor.apply.and.resolveTo({
        failed: 0, results: [{ actionId: 'contract', kind: 'create_krypta_contract', status: 'done', entityId: 101 }],
      });
      const comm = jasmine.createSpyObj<CommService>('CommService', ['emitChange']);
      TestBed.configureTestingModule({
        providers: [
          { provide: AssistantService, useValue: {} },
          { provide: AssistantSettingsService, useValue: {} },
          { provide: AssistantContextService, useValue: {} },
          { provide: AssistantExecutorService, useValue: executor },
          { provide: CommService, useValue: comm },
        ],
      });
      TestBed.overrideComponent(AssistantDrawerComponent, { set: { template: '' } });
      const fixture = TestBed.createComponent(AssistantDrawerComponent);
      fixture.componentRef.setInput('appId', 2);
      fixture.componentRef.setInput('email', 'creator@example.com');
      const component = fixture.componentInstance;
      component.plan.set({
        message: '', actions: [{
          id: 'contract', kind: 'create_krypta_contract',
          payload: { name: 'Registry', source: 'pragma solidity 0.8.19; contract Registry {}' },
        }],
      });
      component.included.set(['contract']);

      await component.apply();

      expect(comm.emitChange).toHaveBeenCalledWith({ key: 'krypta-contract-list-changed', appId: 2 });
      expect(comm.emitChange).toHaveBeenCalledWith({ key: 'editor-search-refresh', category: 'kryptaContract' });
    });
  });
});

describe('AssistantDrawerComponent attachments', () => {
  let component: AssistantDrawerComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AssistantService, useValue: {} },
        { provide: AssistantSettingsService, useValue: {} },
        { provide: AssistantContextService, useValue: {} },
        { provide: AssistantExecutorService, useValue: {} },
        { provide: CommService, useValue: {} },
      ],
    });

    component = TestBed.runInInjectionContext(() => new AssistantDrawerComponent());
  });

  function transfer(...files: File[]): DataTransfer {
    const data = new DataTransfer();
    files.forEach(file => data.items.add(file));
    return data;
  }

  it('attaches dropped files and prevents the browser default', () => {
    const file = new File(['pdf'], 'document.pdf', { type: 'application/pdf' });
    const dataTransfer = transfer(file);
    const drag = new DragEvent('dragover', { dataTransfer, cancelable: true });
    component.onDragOver(drag);
    expect(drag.defaultPrevented).toBeTrue();
    expect(component.draggingFiles()).toBeTrue();

    const drop = new DragEvent('drop', { dataTransfer, cancelable: true });
    component.onDrop(drop);
    expect(drop.defaultPrevented).toBeTrue();
    expect(component.draggingFiles()).toBeFalse();
    expect(component.attachments()).toEqual([file]);
  });

  it('attaches Word, Excel, and PowerPoint files', () => {
    const files = [
      new File(['doc'], 'legacy.doc', { type: 'application/msword' }),
      new File(['docx'], 'leave.docx', { type: '' }),
      new File(['xlsx'], 'budget.xlsx', { type: 'application/octet-stream' }),
      new File(['pptx'], 'deck.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }),
    ];

    component.onDrop(new DragEvent('drop', { dataTransfer: transfer(...files), cancelable: true }));

    expect(component.error()).toBe('');
    expect(component.attachments()).toEqual(files);
  });

  it('attaches pasted images without interfering with text paste', () => {
    const image = new File(['image'], 'image.png', { type: 'image/png' });
    const imagePaste = new ClipboardEvent('paste', { clipboardData: transfer(image), cancelable: true });
    component.onPaste(imagePaste);
    expect(imagePaste.defaultPrevented).toBeTrue();
    expect(component.attachments()).toEqual([image]);

    const clipboard = transfer();
    clipboard.setData('text/plain', 'prompt text');
    const textPaste = new ClipboardEvent('paste', { clipboardData: clipboard, cancelable: true });
    component.onPaste(textPaste);
    expect(textPaste.defaultPrevented).toBeFalse();
    expect(component.attachments()).toEqual([image]);
  });

  it('allows text to paste when the clipboard also contains an image', () => {
    const data = transfer(new File(['image'], 'image.png', { type: 'image/png' }));
    data.setData('text/plain', 'prompt text');
    const paste = new ClipboardEvent('paste', { clipboardData: data, cancelable: true });
    component.onPaste(paste);
    expect(paste.defaultPrevented).toBeFalse();
    expect(component.attachments().length).toBe(1);
  });

  it('applies existing type and size limits to pasted and dropped files', () => {
    const unsupported = new File(['text'], 'notes.txt', { type: 'text/plain' });
    component.onPaste(new ClipboardEvent('paste', { clipboardData: transfer(unsupported), cancelable: true }));
    expect(component.attachments()).toEqual([]);
    expect(component.error()).toContain('not supported');

    const oversized = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
    component.onDrop(new DragEvent('drop', { dataTransfer: transfer(oversized), cancelable: true }));
    expect(component.attachments()).toEqual([]);
    expect(component.error()).toContain('4 MB');

    const files = Array.from({ length: 5 }, (_, i) => new File(['x'], `${i}.png`, { type: 'image/png' }));
    component.onDrop(new DragEvent('drop', { dataTransfer: transfer(...files), cancelable: true }));
    expect(component.attachments().length).toBe(4);
    expect(component.error()).toContain('no more than 4');
  });

  it('does not attach dropped files while the assistant is busy', () => {
    component.loading.set(true);
    const dataTransfer = transfer(new File(['image'], 'image.png', { type: 'image/png' }));
    const drop = new DragEvent('drop', { dataTransfer, cancelable: true });
    component.onDrop(drop);
    expect(drop.defaultPrevented).toBeTrue();
    expect(component.attachments()).toEqual([]);
    expect(component.error()).toContain('Wait until');
  });
});

describe('AssistantDrawerComponent context errors', () => {
  let context: jasmine.SpyObj<AssistantContextService>;
  let component: AssistantDrawerComponent;

  beforeEach(() => {
    context = jasmine.createSpyObj<AssistantContextService>('AssistantContextService', ['build']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AssistantService, useValue: {} },
        { provide: AssistantSettingsService, useValue: {} },
        { provide: AssistantContextService, useValue: context },
        { provide: AssistantExecutorService, useValue: {} },
        { provide: CommService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(AssistantDrawerComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(AssistantDrawerComponent);
    fixture.componentRef.setInput('appId', 1);
    component = fixture.componentInstance;
    component.settings.set({
      id: 1, name: 'Assistant', apiBaseUrl: '', model: '', additionalInstructions: '',
      maxActions: 60, selected: true, apiKeyConfigured: true,
    });
    component.prompt.set('Build a form');
  });

  it('identifies a successful HTTP response that could not be parsed', async () => {
    context.build.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 200,
      url: 'http://localhost:8882/api/dataset/3370?token=secret',
    })));

    await component.send();

    expect(component.error()).toBe(
      'Could not read the app structure: invalid response (HTTP 200) from http://localhost:8882/api/dataset/3370.'
    );
    expect(component.loading()).toBeFalse();
  });

  it('identifies a failed network request', async () => {
    context.build.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 0,
      url: 'http://localhost:8882/api/form/3334/section',
    })));

    await component.send();

    expect(component.error()).toContain('network error from http://localhost:8882/api/form/3334/section');
    expect(component.loading()).toBeFalse();
  });
});

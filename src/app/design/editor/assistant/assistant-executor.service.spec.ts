import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DashboardService } from '../../../service/dashboard.service';
import { DatasetService } from '../../../service/dataset.service';
import { FormService } from '../../../service/form.service';
import { ScreenService } from '../../../service/screen.service';
import { AppService } from '../../../service/app.service';
import { LambdaService } from '../../../service/lambda.service';
import { KryptaService } from '../../../service/krypta.service';
import { MailerService } from '../../../service/mailer.service';
import { LookupService } from '../../../run/_service/lookup.service';
import { AssistantExecutorService } from './assistant-executor.service';

describe('AssistantExecutorService', () => {
  let formService: jasmine.SpyObj<FormService>;
  let datasetService: jasmine.SpyObj<DatasetService>;
  let appService: jasmine.SpyObj<AppService>;
  let screenService: jasmine.SpyObj<ScreenService>;
  let lambdaService: jasmine.SpyObj<LambdaService>;
  let kryptaService: jasmine.SpyObj<KryptaService>;
  let mailerService: jasmine.SpyObj<MailerService>;
  let lookupService: jasmine.SpyObj<LookupService>;

  beforeEach(() => {
    formService = jasmine.createSpyObj<FormService>('FormService', [
      'getItemList', 'saveItemOnly', 'getForm', 'saveSection', 'saveForm', 'saveTab', 'removeTab',
      'saveTier', 'removeTier', 'saveItem', 'removeItem', 'removeSection',
      'saveTierAction', 'removeTierAction',
    ]);
    formService.getItemList.and.returnValue(of({ content: [
      { id: 19, code: 'reason', label: 'Old label', x: {}, v: {} },
    ] }));
    formService.saveItemOnly.and.returnValue(of({}));
    formService.saveSection.and.returnValue(of({}));
    formService.saveItem.and.returnValue(of({ id: 20 }));
    formService.removeItem.and.returnValue(of({}));
    formService.removeSection.and.returnValue(of({}));
    formService.saveForm.and.returnValue(of({ id: 7 }));
    formService.saveTab.and.returnValue(of({ id: 15 }));
    formService.removeTab.and.returnValue(of({}));
    formService.saveTier.and.returnValue(of({ id: 41 }));
    formService.removeTier.and.returnValue(of({}));
    formService.getForm.and.returnValue(of({
      id: 7,
      title: 'Existing form',
      sections: [{
        id: 12,
        title: 'Old title',
        size: 'col-sm-12',
        x: { facet: { add: true }, sticky: false },
      }],
    }));
    datasetService = jasmine.createSpyObj<DatasetService>('DatasetService', [
      'getDataset', 'updateDatasetItem', 'removeDatasetItem', 'saveAction', 'removeAction', 'saveDataset',
    ]);
    datasetService.getDataset.and.returnValue(of({ id: 50, items: [{ id: 51, code: 'request', label: 'Request' }] }));
    datasetService.updateDatasetItem.and.returnValue(of({ id: 52 }));
    datasetService.removeDatasetItem.and.returnValue(of({}));
    datasetService.saveAction.and.returnValue(of({ id: 53 }));
    datasetService.removeAction.and.returnValue(of({}));
    datasetService.saveDataset.and.callFake((_appId, dataset) => of({
      ...dataset,
      filters: (dataset.filters ?? []).map((filter, index) => ({ id: filter.id ?? 520 + index, ...filter })),
    }));
    appService = jasmine.createSpyObj<AppService>('AppService', [
      'getNavisAll', 'addNaviGroup', 'removeNaviGroup', 'addNaviItem', 'removeNaviItem',
    ]);
    appService.getNavisAll.and.returnValue(of([{ id: 60, title: 'Main', items: [{ id: 61, title: 'Old', type: 'screen' }] }]));
    appService.addNaviGroup.and.returnValue(of({ id: 62 }));
    appService.addNaviItem.and.returnValue(of({ id: 63 }));
    appService.removeNaviGroup.and.returnValue(of({}));
    appService.removeNaviItem.and.returnValue(of({}));
    screenService = jasmine.createSpyObj<ScreenService>('ScreenService', [
      'saveScreen', 'getScreen', 'saveAction', 'removeAction',
    ]);
    screenService.saveScreen.and.returnValue(of({ id: 90 }));
    screenService.getScreen.and.returnValue(of({
      id: 90,
      title: 'Review',
      data: { content: '<p>Old</p>', comps: [{ type: 'dataset', screenId: 50 }] },
      actions: [{ id: 91, label: 'Open', nextType: 'form', next: 7, x: {} }],
    }));
    screenService.saveAction.and.returnValue(of({ id: 92 }));
    screenService.removeAction.and.returnValue(of({}));
    formService.saveTierAction.and.returnValue(of({ id: 42 }));
    formService.removeTierAction.and.returnValue(of({}));
    lambdaService = jasmine.createSpyObj<LambdaService>('LambdaService', [
      'save', 'getLambda', 'deleteLambda', 'isCodeTaken',
    ]);
    lambdaService.isCodeTaken.and.returnValue(of(false));
    lambdaService.getLambda.and.returnValue(of({
      id: 70, appId: 2, name: 'Notify', email: 'creator@example.com',
      data: { f: 'print("old")' }, binds: [{ id: 701, name: 'Mailer', type: '_mail' }],
    }));
    lambdaService.save.and.callFake((_email, _appId, lambda) => of({
      ...lambda,
      id: lambda.id ?? 70,
      binds: lambda.binds?.map((binding, index) => ({ id: binding.id ?? 702 + index, ...binding })),
    }));
    lambdaService.deleteLambda.and.returnValue(of({}));
    kryptaService = jasmine.createSpyObj<KryptaService>('KryptaService', ['saveContract']);
    kryptaService.saveContract.and.returnValue(of({ id: 101 }));
    mailerService = jasmine.createSpyObj<MailerService>('MailerService', ['save', 'getMailer', 'deleteMailer']);
    mailerService.getMailer.and.returnValue(of({
      id: 80, appId: 2, name: 'Approved', subject: 'Old', content: '<p>Old</p>', enabled: 1,
    }));
    mailerService.save.and.callFake((_email, _appId, template) => of({ ...template, id: template.id ?? 80 }));
    mailerService.deleteMailer.and.returnValue(of({}));
    lookupService = jasmine.createSpyObj<LookupService>('LookupService', [
      'save', 'getLookup', 'saveEntry', 'getEntryListFull', 'removeEntry',
    ]);
    lookupService.save.and.callFake((_email, _appId, lookup) => of({ ...lookup, id: lookup.id ?? 11 }));
    lookupService.getLookup.and.returnValue(of({
      id: 11,
      appId: 2,
      name: 'Countries',
      sourceType: 'db',
      x: { codeHidden: false },
    }));
    lookupService.saveEntry.and.callFake((_lookupId, entry) => of({ ...entry, id: entry.id ?? 111 }));
    lookupService.getEntryListFull.and.returnValue(of({
      content: [{ id: 111, code: 'my', name: 'Malaysia', data: { region: 'asia' }, enabled: 1 }],
    }));
    lookupService.removeEntry.and.returnValue(of({}));

    TestBed.configureTestingModule({
      providers: [
        AssistantExecutorService,
        { provide: FormService, useValue: formService },
        { provide: DatasetService, useValue: datasetService },
        { provide: DashboardService, useValue: {} },
        { provide: ScreenService, useValue: screenService },
        { provide: AppService, useValue: appService },
        { provide: LambdaService, useValue: lambdaService },
        { provide: KryptaService, useValue: kryptaService },
        { provide: MailerService, useValue: mailerService },
        { provide: LookupService, useValue: lookupService },
      ],
    });
  });

  it('saves approved Krypta contract source without compiling or deploying', async () => {
    const source = '// pragma solidity 0.9.0;\npragma solidity 0.8.19;\ncontract Registry {}';
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'contract', kind: 'create_krypta_contract', payload: { name: 'Registry', source },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(result.results[0].entityId).toBe(101);
    expect(kryptaService.saveContract).toHaveBeenCalledOnceWith('creator@example.com', 2, {
      name: 'Registry', sol: source,
    });
  });

  it('rejects missing, newer, range and conflicting Solidity pragmas before saving', async () => {
    const sources = [
      'contract Registry {}',
      'pragma solidity 0.8.20; contract Registry {}',
      'pragma solidity ^0.8.19; contract Registry {}',
      'pragma solidity 0.8.19; pragma solidity 0.8.20; contract Registry {}',
      '// pragma solidity 0.8.19;\ncontract Registry {}',
    ];
    for (const source of sources) {
      const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
        id: 'contract', kind: 'create_krypta_contract', payload: { name: 'Registry', source },
      }], { email: 'creator@example.com' });
      expect(result.failed).toBe(1);
      expect(result.results[0].error).toContain('pragma solidity 0.8.19');
    }
    expect(kryptaService.saveContract).not.toHaveBeenCalled();
  });

  it('resolves and updates an item from the form item endpoint', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'rename_reason',
      kind: 'update_item',
      payload: { formRef: '7', itemRef: '19', patch: { label: 'New label' } },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(Object.keys(result)).not.toContain('restorePointId');
    expect(formService.getItemList).toHaveBeenCalledWith(7, { size: 9999, page: 0 });
    expect(formService.saveItemOnly).toHaveBeenCalledWith(7, jasmine.objectContaining({
      id: 19,
      label: 'New label',
    }));
  });

  it('refuses selected steps with missing prerequisites before making changes', async () => {
    let error = '';
    try {
      await TestBed.inject(AssistantExecutorService).apply(2, [{
        id: 'add_details',
        kind: 'add_section',
        payload: { formRef: '$create_form', title: 'Details' },
      }], { includeIds: ['add_details'], email: 'creator@example.com' });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    expect(error).toContain('Some selected steps are waiting for required steps.');
    expect(formService.saveSection).not.toHaveBeenCalled();
  });

  it('pauses execution while clarification is required', async () => {
    let error = '';
    try {
      await TestBed.inject(AssistantExecutorService).apply(2, [{
        id: 'create_form',
        kind: 'create_form',
        payload: { title: 'Stock form' },
      }], { includeIds: ['create_form'], requiresResponse: true, email: 'creator@example.com' });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    expect(error).toContain('The assistant is waiting for your reply.');
    expect(formService.saveForm).not.toHaveBeenCalled();
  });

  it('reuses and updates a form item snapshot across update actions', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'rename_reason',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '19', patch: { label: 'New label' } },
      },
      {
        id: 'hide_reason',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '19', patch: { hidden: true } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.getItemList).toHaveBeenCalledOnceWith(7, { size: 9999, page: 0 });
    expect(formService.saveItemOnly.calls.argsFor(1)[1]).toEqual(jasmine.objectContaining({
      id: 19,
      label: 'New label',
      hidden: true,
    }));
  });

  it('updates screen template content inside data while preserving other screen data', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'update_review',
      kind: 'update_screen',
      payload: { screenRef: '90', content: '<p>Updated</p>', f: '$this$.initialized = true;' },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveScreen).toHaveBeenCalledWith(2, jasmine.objectContaining({
      id: 90,
      data: {
        content: '<p>Updated</p>',
        f: '$this$.initialized = true;',
        comps: [{ type: 'dataset', screenId: 50 }],
      },
    }));
  });

  it('uses the saved screen action ID in generated links and popup calls', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'open_form',
        kind: 'add_screen_action',
        payload: { screenRef: '90', label: 'Buka borang', nextType: 'form', targetRef: '2' },
      },
      {
        id: 'update_screen',
        kind: 'update_screen',
        payload: {
          screenRef: '90',
          content: `<a href="{{$go['$open_form']}}">Open</a><button onclick='$popup["$open_form"]()'>Open</button>`,
        },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveAction).toHaveBeenCalledWith(90, jasmine.objectContaining({ next: 2 }));
    expect(screenService.saveScreen).toHaveBeenCalledWith(2, jasmine.objectContaining({
      data: jasmine.objectContaining({
        content: `<a href="{{$go['92']}}">Open</a><button onclick='$popup["92"]()'>Open</button>`,
      }),
    }));
  });

  it('creates a screen before linking its newly created action', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      { id: 'screen', kind: 'create_screen', payload: { title: 'Home', type: 'static', content: '<p>Home</p>' } },
      { id: 'open_form', kind: 'add_screen_action', payload: { screenRef: '$screen', label: 'Open', nextType: 'form', targetRef: '2' } },
      { id: 'update', kind: 'update_screen', payload: { screenRef: '$screen', content: `<a href="{{$go['$open_form']}}">Open</a>` } },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveScreen.calls.mostRecent().args[1].data.content).toBe(`<a href="{{$go['92']}}">Open</a>`);
  });

  it('does not save a link if its action failed or belongs to another screen', async () => {
    screenService.saveAction.and.returnValue(throwError(() => new Error('Save failed')));
    const actions = [
      { id: 'open_form', kind: 'add_screen_action' as const, payload: { screenRef: '90', label: 'Open', nextType: 'form', targetRef: '2' } },
      { id: 'update', kind: 'update_screen' as const, payload: { screenRef: '90', content: `{{$go['$open_form']}}` } },
    ];
    const failed = await TestBed.inject(AssistantExecutorService).apply(2, actions, { email: 'creator@example.com' });
    expect(failed.failed).toBe(2);
    expect(screenService.saveScreen).not.toHaveBeenCalled();

    screenService.saveAction.and.returnValue(of({ id: 92 }));
    actions[1].payload.screenRef = '91';
    const wrongScreen = await TestBed.inject(AssistantExecutorService).apply(2, actions, { email: 'creator@example.com' });
    expect(wrongScreen.failed).toBe(1);
    expect(screenService.saveScreen).not.toHaveBeenCalled();
  });

  it('rejects action labels rather than saving nonfunctional links', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'update',
      kind: 'update_screen',
      payload: { screenRef: '90', content: `{{$go['buka_borang']}}` },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(1);
    expect(result.results[0].error).toContain('must use an action ID');
    expect(screenService.saveScreen).not.toHaveBeenCalled();
  });

  it('validates templates with scoped expressions without executing them', async () => {
    const content = `<x-foreach $="mail of $this$.mailList">
  {{mail.subject}}
  <button onclick="$this$.refresh()">refresh</button>
</x-foreach>
<x-markdown>
~~~mermaid
graph TD
  A --> B
~~~
</x-markdown>`;

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'update_review',
      kind: 'update_screen',
      payload: { screenRef: '90', content },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveScreen).toHaveBeenCalledWith(2, jasmine.objectContaining({
      data: jasmine.objectContaining({ content }),
    }));
  });

  it('creates and updates lookups and their entries through the lookup API', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'lookup_country',
        kind: 'create_lookup',
        payload: { name: 'Countries', dataEnabled: true, dataFields: 'region:text' },
      },
      {
        id: 'update_lookup',
        kind: 'update_lookup',
        payload: { lookupRef: '$lookup_country', patch: { description: 'Country list', x: { codeHidden: true } } },
      },
      {
        id: 'entry_my',
        kind: 'add_lookup_entry',
        payload: { lookupRef: '$lookup_country', code: 'my', name: 'Malaysia' },
      },
      {
        id: 'rename_entry',
        kind: 'update_lookup_entry',
        payload: {
          lookupRef: '$lookup_country',
          entryRef: '$entry_my',
          patch: { name: 'Malaysia (MY)', data: { active: true } },
        },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(lookupService.save).toHaveBeenCalledWith(
      'creator@example.com',
      2,
      jasmine.objectContaining({ name: 'Countries', dataEnabled: true })
    );
    expect(lookupService.saveEntry).toHaveBeenCalledWith(
      11,
      jasmine.objectContaining({ code: 'my', name: 'Malaysia', enabled: 1 })
    );
    expect(lookupService.save.calls.argsFor(1)[2]).toEqual(jasmine.objectContaining({
      id: 11,
      description: 'Country list',
      x: { codeHidden: true },
    }));
    expect(lookupService.saveEntry.calls.argsFor(1)[1]).toEqual(jasmine.objectContaining({
      id: 111,
      name: 'Malaysia (MY)',
      data: { region: 'asia', active: true },
    }));
  });

  it('requires confirmation before deleting a lookup entry', async () => {
    const confirmed = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'delete_my',
      kind: 'delete_lookup_entry',
      payload: { lookupRef: '11', entryRef: '111' },
      destructive: true,
    }], { email: 'creator@example.com', confirmedIds: ['delete_my'] });

    expect(confirmed.failed).toBe(0);
    expect(lookupService.removeEntry).toHaveBeenCalledWith(111, {});
  });

  it('creates a screen with its init JavaScript stored in data.f', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'create_home',
      kind: 'create_screen',
      payload: {
        title: 'Home',
        type: 'static',
        content: '<h1>Home</h1>',
        f: '$this$.initialized = true;',
      },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveScreen).toHaveBeenCalledWith(2, jasmine.objectContaining({
      data: {
        content: '<h1>Home</h1>',
        f: '$this$.initialized = true;',
      },
    }));
  });

  it('refreshes the item snapshot after adding an item', async () => {
    formService.getItemList.and.returnValues(
      of([{ id: 19, code: 'reason', label: 'Reason', x: {}, v: {} }]),
      of([
        { id: 19, code: 'reason', label: 'Reason', x: {}, v: {} },
        { id: 20, code: 'new_field', label: 'New field', x: {}, v: {} },
      ])
    );

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'rename_reason',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '19', patch: { label: 'Updated reason' } },
      },
      {
        id: 'add_field',
        kind: 'add_section_item',
        payload: { formRef: '7', sectionRef: '12', label: 'New field', code: 'new_field', type: 'text' },
      },
      {
        id: 'rename_new_field',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '$add_field', patch: { label: 'Renamed field' } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.getItemList).toHaveBeenCalledTimes(2);
    expect(formService.saveItemOnly.calls.argsFor(1)[1]).toEqual(jasmine.objectContaining({
      id: 20,
      label: 'Renamed field',
    }));
  });

  it('refreshes the item snapshot after removing an item', async () => {
    formService.getItemList.and.returnValues(
      of([
        { id: 19, code: 'reason', label: 'Reason', x: {}, v: {} },
        { id: 20, code: 'status', label: 'Status', x: {}, v: {} },
      ]),
      of([{ id: 20, code: 'status', label: 'Status', x: {}, v: {} }])
    );

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'update_status',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '20', patch: { label: 'Updated status' } },
      },
      {
        id: 'remove_reason',
        kind: 'remove_item',
        payload: { formRef: '7', itemRef: '19' },
      },
      {
        id: 'update_status_again',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '20', patch: { hidden: true } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.removeItem).toHaveBeenCalledOnceWith(7, 19);
    expect(formService.getItemList).toHaveBeenCalledTimes(2);
  });

  it('refreshes the item snapshot after removing a section', async () => {
    formService.getItemList.and.returnValues(
      of([
        { id: 19, code: 'reason', label: 'Reason', x: {}, v: {} },
        { id: 20, code: 'status', label: 'Status', x: {}, v: {} },
      ]),
      of([{ id: 20, code: 'status', label: 'Status', x: {}, v: {} }])
    );

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'update_status_before_remove',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '20', patch: { label: 'Updated status' } },
      },
      {
        id: 'remove_details',
        kind: 'remove_section',
        payload: { formRef: '7', sectionRef: '12' },
      },
      {
        id: 'update_status',
        kind: 'update_item',
        payload: { formRef: '7', itemRef: '20', patch: { hidden: true } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.removeSection).toHaveBeenCalledOnceWith(12);
    expect(formService.getItemList).toHaveBeenCalledTimes(2);
  });

  it('updates section properties while preserving existing fields and merging x settings', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'rename_details',
      kind: 'update_section',
      payload: { formRef: '7', sectionRef: '12', patch: { title: 'Request details', x: { sticky: true } } },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.saveSection).toHaveBeenCalledWith(7, jasmine.objectContaining({
      id: 12,
      title: 'Request details',
      size: 'col-sm-12',
      x: { facet: { add: true }, sticky: true },
    }));
  });

  it('updates a form lifecycle hook without replacing its other properties', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'update_lifecycle',
      kind: 'update_form',
      payload: { formRef: '7', patch: { onInit: 'initialize()', onView: 'refreshView()' } },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.saveForm).toHaveBeenCalledWith(2, jasmine.objectContaining({
      id: 7,
      f: 'initialize()',
      onView: 'refreshView()',
      title: 'Existing form',
    }));
  });

  it('adds a dataset item through the dataset item API and avoids duplicate codes', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'add_column',
      kind: 'add_dataset_item',
      payload: { datasetRef: '50', label: 'Request', code: 'request' },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(datasetService.updateDatasetItem).toHaveBeenCalledWith(50, jasmine.objectContaining({
      label: 'Request',
      code: 'request_2',
      sortOrder: 1,
    }));
  });

  it('derives dataset column root, prefix and type from the dataset form', async () => {
    datasetService.getDataset.and.returnValue(of({ id: 50, form: { id: 7 }, items: [] }));
    formService.getForm.and.returnValue(of({
      id: 7,
      title: 'Staff',
      sections: [
        { id: 12, type: 'section', title: 'Personal', items: [{ id: 1, code: 'nama', label: 'Nama' }] },
        { id: 13, type: 'list', title: 'Qualifications', code: 'qualifications', items: [] },
        { id: 14, type: 'approval', title: 'Review', items: [{ id: 3, code: 'reviewer', label: 'Reviewer' }] },
      ],
      tiers: [{ id: 41, section: { id: 14 } }],
      prev: {
        id: 8,
        title: 'Previous form',
        sections: [{ id: 15, type: 'section', title: 'Previous', items: [{ id: 4, code: 'prev_name', label: 'Previous name' }] }],
      },
    }));

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'add_name',
        kind: 'add_dataset_item',
        payload: { datasetRef: '50', label: 'Nama', code: 'nama', root: 'nama' },
      },
      {
        id: 'add_qualification',
        kind: 'add_dataset_item',
        payload: { datasetRef: '50', label: 'Qualifications', code: 'qualifications' },
      },
      {
        id: 'add_reviewer',
        kind: 'add_dataset_item',
        payload: { datasetRef: '50', label: 'Reviewer', code: 'reviewer' },
      },
      {
        id: 'add_prev_name',
        kind: 'add_dataset_item',
        payload: { datasetRef: '50', label: 'Previous name', code: 'prev_name', root: 'prev' },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(datasetService.updateDatasetItem.calls.argsFor(0)[1]).toEqual(jasmine.objectContaining({
      code: 'nama', formId: 7, root: 'data', prefix: '$', type: 'section',
    }));
    expect(datasetService.updateDatasetItem.calls.argsFor(1)[1]).toEqual(jasmine.objectContaining({
      code: 'qualifications', formId: 7, root: 'data', prefix: '$.qualifications*', type: 'list',
    }));
    expect(datasetService.updateDatasetItem.calls.argsFor(2)[1]).toEqual(jasmine.objectContaining({
      code: 'reviewer', formId: 7, root: '41', prefix: '$$.41', type: 'approval',
    }));
    expect(datasetService.updateDatasetItem.calls.argsFor(3)[1]).toEqual(jasmine.objectContaining({
      code: 'prev_name', formId: 7, root: 'prev', prefix: '$prev$', type: 'section',
    }));
  });

  it('continues dataset item sortOrder after the highest existing value', async () => {
    datasetService.getDataset.and.returnValue(of({
      id: 50,
      form: { id: 7 },
      items: [
        { id: 51, code: 'first', label: 'First', sortOrder: 24 },
        { id: 52, code: 'second', label: 'Second', sortOrder: 30 },
      ],
    }));

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'add_name',
      kind: 'add_dataset_item',
      payload: { datasetRef: '50', label: 'Nama', code: 'nama' },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(datasetService.updateDatasetItem).toHaveBeenCalledWith(50, jasmine.objectContaining({
      code: 'nama',
      sortOrder: 31,
    }));
  });

  it('creates navigation groups and refreshes navigation through the normal app API', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'main_nav',
      kind: 'create_navi_group',
      payload: { title: 'Main' },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(appService.addNaviGroup).toHaveBeenCalledWith(2, jasmine.objectContaining({
      title: 'Main',
      sortOrder: 1,
      x: { type: 'menu' },
    }));
  });

  it('creates a combined screen with resolved components in data.comps and no template', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'combined_home',
      kind: 'create_screen',
      payload: {
        title: 'Home',
        type: 'combine',
        comps: [{ type: 'dataset', targetRef: '50', title: 'Requests' }],
      },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(screenService.saveScreen).toHaveBeenCalledWith(2, jasmine.objectContaining({
      type: 'combine',
      data: {
        comps: [{ type: 'dataset', title: 'Requests', appId: 2, screenId: 50 }],
      },
    }));
  });

  it('adds and updates child actions without replacing their parents', async () => {
    formService.getForm.and.returnValue(of({
      id: 7,
      appId: 2,
      tiers: [{ id: 40, name: 'Manager', actions: {} }],
    }));
    datasetService.getDataset.and.returnValue(of({
      id: 50, appId: 2, items: [], actions: [{ id: 51, label: 'Old', action: 'view', x: {} }],
    }));

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'tier_action',
        kind: 'add_tier_action',
        payload: { formRef: '7', tierRef: '40', label: 'Approve', code: 'approve', action: 'nextTier' },
      },
      {
        id: 'dataset_action',
        kind: 'update_dataset_action',
        payload: { datasetRef: '50', actionRef: '51', patch: { label: 'Open', x: { confirm: true } } },
      },
      {
        id: 'screen_action',
        kind: 'update_screen_action',
        payload: { screenRef: '90', actionRef: '91', patch: { label: 'Review' } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(formService.saveTierAction).toHaveBeenCalledWith(7, 40, jasmine.objectContaining({
      code: 'approve', label: 'Approve', action: 'nextTier',
    }));
    expect(datasetService.saveAction).toHaveBeenCalledWith(50, jasmine.objectContaining({
      id: 51, label: 'Open', x: { confirm: true },
    }));
    expect(screenService.saveAction).toHaveBeenCalledWith(90, jasmine.objectContaining({
      id: 91, label: 'Review',
    }));
  });

  it('persists dataset filters and resolves their form reference', async () => {
    datasetService.getDataset.and.returnValue(of({
      id: 50, appId: 2, items: [], actions: [], filters: [],
    }));

    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'amount_filter',
      kind: 'add_dataset_filter',
      payload: {
        datasetRef: '50', label: 'Amount', code: 'amount', formIdRef: '7',
        root: 'data', prefix: '$', type: 'number',
      },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(datasetService.saveDataset).toHaveBeenCalledWith(2, jasmine.objectContaining({
      id: 50,
      filters: [jasmine.objectContaining({
        code: 'amount', formId: 7, root: 'data', prefix: '$',
      })],
    }));
  });

  it('authors lambda code in data.f and mutates bindings through a full save', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'author_lambda',
        kind: 'update_lambda',
        payload: { lambdaRef: '70', patch: { source: 'print("new");', publicAccess: true } },
      },
      {
        id: 'bind_dataset',
        kind: 'add_lambda_binding',
        payload: {
          lambdaRef: '70',
          binding: { name: 'Requests', type: 'dataset', sourceRef: '50' },
        },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(lambdaService.save.calls.argsFor(0)[2]).toEqual(jasmine.objectContaining({
      publicAccess: true,
      data: { f: 'print("new");' },
    }));
    expect(lambdaService.save.calls.argsFor(1)[2]).toEqual(jasmine.objectContaining({
      binds: jasmine.arrayContaining([
        jasmine.objectContaining({ name: 'Requests', type: 'dataset', srcId: 50 }),
      ]),
    }));
  });

  it('checks generated lambda code and adds every missing required binding', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [{
      id: 'send_and_query',
      kind: 'update_lambda',
      payload: {
        lambdaRef: '70',
        patch: {
          source: `
const rows = dataset_50.forEach(e => print(e.getId()));
_mail.sendWithTemplate(80, rows, _this);
const result = _entry.dataset(50, {}, _user.email, _this);
`,
        },
      },
    }], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    const saved = lambdaService.save.calls.mostRecent().args[2];
    expect(saved.binds).toEqual(jasmine.arrayContaining([
      jasmine.objectContaining({ type: 'dataset', srcId: 50 }),
      jasmine.objectContaining({ type: '_mail' }),
      jasmine.objectContaining({ type: '_entry' }),
      jasmine.objectContaining({ type: '_user' }),
    ]));
  });

  it('updates email templates and resolves mailer assignments on forms', async () => {
    const result = await TestBed.inject(AssistantExecutorService).apply(2, [
      {
        id: 'mailer',
        kind: 'update_email_template',
        payload: { emailTemplateRef: '80', patch: { subject: 'Request approved', content: '<p>Approved</p>' } },
      },
      {
        id: 'assign_mailer',
        kind: 'update_form',
        payload: { formRef: '7', patch: { addMailerRefs: ['80'] } },
      },
    ], { email: 'creator@example.com' });

    expect(result.failed).toBe(0);
    expect(mailerService.save).toHaveBeenCalledWith('creator@example.com', 2, jasmine.objectContaining({
      id: 80, subject: 'Request approved',
    }));
    expect(formService.saveForm).toHaveBeenCalledWith(2, jasmine.objectContaining({
      addMailer: [80],
    }));
  });
});

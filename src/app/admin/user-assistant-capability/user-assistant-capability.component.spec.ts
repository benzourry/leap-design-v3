import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faUser } from '@fortawesome/free-regular-svg-icons';
import { faArrowLeft, faPen, faPlus, faRobot, faSave, faSpinner, faTrash }
  from '@fortawesome/free-solid-svg-icons';
import { of } from 'rxjs';
import { ToastService } from '../../_shared/service/toast-service';
import { UserService } from '../../_shared/service/user.service';
import { PlatformService, UserAssistantCapability } from '../../service/platform.service';
import { UserAssistantCapabilityComponent } from './user-assistant-capability.component';

const ROWS: UserAssistantCapability[] = [
  {
    key: 'screenRead', group: 'Custom screens', label: 'Read the custom screen',
    kind: 'READ', resourceTypes: ['screen'], requires: [], routes: [], sortOrder: 140,
    enabled: true, builtin: true,
  },
  {
    key: 'chartExplain', group: 'Dashboards', label: 'Explain a chart',
    kind: 'EXTRACT', resourceTypes: ['dashboard'], requires: ['dashboardSummarize'],
    routes: [{ resourceType: 'dashboard', label: 'Open dashboard', template: '/dashboard/{id}' }],
    sortOrder: 200, enabled: false, builtin: false,
  },
];

describe('UserAssistantCapabilityComponent', () => {
  let component: UserAssistantCapabilityComponent;
  let fixture: ComponentFixture<UserAssistantCapabilityComponent>;
  let platformService: jasmine.SpyObj<PlatformService>;

  function input(selector: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(selector);
  }

  async function type(selector: string, value: string): Promise<void> {
    const element = input(selector);
    element.value = value;
    element.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    platformService = jasmine.createSpyObj<PlatformService>('PlatformService',
      ['listUserAssistantCapabilities', 'saveUserAssistantCapability', 'removeUserAssistantCapability']);
    platformService.listUserAssistantCapabilities.and.returnValue(of(ROWS));
    platformService.saveUserAssistantCapability.and.callFake((data: UserAssistantCapability) => of(data));
    platformService.removeUserAssistantCapability.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [UserAssistantCapabilityComponent],
      providers: [
        provideRouter([]),
        { provide: PlatformService, useValue: platformService },
        { provide: UserService, useValue: { getCreator: () => of({ id: 1, manager: true }) } },
        { provide: ToastService, useValue: jasmine.createSpyObj<ToastService>('ToastService', ['show']) },
      ],
    }).compileComponents();

    TestBed.inject(FaIconLibrary)
      .addIcons(faArrowLeft, faPen, faPlus, faRobot, faSave, faSpinner, faTrash, faUser);

    fixture = TestBed.createComponent(UserAssistantCapabilityComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('lists the published catalog with built-in rows flagged', () => {
    const text: string = fixture.nativeElement.textContent;
    expect(platformService.listUserAssistantCapabilities).toHaveBeenCalled();
    expect(text).toContain('screenRead');
    expect(text).toContain('chartExplain');
    expect(text).toContain('built-in');
    expect(component.enabledCount()).toBe(1);
    expect(component.customCount()).toBe(1);
  });

  it('filters rows by the search box', async () => {
    await type('input[type=search]', 'chart');
    expect(component.filtered().map(row => row.key)).toEqual(['chartExplain']);
  });

  it('saves a new capability as a typed payload', async () => {
    component.newCapability();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await type('#capKey', 'chartPin');
    await type('#capLabel', 'Pin the chart');
    await type('#capGroup', 'Dashboards');
    await type('#capResources', 'dashboard, report , dashboard');
    await type('#capRequires', 'dashboardSummarize');

    input('#capEnabled').click();
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(platformService.saveUserAssistantCapability).toHaveBeenCalledWith({
      key: 'chartPin',
      group: 'Dashboards',
      label: 'Pin the chart',
      kind: 'EXECUTE',
      resourceTypes: ['dashboard', 'report'],
      requires: ['dashboardSummarize'],
      routes: [],
      sortOrder: 0,
      enabled: false,
    });
  });

  it('sends declared navigation routes so a destination is data', async () => {
    component.newCapability();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await type('#capKey', 'formCreate');
    await type('#capLabel', 'Create a form entry');
    await type('#capGroup', 'Navigation');
    await type('#capResources', 'form');
    const addRouteButton = [...fixture.nativeElement.querySelectorAll('button')]
      .find((button: HTMLButtonElement) => button.textContent?.includes('Add route')) as HTMLButtonElement;
    addRouteButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await type('#capRouteType0', 'form');
    await type('#capRouteLabel0', 'Create a new entry');
    await type('#capRouteTemplate0', '/form/{id}/add');

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(platformService.saveUserAssistantCapability).toHaveBeenCalledWith(jasmine.objectContaining({
      key: 'formCreate',
      routes: [{ resourceType: 'form', label: 'Create a new entry', template: '/form/{id}/add' }],
    }));
  });

  it('sends the flipped enabled flag when the switch is toggled', () => {
    component.toggleEnabled(ROWS[1]);
    expect(platformService.saveUserAssistantCapability)
      .toHaveBeenCalledWith(jasmine.objectContaining({ key: 'chartExplain', enabled: true }));
  });

  it('does not delete built-in capabilities', () => {
    component.remove(ROWS[0]);
    expect(platformService.removeUserAssistantCapability).not.toHaveBeenCalled();
  });

  it('deletes a custom capability after confirmation', () => {
    spyOn(window, 'confirm').and.returnValue(true);
    component.remove(ROWS[1]);
    expect(platformService.removeUserAssistantCapability).toHaveBeenCalledWith('chartExplain');
  });
});

import { getDebugNode } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { far } from '@fortawesome/free-regular-svg-icons';
import { fab } from '@fortawesome/free-brands-svg-icons';
import { NgbNavConfig } from '@ng-bootstrap/ng-bootstrap';
import { of } from 'rxjs';

import { IconPickerComponent } from '../../component/icon-picker/icon-picker.component';
import { LambdaService } from '../../../service/lambda.service';
import { EditCustomProviderComponent } from './edit-custom-provider.component';

describe('EditCustomProviderComponent deferred icon picker', () => {
  let fixture: ComponentFixture<EditCustomProviderComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditCustomProviderComponent],
      providers: [{ provide: LambdaService, useValue: { getSecretList: () => of([]) } }],
      deferBlockBehavior: DeferBlockBehavior.Manual
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas, far, fab);
    TestBed.inject(NgbNavConfig).animation = false;
    fixture = TestBed.createComponent(EditCustomProviderComponent);
    fixture.componentRef.setInput('appId', 1);
    fixture.componentRef.setInput('provider', { icon: 'fas:home' });
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim().startsWith('Icon'))!.click();
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('loads the existing icon and updates it when a selection is made', async () => {
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Loading);
    expect(host.textContent).toContain('Loading icons...');
    await block.render(DeferBlockState.Complete);
    fixture.detectChanges();
    const picker = getDebugNode(host.querySelector('app-icon-picker')!)!.injector.get(IconPickerComponent);
    expect(picker.model()).toBe('fas:home');
    host.querySelector<HTMLButtonElement>('button[title="fas:bars"]')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance._provider.icon).toBe('fas:bars');
  });

  it('reports an icon loading failure', async () => {
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Error);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Unable to load icons');
  });
});

describe('EditCustomProviderComponent required icon', () => {
  let fixture: ComponentFixture<EditCustomProviderComponent>;
  let host: HTMLElement;

  const saveButton = () => host.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditCustomProviderComponent],
      providers: [{ provide: LambdaService, useValue: { getSecretList: () => of([]) } }],
      deferBlockBehavior: DeferBlockBehavior.Manual
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas, far, fab);
    TestBed.inject(NgbNavConfig).animation = false;
    fixture = TestBed.createComponent(EditCustomProviderComponent);
    fixture.componentRef.setInput('appId', 1);
    fixture.componentRef.setInput('provider', {
      clientName: 'Acme', clientId: 'id', clientSecret: 'secret', authorizationMethod: 'GET',
      authorizationUri: 'https://acme/auth', tokenUri: 'https://acme/token',
      userInfoUri: 'https://acme/user', userNameAttributeName: 'sub'
    });
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    Array.from(host.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.trim().startsWith('Icon'))!.click();
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('blocks saving until an icon is selected', async () => {
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    fixture.detectChanges();

    const picker = getDebugNode(host.querySelector('app-icon-picker')!)!.injector.get(IconPickerComponent);
    expect(picker.showNone()).toBe(false);
    expect(saveButton().disabled).toBe(true);
    expect(host.textContent).toContain('Select an icon for this provider.');

    host.querySelector<HTMLButtonElement>('button[title="fas:bars"]')!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance._provider.icon).toBe('fas:bars');
    expect(saveButton().disabled).toBe(false);
  });
});

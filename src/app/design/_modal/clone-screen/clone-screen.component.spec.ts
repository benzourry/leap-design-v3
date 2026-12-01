import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ScreenService } from '../../../service/screen.service';
import { CloneScreenComponent } from './clone-screen.component';

describe('CloneScreenComponent', () => {
  let component: CloneScreenComponent;
  let fixture: ComponentFixture<CloneScreenComponent>;

  beforeEach(async () => {
    const screenService = jasmine.createSpyObj<ScreenService>('ScreenService', ['getScreenList']);
    screenService.getScreenList.and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [CloneScreenComponent],
      providers: [{ provide: ScreenService, useValue: screenService }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CloneScreenComponent);
    fixture.componentRef.setInput('appId', 1);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

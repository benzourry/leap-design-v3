import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DashboardService } from '../../../service/dashboard.service';
import { CloneDashboardComponent } from './clone-dashboard.component';

describe('CloneDashboardComponent', () => {
  let component: CloneDashboardComponent;
  let fixture: ComponentFixture<CloneDashboardComponent>;

  beforeEach(async () => {
    const dashboardService = jasmine.createSpyObj<DashboardService>('DashboardService', ['getDashboardList']);
    dashboardService.getDashboardList.and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [CloneDashboardComponent],
      providers: [{ provide: DashboardService, useValue: dashboardService }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CloneDashboardComponent);
    fixture.componentRef.setInput('appId', 1);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

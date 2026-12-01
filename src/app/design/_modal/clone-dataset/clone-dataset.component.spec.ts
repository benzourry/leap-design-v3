import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DatasetService } from '../../../service/dataset.service';
import { CloneDatasetComponent } from './clone-dataset.component';

describe('CloneDatasetComponent', () => {
  let component: CloneDatasetComponent;
  let fixture: ComponentFixture<CloneDatasetComponent>;

  beforeEach(async () => {
    const datasetService = jasmine.createSpyObj<DatasetService>('DatasetService', ['getDatasetList']);
    datasetService.getDatasetList.and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [CloneDatasetComponent],
      providers: [{ provide: DatasetService, useValue: datasetService }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CloneDatasetComponent);
    fixture.componentRef.setInput('appId', 1);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

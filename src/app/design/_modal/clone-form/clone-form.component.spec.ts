import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { FormService } from '../../../service/form.service';
import { CloneFormComponent } from './clone-form.component';

describe('CloneFormComponent', () => {
  let component: CloneFormComponent;
  let fixture: ComponentFixture<CloneFormComponent>;

  beforeEach(async () => {
    const formService = jasmine.createSpyObj<FormService>('FormService', ['getListBasic']);
    formService.getListBasic.and.returnValue(of({ content: [] }));
    await TestBed.configureTestingModule({
      imports: [CloneFormComponent],
      providers: [{ provide: FormService, useValue: formService }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CloneFormComponent);
    fixture.componentRef.setInput('appId', 1);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

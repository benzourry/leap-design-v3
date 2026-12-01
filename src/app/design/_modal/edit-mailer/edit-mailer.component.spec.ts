import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { SharedModule } from '../../../_shared/shared.module';
import { EditMailerComponent } from './edit-mailer.component';

describe('EditMailerComponent', () => {
  let component: EditMailerComponent;
  let fixture: ComponentFixture<EditMailerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditMailerComponent]
    })
    .compileComponents();
    
    new SharedModule(TestBed.inject(FaIconLibrary));
    fixture = TestBed.createComponent(EditMailerComponent);
    fixture.componentRef.setInput('formList', []);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

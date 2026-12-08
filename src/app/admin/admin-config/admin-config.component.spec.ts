import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faUser } from '@fortawesome/free-regular-svg-icons';
import {
  faArrowLeft, faCode, faCog, faDatabase, faExclamationTriangle, faLayerGroup,
  faPen, faPlus, faSliders, faTrash
} from '@fortawesome/free-solid-svg-icons';

import { AdminConfigComponent } from './admin-config.component';

describe('AdminConfigComponent', () => {
  let component: AdminConfigComponent;
  let fixture: ComponentFixture<AdminConfigComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminConfigComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(
      faArrowLeft, faCode, faCog, faDatabase, faExclamationTriangle, faLayerGroup,
      faPen, faPlus, faSliders, faTrash, faUser
    );

    fixture = TestBed.createComponent(AdminConfigComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

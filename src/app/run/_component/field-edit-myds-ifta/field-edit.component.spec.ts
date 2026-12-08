import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FieldEditComponent } from './field-edit.component';

describe('FieldEditComponent numeric range validation', () => {
  let fixture: ComponentFixture<FieldEditComponent>;
  let component: FieldEditComponent;

  const setNumberField = (v: any) => {
    fixture.componentRef.setInput('field', {
      id: 1, code: 'number', type: 'number', subType: 'input', label: 'number', v
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FieldEditComponent],
      providers: [provideHttpClient()]
    }).compileComponents();

    fixture = TestBed.createComponent(FieldEditComponent);
    component = fixture.componentInstance;
  });

  it('reports a max error when the value exceeds the configured maximum', async () => {
    setNumberField({ max: 2 });
    component.writeValue(8);
    await Promise.resolve();

    expect(component.getCustomValidationErrors()).toEqual({ max: { max: 2, actual: 8 } });
  });

  it('reports a min error when the value is below the configured minimum', async () => {
    setNumberField({ min: 5 });
    component.writeValue(1);
    await Promise.resolve();

    expect(component.getCustomValidationErrors()).toEqual({ min: { min: 5, actual: 1 } });
  });

  it('does not report range errors for values within the limits', async () => {
    setNumberField({ min: 1, max: 2 });
    component.writeValue(2);
    await Promise.resolve();

    expect(component.getCustomValidationErrors()).toBeNull();
  });
});

describe('FieldEditComponent date range validation', () => {
  let fixture: ComponentFixture<FieldEditComponent>;
  let component: FieldEditComponent;

  const day = (year: number, month: number, dayOfMonth: number, hour = 0) =>
    new Date(year, month - 1, dayOfMonth, hour).getTime();

  const setDateField = (v: any, subType = 'date') => {
    fixture.componentRef.setInput('field', {
      id: 2, code: 'date', type: 'date', subType, label: 'date', v
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FieldEditComponent],
      providers: [provideHttpClient()]
    }).compileComponents();

    fixture = TestBed.createComponent(FieldEditComponent);
    component = fixture.componentInstance;
  });

  it('reports a maxDate error when the value is after the configured maximum day', async () => {
    const maxDate = day(2024, 6, 15);
    setDateField({ maxDate });
    component.writeValue(day(2024, 6, 20));
    await Promise.resolve();

    const errors: any = component.getCustomValidationErrors();
    expect(errors?.maxDate?.maxDate).toBe(maxDate);
    expect(errors?.minDate).toBeUndefined();
  });

  it('reports a minDate error when the value is before the configured minimum day', async () => {
    const minDate = day(2024, 6, 15);
    setDateField({ minDate });
    component.writeValue(day(2024, 6, 1));
    await Promise.resolve();

    const errors: any = component.getCustomValidationErrors();
    expect(errors?.minDate?.minDate).toBe(minDate);
    expect(errors?.maxDate).toBeUndefined();
  });

  it('accepts a value on the boundary day regardless of the time of day', async () => {
    setDateField({ minDate: day(2024, 6, 15), maxDate: day(2024, 6, 15) });
    component.writeValue(day(2024, 6, 15, 23));
    await Promise.resolve();

    expect(component.getCustomValidationErrors()).toBeNull();
  });

  it('ignores date limits for time-only fields', async () => {
    setDateField({ minDate: day(2024, 6, 15) }, 'time');
    component.writeValue(day(1995, 1, 1, 9));
    await Promise.resolve();

    expect(component.getCustomValidationErrors()).toBeNull();
  });
});

describe('FieldEditComponent file size validation', () => {
  let fixture: ComponentFixture<FieldEditComponent>;
  let component: FieldEditComponent;

  const megabyte = (size: number, name: string) =>
    new File([new ArrayBuffer(Math.round(size * 1024 * 1024))], name, { type: 'application/pdf' });

  const selectFiles = (files: File[]) =>
    component.fileValueChanged({ target: { files } });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FieldEditComponent],
      providers: [provideHttpClient()]
    }).compileComponents();

    fixture = TestBed.createComponent(FieldEditComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('field', {
      id: 3, code: 'upload', type: 'file', subType: 'other', label: 'upload', v: { max: 1, required: true }
    });
  });

  it('reports a maxsize error for an oversized document and keeps the required error', () => {
    selectFiles([megabyte(2, 'big.pdf')]);

    const errors: any = component.getCustomValidationErrors();
    expect(errors?.maxsize?.max).toBe(1);
    expect(errors?.maxsize?.files).toContain('big.pdf');
    expect(errors?.required).toBe(true);
  });

  it('clears the maxsize error once a small enough document is selected', () => {
    selectFiles([megabyte(2, 'big.pdf')]);
    selectFiles([megabyte(0.5, 'small.pdf')]);

    expect(component.getCustomValidationErrors()?.maxsize).toBeUndefined();
  });
});

import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { ToastService } from '../../../_shared/service/toast-service';
import { UtilityService } from '../../../_shared/service/utility.service';
import { LambdaService } from '../../../service/lambda.service';
import { LambdaEditorComponent } from './lambda-editor.component';

interface LibraryResponse {
  id: number;
  lang: string;
  app: { id: number };
  data: { library: boolean; f: string; platformLibrary?: boolean };
}

describe('lambda library completion loading', () => {
  let lambdas: jasmine.SpyObj<LambdaService>;
  let toast: jasmine.SpyObj<ToastService>;
  let editor: LambdaEditorComponent;

  beforeEach(async () => {
    lambdas = jasmine.createSpyObj<LambdaService>('LambdaService', ['getLambda']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['show']);
    await TestBed.configureTestingModule({
      imports: [LambdaEditorComponent],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: LambdaService, useValue: lambdas },
        { provide: ToastService, useValue: toast },
        { provide: UtilityService, useValue: { testOnline$: () => of(true) } }
      ]
    }).compileComponents();
    editor = TestBed.createComponent(LambdaEditorComponent).componentInstance;
  });

  it('uses the saved library exports and cancels stale requests when bindings change', () => {
    const first = new Subject<LibraryResponse>();
    const second = new Subject<LibraryResponse>();
    lambdas.getLambda.and.callFake(id => id === 20 ? first : second);
    editor.lambda = { app: { id: 1 }, binds: [{ type: 'lambda', srcId: 20, params: 'lambda_2', name: 'Staff' }] };
    editor['loadLibraryCompletions']();

    first.next({ id: 20, lang: 'js', app: { id: 1 }, data: {
      library: true, f: "throw new Error('not executed'); exports.getStaffInfo = getStaffInfo;"
    } });
    expect(editor.libraryCompletions()).toEqual([{ variable: 'lambda_2', name: 'getStaffInfo', detail: 'Staff' }]);

    editor.lambda = { app: { id: 1 }, binds: [{ type: 'lambda', srcId: 30, name: 'Other' }] };
    editor['loadLibraryCompletions']();
    first.next({ id: 20, lang: 'js', app: { id: 1 }, data: { library: true, f: 'exports.stale = 1;' } });
    expect(editor.libraryCompletions()).toEqual([]);
    second.next({ id: 30, lang: 'js', app: { id: 1 }, data: { library: true, f: 'exports.value = 1;' } });
    expect(editor.libraryCompletions()).toEqual([{ variable: 'lambda_30', name: 'value', detail: 'Other' }]);
  });

  it('cancels the previous lambda request when selecting a different lambda', () => {
    const first = new Subject<LibraryResponse & { name: string; binds: [] }>();
    const second = new Subject<LibraryResponse & { name: string; binds: [] }>();
    lambdas.getLambda.and.callFake(id => id === 1 ? first : second);
    spyOn(editor, 'populateAutoComplete');
    spyOn(editor, 'moreAutocomplete');
    spyOn(editor.cdr, 'detectChanges');

    editor.loadLambda(1);
    editor.loadLambda(2);
    expect(first.observed).toBeFalse();
    first.next({ id: 1, name: 'Old', binds: [], lang: 'js', app: { id: 1 }, data: { library: false, f: '' } });
    expect(editor.lambda).toBeUndefined();
    second.next({ id: 2, name: 'New', binds: [], lang: 'js', app: { id: 1 }, data: { library: false, f: '' } });
    expect(editor.lambda.name).toBe('New');
  });

  it('reports failed or cross-app library loads without adding suggestions', () => {
    const request = new Subject<LibraryResponse>();
    lambdas.getLambda.and.returnValue(request);
    editor.lambda = { app: { id: 1 }, binds: [{ type: 'lambda', srcId: 20, name: 'Staff' }] };
    editor['loadLibraryCompletions']();
    request.next({ id: 20, lang: 'js', app: { id: 2 }, data: { library: true, f: 'exports.run = 1;' } });
    expect(editor.libraryCompletions()).toEqual([]);
    expect(toast.show).toHaveBeenCalledWith('Unable to load exports for library Staff', { classname: 'bg-danger text-light' });

    toast.show.calls.reset();
    request.error(new Error('network error'));
    expect(toast.show).toHaveBeenCalledWith('Unable to load exports for library Staff', { classname: 'bg-danger text-light' });
  });

  it('loads exports of a published library from another app', () => {
    const request = new Subject<LibraryResponse>();
    lambdas.getLambda.and.returnValue(request);
    editor.lambda = { app: { id: 1 }, binds: [{ type: 'lambda', srcId: 20, name: 'Shared' }] };
    editor['loadLibraryCompletions']();
    request.next({ id: 20, lang: 'js', app: { id: 2 }, data: {
      library: true, platformLibrary: true, f: 'exports.run = () => 1;'
    } });
    expect(editor.libraryCompletions()).toEqual([{ variable: 'lambda_20', name: 'run', detail: 'Shared' }]);
    expect(toast.show).not.toHaveBeenCalled();
  });
});

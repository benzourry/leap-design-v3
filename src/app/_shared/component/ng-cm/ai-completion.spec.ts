import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faAlignLeft, faCompress, faExpand, faSearch, faUndo } from '@fortawesome/free-solid-svg-icons';
import { faMinusSquare, faPlusSquare } from '@fortawesome/free-regular-svg-icons';
import { baseApi } from '../../constant.service';
import { completionStatus } from '@codemirror/autocomplete';
import { NgCmComponent } from './ng-cm.component';

describe('NgCmComponent AI completion', () => {
  let fixture: ComponentFixture<NgCmComponent>;
  let component: NgCmComponent;
  let http: HttpTestingController;

  const endpoint = `${baseApi}/assistant/complete`;
  const ghost = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.cm-ghost-text');

  function setup(inputs: Record<string, unknown> = {}) {
    fixture = TestBed.createComponent(NgCmComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    component = fixture.componentInstance;
    component.editor.dispatch({ changes: { from: 0, insert: 'const a = ' }, selection: { anchor: 10 } });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NgCmComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(
      faUndo, faSearch, faAlignLeft, faExpand, faCompress, faPlusSquare, faMinusSquare
    );
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the surrounding code and shows the answer as ghost text', () => {
    setup();

    component.requestAiCompletion();
    const request = http.expectOne(endpoint);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.prefix).toBe('const a = ');
    expect(request.request.body.lang).toBe('javascript');

    request.flush({ text: '1;' });

    expect(component.editor.state.doc.toString()).toBe('const a = ');
    expect(ghost()?.textContent).toBe('1;');
  });

  it('shows nothing when the assistant has no suggestion', () => {
    setup();

    component.requestAiCompletion();
    http.expectOne(endpoint).flush({ text: '' });

    expect(ghost()).toBeNull();
  });

  it('stays quiet and stops offering the feature when the backend has no assistant', () => {
    setup();

    component.requestAiCompletion();
    http.expectOne(endpoint).flush({ message: 'none' }, { status: 404, statusText: 'Not Found' });

    expect(ghost()).toBeNull();
    expect(component.aiAvailable()).toBeFalse();
  });

  it('sends nothing when the editor opts out', () => {
    setup({ aiComplete: false });

    component.requestAiCompletion();
    http.expectNone(endpoint);
    expect(ghost()).toBeNull();
  });

  it('closes the completion popup so Tab accepts the suggestion in the html editor', async () => {
    setup({ lang: 'html' });
    const view = component.editor;
    view.focus();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: '<di' },
      selection: { anchor: 3 },
      userEvent: 'input.type',
    });
    // The html completion source offers something for every word, which is why the popup is
    // open here in the first place.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(completionStatus(view.state)).toBe('active');

    component.requestAiCompletion();
    http.expectOne(endpoint).flush({ text: 'v>hello</div>' });

    expect(completionStatus(view.state)).not.toBe('active');
    expect(ghost()?.textContent).toBe('v>hello</div>');

    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true })
    );

    expect(view.state.doc.toString()).toBe('<div>hello</div>');
  });

  it('gives the focus back to the editor so Tab can accept the suggestion', () => {
    setup();
    const view = component.editor;
    (document.activeElement as HTMLElement | null)?.blur();

    component.requestAiCompletion();
    http.expectOne(endpoint).flush({ text: '1;' });

    expect(document.activeElement).toBe(view.contentDOM);
  });
});

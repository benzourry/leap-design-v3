import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot } from '@angular/router';
import { base, OAUTH } from '../constant.service';
import { btoaUTF } from '../utils';
import { CreatorGuardService } from './auth-creator-guard.service';
import { AuthenticationInterceptor } from './auth-interceptor.service';
import { UserService } from './user.service';

describe('UserService cookie sessions', () => {
  let httpTestingController: HttpTestingController;
  let originalUrl: string;

  beforeEach(() => {
    originalUrl = window.location.href;
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        UserService,
        provideRouter([]),
        provideHttpClient(withInterceptorsFromDi()),
        { provide: HTTP_INTERCEPTORS, useClass: AuthenticationInterceptor, multi: true },
        provideHttpClientTesting()
      ]
    });
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
    window.history.replaceState(null, '', originalUrl);
  });

  it('migrates a legacy stored credential into a cookie-backed session', () => {
    window.history.replaceState(null, '', `${window.location.pathname}#/run/42`);
    localStorage.setItem('debugAppId', '42');
    localStorage.setItem('debugEmail-42', 'preview@example.com');
    localStorage.setItem('auth', btoaUTF(JSON.stringify({ accessToken: 'legacy-token' }), null));
    const userService = TestBed.inject(UserService);
    const result: boolean[] = [];

    userService.restoreSession().subscribe(isLoggedIn => result.push(isLoggedIn));

    const request = httpTestingController.expectOne(`${base}/auth/session`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('X-Client-Context')).toBe('designer');
    expect(request.request.body).toEqual({ accessToken: 'legacy-token' });
    expect(request.request.headers.has('X-Impersonate-User')).toBeFalse();
    expect(localStorage.getItem('auth')).not.toBeNull();
    request.flush({ accessToken: 'legacy-token' });

    expect(result).toEqual([true]);
    expect(userService.getToken()).toBe('legacy-token');
    expect(localStorage.getItem('auth')).toBeNull();
  });

  it('restores a session from the HttpOnly cookie without local storage', () => {
    const userService = TestBed.inject(UserService);
    const result: boolean[] = [];

    userService.restoreSession().subscribe(isLoggedIn => result.push(isLoggedIn));

    const request = httpTestingController.expectOne(`${base}/auth/session`);
    expect(request.request.method).toBe('GET');
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get('X-Client-Context')).toBe('designer');
    request.flush({ accessToken: 'cookie-token' });

    expect(result).toEqual([true]);
    expect(userService.getToken()).toBe('cookie-token');
    expect(localStorage.getItem('auth')).toBeNull();
  });

  it('does not send the designer context to an unrelated origin', () => {
    TestBed.inject(HttpClient).get(`https://untrusted.example/?url=${base}`).subscribe();
    const request = httpTestingController.expectOne(`https://untrusted.example/?url=${base}`);
    expect(request.request.headers.has('X-Client-Context')).toBeFalse();
    expect(request.request.withCredentials).toBeFalse();
    request.flush({});
  });

  it('sends the active token on logout and retains the session if revocation fails', () => {
    const userService = TestBed.inject(UserService);
    userService.setAuth({ accessToken: 'creator-token' });
    spyOn(window, 'alert');
    spyOn(console, 'error');

    userService.logout();
    const request = httpTestingController.expectOne(`${base}/oauth2/logout`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer creator-token');
    expect(request.request.headers.get('X-Client-Context')).toBe('designer');
    request.flush(null, { status: 503, statusText: 'Unavailable' });
    expect(userService.getToken()).toBe('creator-token');
    expect(window.alert).toHaveBeenCalled();
  });

  it('does not retry logout on a 401 and clears the session after success', () => {
    const userService = TestBed.inject(UserService);
    userService.setAuth({ accessToken: 'creator-token' });
    spyOn(window, 'alert');
    spyOn(console, 'error');
    userService.logout();
    httpTestingController.expectOne(`${base}/oauth2/logout`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    httpTestingController.expectNone(`${base}/oauth2/logout`);
    expect(userService.getToken()).toBe('creator-token');
    userService.logout();
    httpTestingController.expectOne(`${base}/oauth2/logout`).flush(null);
    expect(userService.isLoggedIn()).toBeFalse();
  });

  it('restores the creator separately from the Run As user after a refresh', () => {
    window.history.replaceState(null, '', `${window.location.pathname}#/run/42`);
    localStorage.setItem('debugAppId', '42');
    localStorage.setItem('debugEmail-42', 'preview@example.com');
    const userService = TestBed.inject(UserService);
    const guard = TestBed.inject(CreatorGuardService);
    const activation = guard.canActivate(
      {} as ActivatedRouteSnapshot,
      { url: '/run/42' } as RouterStateSnapshot
    );
    expect(typeof activation).not.toBe('boolean');
    if (typeof activation === 'boolean') {
      fail('Expected asynchronous session restoration');
      return;
    }
    let activated = false;
    activation.subscribe(value => activated = value);

    const session = httpTestingController.expectOne(`${base}/auth/session`);
    expect(session.request.headers.has('X-Impersonate-User')).toBeFalse();
    expect(session.request.withCredentials).toBeTrue();
    expect(session.request.headers.get('X-Client-Context')).toBe('designer');
    session.flush({ accessToken: 'creator-token' });

    const creator = httpTestingController.expectOne(OAUTH.USER_URI);
    expect(creator.request.headers.get('Authorization')).toBe('Bearer creator-token');
    expect(creator.request.headers.has('X-Impersonate-User')).toBeFalse();
    expect(creator.request.headers.has('X-Impersonate-App')).toBeFalse();
    creator.flush({ email: 'creator@example.com' });
    expect(activated).toBeTrue();

    let previewEmail: string | undefined;
    userService.getUser().subscribe(user => previewEmail = user.email);
    const preview = httpTestingController.expectOne(`${OAUTH.USER_URI}?appId=42`);
    expect(preview.request.headers.get('X-Impersonate-User')).toBe('preview@example.com');
    expect(preview.request.headers.get('X-Impersonate-App')).toBe('42');
    preview.flush({ email: 'preview@example.com' });
    expect(previewEmail).toBe('preview@example.com');

    TestBed.inject(HttpClient).get(`${base}/api/example`).subscribe();
    const appRequest = httpTestingController.expectOne(`${base}/api/example`);
    expect(appRequest.request.headers.get('Authorization')).toBe('Bearer creator-token');
    expect(appRequest.request.headers.get('X-Client-Context')).toBe('designer');
    expect(appRequest.request.headers.get('X-Impersonate-User')).toBe('preview@example.com');
    expect(appRequest.request.headers.get('X-Impersonate-App')).toBe('42');
    appRequest.flush({});

    window.history.replaceState(null, '', `${window.location.pathname}#/design`);
    let actualEmail: string | undefined;
    userService.getCreator().subscribe(user => actualEmail = user.email);
    expect(actualEmail).toBe('creator@example.com');
    expect(userService.getActualUser().email).toBe('creator@example.com');
    expect(userService.getToken()).toBe('creator-token');
  });

  it('does not restart sign-in when the document was restored from history', () => {
    localStorage.setItem('server', 'google');
    const userService = TestBed.inject(UserService);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const navigation = spyOn(performance, 'getEntriesByType')
      .and.returnValue([{ type: 'back_forward' } as unknown as PerformanceNavigationTiming]);
    let resolved: any = 'not-resolved';

    userService.getCreator().subscribe(value => resolved = value);

    httpTestingController.expectOne(`${base}/auth/session`)
      .flush('unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(navigation).toHaveBeenCalledWith('navigation');
    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(resolved).toBeUndefined();
  });

  it('uses the signed-in principal without impersonation when no Run As identity is stored', () => {
    const userService = TestBed.inject(UserService);
    userService.setAuth({ accessToken: 'runtime-token' });
    let resolved: any;

    userService.getUser().subscribe(user => resolved = user);

    const creator = httpTestingController.expectOne(OAUTH.USER_URI);
    expect(creator.request.headers.has('X-Impersonate-User')).toBeFalse();
    expect(creator.request.headers.has('X-Impersonate-App')).toBeFalse();
    creator.flush({ email: 'enduser@example.com', once: null });

    expect(resolved.email).toBe('enduser@example.com');
    expect(localStorage.getItem('debugAppId')).toBeNull();
    expect(localStorage.getItem('debugEmail-0')).toBeNull();
  });

  it('persists the Run As email only when explicitly requested', () => {
    const userService = TestBed.inject(UserService);
    userService.setAuth({ accessToken: 'creator-token' });
    let impersonated: any;

    userService.getUserDebug('preview@example.com', 42).subscribe(user => impersonated = user);
    const readOnly = httpTestingController.expectOne(`${OAUTH.USER_URI}?appId=42`);
    expect(readOnly.request.headers.get('X-Impersonate-User')).toBe('preview@example.com');
    readOnly.flush({ email: 'preview@example.com' });

    expect(impersonated.email).toBe('preview@example.com');
    expect(localStorage.getItem('debugEmail-42')).toBeNull();
    expect(localStorage.getItem('debugAppId')).toBeNull();

    userService.getUserDebug('preview@example.com', 42, true).subscribe();
    httpTestingController.expectOne(`${OAUTH.USER_URI}?appId=42`).flush({ email: 'preview@example.com' });

    expect(localStorage.getItem('debugAppId')).toBe('42');
    expect(localStorage.getItem('debugEmail-42')).toBe('preview@example.com');
  });

  it('keeps the memoised principal in sync after the one-off acceptance', () => {
    const userService = TestBed.inject(UserService);
    userService.setCreator({ id: 7, email: 'creator@example.com', once: false });

    userService.syncCreator({ id: 7, email: 'creator@example.com', once: true });

    expect(userService.getActualUser().once).toBeTrue();
    expect(userService.getActualUser().email).toBe('creator@example.com');
  });

  it('does not overwrite the principal when a different account row changes', () => {
    const userService = TestBed.inject(UserService);
    userService.setCreator({ id: 7, email: 'creator@example.com', once: false });

    userService.syncCreator({ id: 99, email: 'preview@example.com', once: true });

    expect(userService.getActualUser().id).toBe(7);
    expect(userService.getActualUser().once).toBeFalse();
  });
});

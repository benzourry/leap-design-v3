import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, RouterStateSnapshot } from '@angular/router';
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
    request.flush({ accessToken: 'cookie-token' });

    expect(result).toEqual([true]);
    expect(userService.getToken()).toBe('cookie-token');
    expect(localStorage.getItem('auth')).toBeNull();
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
});

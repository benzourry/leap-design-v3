import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { OAUTH } from '../constant.service';
import { getQuery } from '../utils';
import { UserService } from './user.service';

@Injectable({
  providedIn: 'root'
})
export class CreatorGuardService {
  constructor(
    private userService: UserService,
    private router: Router
  ) { }

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | Observable<boolean> {
    // A failed sign-in redirects back with `error`; surface it even if an older session is still alive.
    if (getQuery('error') && !getQuery('apiKey') && !getQuery('accessToken') && !getQuery('token')) {
      return this.showSignInError(getQuery('error'));
    }

    if (this.userService.isLoggedIn()) {
      return true;
    }

    return this.userService.restoreSession().pipe(
      switchMap(isLoggedIn => {
        if (!isLoggedIn) {
          return this.handleCallback(state);
        }
        return this.userService.loadCreator().pipe(
          tap(() => {
            const redirect = localStorage.getItem('redirect');
            if (redirect) {
              localStorage.removeItem('redirect');
              this.router.navigateByUrl(redirect);
            }
          }),
          map(() => true)
        );
      })
    );
  }

  private handleCallback(state: RouterStateSnapshot): Observable<boolean> {
    const accessToken = getQuery('accessToken');
    const apiKey = getQuery('apiKey');
    const token = getQuery('token');
    const error = getQuery('error');
    const provider = getQuery('provider');
    const noframe = getQuery('noframe');
    if (accessToken || apiKey || token) {
      this.removeCredentialsFromUrl();
    }

    if (apiKey) {
      return this.userService.establishSession({ apiKey }).pipe(
        switchMap(() => this.userService.loadCreator()),
        tap(() => localStorage.setItem('noframe', noframe)),
        map(() => true),
        catchError(errorResponse => this.redirectToError(errorResponse))
      );
    }

    if (accessToken) {
      return this.userService.exchangeProviderToken(accessToken, provider ?? '').pipe(
        tap(response => {
          if (response.auth) {
            this.userService.setAuth(response.auth);
            this.userService.setCreator(response.user);
            localStorage.setItem('noframe', noframe);
          }
        }),
        map(response => {
          if (!response.auth) {
            throw new Error(response.error || 'Unable to complete sign-in');
          }
          return true;
        }),
        catchError(errorResponse => this.redirectToError(errorResponse))
      );
    }

    if (token) {
      return this.userService.establishSession({ accessToken: token }).pipe(
        switchMap(() => this.userService.loadCreator()),
        tap(() => {
          localStorage.setItem('noframe', noframe);
          const redirect = localStorage.getItem('redirect');
          this.router.navigateByUrl(redirect || OAUTH.FINAL_URI);
          localStorage.removeItem('redirect');
        }),
        map(() => true),
        catchError(errorResponse => this.redirectToError(errorResponse))
      );
    }

    if (error) {
      return this.showSignInError(error);
    }

    this.router.navigate(['/login'], { queryParams: { redirect: state.url } });
    return of(false);
  }

  private showSignInError(error: string): Observable<boolean> {
    const split = error.split('|');
    localStorage.setItem('error', split[0]);
    if (split.length > 1) {
      localStorage.setItem('nextUrl',
        `${OAUTH.AUTH_URI}/${split[1]}?appId=-1&client_context=designer&redirect_uri=${encodeURIComponent(OAUTH.CALLBACK)}`);
    }
    window.location.href = '/assets/error.html';
    return of(false);
  }

  private redirectToError(error: any): Observable<boolean> {
    const message = error?.error?.message || error?.message || 'Unable to complete sign-in';
    localStorage.setItem('error', message);
    window.location.href = '/assets/error.html';
    return of(false);
  }

  private removeCredentialsFromUrl() {
    const url = new URL(window.location.href);
    for (const key of ['accessToken', 'apiKey', 'token']) {
      url.searchParams.delete(key);
    }
    const hashQueryIndex = url.hash.indexOf('?');
    if (hashQueryIndex !== -1) {
      const hashPath = url.hash.slice(0, hashQueryIndex);
      const hashParams = new URLSearchParams(url.hash.slice(hashQueryIndex + 1));
      for (const key of ['accessToken', 'apiKey', 'token']) {
        hashParams.delete(key);
      }
      const remainingParams = hashParams.toString();
      url.hash = remainingParams ? `${hashPath}?${remainingParams}` : hashPath;
    }
    window.history.replaceState(null, '', url.toString());
  }
}

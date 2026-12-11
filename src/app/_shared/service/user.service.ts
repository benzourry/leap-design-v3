// Copyright (C) 2018 Razif Baital
// 
// This file is part of LEAP.
// 
// LEAP is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 2 of the License, or
// (at your option) any later version.
// 
// LEAP is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
// 
// You should have received a copy of the GNU General Public License
// along with LEAP.  If not, see <http://www.gnu.org/licenses/>.

import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { base, OAUTH } from '../constant.service';
import { catchError, finalize, first, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { atobUTF } from '../utils';
import { isHistoryRestore } from '../signin';
import { ToastService } from './toast-service';
// declare let OAUTH: any;
// import { NgxPermissionsService } from 'ngx-permissions';

export const SKIP_IMPERSONATION = new HttpContextToken<boolean>(() => false);

function creatorContext(): HttpContext {
  return new HttpContext().set(SKIP_IMPERSONATION, true);
}

@Injectable({
  providedIn: 'root'
})
export class UserService {

  user: Observable<any> = of(null);
  private auth: any = null;
  private creator: any = null;
  private legacyMigration: Observable<boolean> | null = null;
  private restoreRequest: Observable<boolean> | null = null;
  private signInStarted = false;

  base = base;

  constructor(private router: Router,
    private http: HttpClient,
    private toastService: ToastService) {
    const storedAuth = localStorage.getItem('auth');
    let legacyAuth: any = null;
    if (storedAuth) {
      try {
        legacyAuth = JSON.parse(atobUTF(storedAuth, null));
      } catch {
        try {
          legacyAuth = JSON.parse(storedAuth);
        } catch {
          console.warn('Discarding invalid saved authentication state');
        }
      }
    }

    localStorage.removeItem('creator');
    localStorage.removeItem('user');
    const previousDebugAppId = localStorage.getItem('debugAppId');
    const previousDebugEmail = localStorage.getItem('debugEmail');
    if (previousDebugAppId && previousDebugEmail) {
      localStorage.setItem(`debugEmail-${previousDebugAppId}`, previousDebugEmail);
    }
    localStorage.removeItem('debugEmail');
    // Older builds stored the signed-in user under app id 0, which put every
    // /run/ and /embed/ request into impersonation mode with an invalid app.
    localStorage.removeItem('debugEmail-0');
    if (localStorage.getItem('debugAppId') === '0') {
      localStorage.removeItem('debugAppId');
    }
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith('user-')) {
        localStorage.removeItem(key);
      }
    }

    if (legacyAuth?.accessToken || legacyAuth?.apiKey) {
      this.legacyMigration = this.http.post<any>(`${this.base}/auth/session`, legacyAuth, {
        withCredentials: true, context: creatorContext()
      })
        .pipe(
          tap(auth => {
            this.setAuth(auth);
            localStorage.removeItem('auth');
          }),
          map(() => true),
          catchError(error => {
            if (error.status === 401) {
              localStorage.removeItem('auth');
              return of(false);
            }
            return throwError(() => error);
          }),
          finalize(() => this.legacyMigration = null),
          shareReplay(1)
        );
    } else if (storedAuth) {
      localStorage.removeItem('auth');
    }
  }


  public isLoggedIn(): boolean {
    return !!this.auth;
  }

  login(cred: any) {
    return this.http.post<any>(`${this.base}/auth/login`, cred, { context: creatorContext() });
  }

  register(cred: any) {
    return this.http.post<any>(`${this.base}/auth/signup`, cred);
  }

  changePwd(cred: any) {
    return this.http.post<any>(`${this.base}/auth/changepwd`, cred);
  }

  resetPwd(email: string, appId: number) {
    return this.http.post<any>(`${this.base}/auth/resetpwd?email=${email}&appId=${appId}`, {});
  }

  setUser(user) {
    this.user = of(user);
  }

  setAuth(auth: any) {
    this.auth = auth;
  }

  setCreator(creator: any) {
    this.creator = creator;
    this.user = of(creator);
  }

  /**
   * Keeps the memoised principal in sync when the run copy of the same account changes
   * (e.g. the one-off acceptance), so a later getUser() cannot serve a stale value.
   */
  syncCreator(user: any) {
    if (!this.creator || !user || user.id == null) {
      return;
    }
    if (String(this.creator.id) !== String(user.id)) {
      return;
    }
    this.creator = { ...this.creator, ...user };
  }

  restoreSession(): Observable<boolean> {
    if (this.auth) {
      return of(true);
    }
    if (this.legacyMigration) {
      return this.legacyMigration.pipe(
        switchMap(migrated => migrated ? of(true) : this.restoreCookieSession())
      );
    }
    return this.restoreCookieSession();
  }

  private restoreCookieSession(): Observable<boolean> {
    if (this.auth) {
      return of(true);
    }
    if (!this.restoreRequest) {
      this.restoreRequest = this.http.get<any>(`${this.base}/auth/session`, {
        withCredentials: true, context: creatorContext()
      })
        .pipe(
          tap(auth => this.setAuth(auth)),
          map(() => true),
          catchError((error) => error.status === 401
            ? of(false)
            : throwError(() => error)),
          finalize(() => this.restoreRequest = null),
          shareReplay(1)
        );
    }
    return this.restoreRequest;
  }

  establishSession(credentials: { accessToken?: string; apiKey?: string }): Observable<any> {
    return this.http.post<any>(`${this.base}/auth/session`, credentials, {
      withCredentials: true, context: creatorContext()
    })
      .pipe(tap(auth => this.setAuth(auth)));
  }

  exchangeProviderToken(accessToken: string, provider: string): Observable<any> {
    return this.http.post<any>(OAUTH.TOKEN_GET, { accessToken, provider }, {
      withCredentials: true, context: creatorContext()
    });
  }

  loadCreator(appId?: number): Observable<any> {
    const url = appId == null ? OAUTH.USER_URI : `${OAUTH.USER_URI}?appId=${appId}`;
    return this.http.get<any>(url, { withCredentials: true, context: creatorContext() }).pipe(
      tap(creator => this.setCreator(creator))
    );
  }

  /** Fetches the creator profile using the cookie-backed session. */
  getCreator(): Observable<any> {
    if (this.creator) {
      return of(this.creator);
    }
    const server = localStorage.getItem('server');
    return this.restoreSession().pipe(
      switchMap((isLoggedIn) => {
        if (!isLoggedIn) {
          this.startSignIn(server);
          return of(undefined);
        }
        return this.loadCreator().pipe(first());
      }),
      tap({
        error: () => this.startSignIn(server)
      })
    );
  }

  /**
   * Restarts the provider flow at most once per page load, and never from a history
   * restore: the callback a Back/Forward entry points at already consumed its state, so
   * replaying it only produces `authorization_request_not_found`.
   */
  private startSignIn(server: string | null): void {
    if (this.signInStarted) {
      return;
    }
    if (server && !isHistoryRestore()) {
      this.signInStarted = true;
      window.location.href = `${OAUTH.AUTH_URI}/${server}?appId=-1&client_context=designer&redirect_uri=${encodeURIComponent(OAUTH.CALLBACK)}`;
      return;
    }
    if (server) {
      this.toastService.show('Your sign-in session expired. Please sign in again.', { classname: 'bg-warning text-dark' });
    }
    this.router.navigate(['/login']);
  }

  // getUserProd(): Observable<any> {
  //   const server = localStorage.getItem('server');
  //   const user = localStorage.getItem('user');
  //   // const userexp = localStorage.getItem('userexp');
    
  //   if (user) {
  //     const userStr = atobUTF(user,null);
  //     // const accessToken = this.getToken();
  //     this.user = of(JSON.parse(userStr));
  //     return this.user;
  //   } else {
  //     if (!localStorage.getItem('auth')) {
  //       this.router.navigate(['/login']); 
  //       //  maybe need to redirect directly so it login process directly 
  //       window.location.href = `${OAUTH.AUTH_URI}/${server}?redirect_uri=${OAUTH.CALLBACK}`;
  //       return of();
  //     } else {
  //       var keyType, keyValue;
  //       var auth = this.getAuth();
  //       if (auth.accessToken){
  //         keyType = "access_token";
  //         keyValue = auth.accessToken;
  //       }else{
  //         keyType = "api_key";
  //         keyValue = auth.apiKey;
  //       }
  //       return this.http.get<any>(`${OAUTH.USER_URI}?${keyType}=${keyValue}`).pipe(
  //         tap({
  //           next: (res) => {
  //             window.localStorage.setItem('user', btoaUTF(JSON.stringify(res),null));
  //             this.user = of(res);
  //             // window.localStorage.removeItem('userexp');
  //           },
  //           error: () => {
  //             window.location.href = `${OAUTH.AUTH_URI}/${server}?redirect_uri=${OAUTH.CALLBACK}`;
  //           }
  //         }),
  //         first()
  //       );
  //     }
  //   }
  // }

  /**
   * Ensure get fresh userinfo with user debug endpoint
   */
  getUser(): Observable<any> {
    const debugAppId = Number(localStorage.getItem('debugAppId') ?? 0);
    const debugEmail = debugAppId > 0 ? localStorage.getItem(`debugEmail-${debugAppId}`) : null;
    if (debugAppId > 0 && debugEmail) {
      return this.getUserDebug(debugEmail, debugAppId);
    }
    // No Run As identity stored: the signed-in principal is already the user for this app,
    // so impersonating would target the wrong record (or be rejected by the server).
    return this.getCreator().pipe(tap(creator => this.user = of(creator)));
  }

  // getUserDebug(email: string, appId: number): Observable<any> {
  //   let server = localStorage.getItem('server');

  //   if (!localStorage.getItem("auth")) {
  //     this.router.navigate(['/login']);
  //     return of();
  //   } else {
  //     var keyType, keyValue;
  //     var auth = this.getAuth();
  //     if (auth.accessToken){
  //       keyType = "access_token";
  //       keyValue = auth.accessToken;
  //     }else{
  //       keyType = "api_key";
  //       keyValue = auth.apiKey;
  //     }
  //     return this.http.get<any>(`${OAUTH.USER_URI_DEBUG}?email=${email}&appId=${appId}&${keyType}=${keyValue}`)
  //       .pipe(
  //         tap({
  //           next: (res) => {
  //             // 1. Extract and save the new simulated token
  //             if (res.accessToken) {
  //               const debugAuth = { accessToken: res.accessToken };
  //               window.localStorage.setItem("d_auth-" + appId, btoaUTF(JSON.stringify(debugAuth), null));
  //               delete res.accessToken; // Remove it from the user object
  //             }

  //             // 2. Proceed with standard debug user setup
  //             window.localStorage.setItem("debugAppId", String(appId));
  //             window.localStorage.setItem("user-" + appId, btoaUTF(JSON.stringify(res),null));
  //             this.user = of(res);
  //           }, error: () => {
  //             // Error handling
  //           }
  //         }), first()
  //       );
  //   }
  // }

  getUserDebug(email: string, appId: number, persistRunAs = false): Observable<any> {
    if (!this.getAuth()) {
      this.router.navigate(['/login']);
      return of();
    } else {
      
      if (persistRunAs) {
        // Keep impersonation context available while navigating into Run/Embed.
        window.localStorage.setItem("debugAppId", String(appId));
        window.localStorage.setItem(`debugEmail-${appId}`, email);
      }

      // 2. We must manually attach the impersonation headers for THIS specific request,
      // because the user hasn't been routed to /run/ yet, so the interceptor won't do it.
      const impersonationHeaders = {
        'X-Impersonate-User': email,
        'X-Impersonate-App': String(appId)
      };

      // 3. Notice we changed OAUTH.USER_URI_DEBUG back to the standard OAUTH.USER_URI (/user/me)
      return this.http.get<any>(`${OAUTH.USER_URI}?appId=${appId}`, {
        headers: impersonationHeaders,
        withCredentials: true
      })
        .pipe(
          tap({
            next: (res) => {
              this.user = of(res);
            }, error: () => {
              // Error handling
            }
          }), first()
        );
    }
  }

  getToken() {
    return this.getAuth()?.accessToken || null;
  }

  getAuth() {
    return this.auth;
  }

  getActualUser() {
    return this.creator;
  }

  public clearStorage(attr) {
    const attributes = attr.split(',').map(att => att.trim());
    attributes.forEach(att => {
      localStorage.removeItem(att);
    });
    if (attributes.includes('auth')) {
      this.auth = null;
    }
    if (attributes.includes('creator')) {
      this.creator = null;
    }
    if (attributes.includes('user')) {
      for (let index = localStorage.length - 1; index >= 0; index--) {
        const key = localStorage.key(index);
        if (key?.startsWith('user-')) {
          localStorage.removeItem(key);
        }
      }
    }
  }

  public logout() {
    this.http.post(`${base}/oauth2/logout`, {}, {
      withCredentials: true, context: creatorContext()
    }).subscribe({
      next: () => {
        this.clearStorage('auth,creator,user,d_user,server,pushDismissed');
        this.user = of(null);
        this.router.navigate(['/login']);
      },
      error: error => {
        console.error('Unable to revoke the authentication session', error);
        alert('Unable to sign out. Please check your connection and try again.');
      }
    });
  }
}

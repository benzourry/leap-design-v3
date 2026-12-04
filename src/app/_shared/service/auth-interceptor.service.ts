import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpErrorResponse } from "@angular/common/http";
import { Observable } from "rxjs";
import { tap } from "rxjs/operators";
import { Injectable } from "@angular/core";
import { SKIP_IMPERSONATION, UserService } from './user.service';
import { base } from "../constant.service";

@Injectable()
export class AuthenticationInterceptor implements HttpInterceptor {
  constructor(private userService: UserService) { }
  
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    
    const apiUrl = new URL(base, window.location.origin);
    const requestUrl = new URL(req.url, window.location.origin);
    const apiPath = apiUrl.pathname.replace(/\/$/, '');
    const isInternalApi = requestUrl.origin === apiUrl.origin
      && (requestUrl.pathname === apiPath || requestUrl.pathname.startsWith(`${apiPath}/`));
    
    if (isInternalApi) {
      const headersToSet: Record<string, string> = { 'X-Client-Context': 'designer' };
      const auth = this.userService.getAuth();
      const authHeader = auth?.accessToken
        ? `Bearer ${auth.accessToken}`
        : auth?.apiKey
          ? `ApiKey ${auth.apiKey}`
          : null;

      if (!req.headers.get("clear") && authHeader) {
        headersToSet.Authorization = authHeader;
      }

      const currentUrl = window.location.href;
      const isRunEnvironment = currentUrl.includes('/run/') || currentUrl.includes('/embed/');
      if (!req.headers.get("clear") && isRunEnvironment && !req.context.get(SKIP_IMPERSONATION)) {
        const debugAppId = localStorage.getItem("debugAppId");
        const debugEmail = debugAppId ? localStorage.getItem(`debugEmail-${debugAppId}`) : null;
        if (debugAppId && debugEmail) {
          headersToSet['X-Impersonate-User'] = debugEmail;
          headersToSet['X-Impersonate-App'] = debugAppId;
        }
      }

      req = req.clone({ withCredentials: true, setHeaders: headersToSet });
    }
    
    return next.handle(req).pipe(
      tap({
        next: (event: HttpEvent<any>) => {}, 
        error: (err: any) => {
          if (err instanceof HttpErrorResponse && err.status === 401 && isInternalApi) {
            const isSessionRequest = req.url.includes('/auth/session') || req.url.includes('/auth/login')
              || req.url.includes('/oauth2/logout');
            
            // Protect the creator: Only trigger global logout if we are NOT in the run environment
            const currentUrl = window.location.href;
            if (!isSessionRequest && this.userService.isLoggedIn()
              && !(currentUrl.includes('/run/') || currentUrl.includes('/embed/'))) {
              this.userService.logout();
            } else if (!isSessionRequest && this.userService.isLoggedIn()) {
              console.warn("Debug session expired or unauthorized. Please restart 'Run As'.");
            }

          }
        }
      }));
  }
}
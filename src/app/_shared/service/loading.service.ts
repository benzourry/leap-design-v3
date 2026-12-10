import { Injectable, signal } from "@angular/core";
import { HttpContextToken } from "@angular/common/http";

/**
 * Set on requests that should not raise the global loading overlay, e.g. inline code
 * completion, where a full-screen spinner would interrupt typing.
 */
export const SKIP_LOADING = new HttpContextToken<boolean>(() => false);

// import { BehaviorSubject } from "rxjs";

@Injectable({
    providedIn: 'root'
  })
export class LoadingService {
  // private isLoading$$ = new BehaviorSubject<boolean>(false);
  // isLoading$ = this.isLoading$$.asObservable();
  isLoadingSignal = signal<boolean>(false);
  
  setLoading(isLoading: boolean) {
    // this.isLoading$$.next(isLoading);
    this.isLoadingSignal.set(isLoading);
  }
}
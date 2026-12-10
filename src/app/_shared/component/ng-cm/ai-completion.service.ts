import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { ASSISTANT_API } from '../../../design/editor/assistant/assistant-api.contract';
import { SKIP_LOADING } from '../../service/loading.service';

export interface AiCompletionRequest {
  /** Code before the caret, already clamped by the caller. */
  prefix: string;
  /** Code after the caret, already clamped by the caller. */
  suffix: string;
  /** One of javascript, lambda, html, json. */
  lang: string;
}

/**
 * Asks the creator's configured assistant for one inline suggestion.
 *
 * The provider key never reaches the browser, so this always goes through the LEAP backend,
 * which resolves the creator's assistant profile server side.
 */
@Injectable({ providedIn: 'root' })
export class AiCompletionService {
  private http = inject(HttpClient);

  /** Cleared once the backend says there is no assistant (or no permission) for this user. */
  readonly available = signal(true);

  complete(request: AiCompletionRequest): Observable<string | null> {
    return this.http
      .post<{ text?: string }>(ASSISTANT_API.complete(), request, {
        // A full-screen loading overlay would break the typing flow.
        context: new HttpContext().set(SKIP_LOADING, true),
      })
      .pipe(
        map((res) => res?.text ?? ''),
        catchError((err: unknown) => {
          if (isPermanent(err)) this.available.set(false);
          // Completion is a convenience: a failure just means "no suggestion".
          return of(null);
        })
      );
  }
}

/** 403/404/503 mean this deployment or user has no usable assistant; retrying will not help. */
function isPermanent(err: unknown): boolean {
  return err instanceof HttpErrorResponse && [403, 404, 503].includes(err.status);
}

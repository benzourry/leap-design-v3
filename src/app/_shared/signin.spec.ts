import { consumeSignInError, isHistoryRestore, signInErrorMessage } from './signin';

describe('sign-in error handling', () => {
  let originalUrl: string;

  beforeEach(() => {
    originalUrl = window.location.href;
  });

  afterEach(() => {
    window.history.replaceState(null, '', originalUrl);
  });

  it('explains an expired authorization request and keeps other codes visible', () => {
    expect(signInErrorMessage('authorization_request_not_found'))
      .toBe('Your sign-in session expired. Please sign in again.');
    expect(signInErrorMessage('access_denied')).toBe('Sign-in was cancelled.');
    expect(signInErrorMessage('invalid_client')).toContain('invalid_client');
  });

  it('reads the callback error once and removes it without losing the hash route', () => {
    window.history.replaceState(null, '', '/?error=authorization_request_not_found#/run/42');

    expect(consumeSignInError()).toBe('authorization_request_not_found');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#/run/42');
    expect(consumeSignInError()).toBeNull();
  });

  it('ignores URLs without a callback error', () => {
    window.history.replaceState(null, '', '/#/design');

    expect(consumeSignInError()).toBeNull();
    expect(window.location.hash).toBe('#/design');
  });

  it('detects documents restored from the browser history', () => {
    const entries = spyOn(performance, 'getEntriesByType');

    entries.and.returnValue([{ type: 'back_forward' } as unknown as PerformanceNavigationTiming]);
    expect(isHistoryRestore()).toBeTrue();

    entries.and.returnValue([{ type: 'navigate' } as unknown as PerformanceNavigationTiming]);
    expect(isHistoryRestore()).toBeFalse();
  });
});

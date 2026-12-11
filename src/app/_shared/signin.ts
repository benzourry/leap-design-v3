import type { IconProp } from '@fortawesome/fontawesome-svg-core';

export interface SigninProvider {
  /** Registration ID stored in `app.enabledSignin`. */
  key: string;
  name: string;
  icon: IconProp;
  /** Legacy `app.use*` boolean properties replaced by `enabledSignin`. */
  legacyFlags?: string[];
  /** Only offered when the deployment enables the provider in OAUTH.SIGNIN_OPT. */
  restricted?: boolean;
}

/**
 * Built-in sign-in providers available to an app. Keys match the server
 * registration IDs used by `enabledSignin` (see OAUTH.SIGNIN_OPT).
 */
export const SIGNIN_PROVIDERS: readonly SigninProvider[] = [
  { key: 'sarawakid', name: 'SarawakID', icon: ['far', 'circle-user'], legacyFlags: ['useSarawakid'], restricted: true },
  { key: 'ssone', name: 'ssOne', icon: ['fas', 'university'], legacyFlags: ['useSsone'], restricted: true },
  { key: 'icatsid', name: 'i-CATS Identity', icon: ['fas', 'university'], legacyFlags: ['useIcatsid'], restricted: true },
  { key: 'unimasid', name: 'UNIMAS ID', icon: ['fas', 'university'], legacyFlags: ['useUnimasid'], restricted: true },
  { key: 'unimas', name: 'UNIMAS (legacy)', icon: ['fas', 'university'], legacyFlags: ['useUnimas'], restricted: true },
  { key: 'google', name: 'Google Account', icon: ['fab', 'google'], legacyFlags: ['useGoogle'] },
  { key: 'azuread', name: 'Microsoft Account', icon: ['fab', 'microsoft'], legacyFlags: ['useAzuread'] },
  { key: 'facebook', name: 'Facebook Account', icon: ['fab', 'facebook-f'], legacyFlags: ['useFacebook'] },
  { key: 'twitter', name: 'Twitter Account', icon: ['fab', 'twitter'], legacyFlags: ['useTwitter'] },
  { key: 'github', name: 'GitHub Account', icon: ['fab', 'github'], legacyFlags: ['useGithub'] },
  { key: 'linkedin', name: 'LinkedIn Account', icon: ['fab', 'linkedin'], legacyFlags: ['useLinkedin'] },
  { key: 'local', name: 'Use Email (Signup)', icon: ['far', 'envelope'], legacyFlags: ['useEmail', 'useLocal'] },
];

/**
 * Label shown on the sign-in button: the per-app override stored in
 * `app.x.signinLbl`, falling back to the provider's default name.
 */
export function signinLabel(app: any, key: string, fallback: string): string {
  const label = app?.x?.signinLbl?.[key];
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed || fallback;
}

/** Stores a per-app label override. A blank or unchanged label resets to the default. */
export function setSigninLabel(app: any, key: string, label: string, fallback: string): void {
  if (!app) return;
  const labels = { ...(app.x?.signinLbl || {}) };
  const trimmed = (label ?? '').trim();
  if (trimmed && trimmed !== fallback) labels[key] = trimmed;
  else delete labels[key];

  app.x = app.x || {};
  if (Object.keys(labels).length) app.x.signinLbl = labels;
  else delete app.x.signinLbl;
}

export function parseSigninIcon(icon?: string): IconProp {
  if (!icon) return ['fas', 'id-card'];
  const [prefix, name] = icon.split(':');
  return (name ? [prefix, name] : ['fas', icon]) as IconProp;
}

/**
 * Folds legacy `use*` flags into `app.enabledSignin`, preserving the existing
 * order and removing the legacy properties so the app is stored in one place.
 */
export function normalizeSigninProviders(app: any): string[] {
  if (!app) return [];

  const enabled: string[] = [];
  const add = (key: unknown) => {
    if (typeof key === 'string' && key && !enabled.includes(key)) enabled.push(key);
  };

  if (Array.isArray(app.enabledSignin)) app.enabledSignin.forEach(add);
  for (const provider of SIGNIN_PROVIDERS) {
    if (provider.legacyFlags?.some(flag => app[flag])) add(provider.key);
  }
  for (const provider of SIGNIN_PROVIDERS) {
    for (const flag of provider.legacyFlags ?? []) delete app[flag];
  }

  // Labels of providers that are no longer enabled would otherwise resurface later.
  const labels = app.x?.signinLbl;
  if (labels && typeof labels === 'object') {
    for (const key of Object.keys(labels)) {
      if (!enabled.includes(key)) delete labels[key];
    }
    if (!Object.keys(labels).length) delete app.x.signinLbl;
  }

  app.enabledSignin = enabled;
  return enabled;
}

/** Normalizes the sign-in list and drops one registration ID from it. */
export function removeSigninProvider(app: any, key: string): any {
  app.enabledSignin = normalizeSigninProviders(app).filter(provider => provider !== key);
  return app;
}

/** Checks the streamlined list, falling back to legacy flags for older payloads. */
export function hasSigninProvider(app: any, key: string): boolean {
  if (!app) return false;
  if (Array.isArray(app.enabledSignin) && app.enabledSignin.includes(key)) return true;
  const legacyFlags = SIGNIN_PROVIDERS.find(provider => provider.key === key)?.legacyFlags;
  return legacyFlags?.some(flag => !!app[flag]) ?? false;
}

/** User-facing text for the `error` code appended to a failed OAuth2 callback. */
export function signInErrorMessage(error: string): string {
  switch (error) {
    case 'access_denied':
      return 'Sign-in was cancelled.';
    case 'authorization_request_not_found':
    case 'invalid_state':
    case 'state_mismatch':
      return 'Your sign-in session expired. Please sign in again.';
    case 'temporarily_unavailable':
      return 'The sign-in service is temporarily unavailable. Please try again.';
    default:
      return `Sign-in failed (${error}). Please try again.`;
  }
}

/**
 * Reads the `error` code a failed OAuth2 callback appends before the hash, which the
 * hash-based router cannot see, and drops it so a reload does not report it again.
 */
export function consumeSignInError(): string | null {
  const url = new URL(window.location.href);
  const error = url.searchParams.get('error');
  if (!error) return null;
  url.searchParams.delete('error');
  window.history.replaceState(window.history.state, '', url.toString());
  return error;
}

/**
 * True when this document was restored from the browser history (Back/Forward). Such a
 * document points at a callback whose authorization request is already consumed, so
 * restarting the provider flow from it only produces `authorization_request_not_found`.
 */
export function isHistoryRestore(): boolean {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return navigation?.type === 'back_forward';
}

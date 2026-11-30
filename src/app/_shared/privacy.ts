import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

export interface PrivacyPurpose {
  id: string;
  en: string;
  ms: string;
}

export interface PrivacyNoticeVersion {
  version: string;
  noticeEn: string;
  noticeMs: string;
  contact: string;
  purposes: PrivacyPurpose[];
}

export interface PrivacySettings {
  enabled: boolean;
  gdprGuidance: boolean;
  contact: string;
  noticeEn: string;
  noticeMs: string;
  inventory: string;
  retention: string;
  formIds: number[];
  purposes: PrivacyPurpose[];
  version: string;
  history: PrivacyNoticeVersion[];
}

export interface PrivacyConsent {
  version: string;
  language: 'en' | 'ms';
  choices: Record<string, boolean>;
}

export function newPrivacyId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function newPrivacySettings(): PrivacySettings {
  return {
    enabled: false,
    gdprGuidance: false,
    contact: '',
    noticeEn: '',
    noticeMs: '',
    inventory: '',
    retention: '',
    formIds: [],
    purposes: [],
    version: '',
    history: []
  };
}

export function privacyForForm(privacy: PrivacySettings | undefined, formId: number): PrivacySettings | null {
  return privacy?.enabled && Array.isArray(privacy.formIds) && privacy.formIds.includes(formId)
    ? privacy
    : null;
}

export function consentForNewEntry(
  privacy: PrivacySettings | null,
  entryId: number | undefined,
  language: 'en' | 'ms',
  choices: Record<string, boolean>
): PrivacyConsent | null {
  if (entryId || !privacy?.purposes?.length) return null;
  return {
    version: privacy.version,
    language,
    choices: Object.fromEntries(privacy.purposes.map(purpose => [purpose.id, choices[purpose.id] === true]))
  };
}

export function saveWithPrivacy<T extends { data?: { $privacyConsent?: { version?: string } } }>(
  consent: PrivacyConsent | null,
  capabilities: () => Observable<{ consentVersion: number }>,
  save: () => Observable<T>
): Observable<T> {
  const ready = consent
    ? capabilities().pipe(
        catchError(error => throwError(() => new Error('Unable to verify backend privacy support. Check the deployment and retry.', { cause: error }))),
        switchMap(result => result.consentVersion === 1
          ? of(true)
          : throwError(() => new Error('Backend privacy support is incompatible. Update LEAP-IO before saving.')))
      )
    : of(true);
  return ready.pipe(
    switchMap(() => save()),
    map(entry => {
      if (consent && entry?.data?.$privacyConsent?.version !== consent.version) {
        throw new Error('The entry was saved but the consent record was not returned. Contact the app owner before retrying.');
      }
      return entry;
    })
  );
}


import { firstValueFrom, of, throwError } from 'rxjs';
import { consentForNewEntry, newPrivacySettings, privacyForForm, saveWithPrivacy } from './privacy';

describe('privacyForForm', () => {
  it('does not enable notices for existing apps or unselected forms', () => {
    const settings = newPrivacySettings();
    settings.formIds = [12];
    expect(privacyForForm(undefined, 12)).toBeNull();
    expect(privacyForForm(settings, 12)).toBeNull();
    settings.enabled = true;
    expect(privacyForForm(settings, 13)).toBeNull();
    expect(privacyForForm(settings, 12)).toBe(settings);
  });

  describe('saveWithPrivacy', () => {
    const consent = { version: 'v1', language: 'en' as const, choices: { events: true } };

    it('does not perform a capability check for existing apps', async () => {
      const capabilities = jasmine.createSpy().and.returnValue(of({ consentVersion: 1 }));
      const save = jasmine.createSpy().and.returnValue(of({ data: {} }));
      await firstValueFrom(saveWithPrivacy(null, capabilities, save));
      expect(capabilities).not.toHaveBeenCalled();
      expect(save).toHaveBeenCalled();
    });

    it('does not save when consent support cannot be verified', async () => {
      const save = jasmine.createSpy().and.returnValue(of({ data: {} }));
      await expectAsync(firstValueFrom(saveWithPrivacy(consent, () => throwError(() => new Error('offline')), save))).toBeRejected();
      expect(save).not.toHaveBeenCalled();
    });

    it('requires the saved entry to contain the expected consent version', async () => {
      const capabilities = () => of({ consentVersion: 1 });
      await expectAsync(firstValueFrom(saveWithPrivacy(consent, capabilities, () => of({ data: {} })))).toBeRejected();
      const entry = { data: { $privacyConsent: { version: 'v1' } } };
      expect(await firstValueFrom(saveWithPrivacy(consent, capabilities, () => of(entry)))).toEqual(entry);
    });
  });

  describe('consentForNewEntry', () => {
    it('records each explicit choice for a new form entry and leaves edits unchanged', () => {
      const settings = newPrivacySettings();
      settings.version = 'v1';
      settings.purposes = [
        { id: 'events', en: 'Events', ms: 'Acara' },
        { id: 'news', en: 'News', ms: 'Berita' }
      ];
      expect(consentForNewEntry(settings, undefined, 'ms', { events: true })).toEqual({
        version: 'v1', language: 'ms', choices: { events: true, news: false }
      });
      expect(consentForNewEntry(settings, 42, 'en', { events: true })).toBeNull();
      expect(consentForNewEntry(null, undefined, 'en', {})).toBeNull();
    });
  });
});

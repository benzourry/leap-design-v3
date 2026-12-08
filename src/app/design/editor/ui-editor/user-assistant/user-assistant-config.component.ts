import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faAngleDown, faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { Observable, forkJoin, of, switchMap } from 'rxjs';
import { baseApi } from '../../../../_shared/constant.service';
import { ToastService } from '../../../../_shared/service/toast-service';
import { AssistantPromptEntityOption, AssistantPromptEntityType } from '../../assistant/assistant.types';
import { AssistantContextService } from '../../assistant/assistant-context.service';

interface CapabilityDefinition {
  key: string;
  group: string;
  label: string;
  kind?: string;
  resourceTypes?: string[];
  requires?: string[];
}

interface UserAssistantSettings {
  enabled: boolean;
  name: string;
  greeting: string;
  instructions: string;
  apiBaseUrl: string;
  model: string;
  capabilities: Record<string, boolean>;
  resources: Record<string, number[]>;
  profileFields?: string[];
}

interface SettingsResponse {
  settings: UserAssistantSettings | null;
  apiKeyConfigured: boolean;
}

interface CapabilityGroup {
  label: string;
  options: { key: string; label: string }[];
}

const RESOURCE_LABELS: Record<string, string> = {
  form: 'Forms', dataset: 'Datasets', dashboard: 'Dashboards',
  screen: 'Custom screens', lookup: 'Lookups', start: 'Start page',
};
const ENTITY_RESOURCE_TYPES = new Set<string>(['form', 'dataset', 'dashboard', 'screen', 'lookup']);
const DEFAULT_PROFILE_FIELDS = ['name', 'email'];

function capabilityFlags(definitions: CapabilityDefinition[]): Record<string, boolean> {
  return Object.fromEntries(definitions.map(definition => [definition.key, false]));
}

function emptyResources(types: string[]): Record<string, number[]> {
  return Object.fromEntries(types.map(type => [type, []]));
}

@Component({
  selector: 'app-user-assistant-config',
  imports: [ReactiveFormsModule, FaIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-assistant-config.component.html',
  styleUrl: './user-assistant-config.component.scss'
})
export class UserAssistantConfigComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly context = inject(AssistantContextService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly providers = [
    { name: 'OpenAI', url: 'https://api.openai.com/v1' },
    { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
    { name: 'Requesty', url: 'https://router.requesty.ai/v1' },
    { name: 'DeepSeek', url: 'https://api.deepseek.com/v1' },
    { name: 'Groq', url: 'https://api.groq.com/openai/v1' },
    { name: 'Together AI', url: 'https://api.together.xyz/v1' },
    { name: 'Mistral', url: 'https://api.mistral.ai/v1' },
    { name: 'Google Gemini (OpenAI-compatible)', url: 'https://generativelanguage.googleapis.com/v1beta/openai/' },
  ];
  readonly capabilityDefinitions = signal<CapabilityDefinition[]>([]);
  readonly capabilityGroups = computed<CapabilityGroup[]>(() => {
    const groups: CapabilityGroup[] = [];
    for (const definition of this.capabilityDefinitions()) {
      let group = groups.find(entry => entry.label === definition.group);
      if (!group) {
        group = { label: definition.group, options: [] };
        groups.push(group);
      }
      group.options.push({ key: definition.key, label: definition.label });
    }
    return groups;
  });
  readonly capabilityOptions = computed(() => this.capabilityGroups().flatMap(group => group.options));
  readonly resourceTypes = computed(() => {
    const types: string[] = [];
    for (const definition of this.capabilityDefinitions()) {
      for (const type of definition.resourceTypes ?? []) {
        if (!types.includes(type)) types.push(type);
      }
    }
    if (!types.includes('start')) types.push('start');
    return types.map(key => ({ key, label: RESOURCE_LABELS[key] ?? key }));
  });
  readonly form = this.fb.group({
    enabled: false,
    name: ['Assistant', [Validators.required, Validators.maxLength(100)]],
    greeting: ['', Validators.maxLength(2000)],
    instructions: ['', Validators.maxLength(10000)],
    apiBaseUrl: '',
    model: '',
    apiKey: '',
    profileFields: DEFAULT_PROFILE_FIELDS.join(', '),
  });
  readonly capabilities = signal<Record<string, boolean>>({});
  readonly selectedResources = signal<Record<string, number[]>>({});
  readonly resources = signal<Record<string, { id: number; label: string }[]>>({});
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly saving = signal(false);
  readonly modelsLoading = signal(false);
  readonly apiKeyConfigured = signal(false);
  readonly models = signal<string[]>([]);
  readonly error = signal('');
  readonly provider = signal('');
  readonly aboutOpen = signal(false);
  readonly aboutIcon = faInfoCircle;
  readonly chevronIcon = faAngleDown;
  private appId = 0;

  constructor() {
    const appRoute = this.route.pathFromRoot.find(route => route.snapshot.paramMap.has('appId'));
    if (!appRoute) {
      this.error.set('App ID is missing.');
      this.loading.set(false);
      return;
    }
    appRoute.paramMap.pipe(
      switchMap(params => {
        this.appId = Number(params.get('appId'));
        this.loading.set(true);
        this.loaded.set(false);
        this.error.set('');
        this.form.reset();
        this.capabilityDefinitions.set([]);
        this.capabilities.set({});
        this.selectedResources.set({});
        this.provider.set('');
        this.models.set([]);
        this.modelsLoading.set(false);
        this.saving.set(false);
        return forkJoin({
          config: this.http.get<SettingsResponse>(this.url()),
          catalog: this.http.get<CapabilityDefinition[]>(`${this.url()}/catalog`),
        }).pipe(
          switchMap(({ config, catalog }) => {
            this.capabilityDefinitions.set(catalog);
            const requests: Record<string, Observable<AssistantPromptEntityOption[]>> = {};
            for (const { key } of this.resourceTypes()) {
              requests[key] = ENTITY_RESOURCE_TYPES.has(key)
                ? this.context.listPromptEntityOptions(this.appId, key as AssistantPromptEntityType)
                : of(key === 'start' ? [{ id: this.appId, label: 'Start tiles' }] : []);
            }
            return forkJoin({ config: of(config), resources: forkJoin(requests) });
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: result => {
        const { config, resources } = result;
        this.resources.set(resources);
        this.apiKeyConfigured.set(config.apiKeyConfigured);
        const saved = config.settings;
        const savedCapabilities = saved?.capabilities ?? {};
        this.capabilities.set(Object.fromEntries(
          this.capabilityDefinitions().map(definition => [definition.key, savedCapabilities[definition.key] === true])
        ));
        this.selectedResources.set(Object.fromEntries(
          this.resourceTypes().map(({ key }) => [key, saved?.resources?.[key] ?? []])
        ));
        if (saved) {
          const savedProvider = this.findProvider(saved.apiBaseUrl);
          const apiBaseUrl = savedProvider?.url ?? saved.apiBaseUrl;
          this.form.patchValue({ ...saved, apiBaseUrl, apiKey: '',
            profileFields: (saved.profileFields ?? DEFAULT_PROFILE_FIELDS).join(', ') });
          this.provider.set(savedProvider?.url ?? 'custom');
        }
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: error => {
        this.error.set(this.errorMessage(error, 'Assistant settings or resources could not be loaded.'));
        this.loading.set(false);
      }
    });
  }

  toggleAbout(): void {
    this.aboutOpen.update(open => !open);
  }

  setProvider(event: Event): void {
    const provider = (event.target as HTMLSelectElement).value;
    this.provider.set(provider);
    this.form.controls.apiBaseUrl.setValue(provider === 'custom' ? '' : provider);
    this.models.set([]);
  }

  setCapability(key: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.capabilities.update(current => ({ ...current, [key]: checked }));
  }

  setAllCapabilities(checked: boolean): void {
    this.capabilities.update(current =>
      Object.fromEntries(
        Object.keys(current).map(key => [key, checked])
      )
    );
  }

  setResource(type: string, id: number, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.selectedResources.update(current => ({
      ...current,
      [type]: checked ? [...(current[type] ?? []), id] : (current[type] ?? []).filter(value => value !== id),
    }));
  }

  setAllResources(checked: boolean): void {
    this.selectedResources.update(current =>
      Object.fromEntries(
        Object.entries(current).map(([type, selected]) => [
          type,
          checked
            ? (this.resources()[type] ?? []).map(resource => resource.id)
            : [],
        ])
      )
    );
  }

  private findProvider(apiBaseUrl: string): { name: string; url: string } | undefined {
    const normalizedUrl = this.normalizeProviderUrl(apiBaseUrl);
    return this.providers.find(provider =>
      this.normalizeProviderUrl(provider.url) === normalizedUrl
    );
  }

  private normalizeProviderUrl(url: string): string {
    return url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  }

  loadModels(): void {
    const appId = this.appId;
    const { apiBaseUrl, apiKey } = this.form.getRawValue();
    this.modelsLoading.set(true);
    this.error.set('');
    this.http.post<string[]>(`${this.url()}/models`, { apiBaseUrl, apiKey })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: models => {
          if (appId !== this.appId) return;
          this.models.set(models);
          this.modelsLoading.set(false);
        },
        error: error => {
          if (appId !== this.appId) return;
          this.error.set(this.errorMessage(error, 'Models could not be loaded.'));
          this.modelsLoading.set(false);
        }
      });
  }

  save(): void {
    const appId = this.appId;
    this.form.markAllAsTouched();
    const { apiKey, profileFields, ...settings } = this.form.getRawValue();
    if (this.form.invalid || (settings.enabled && (!settings.apiBaseUrl.trim() || !settings.model.trim()))) {
      this.error.set('Enter a name, provider URL and model before enabling the assistant.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.http.put<SettingsResponse>(this.url(), {
      settings: { ...settings, profileFields: [...new Set(profileFields.split(/[\n,]+/).map(field => field.trim()).filter(Boolean))],
        capabilities: this.capabilities(), resources: this.selectedResources() },
      apiKey,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (appId !== this.appId) return;
        this.apiKeyConfigured.set(response.apiKeyConfigured);
        this.form.controls.apiKey.setValue('');
        this.form.controls.profileFields
          .setValue((response.settings?.profileFields ?? DEFAULT_PROFILE_FIELDS).join(', '));
        this.toastService.show('Assistant settings saved.', { classname: 'bg-success text-light' });
        this.saving.set(false);
      },
      error: error => {
        if (appId !== this.appId) return;
        this.error.set(this.errorMessage(error, 'Assistant settings could not be saved.'));
        this.toastService.show('Assistant settings could not be saved.', { classname: 'bg-danger text-light' });
        this.saving.set(false);
      }
    });
  }

  private url(): string { return `${baseApi}/app/${this.appId}/user-assistant`; }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (typeof error.error === 'string' && error.error.trim()) return error.error;
      if (typeof error.error?.message === 'string') return error.error.message;
    }
    return fallback;
  }
}

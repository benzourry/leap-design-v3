import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faAngleDown, faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { forkJoin, of, switchMap } from 'rxjs';
import { baseApi } from '../../../../_shared/constant.service';
import { ToastService } from '../../../../_shared/service/toast-service';
import { AssistantContextService } from '../../assistant/assistant-context.service';

type ResourceType = 'form' | 'dataset' | 'dashboard' | 'screen' | 'lookup' | 'start';
type Capability = 'formFill' | 'formSave' | 'formSubmit' | 'formSummarize' | 'datasetList'
  | 'datasetAdd' | 'datasetImport' | 'datasetEdit' | 'datasetRemove' | 'dashboardSummarize' | 'screenRead'
  | 'lookupSave' | 'lookupImport'
  | 'lookupEdit' | 'lookupRemove' | 'resourceSearch' | 'resourceNavigate' | 'workflowSuggest' | 'startRead';

interface UserAssistantSettings {
  enabled: boolean;
  name: string;
  greeting: string;
  instructions: string;
  apiBaseUrl: string;
  model: string;
  capabilities: Record<Capability, boolean>;
  resources: Record<ResourceType, number[]>;
  profileFields?: string[];
}

interface SettingsResponse {
  settings: UserAssistantSettings | null;
  apiKeyConfigured: boolean;
}

interface CapabilityGroup {
  label: string;
  options: { key: Capability; label: string }[];
}

function emptyCapabilities(): Record<Capability, boolean> {
  return {
    formFill: false, formSave: false, formSubmit: false, formSummarize: false,
    datasetList: false, datasetAdd: false, datasetImport: false,
    datasetEdit: false, datasetRemove: false,
    dashboardSummarize: false, screenRead: false, lookupSave: false, lookupImport: false,
    lookupEdit: false, lookupRemove: false,
    resourceSearch: false, resourceNavigate: false,
    workflowSuggest: false,
    startRead: false,
  };
}

function emptyResources(): Record<ResourceType, number[]> {
  return { form: [], dataset: [], dashboard: [], screen: [], lookup: [], start: [] };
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
  readonly capabilityGroups: CapabilityGroup[] = [
    {
      label: 'Navigation',
      options: [
        { key: 'resourceSearch', label: 'Search allowed resources and records' },
        { key: 'resourceNavigate', label: 'Navigate to resources and records' },
      ],
    },
    {
      label: 'Workflows',
      options: [
        { key: 'workflowSuggest', label: 'Suggest next steps for completing a task' },
      ],
    },
    {
      label: 'Forms',
      options: [
        { key: 'formFill', label: 'Fill forms' },
        { key: 'formSave', label: 'Save forms' },
        { key: 'formSubmit', label: 'Submit forms' },
        { key: 'formSummarize', label: 'Summarize forms' },
      ],
    },
    {
      label: 'Datasets',
      options: [
        { key: 'datasetList', label: 'List and summarize datasets' },
        { key: 'datasetAdd', label: 'Add dataset entries' },
        { key: 'datasetImport', label: 'Import dataset entries' },
        { key: 'datasetEdit', label: 'Edit dataset entries' },
        { key: 'datasetRemove', label: 'Remove dataset entries' },
      ],
    },
    {
      label: 'Dashboards',
      options: [{ key: 'dashboardSummarize', label: 'Summarize dashboards' }],
    },
    {
      label: 'Custom screens',
      options: [{ key: 'screenRead', label: 'Read custom screens' }],
    },
    {
      label: 'Start page',
      options: [{ key: 'startRead', label: 'Read start tiles' }],
    },
    {
      label: 'Lookups',
      options: [
        { key: 'lookupSave', label: 'Save lookup entries' },
        { key: 'lookupImport', label: 'Import lookup entries' },
        { key: 'lookupEdit', label: 'Edit lookup entries' },
        { key: 'lookupRemove', label: 'Remove lookup entries' },
      ],
    },
  ];
  readonly capabilityOptions = this.capabilityGroups.flatMap(group => group.options);
  readonly resourceTypes: { key: ResourceType; label: string }[] = [
    { key: 'form', label: 'Forms' }, { key: 'dataset', label: 'Datasets' },
    { key: 'dashboard', label: 'Dashboards' }, { key: 'screen', label: 'Custom screens' },
    { key: 'lookup', label: 'Lookups' }, { key: 'start', label: 'Start page' },
  ];
  readonly form = this.fb.group({
    enabled: false,
    name: ['Assistant', [Validators.required, Validators.maxLength(100)]],
    greeting: ['', Validators.maxLength(2000)],
    instructions: ['', Validators.maxLength(10000)],
    apiBaseUrl: '',
    model: '',
    apiKey: '',
    profileFields: 'name, email',
  });
  readonly capabilities = signal(emptyCapabilities());
  readonly selectedResources = signal(emptyResources());
  readonly resources = signal<Record<ResourceType, { id: number; label: string }[]>>({
    form: [], dataset: [], dashboard: [], screen: [], lookup: [], start: [],
  });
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
        this.capabilities.set(emptyCapabilities());
        this.selectedResources.set(emptyResources());
        this.provider.set('');
        this.models.set([]);
        this.modelsLoading.set(false);
        this.saving.set(false);
        return forkJoin({
          config: this.http.get<SettingsResponse>(this.url()),
          form: this.context.listPromptEntityOptions(this.appId, 'form'),
          dataset: this.context.listPromptEntityOptions(this.appId, 'dataset'),
          dashboard: this.context.listPromptEntityOptions(this.appId, 'dashboard'),
          screen: this.context.listPromptEntityOptions(this.appId, 'screen'),
          lookup: this.context.listPromptEntityOptions(this.appId, 'lookup'),
          start: of([{ id: this.appId, label: 'Start tiles' }]),
        });
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: result => {
        const { config, ...resources } = result;
        this.resources.set(resources);
        this.apiKeyConfigured.set(config.apiKeyConfigured);
        if (config.settings) {
          const savedProvider = this.findProvider(config.settings.apiBaseUrl);
          const apiBaseUrl = savedProvider?.url ?? config.settings.apiBaseUrl;
          this.form.patchValue({ ...config.settings, apiBaseUrl, apiKey: '',
            profileFields: (config.settings.profileFields ?? ['name', 'email']).join(', ') });
          this.capabilities.set({ ...emptyCapabilities(), ...config.settings.capabilities });
          this.selectedResources.set({ ...emptyResources(), ...config.settings.resources });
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

  setCapability(key: Capability, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.capabilities.update(current => ({ ...current, [key]: checked }));
  }

  setAllCapabilities(checked: boolean): void {
    this.capabilities.update(current =>
      Object.fromEntries(
        Object.keys(current).map(key => [key, checked])
      ) as Record<Capability, boolean>
    );
  }

  setResource(type: ResourceType, id: number, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.selectedResources.update(current => ({
      ...current,
      [type]: checked ? [...current[type], id] : current[type].filter(value => value !== id),
    }));
  }

  setAllResources(checked: boolean): void {
    this.selectedResources.update(current =>
      Object.fromEntries(
        Object.entries(current).map(([type, selected]) => [
          type,
          checked
            ? this.resources()[type as ResourceType].map(resource => resource.id)
            : [],
        ])
      ) as Record<ResourceType, number[]>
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
      settings: { ...settings, profileFields: [...new Set(profileFields.split(',').map(field => field.trim()).filter(Boolean))],
        capabilities: this.capabilities(), resources: this.selectedResources() },
      apiKey,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (appId !== this.appId) return;
        this.apiKeyConfigured.set(response.apiKeyConfigured);
        this.form.controls.apiKey.setValue('');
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

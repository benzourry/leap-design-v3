import { NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { domainBase } from '../../_shared/constant.service';
import { ToastService } from '../../_shared/service/toast-service';
import { UserService } from '../../_shared/service/user.service';
import { PlatformService, UserAssistantCapability } from '../../service/platform.service';

/** Editable shape of a capability row; list fields are comma separated in the form. */
interface CapabilityDraft {
  key: string;
  group: string;
  label: string;
  kind: string;
  resourceTypes: string;
  requires: string;
  routes: CapabilityRouteDraft[];
  sortOrder: number;
  enabled: boolean;
}

/** Editable shape of one navigation destination. */
interface CapabilityRouteDraft {
  resourceType: string;
  label: string;
  template: string;
}

const KINDS = ['READ', 'NAVIGATE', 'SUGGEST', 'EXTRACT', 'MUTATE', 'EXECUTE'];

function emptyRoute(): CapabilityRouteDraft {
  return { resourceType: 'form', label: '', template: '' };
}

function emptyDraft(): CapabilityDraft {
  return {
    key: '', group: '', label: '', kind: 'EXECUTE',
    resourceTypes: '', requires: '', routes: [], sortOrder: 0, enabled: true,
  };
}

function splitList(value: string): string[] {
  return [...new Set(
    (value ?? '').split(',').map(entry => entry.trim()).filter(entry => entry.length > 0)
  )];
}

@Component({
  selector: 'app-user-assistant-capability',
  imports: [RouterLink, RouterLinkActive, NgClass, FaIconComponent, FormsModule],
  templateUrl: './user-assistant-capability.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserAssistantCapabilityComponent implements OnInit {
  readonly bgClassName = domainBase.replace(/\./g, '-');
  readonly kinds = KINDS;

  private readonly userService = inject(UserService);
  private readonly toastService = inject(ToastService);
  private readonly platformService = inject(PlatformService);

  readonly user = signal<any>(null);
  readonly capabilities = signal<UserAssistantCapability[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly removing = signal<string | null>(null);
  readonly searchText = signal('');
  readonly editorOpen = signal(false);
  readonly editingKey = signal<string | null>(null);
  readonly editingBuiltin = signal(false);
  readonly error = signal('');

  draft: CapabilityDraft = emptyDraft();

  readonly filtered = computed(() => {
    const term = this.searchText().trim().toLowerCase();
    const rows = [...this.capabilities()].sort((a, b) => a.sortOrder - b.sortOrder);
    if (!term) return rows;
    return rows.filter(row => [row.key, row.group, row.label, row.kind,
      (row.resourceTypes ?? []).join(' '), (row.requires ?? []).join(' '),
      (row.routes ?? []).map(route => `${route.resourceType} ${route.label} ${route.template}`).join(' ')]
      .some(value => (value ?? '').toLowerCase().includes(term)));
  });

  readonly enabledCount = computed(() => this.capabilities().filter(row => row.enabled).length);
  readonly customCount = computed(() => this.capabilities().filter(row => !row.builtin).length);

  ngOnInit(): void {
    this.userService.getCreator().subscribe(user => {
      this.user.set(user);
      if (user?.manager) this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.platformService.listUserAssistantCapabilities().subscribe({
      next: rows => {
        this.capabilities.set(rows);
        this.loading.set(false);
      },
      error: error => {
        this.error.set(this.errorMessage(error, 'The capability catalog could not be loaded.'));
        this.loading.set(false);
      }
    });
  }

  newCapability(): void {
    this.editingKey.set(null);
    this.editingBuiltin.set(false);
    this.draft = emptyDraft();
    this.editorOpen.set(true);
  }

  edit(capability: UserAssistantCapability): void {
    this.editingKey.set(capability.key);
    this.editingBuiltin.set(!!capability.builtin);
    this.draft = {
      key: capability.key,
      group: capability.group,
      label: capability.label,
      kind: capability.kind,
      resourceTypes: (capability.resourceTypes ?? []).join(', '),
      requires: (capability.requires ?? []).join(', '),
      routes: (capability.routes ?? []).map(route => ({
        resourceType: route.resourceType, label: route.label, template: route.template,
      })),
      sortOrder: capability.sortOrder,
      enabled: capability.enabled,
    };
    this.editorOpen.set(true);
  }

  addRoute(): void {
    this.draft.routes.push(emptyRoute());
  }

  removeRoute(index: number): void {
    this.draft.routes.splice(index, 1);
  }

  cancel(): void {
    this.editorOpen.set(false);
    this.editingKey.set(null);
    this.editingBuiltin.set(false);
    this.draft = emptyDraft();
  }

  save(form: NgForm): void {
    if (form.invalid || this.saving()) return;
    const payload: UserAssistantCapability = {
      key: this.draft.key.trim(),
      group: this.draft.group.trim(),
      label: this.draft.label.trim(),
      kind: this.draft.kind,
      resourceTypes: splitList(this.draft.resourceTypes),
      requires: splitList(this.draft.requires),
      routes: this.draft.routes
        .map(route => ({
          resourceType: route.resourceType.trim(),
          label: route.label.trim(),
          template: route.template.trim(),
        }))
        .filter(route => route.resourceType.length > 0 && route.template.length > 0),
      sortOrder: Number(this.draft.sortOrder) || 0,
      enabled: this.draft.enabled,
    };
    this.persist(payload, `Capability ${payload.key} saved.`);
  }

  toggleEnabled(capability: UserAssistantCapability): void {
    if (this.saving()) return;
    this.persist({ ...capability, enabled: !capability.enabled },
      `Capability ${capability.key} ${capability.enabled ? 'disabled' : 'enabled'}.`);
  }

  remove(capability: UserAssistantCapability): void {
    if (capability.builtin) {
      this.toastService.show('Built-in capabilities cannot be deleted. Disable it instead.',
        { classname: 'bg-warning text-dark' });
      return;
    }
    if (!confirm(`Delete the capability "${capability.key}"? Apps that already granted it will lose it.`)) {
      return;
    }
    this.removing.set(capability.key);
    this.platformService.removeUserAssistantCapability(capability.key).subscribe({
      next: () => {
        this.removing.set(null);
        this.toastService.show(`Capability ${capability.key} deleted.`, { classname: 'bg-success text-light' });
        this.load();
      },
      error: error => {
        this.removing.set(null);
        this.toastService.show(this.errorMessage(error, 'The capability could not be deleted.'),
          { classname: 'bg-danger text-light' });
      }
    });
  }

  private persist(payload: UserAssistantCapability, message: string): void {
    this.saving.set(true);
    this.platformService.saveUserAssistantCapability(payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.cancel();
        this.error.set('');
        this.toastService.show(message, { classname: 'bg-success text-light' });
        this.load();
      },
      error: error => {
        this.saving.set(false);
        this.toastService.show(this.errorMessage(error, 'The capability could not be saved.'),
          { classname: 'bg-danger text-light' });
      }
    });
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (typeof error.error === 'string' && error.error.trim()) return error.error;
      if (typeof error.error?.message === 'string') return error.error.message;
    }
    return fallback;
  }
}

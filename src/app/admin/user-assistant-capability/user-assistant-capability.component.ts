import { NgClass, PlatformLocation } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, OnInit, TemplateRef, computed, inject, signal, viewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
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

type CapabilityStatus = 'all' | 'enabled' | 'disabled' | 'builtin' | 'custom';

const STATUS_OPTIONS: { value: CapabilityStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'enabled', label: 'Enabled' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'builtin', label: 'Built-in' },
  { value: 'custom', label: 'Custom' },
];

const KIND_BADGE_CLASSES: Record<string, string> = {
  READ: 'bg-info-subtle text-info-emphasis',
  NAVIGATE: 'bg-primary-subtle text-primary-emphasis',
  SUGGEST: 'bg-secondary-subtle text-secondary-emphasis',
  EXTRACT: 'bg-warning-subtle text-warning-emphasis',
  MUTATE: 'bg-danger-subtle text-danger-emphasis',
  EXECUTE: 'bg-success-subtle text-success-emphasis',
};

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
  readonly statusOptions = STATUS_OPTIONS;

  private readonly userService = inject(UserService);
  private readonly toastService = inject(ToastService);
  private readonly platformService = inject(PlatformService);
  private readonly modalService = inject(NgbModal);
  private readonly location = inject(PlatformLocation);

  readonly user = signal<any>(null);
  readonly capabilities = signal<UserAssistantCapability[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly removing = signal<string | null>(null);
  readonly searchText = signal('');
  readonly statusFilter = signal<CapabilityStatus>('all');
  readonly editingKey = signal<string | null>(null);
  readonly editingBuiltin = signal(false);
  readonly error = signal('');

  private readonly editorTpl = viewChild.required<TemplateRef<unknown>>('editorTpl');

  draft: CapabilityDraft = emptyDraft();

  constructor() {
    this.location.onPopState(() => this.modalService.dismissAll(''));
  }

  readonly filtered = computed(() => {
    const term = this.searchText().trim().toLowerCase();
    const status = this.statusFilter();
    return [...this.capabilities()]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter(row => this.matchesStatus(row, status))
      .filter(row => {
        if (!term) return true;
        return [row.key, row.group, row.label, row.kind,
          (row.resourceTypes ?? []).join(' '), (row.requires ?? []).join(' '),
          (row.routes ?? []).map(route => `${route.resourceType} ${route.label} ${route.template}`).join(' ')]
          .some(value => (value ?? '').toLowerCase().includes(term));
      });
  });

  /** Filtered rows grouped under their capability group, keeping the catalog sort order. */
  readonly grouped = computed(() => {
    const sections: { group: string; rows: UserAssistantCapability[] }[] = [];
    for (const row of this.filtered()) {
      const group = row.group?.trim() || 'Ungrouped';
      let section = sections.find(entry => entry.group === group);
      if (!section) {
        section = { group, rows: [] };
        sections.push(section);
      }
      section.rows.push(row);
    }
    return sections;
  });

  readonly counts = computed(() => {
    const rows = this.capabilities();
    const builtin = rows.filter(row => row.builtin).length;
    return { enabled: rows.filter(row => row.enabled).length, builtin, custom: rows.length - builtin };
  });

  kindBadgeClass(kind: string): string {
    return `badge rounded-pill fw-normal ${KIND_BADGE_CLASSES[kind] ?? 'bg-secondary-subtle text-secondary-emphasis'}`;
  }

  resetFilters(): void {
    this.searchText.set('');
    this.statusFilter.set('all');
  }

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
    this.openEditor();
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
    this.openEditor();
  }

  addRoute(): void {
    this.draft.routes.push(emptyRoute());
  }

  removeRoute(index: number): void {
    this.draft.routes.splice(index, 1);
  }

  /** Snapshot of the draft handed back by the dialog; the form's validity gates the submit button. */
  buildPayload(): UserAssistantCapability {
    return {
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
  }

  private matchesStatus(row: UserAssistantCapability, status: CapabilityStatus): boolean {
    switch (status) {
      case 'enabled': return row.enabled;
      case 'disabled': return !row.enabled;
      case 'builtin': return !!row.builtin;
      case 'custom': return !row.builtin;
      default: return true;
    }
  }

  private openEditor(): void {
    history.pushState(null, '', window.location.href);
    this.modalService.open(this.editorTpl(), { backdrop: 'static', size: 'lg'})
      .result.then(
        (payload: UserAssistantCapability) => this.persist(payload, `Capability ${payload.key} saved.`),
        () => this.resetEditor());
  }

  private resetEditor(): void {
    this.editingKey.set(null);
    this.editingBuiltin.set(false);
    this.draft = emptyDraft();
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
        this.resetEditor();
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

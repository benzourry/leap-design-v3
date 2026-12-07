import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export interface AssistantFormUpdate {
  formId: number;
  action: 'add' | 'edit';
  entryId: number | null;
  data: Record<string, unknown>;
}
export interface AssistantChartData {
  dashboardId: number;
  title: string;
  values: unknown[];
}
export interface AssistantFormContext {
  authorized: boolean;
  entryId: number | null;
}
export interface AssistantFormActions {
  formId: number;
  action: string;
  /** Runs the form's own save; returns a message when the action was blocked. */
  save: () => string | null;
  /** Runs the form's own submit; returns a message when the action was blocked. */
  submit: () => string | null;
}

export interface AssistantLookupEntry {
  id: number;
  name: string | null;
  code: string | null;
  extra: string | null;
}
export interface AssistantLookupContext {
  lookupId: number;
  entries: AssistantLookupEntry[];
}

export interface AssistantDatasetEntry {
  id: number;
  label: string;
}
export interface AssistantDatasetContext {
  datasetId: number;
  entries: AssistantDatasetEntry[];
}

export function visibleViewEntry(root: HTMLElement): { text: string; hasEmbeddedResources: boolean } {
  const embeddedSelector = 'app-form, app-view, form-view, app-list, app-screen, app-dashboard, app-lookup';
  let hasEmbeddedResources = false;
  for (let element: HTMLElement | null = root; element; element = element.parentElement) {
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) {
      return { text: '', hasEmbeddedResources };
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => {
      if (node instanceof HTMLElement || node instanceof SVGElement) {
        if (node.matches(embeddedSelector)) {
          hasEmbeddedResources = true;
          return NodeFilter.FILTER_REJECT;
        }
        const style = getComputedStyle(node);
        if (node.matches('script, style, template, [hidden]') || style.display === 'none'
            || style.visibility !== 'visible' || Number(style.opacity) === 0) return NodeFilter.FILTER_REJECT;
        if (node instanceof SVGElement && node.closest('field-view')
            && ['check-square', 'square', 'toggle-on', 'toggle-off'].includes(node.dataset['icon'] ?? '')) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      }
      return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  const lines: string[] = [];
  let length = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const icon = node instanceof SVGElement ? node.dataset['icon'] : null;
    const text = icon ? (icon === 'check-square' || icon === 'toggle-on' ? '[checked]' : '[not checked]')
      : node.textContent?.trim();
    if (!text) continue;
    lines.push(text);
    length += text.length + 1;
    if (length > 20000) break;
  }
  return { text: lines.join('\n'), hasEmbeddedResources };
}

export function visibleFormValues(root: HTMLElement): string {
  const values: string[] = [];
  const controls = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '.field-edit input, .field-edit textarea, .field-edit select');
  for (const control of controls) {
    if (!control.getClientRects().length || control.closest('ng-select')) continue;
    let visible = true;
    for (let element: HTMLElement | null = control; element; element = element.parentElement) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) {
        visible = false;
        break;
      }
      if (element === root) break;
    }
    if (!visible) continue;
    if (control instanceof HTMLInputElement) {
      if (['hidden', 'password', 'file', 'button', 'submit', 'reset'].includes(control.type)) continue;
      if (['checkbox', 'radio'].includes(control.type) && !control.checked) continue;
    }
    const label = control.closest('.field-edit')?.querySelector('.surface-label')?.textContent?.trim();
    const value = control instanceof HTMLSelectElement
      ? Array.from(control.selectedOptions).map(option => option.textContent?.trim()).filter(Boolean).join(', ')
      : control.value;
    if (label && value) values.push(`${label}: ${value}`);
    if (values.length >= 200) break;
  }
  return values.join('\n');
}

export function datasetEntryLabel(
  entry: { id: number; data?: Record<string, unknown> | null } | null | undefined,
  codes: string[],
): string {
  if (!entry) return 'this entry';
  const data = entry.data ?? {};
  const parts = codes
    .map(code => data[code])
    .filter(value => value !== null && value !== undefined && String(value).trim() !== '')
    .slice(0, 3)
    .map(value => String(value).trim());
  return parts.length ? parts.join(' · ') : `#${entry.id}`;
}

export function assistantChartData(
  root: HTMLElement, host: HTMLElement, dashboardId: number | null,
  chart: { title?: string; x?: { pre?: unknown; ecOpt?: unknown } },
  dataset: { data?: unknown; series?: unknown } | null,
): AssistantChartData | null {
  if (!root.contains(host) || !dashboardId || chart?.x?.pre || chart?.x?.ecOpt || !Array.isArray(dataset?.data)) return null;
  for (let element: HTMLElement | null = host; element; element = element.parentElement) {
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
  }
  const scalar = (value: unknown): value is string | number | boolean | null =>
    value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  const values: unknown[] = [];
  for (const row of dataset.data.slice(0, 100)) {
    if (dataset.series) {
      if (!Array.isArray(row) || row.length > 30 || !row.every(scalar)) return null;
      values.push(row);
    } else {
      if (!row || typeof row !== 'object' || !('name' in row) || !('value' in row)
          || !scalar(row.name) || !scalar(row.value)) return null;
      values.push({ name: row.name, value: row.value });
    }
  }
  return { dashboardId, title: String(chart.title || ''), values };
}

export function mergeAssistantFormData(
  current: Record<string, unknown>, proposed: Record<string, unknown>,
  sections: { type: string; code: string; maxChild?: number | null }[],
): Record<string, unknown> | null {
  const merged = { ...current, ...proposed };
  for (const section of sections) {
    if (section.type !== 'list' || !Object.hasOwn(proposed, section.code)) continue;
    const existing = current[section.code];
    const additions = proposed[section.code];
    if ((existing != null && !Array.isArray(existing)) || !Array.isArray(additions)) return null;
    const children = [...(Array.isArray(existing) ? existing : []), ...additions];
    const max = section.maxChild && section.maxChild > 0 ? Math.min(section.maxChild, 100) : 100;
    if (children.length > max) return null;
    merged[section.code] = children;
  }
  return merged;
}

@Injectable({ providedIn: 'root' })
export class UserAssistantUpdatesService {
  readonly lookupChanged = new Subject<number>();
  readonly datasetChanged = new Subject<number>();
  /** Actions of the standalone form currently on screen, so the assistant can trigger its own save or submit. */
  readonly formActions = signal<AssistantFormActions | null>(null);
  private readonly formHandlers = new Set<(update: AssistantFormUpdate) => boolean>();
  private readonly formContextHandlers = new Set<(formId: number, action: string) => AssistantFormContext | null>();
  private readonly chartHandlers = new Set<(root: HTMLElement) => AssistantChartData | null>();
  private readonly lookupContextHandlers = new Set<(lookupId: number) => AssistantLookupContext | null>();
  private readonly datasetContextHandlers = new Set<(datasetId: number) => AssistantDatasetContext | null>();

  registerLookupContext(handler: (lookupId: number) => AssistantLookupContext | null): () => void {
    this.lookupContextHandlers.add(handler);
    return () => this.lookupContextHandlers.delete(handler);
  }

  /** Entries the user can currently see, so the assistant only edits or removes real rows. */
  lookupContext(lookupId: number): AssistantLookupContext | null {
    for (const handler of this.lookupContextHandlers) {
      const context = handler(lookupId);
      if (context?.lookupId === lookupId) return context;
    }
    return null;
  }

  registerDatasetContext(handler: (datasetId: number) => AssistantDatasetContext | null): () => void {
    this.datasetContextHandlers.add(handler);
    return () => this.datasetContextHandlers.delete(handler);
  }

  /** Rows on the dataset page the user is looking at, so edits and removals target visible entries only. */
  datasetContext(datasetId: number): AssistantDatasetContext | null {
    for (const handler of this.datasetContextHandlers) {
      const context = handler(datasetId);
      if (context?.datasetId === datasetId) return context;
    }
    return null;
  }

  registerFormContext(handler: (formId: number, action: string) => AssistantFormContext | null): () => void {
    this.formContextHandlers.add(handler);
    return () => this.formContextHandlers.delete(handler);
  }

  formContext(formId: number, action: string): AssistantFormContext | null {
    for (const handler of this.formContextHandlers) {
      const context = handler(formId, action);
      if (context) return context;
    }
    return null;
  }

  registerForm(handler: (update: AssistantFormUpdate) => boolean): () => void {
    this.formHandlers.add(handler);
    return () => this.formHandlers.delete(handler);
  }

  applyForm(update: AssistantFormUpdate): boolean {
    for (const handler of this.formHandlers) {
      if (handler(update)) return true;
    }
    return false;
  }

  registerChart(handler: (root: HTMLElement) => AssistantChartData | null): () => void {
    this.chartHandlers.add(handler);
    return () => this.chartHandlers.delete(handler);
  }

  dashboardCharts(dashboardId: number, root: HTMLElement): AssistantChartData[] {
    const result: AssistantChartData[] = [];
    for (const handler of this.chartHandlers) {
      const chart = handler(root);
      if (chart?.dashboardId === dashboardId) result.push(chart);
    }
    return result;
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
import { NgbInputDatepicker, NgbTimepicker } from '@ng-bootstrap/ng-bootstrap';
import { FormsModule } from '@angular/forms';
import { SafePipe } from '../../../_shared/pipe/safe.pipe';
import { splitAsList, compileTpl, joinAsList } from '../../../_shared/utils';
import { RunService } from '../../_service/run.service';
import { AsListPipe } from '../../../_shared/pipe/as-list.pipe';
import { filterKey, filterOperatorOptions, FilterOperator, getFilterOperator, lookupFilterBinding } from '../../../_shared/component/entry-filter/filter-operators';

const malayOperatorLabels: Record<FilterOperator, string> = {
  default: 'Padanan lalai',
  range: 'Dari / Hingga',
  not: 'Tidak sama dengan',
  in: 'Dalam senarai (dipisahkan dengan koma)',
  notin: 'Tiada dalam senarai (dipisahkan dengan koma)',
  has: 'Mempunyai nilai (dipisahkan dengan koma)',
  nothas: 'Tidak mempunyai nilai (dipisahkan dengan koma)',
  contain: 'Mengandungi',
  notcontain: 'Tidak mengandungi',
  from: 'Lebih besar daripada atau sama dengan',
  to: 'Lebih kecil daripada atau sama dengan'
};

@Component({
  selector: 'app-user-entry-filter',
  templateUrl: './user-entry-filter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./user-entry-filter.component.scss'],
  imports: [FormsModule, NgbInputDatepicker, NgbTimepicker, NgSelectModule, SafePipe, AsListPipe]
})
export class UserEntryFilterComponent {

  
  private runService = inject(RunService);

  filtersConfig = input<any[]>([]);
  presetFilters = model<any>({});
  formHolder = input<any>({});
  filtersData = model<any>({});
  scopeId = input<string>();
  lookup = input<any>({});
  app = computed<any>(() => this.runService.$app());
  lang = computed(() => this.app().x?.lang);

  // Helper arrays to clean up HTML logic
  excludedTypes = ['static', 'file', 'imagePreview', 'btn', 'dataset', 'screen', 'map'];

  lookupBinding = lookupFilterBinding;

  getAsList = splitAsList;

  lookupSearchFn = (term: string, item: any) => {
    term = term.toLocaleLowerCase();
    return JSON.stringify(Object.values(item)).toLocaleLowerCase().includes(term);
  }

  compileTpl(a: any, b: any, keep?: any) {
    let f = "";
    try {
      f = compileTpl(a, b, this.scopeId());
    } catch (e) {
    }
    return f;
  }

  // --- NEW DRY HELPERS ---

  // Centralizes the complex binding path logic and fixes the checkboxOption bug
  getBindingPath(fil: any, field: any): string {
    const baseKey = `${fil.prefix}.${fil.code}`;
    if (['select', 'radio'].includes(field.type)) {
      return `${baseKey}${field.subType === 'multiple' ? '*' : ''}.code`;
    } else if (field.type === 'checkboxOption') {
      return `${baseKey}*.code`;
    } else if (field.type === 'modelPicker') {
      return `${baseKey}.${field.bindLabel}`;
    }
    return baseKey;
  }

  getBindingKey(fil: any, field: any): string {
    const path = this.getBindingPath(fil, field);
    return filterKey(path, getFilterOperator(this.presetFilters(), field, path));
  }

  getOperator(fil: any, field: any): string {
    const path = this.getBindingPath(fil, field);
    return getFilterOperator(this.presetFilters(), field, path);
  }

  getOperatorLabel(fil: any, field: any): string {
    const path = this.getBindingPath(fil, field);
    const operator = getFilterOperator(this.presetFilters(), field, path);
    if (this.lang() === 'ms') {
      return malayOperatorLabels[operator];
    }
    return filterOperatorOptions(field, path).find(option => option.value === operator)?.label ?? '';
  }
  // Safe Signal Writer for Radio Buttons
  updateFilter(key: string, value: any) {
    this.filtersData.update(data => {
      const newData = { ...data };
      if (value === undefined) {
        delete newData[key];
      } else {
        newData[key] = value;
      }
      return newData;
    });
  }

  private multiValueCache = new Map<string, { source: unknown; values: any[] }>();

  getMultiValues(key: string): any[] {
    const source = this.filtersData()[key];
    const cached = this.multiValueCache.get(key);
    if (cached && cached.source === source) return cached.values;
    const values = this.getAsList(source) || [];
    this.multiValueCache.set(key, { source, values });
    return values;
  }

  setMultiValues(key: string, values: any[]) {
    this.updateFilter(key, joinAsList(values));
  }
}
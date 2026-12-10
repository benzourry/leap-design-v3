/**
 * ECharts is ~2.5MB, so it must never be part of an eagerly loaded chunk.
 * It is fetched on demand, once per browser session, and only for configs
 * whose script/text references `echarts`.
 */
let echartsModule: any = null;
let echartsLoading: Promise<any> | null = null;

/** Cheap guard: only screens/forms that reference echarts pay the download cost. */
export function echartsUsedIn(config: any): boolean {
  try {
    return JSON.stringify(config ?? {}).includes('echarts');
  } catch (e) {
    // Circular/unsupported structure - fall back to loading rather than breaking user code.
    return true;
  }
}

export function loadEcharts(): Promise<any> {
  if (!echartsLoading) {
    echartsLoading = import('echarts').then(m => (echartsModule = m));
  }
  return echartsLoading;
}

/** Already resolved module, or null while it is still being fetched. */
export function getEcharts(): any {
  return echartsModule;
}

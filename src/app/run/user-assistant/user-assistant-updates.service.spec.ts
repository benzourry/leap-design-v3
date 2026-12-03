import { assistantChartData, mergeAssistantFormData, visibleFormValues, visibleViewEntry } from './user-assistant-updates.service';

describe('visibleViewEntry', () => {
  it('includes rendered child rows and excludes hidden or embedded content', () => {
    const root = document.createElement('form-view');
    root.innerHTML = '<div>Children</div><table><tr><th>Name</th></tr><tr><td>Alice</td></tr></table>'
      + '<field-view><svg data-icon="check-square"></svg><div>Confirmed</div></field-view>'
      + '<field-view><svg data-icon="square"></svg><div>Optional</div></field-view>'
      + '<div style="display:none">Hidden</div><div style="visibility:hidden">Invisible</div>'
      + '<app-screen>Embedded</app-screen><form-view>Other form</form-view>';
    document.body.appendChild(root);
    try {
      const result = visibleViewEntry(root);
      expect(result.text).toBe('Children\nName\nAlice\n[checked]\nConfirmed\n[not checked]\nOptional');
      expect(result.hasEmbeddedResources).toBeTrue();
      root.style.display = 'none';
      expect(visibleViewEntry(root).text).toBe('');
    } finally {
      root.remove();
    }
  });
});

describe('visibleFormValues', () => {
  it('includes displayed field values but excludes hidden and password inputs', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="field-edit"><label class="surface-label">Name</label><input value="Alice"></div>'
      + '<div class="field-edit" style="display:none"><label class="surface-label">Hidden</label><input value="secret"></div>'
      + '<div class="field-edit" style="opacity:0"><label class="surface-label">Invisible</label><input value="secret"></div>'
      + '<div class="field-edit"><label class="surface-label">Password</label><input type="password" value="password"></div>';
    document.body.appendChild(root);
    try {
      expect(visibleFormValues(root)).toBe('Name: Alice');
    } finally {
      root.remove();
    }
  });
});

describe('assistantChartData', () => {
  it('only shares compatible visible chart values within the active dashboard', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const chart = { title: 'Sales' };
    const dataset = { data: [{ name: 'Jan', value: 42, secret: 'not displayed' }] };
    try {
      expect(assistantChartData(document.body, host, 8, chart, dataset)).toEqual({
        dashboardId: 8, title: 'Sales', values: [{ name: 'Jan', value: 42 }],
      });
      expect(assistantChartData(document.createElement('div'), host, 8, chart, dataset)).toBeNull();
      host.style.display = 'none';
      expect(assistantChartData(document.body, host, 8, chart, dataset)).toBeNull();
      host.style.display = '';
      expect(assistantChartData(document.body, host, 8, { x: { pre: 'condition' } }, dataset)).toBeNull();
      expect(assistantChartData(document.body, host, 8, chart, { series: true, data: [['Month', 'Sales'], ['Jan', 42]] })?.values)
        .toEqual([['Month', 'Sales'], ['Jan', 42]]);
    } finally {
      host.remove();
    }
  });
});

describe('mergeAssistantFormData', () => {
  const sections = [{ type: 'list', code: 'children', maxChild: 2 }];

  it('appends new child rows without replacing existing data', () => {
    const current = { name: 'Old', children: [{ visible: 'A', hidden: 'preserve' }] };
    const result = mergeAssistantFormData(current, { name: 'New', children: [{ visible: 'B' }] }, sections);
    expect(result).toEqual({ name: 'New', children: [{ visible: 'A', hidden: 'preserve' }, { visible: 'B' }] });
    expect(current.children.length).toBe(1);
  });

  it('rejects additions that exceed the child limit without changing any values', () => {
    const current = { name: 'Old', children: [{ visible: 'A' }, { visible: 'B' }] };
    expect(mergeAssistantFormData(current, { name: 'New', children: [{ visible: 'C' }] }, sections)).toBeNull();
    expect(current.name).toBe('Old');
  });
});

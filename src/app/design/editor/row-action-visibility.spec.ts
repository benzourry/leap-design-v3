import { provideHttpClient } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BucketManagerComponent } from './bucket-manager/bucket-manager.component';
import { GroupEditorComponent } from './group-editor/group-editor.component';
import { LookupEditorComponent } from './lookup-editor/lookup-editor.component';

describe('Editor row action visibility', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BucketManagerComponent, GroupEditorComponent, LookupEditorComponent],
      providers: [provideHttpClient(), provideRouter([])]
    }).compileComponents();
  });

  const cases: { component: Type<{ ngOnInit(): void }>; selectors: string[] }[] = [
    { component: BucketManagerComponent, selectors: ['row-action-group'] },
    { component: GroupEditorComponent, selectors: ['row-action-group'] },
    { component: LookupEditorComponent, selectors: ['lookup-drag-handle', 'lookup-row-actions'] }
  ];

  for (const { component, selectors } of cases) {
    it(`reveals ${component.name} row controls on focus or when no input can hover`, () => {
      spyOn(component.prototype, 'ngOnInit');
      const fixture = TestBed.createComponent(component);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const hostScope = host.getAttributeNames().find(name => name.startsWith('_nghost-'))!;
      const contentScope = hostScope.replace('_nghost-', '_ngcontent-');
      const touchRule = Array.from(document.querySelectorAll('style'))
        .flatMap(style => Array.from(style.sheet?.cssRules ?? []))
        .find((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule
          && rule.conditionText === '(any-hover: none)'
          && selectors.every(selector => rule.cssText.includes(`.${selector}[${contentScope}]`)));
      expect(touchRule).toBeDefined();

      const table = document.createElement('table');
      const row = table.createTBody().insertRow();
      const cell = row.insertCell();
      const controls = selectors.map(selector => {
        const control = document.createElement('button');
        control.className = selector;
        control.style.transition = 'none';
        control.setAttribute(contentScope, '');
        cell.appendChild(control);
        return control;
      });
      table.className = 'ws-table';
      for (const element of [table, table.tBodies[0], row, cell]) {
        element.setAttribute(contentScope, '');
      }
      host.appendChild(table);

      controls[0].focus();
      for (const control of controls) {
        expect(getComputedStyle(control).opacity).toBe('1');
      }
      controls[0].blur();

      const touchStyles = document.createElement('style');
      touchStyles.textContent = Array.from(touchRule!.cssRules).map(rule => rule.cssText).join('\n');
      document.head.appendChild(touchStyles);
      try {
        for (const control of controls) {
          expect(getComputedStyle(control).opacity).toBe('1');
        }
      } finally {
        touchStyles.remove();
      }
    });
  }
});

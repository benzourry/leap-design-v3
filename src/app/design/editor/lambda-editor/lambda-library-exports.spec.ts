import { getLibraryExports } from './lambda-library-exports';

describe('getLibraryExports', () => {
  it('finds exported values and function signatures without executing library code', () => {
    const script = `
      _export.getStaffInfo = getStaffInfo;
      function getStaffInfo(id, name = 'unknown', ...rest) { return id; }
      const calculate = (first, second) => first + second;
      _export.calculate = calculate;
      _export.inline = function(a, { b }) {};
      _export.arrow = async item => item;
      _export.empty = () => 1;
      _export.PII_VALUE = 10;
      _export['enabled'] = true;
      throw new Error('must not execute');
    `;
    expect(getLibraryExports(script)).toEqual([
      { name: 'getStaffInfo', parameters: ['id', 'name', '...rest'] },
      { name: 'calculate', parameters: ['first', 'second'] },
      { name: 'inline', parameters: ['a', '{ b }'] },
      { name: 'arrow', parameters: ['item'] },
      { name: 'empty', parameters: [] },
      { name: 'PII_VALUE' },
      { name: 'enabled' }
    ]);
  });

  it('ignores legacy names, comments, strings, dynamic properties, nested code, and incomplete assignments', () => {
    const script = `
      exports.legacy = 1;
      // _export.comment = 1;
      const text = "_export.text = 1";
      function unrelated(_export) { _export.nested = 1; }
      _export[computed] = 1;
      _export['not-a-identifier'] = 1;
      _export.deep.value = 1;
      _export.update += 1;
      _export.incomplete =
    `;
    expect(getLibraryExports(script)).toEqual([]);
  });

  it('uses the final assignment for a repeated export', () => {
    expect(getLibraryExports('_export.item = () => 1; _export.item = 10;')).toEqual([{ name: 'item' }]);
  });
});

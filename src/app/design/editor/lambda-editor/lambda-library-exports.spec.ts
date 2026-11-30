import { getLibraryExportNames } from './lambda-library-exports';

describe('getLibraryExportNames', () => {
  it('finds static top-level exports without executing library code', () => {
    const script = `
      function getStaffInfo(id) { return id; }
      exports.getStaffInfo = getStaffInfo;
      exports.limit = 10;
      exports['enabled'] = true;
      exports["limit"] = 20;
      throw new Error('must not execute');
    `;
    expect(getLibraryExportNames(script)).toEqual(['getStaffInfo', 'limit', 'enabled']);
  });

  it('ignores comments, strings, dynamic properties, nested code, and incomplete assignments', () => {
    const script = `
      // exports.comment = 1;
      const text = "exports.text = 1";
      function unrelated(exports) { exports.nested = 1; }
      exports[computed] = 1;
      exports['not-a-identifier'] = 1;
      exports.deep.value = 1;
      exports.update += 1;
      exports.incomplete =
    `;
    expect(getLibraryExportNames(script)).toEqual([]);
  });
});

// Copyright (C) 2018-2026 Razif Baital
// Part of LEAP - GNU GPL v3

import { ValidationErrors } from '@angular/forms';

/** Field types whose value is a timestamp range limited by `v.minDate` / `v.maxDate`. */
const DATE_RANGE_SUBTYPES = ['date', 'date-inline', 'datetime', 'datetime-inline'];
/** Sub types where `v.max` is a megabyte limit. For images the same key holds a pixel limit. */
const DOCUMENT_SUBTYPES = ['other', 'othermulti'];
const BYTES_PER_MB = 1024 * 1024;

export interface FileSizeError {
  max: number | null;
  files: string;
}

export interface FieldValidationState {
  field: any;
  value: any;
  /** Length of the plain text behind a rich text value. */
  rawTextLength: number;
  wordCount: number;
  fileSizeError: FileSizeError | null;
  imgclsVal: boolean;
}

/** Design-time limits are stored as strings in the form JSON, so normalize them to numbers. */
export const toLimit = (raw: any): number | null => {
  if (raw == null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
};

/** Normalizes a timestamp, numeric string, date string or `NgbDateStruct` to a timestamp. */
const toTimestamp = (raw: any): number | null => {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;

  if (typeof raw === 'string') {
    const asNumber = Number(raw);
    if (Number.isFinite(asNumber)) return asNumber;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  if (typeof raw === 'object' && 'year' in raw && 'month' in raw && 'day' in raw) {
    const date = new Date(raw.year, raw.month - 1, raw.day, raw.hour ?? 0, raw.minute ?? 0, raw.second ?? 0);
    return isNaN(date.valueOf()) ? null : date.getTime();
  }

  return null;
};

/** Date limits are day based, so a value at 23:00 on the last allowed day is still valid. */
const startOfDay = (timestamp: number): number => {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

/** Byte limit for document uploads, or null when the field has no megabyte limit. */
export function fileSizeLimit(field: any): { maxMb: number; maxBytes: number } | null {
  if (!DOCUMENT_SUBTYPES.includes(field?.subType)) return null;
  const maxMb = toLimit(field?.v?.max);
  return maxMb != null ? { maxMb, maxBytes: maxMb * BYTES_PER_MB } : null;
}

export const formatFileSize = (files: File[]): string =>
  files.map(f => `${f.name} (${(f.size / BYTES_PER_MB).toFixed(2)}MB)`).join(', ');

/**
 * Evaluates the constraints that the inner controls cannot report.
 * Every inner control binds a standalone ngModel, so its own validators (number
 * min/max, datepicker min/max, file limits) never reach the outer form control.
 */
export function getFieldValidationErrors(state: FieldValidationState): ValidationErrors | null {
  const { field: f, value, rawTextLength, wordCount, fileSizeError, imgclsVal } = state;
  const v = f?.v || {};
  const errors: ValidationErrors = {};
  const fail = (key: string, detail: any) => { errors[key] = detail; };

  const isEmpty = value == null || value === '' || value === false || (Array.isArray(value) && value.length === 0);
  if (v.required && isEmpty) fail('required', true);

  if (typeof value === 'string' && value) {
    if (f?.subType === 'richtext') {
      if (v.minlength && rawTextLength < v.minlength) fail('minlength', { requiredLength: v.minlength });
      if (v.maxlength && rawTextLength > v.maxlength) fail('maxlength', { requiredLength: v.maxlength });
    }
    if (v.minwords && wordCount < v.minwords) fail('minwords', { requiredWords: v.minwords });
    if (v.maxwords && wordCount > v.maxwords) fail('maxwords', { requiredWords: v.maxwords });
  }

  if (!isEmpty && f?.type === 'number') {
    const num = Number(value);
    const min = toLimit(v.min);
    const max = toLimit(v.max);
    if (Number.isFinite(num)) {
      if (min != null && num < min) fail('min', { min, actual: num });
      if (max != null && num > max) fail('max', { max, actual: num });
    }
  }

  if (!isEmpty && f?.type === 'date' && DATE_RANGE_SUBTYPES.includes(f?.subType)) {
    const ts = toTimestamp(value);
    const minDate = toLimit(v.minDate);
    const maxDate = toLimit(v.maxDate);
    if (ts != null) {
      if (minDate != null && startOfDay(ts) < startOfDay(minDate)) fail('minDate', { minDate, actual: ts });
      if (maxDate != null && startOfDay(ts) > startOfDay(maxDate)) fail('maxDate', { maxDate, actual: ts });
    }
  }

  if (fileSizeError) fail('maxsize', fileSizeError);
  if (value && f?.x?.imgcls && v.imgcls && !imgclsVal) fail('imgcls', { requiredImg: v.imgcls });

  return Object.keys(errors).length > 0 ? errors : null;
}

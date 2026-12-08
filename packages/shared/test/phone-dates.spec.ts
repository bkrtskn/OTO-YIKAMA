import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  businessDaySpan,
  formatTurkishPhone,
  isBusinessDate,
  normalizeTurkishPhone,
  startOfBusinessWeek,
} from '../src';

describe('normalizeTurkishPhone', () => {
  it.each([
    ['0554 498 68 21', '+905544986821'],
    ['554 498 68 21', '+905544986821'],
    ['+90 (554) 498-68-21', '+905544986821'],
    ['905544986821', '+905544986821'],
    ['0212 555 11 22', '+902125551122'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeTurkishPhone(input)).toBe(expected);
  });

  it.each(['', '12345', '0054 498 68 21', '+1 202 555 0101', '01544986821'])(
    'geçersiz: %s',
    (input) => {
      expect(normalizeTurkishPhone(input)).toBeNull();
    },
  );

  it('görüntüleme biçimi', () => {
    expect(formatTurkishPhone('+905544986821')).toBe('0554 498 68 21');
  });
});

describe('iş günü yardımcıları', () => {
  it('geçerli tarih kontrolü', () => {
    expect(isBusinessDate('2026-02-28')).toBe(true);
    expect(isBusinessDate('2026-02-29')).toBe(false);
    expect(isBusinessDate('2026-2-1')).toBe(false);
  });

  it('gün ekleme ay/yıl sınırını geçer', () => {
    expect(addBusinessDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addBusinessDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('aralık uzunluğu dahil sayılır', () => {
    expect(businessDaySpan('2026-11-01', '2026-11-30')).toBe(30);
    expect(businessDaySpan('2026-12-08', '2026-12-08')).toBe(1);
  });

  it('hafta Pazartesi başlar', () => {
    expect(startOfBusinessWeek('2026-12-08')).toBe('2026-12-07'); // Salı → Pazartesi
    expect(startOfBusinessWeek('2026-12-13')).toBe('2026-12-07'); // Pazar → önceki Pazartesi
    expect(startOfBusinessWeek('2026-12-07')).toBe('2026-12-07');
  });
});

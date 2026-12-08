/**
 * Saat dilimi kuralları (bkz. docs/02 §5.1):
 * Veritabanında her şey UTC `timestamptz`. "İş günü" her zaman
 * Europe/Istanbul'a göre hesaplanır.
 */

export const BUSINESS_TIME_ZONE = 'Europe/Istanbul';

const ymdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Bir anın İstanbul'a göre iş günü: "2026-11-26" */
export function toBusinessDate(instant: Date): string {
  return ymdFormatter.format(instant);
}

const dateTimeFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** "26.11.2026 14:05" */
export function formatDateTimeTR(instant: Date | string): string {
  return dateTimeFormatter.format(new Date(instant));
}

/** "26.11.2026" */
export function formatDateTR(instant: Date | string): string {
  return dateFormatter.format(new Date(instant));
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-11-26" biçiminde ve takvimde var olan bir gün mü */
export function isBusinessDate(value: string): boolean {
  const m = YMD.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

/** İş günü aritmetiği: addBusinessDays("2026-11-30", 1) => "2026-12-01" */
export function addBusinessDays(ymd: string, days: number): string {
  if (!isBusinessDate(ymd)) throw new RangeError(`Geçersiz tarih: ${ymd}`);
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** İki iş günü arasındaki gün sayısı (dahil): ("2026-11-01","2026-11-30") => 30 */
export function businessDaySpan(from: string, to: string): number {
  if (!isBusinessDate(from) || !isBusinessDate(to)) throw new RangeError('Geçersiz tarih aralığı');
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Haftanın Pazartesi günü (iş günü cinsinden) */
export function startOfBusinessWeek(ymd: string): string {
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Pazar
  return addBusinessDays(ymd, -((dow + 6) % 7));
}

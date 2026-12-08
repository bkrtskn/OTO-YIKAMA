/**
 * Türkiye telefon numarası normalizasyonu (E.164).
 * "0554 498 68 21" | "554 498 68 21" | "+90 554 498 68 21" | "905544986821" → "+905544986821"
 * Türk numarası olarak yorumlanamazsa null döner.
 */
export function normalizeTurkishPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let national: string;
  if (digits.length === 10) national = digits;
  else if (digits.length === 11 && digits.startsWith('0')) national = digits.slice(1);
  else if (digits.length === 12 && digits.startsWith('90')) national = digits.slice(2);
  else return null;
  // Alan/operatör kodu 0 veya 1 ile başlamaz
  if (!/^[2-9]\d{9}$/.test(national)) return null;
  return `+90${national}`;
}

/** "+905544986821" → "0554 498 68 21" */
export function formatTurkishPhone(e164: string): string {
  const m = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

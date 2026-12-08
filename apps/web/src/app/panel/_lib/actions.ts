'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { parseTRYToKurus } from '@kuzhan/shared';
import { apiSend } from '@/lib/api';

/** Tüm form aksiyonlarının ortak dönüş biçimi (useActionState ile kullanılır) */
export interface ActionState {
  ok: boolean;
  message?: string;
  /** Başarılı işlemden sonra formu sıfırlamak için değişen anahtar */
  nonce?: number;
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.trim() : '';
};
const opt = (fd: FormData, k: string) => str(fd, k) || undefined;

function money(fd: FormData, k: string, label: string): number | ActionState {
  const raw = str(fd, k);
  if (!raw) return { ok: false, message: `${label} girilmelidir.` };
  const v = parseTRYToKurus(raw);
  if (v === null) return { ok: false, message: `${label} geçersiz (ör. 750 veya 750,50).` };
  return v;
}

function fail(res: { error: { message: string } }): ActionState {
  return { ok: false, message: res.error.message };
}

function done(message: string, ...paths: string[]): ActionState {
  for (const p of paths) revalidatePath(p);
  return { ok: true, message, nonce: Date.now() };
}

// ───────────── Araç kabul ve durum ─────────────

export async function createOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let discount = 0;
  if (str(fd, 'discount')) {
    const d = money(fd, 'discount', 'İndirim');
    if (typeof d !== 'number') return d;
    discount = d;
  }
  const res = await apiSend<{ id: string }>('POST', '/orders', {
    plate: str(fd, 'plate'),
    customerName: str(fd, 'customerName'),
    phone: opt(fd, 'phone'),
    vehicleTypeId: str(fd, 'vehicleTypeId') || null,
    brand: opt(fd, 'brand'),
    model: opt(fd, 'model'),
    serviceIds: fd.getAll('serviceIds').filter((v): v is string => typeof v === 'string'),
    manualDiscountKurus: discount,
    settlement: str(fd, 'settlement') === 'ACCOUNT' ? 'ACCOUNT' : 'DIRECT',
    notes: opt(fd, 'notes'),
  });
  if (!res.ok) return fail(res);
  revalidatePath('/panel/araclar');
  redirect(`/panel/araclar/${res.data.id}?yeni=1`);
}

export async function transitionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  const res = await apiSend('POST', `/orders/${id}/transition`, {
    to: str(fd, 'to'),
    reason: opt(fd, 'reason'),
  });
  if (!res.ok) return fail(res);
  return done('Durum güncellendi.', '/panel/araclar', `/panel/araclar/${id}`, '/panel/raporlar');
}

// ───────────── Tahsilat ─────────────

export async function payOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  const amount = money(fd, 'amount', 'Tutar');
  if (typeof amount !== 'number') return amount;
  const res = await apiSend('POST', `/orders/${id}/payments`, {
    paymentMethodId: str(fd, 'paymentMethodId'),
    amountKurus: amount,
    note: opt(fd, 'note'),
    idempotencyKey: opt(fd, 'idempotencyKey'),
  });
  if (!res.ok) return fail(res);
  return done('Ödeme kaydedildi.', '/panel/araclar', `/panel/araclar/${id}`, '/panel/raporlar');
}

export async function refundAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const amount = money(fd, 'amount', 'İade tutarı');
  if (typeof amount !== 'number') return amount;
  const res = await apiSend('POST', `/payments/${str(fd, 'paymentId')}/refunds`, {
    amountKurus: amount,
    note: str(fd, 'note'),
    idempotencyKey: opt(fd, 'idempotencyKey'),
  });
  if (!res.ok) return fail(res);
  return done(
    'İade kaydedildi.',
    '/panel/araclar',
    `/panel/araclar/${str(fd, 'orderId')}`,
    '/panel/cari',
    '/panel/raporlar',
  );
}

export async function payAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'accountId');
  const amount = money(fd, 'amount', 'Tutar');
  if (typeof amount !== 'number') return amount;
  const res = await apiSend('POST', `/accounts/${id}/payments`, {
    paymentMethodId: str(fd, 'paymentMethodId'),
    amountKurus: amount,
    note: opt(fd, 'note'),
    idempotencyKey: opt(fd, 'idempotencyKey'),
  });
  if (!res.ok) return fail(res);
  return done('Cari tahsilat kaydedildi.', '/panel/cari', `/panel/cari/${id}`, '/panel/raporlar');
}

// ───────────── Hizmet ve fiyat ─────────────

export async function createServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const prices: { vehicleTypeId: string | null; priceKurus: number }[] = [];
  for (const [key, value] of fd.entries()) {
    if (!key.startsWith('price:') || typeof value !== 'string' || !value.trim()) continue;
    const kurus = parseTRYToKurus(value);
    if (kurus === null) return { ok: false, message: `Fiyat geçersiz: ${value}` };
    const typeId = key.slice('price:'.length);
    prices.push({ vehicleTypeId: typeId === 'all' ? null : typeId, priceKurus: kurus });
  }
  const res = await apiSend('POST', '/catalog/services', {
    name: str(fd, 'name'),
    description: opt(fd, 'description'),
    durationMinutes: Number(str(fd, 'durationMinutes') || 0),
    prices,
  });
  if (!res.ok) return fail(res);
  return done('Hizmet eklendi.', '/panel/hizmetler', '/panel/araclar/yeni');
}

export async function setPriceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const price = money(fd, 'price', 'Fiyat');
  if (typeof price !== 'number') return price;
  const typeId = str(fd, 'vehicleTypeId');
  const res = await apiSend('POST', `/catalog/services/${str(fd, 'serviceId')}/prices`, {
    vehicleTypeId: typeId === 'all' ? null : typeId,
    priceKurus: price,
  });
  if (!res.ok) return fail(res);
  return done(
    'Fiyat güncellendi. Daha önce kabul edilen araçlar eski fiyatla kalır.',
    '/panel/hizmetler',
    '/panel/araclar/yeni',
  );
}

export async function toggleServiceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await apiSend('PATCH', `/catalog/services/${str(fd, 'serviceId')}`, {
    isActive: str(fd, 'isActive') === 'true',
  });
  if (!res.ok) return fail(res);
  return done('Hizmet güncellendi.', '/panel/hizmetler', '/panel/araclar/yeni');
}

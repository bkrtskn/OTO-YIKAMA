'use client';

import { useMemo, useState } from 'react';
import { formatTRY, parseTRYToKurus } from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import type { Catalog } from '@/lib/types';
import { createOrderAction } from '../../_lib/actions';
import {
  Field,
  FormMessage,
  Input,
  Select,
  SubmitButton,
  Textarea,
  useFormAction,
} from '../../_components/form';

function priceFor(service: Catalog['services'][number], vehicleTypeId: string): number | null {
  const specific = vehicleTypeId
    ? service.prices.find((p) => p.vehicleTypeId === vehicleTypeId)
    : undefined;
  const generic = service.prices.find((p) => p.vehicleTypeId === null);
  return (specific ?? generic)?.priceKurus ?? null;
}

export function NewOrderForm({ catalog }: { catalog: Catalog }) {
  const { state, onSubmit, pending } = useFormAction(createOrderAction);
  const [vehicleTypeId, setVehicleTypeId] = useState(catalog.vehicleTypes[0]?.id ?? '');
  const [selected, setSelected] = useState<string[]>([]);
  const [discount, setDiscount] = useState('');
  const services = catalog.services.filter((s) => s.isActive);

  const subtotal = useMemo(
    () =>
      selected.reduce(
        (sum, id) =>
          sum +
          (priceFor(
            services.find((s) => s.id === id)!,
            vehicleTypeId,
          ) ?? 0),
        0,
      ),
    [selected, services, vehicleTypeId],
  );
  const discountKurus = discount.trim() ? parseTRYToKurus(discount) : 0;
  const total = discountKurus === null ? null : subtotal - discountKurus;

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-3">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Araç ve müşteri</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Plaka" hint="Boşluk veya tire fark etmez: 06 abc 123">
              <Input
                name="plate"
                required
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="34 ABC 123"
                className="text-lg font-semibold uppercase tracking-wider"
              />
            </Field>
            <Field label="Araç tipi">
              <Select
                name="vehicleTypeId"
                value={vehicleTypeId}
                onChange={(e) => setVehicleTypeId(e.target.value)}
              >
                {catalog.vehicleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Müşteri adı">
              <Input
                name="customerName"
                required
                minLength={2}
                autoComplete="off"
                placeholder="Ad Soyad / Firma"
              />
            </Field>
            <Field label="Telefon" hint="Aynı telefonla gelen müşteri otomatik eşleşir.">
              <Input
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="05xx xxx xx xx"
              />
            </Field>
            <Field label="Marka (isteğe bağlı)">
              <Input name="brand" autoComplete="off" />
            </Field>
            <Field label="Model (isteğe bağlı)">
              <Input name="model" autoComplete="off" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Hizmetler</CardTitle>
          </CardHeader>
          <CardContent>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">Hizmet seçin</legend>
              {services.map((s) => {
                const price = priceFor(s, vehicleTypeId);
                const checked = selected.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={cn(
                      'flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                      checked ? 'border-brand bg-brand-soft' : 'border-slate-200 hover:bg-slate-50',
                      price === null && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        name="serviceIds"
                        value={s.id}
                        checked={checked}
                        disabled={price === null}
                        onChange={() => toggle(s.id)}
                        className="size-5 accent-[var(--color-brand)]"
                      />
                      <span>
                        <span className="font-medium text-slate-900">{s.name}</span>
                        <span className="block text-xs text-slate-500">{s.durationMinutes} dk</span>
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">
                      {price === null ? 'Fiyat yok' : formatTRY(price)}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Ödeme şekli</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="radio"
                name="settlement"
                value="DIRECT"
                defaultChecked
                className="mt-0.5 size-5"
              />
              <span>
                <span className="font-medium">Peşin / teslimde</span>
                <span className="block text-slate-500">
                  Ödeme araç detayından alınır (nakit, kart, havale).
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="radio" name="settlement" value="ACCOUNT" className="mt-0.5 size-5" />
              <span>
                <span className="font-medium">Cariye yaz (veresiye)</span>
                <span className="block text-slate-500">
                  Teslimde müşterinin cari hesabına borç yazılır.
                </span>
              </span>
            </label>
            <Field label="İndirim (TL, isteğe bağlı)">
              <Input
                name="discount"
                inputMode="decimal"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label="Not (isteğe bağlı)">
              <Textarea name="notes" maxLength={500} />
            </Field>
          </CardContent>
        </Card>

        <Card className="lg:sticky lg:top-6">
          <CardContent className="flex flex-col gap-3">
            <dl className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Hizmet toplamı</dt>
                <dd className="tabular-nums">{formatTRY(subtotal)}</dd>
              </div>
              {discountKurus !== null && discountKurus > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">İndirim</dt>
                  <dd className="tabular-nums">−{formatTRY(discountKurus)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
                <dt>Toplam</dt>
                <dd className="tabular-nums">
                  {total === null || total < 0 ? '—' : formatTRY(total)}
                </dd>
              </div>
            </dl>
            <FormMessage state={state} />
            <SubmitButton size="lg" className="w-full" pending={pending}>
              Aracı kabul et
            </SubmitButton>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}

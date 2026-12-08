'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatTRY, parseTRYToKurus } from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Notice, Select, Textarea } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/panel/page-header';
import { SaveButton } from '@/components/yonetim/ui';
import { cn } from '@/lib/cn';
import { RuleError, createOrder, currentPrice, type Settlement } from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function NewVehiclePage() {
  const { state, run } = useStore();
  const router = useRouter();
  const [vehicleTypeId, setVehicleTypeId] = useState(state.vehicleTypes[0]?.id ?? '');
  const [selected, setSelected] = useState<string[]>([]);
  const [discount, setDiscount] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const services = state.services.filter((s) => s.isActive);

  const priceOf = (id: string) => {
    const sv = services.find((s) => s.id === id);
    return sv ? (currentPrice(sv, vehicleTypeId || null)?.priceKurus ?? null) : null;
  };
  const subtotal = selected.reduce((a, id) => a + (priceOf(id) ?? 0), 0);
  const discountKurus = discount.trim() ? parseTRYToKurus(discount) : 0;
  const total = discountKurus === null ? null : subtotal - discountKurus;

  if (services.length === 0) {
    return (
      <>
        <PageHeader title="Araç girişi" />
        <Card>
          <CardContent className="text-sm text-slate-600">
            Henüz hizmet tanımlanmamış. Önce{' '}
            <Link href="/yonetim/hizmetler" className="font-medium text-brand hover:underline">
              Hizmetler ve fiyatlar
            </Link>{' '}
            ekranından en az bir hizmet ekleyin.
          </CardContent>
        </Card>
      </>
    );
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? '');
    setPending(true);
    let newId = '';
    const r = await run((s) => {
      const res = createOrder(s, {
        plate: get('plate'),
        customerName: get('customerName'),
        phone: get('phone'),
        vehicleTypeId: vehicleTypeId || null,
        brandModel: get('brandModel'),
        serviceIds: selected,
        discount,
        settlement: (get('settlement') as Settlement) || 'DIRECT',
        notes: get('notes'),
      });
      newId = res.orderId;
      return res.state;
    });
    setPending(false);
    if (!r.ok) return setError(r.message);
    if (!newId) return setError(new RuleError('Kayıt oluşturulamadı.').message);
    router.push(`/yonetim/arac?id=${newId}&yeni=1`);
  };

  return (
    <>
      <PageHeader
        title="Araç girişi"
        description="Plaka, müşteri ve hizmetleri girin. Fiyat araç tipine göre otomatik hesaplanır."
      />
      <form onSubmit={submit} className="grid gap-4 lg:grid-cols-3">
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
                <Select value={vehicleTypeId} onChange={(e) => setVehicleTypeId(e.target.value)}>
                  {state.vehicleTypes.map((t) => (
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
              <Field
                label="Telefon (isteğe bağlı)"
                hint="Aynı telefonla gelen müşteri otomatik eşleşir."
              >
                <Input
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="05xx xxx xx xx"
                />
              </Field>
              <Field label="Marka / model (isteğe bağlı)" className="sm:col-span-2">
                <Input name="brandModel" autoComplete="off" />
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
                  const price = priceOf(s.id);
                  const checked = selected.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={cn(
                        'flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                        checked
                          ? 'border-brand bg-brand-soft'
                          : 'border-slate-200 hover:bg-slate-50',
                        price === null && 'cursor-not-allowed opacity-50',
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={price === null}
                          onChange={() =>
                            setSelected((c) =>
                              c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id],
                            )
                          }
                          className="size-5 accent-[var(--color-brand)]"
                        />
                        <span>
                          <span className="font-medium text-slate-900">{s.name}</span>
                          <span className="block text-xs text-slate-500">
                            {s.durationMinutes} dk
                          </span>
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
              <Notice ok={false} message={error} />
              <SaveButton pending={pending} size="lg" className="w-full">
                Aracı kabul et
              </SaveButton>
            </CardContent>
          </Card>
        </div>
      </form>
    </>
  );
}

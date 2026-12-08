'use client';

import { useState, type FormEvent } from 'react';
import { formatTRY } from '@kuzhan/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Notice, Select } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/panel/page-header';
import { SaveButton, useRun } from '@/components/yonetim/ui';
import {
  addService,
  currentPrice,
  setServiceActive,
  setServicePrice,
  type Service,
} from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function ServicesPage() {
  const { state } = useStore();
  const typeName = (id: string | null) =>
    id ? (state.vehicleTypes.find((t) => t.id === id)?.name ?? '?') : 'Tüm araç tipleri';

  return (
    <>
      <PageHeader
        title="Hizmetler ve fiyatlar"
        description="Fiyat değiştiğinde eski araç kayıtları kendi fiyatıyla kalır; yeni fiyat sadece yeni girişlere uygulanır."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {state.services.length === 0 && (
            <Card>
              <CardContent className="text-sm text-slate-500">
                Henüz hizmet yok. Sağdaki formdan ilk hizmeti ekleyin.
              </CardContent>
            </Card>
          )}
          {state.services.map((s) => {
            const live = [null, ...state.vehicleTypes.map((t) => t.id)]
              .map((id) => ({
                id,
                p: currentPrice(
                  { ...s, prices: s.prices.filter((x) => x.vehicleTypeId === id) },
                  id,
                ),
              }))
              .filter((x) => x.p);
            return (
              <Card key={s.id} className={s.isActive ? undefined : 'opacity-60'}>
                <CardHeader>
                  <div>
                    <CardTitle>
                      {s.name} {!s.isActive && <Badge className="ml-1">Pasif</Badge>}
                    </CardTitle>
                    <p className="text-xs text-slate-500">{s.durationMinutes} dk</p>
                  </div>
                  <ToggleButton service={s} />
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <ul className="flex flex-wrap gap-2 text-sm">
                    {live.map(({ id, p }) => (
                      <li key={id ?? 'all'} className="rounded-lg bg-slate-100 px-2.5 py-1">
                        {typeName(id)}:{' '}
                        <strong className="tabular-nums">{formatTRY(p!.priceKurus)}</strong>
                      </li>
                    ))}
                  </ul>
                  <PriceForm serviceId={s.id} />
                </CardContent>
              </Card>
            );
          })}
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Yeni hizmet</CardTitle>
          </CardHeader>
          <CardContent>
            <NewServiceForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function NewServiceForm() {
  const { state } = useStore();
  const { exec, result, pending } = useRun();
  const [formKey, setFormKey] = useState(0);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const ok = await exec(
      (s) =>
        addService(s, {
          name: String(fd.get('name') ?? ''),
          durationMinutes: Number(fd.get('duration') ?? 0),
          prices: [
            { vehicleTypeId: null, price: String(fd.get('price:all') ?? '') },
            ...s.vehicleTypes.map((t) => ({
              vehicleTypeId: t.id,
              price: String(fd.get(`price:${t.id}`) ?? ''),
            })),
          ],
        }),
      'Hizmet eklendi.',
    );
    if (ok) setFormKey((k) => k + 1);
  };
  return (
    <form key={formKey} onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Hizmet adı">
        <Input name="name" required minLength={2} maxLength={80} placeholder="Dış yıkama" />
      </Field>
      <Field label="Süre (dakika)">
        <Input name="duration" type="number" min={1} max={600} required defaultValue={30} />
      </Field>
      <Field label="Fiyat · tüm araç tipleri (TL)" hint="Tipe özel fiyat girilmezse bu kullanılır.">
        <Input name="price:all" inputMode="decimal" placeholder="500" />
      </Field>
      {state.vehicleTypes.map((t) => (
        <Field key={t.id} label={`Fiyat · ${t.name} (isteğe bağlı)`}>
          <Input name={`price:${t.id}`} inputMode="decimal" />
        </Field>
      ))}
      {result && <Notice ok={result.ok} message={result.message} />}
      <SaveButton pending={pending}>Hizmeti ekle</SaveButton>
    </form>
  );
}

function PriceForm({ serviceId }: { serviceId: string }) {
  const { state } = useStore();
  const { exec, result, pending } = useRun();
  const [formKey, setFormKey] = useState(0);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const typeId = String(fd.get('typeId'));
    const ok = await exec(
      (s) =>
        setServicePrice(
          s,
          serviceId,
          typeId === 'all' ? null : typeId,
          String(fd.get('price') ?? ''),
        ),
      'Fiyat güncellendi. Daha önce kabul edilen araçlar eski fiyatla kalır.',
    );
    if (ok) setFormKey((k) => k + 1);
  };
  return (
    <form key={formKey} onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Araç tipi" className="min-w-40 flex-1">
          <Select name="typeId" defaultValue="all" className="h-9">
            <option value="all">Tüm araç tipleri</option>
            {state.vehicleTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Yeni fiyat (TL)" className="w-32">
          <Input name="price" inputMode="decimal" required className="h-9" />
        </Field>
        <SaveButton size="sm" variant="secondary" pending={pending}>
          Fiyatı değiştir
        </SaveButton>
      </div>
      {result && <Notice ok={result.ok} message={result.message} />}
    </form>
  );
}

function ToggleButton({ service }: { service: Service }) {
  const { exec, pending } = useRun();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => void exec((s) => setServiceActive(s, service.id, !service.isActive))}
    >
      {service.isActive ? 'Pasif yap' : 'Aktif yap'}
    </Button>
  );
}

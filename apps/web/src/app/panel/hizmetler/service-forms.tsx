'use client';

import type { Catalog } from '@/lib/types';
import { createServiceAction, setPriceAction, toggleServiceAction } from '../_lib/actions';
import {
  Field,
  FormMessage,
  Input,
  Select,
  SubmitButton,
  useFormAction,
} from '../_components/form';

export function NewServiceForm({ vehicleTypes }: { vehicleTypes: Catalog['vehicleTypes'] }) {
  const { state, onSubmit, pending } = useFormAction(createServiceAction);
  return (
    <form key={state.nonce} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Field label="Hizmet adı">
        <Input name="name" required minLength={2} maxLength={80} placeholder="Dış yıkama" />
      </Field>
      <Field label="Süre (dakika)">
        <Input name="durationMinutes" type="number" min={1} max={600} required defaultValue={30} />
      </Field>
      <Field label="Fiyat · tüm araç tipleri (TL)" hint="Tipe özel fiyat girilmezse bu kullanılır.">
        <Input name="price:all" inputMode="decimal" placeholder="500" />
      </Field>
      {vehicleTypes.map((t) => (
        <Field key={t.id} label={`Fiyat · ${t.name} (isteğe bağlı)`}>
          <Input name={`price:${t.id}`} inputMode="decimal" />
        </Field>
      ))}
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Hizmeti ekle</SubmitButton>
    </form>
  );
}

export function PriceForm({
  serviceId,
  vehicleTypes,
}: {
  serviceId: string;
  vehicleTypes: Catalog['vehicleTypes'];
}) {
  const { state, onSubmit, pending } = useFormAction(setPriceAction);
  return (
    <form key={state.nonce} onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="serviceId" value={serviceId} />
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Araç tipi" className="min-w-40 flex-1">
          <Select name="vehicleTypeId" defaultValue="all" className="h-9">
            <option value="all">Tüm araç tipleri</option>
            {vehicleTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Yeni fiyat (TL)" className="w-32">
          <Input name="price" inputMode="decimal" required className="h-9" />
        </Field>
        <SubmitButton size="sm" variant="secondary" pending={pending}>
          Fiyatı değiştir
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function ToggleServiceButton({
  serviceId,
  isActive,
}: {
  serviceId: string;
  isActive: boolean;
}) {
  const { state, onSubmit, pending } = useFormAction(toggleServiceAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-end gap-1">
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="isActive" value={String(!isActive)} />
      <SubmitButton size="sm" variant="ghost" pending={pending}>
        {isActive ? 'Pasif yap' : 'Aktif yap'}
      </SubmitButton>
      {!state.ok && <FormMessage state={state} />}
    </form>
  );
}

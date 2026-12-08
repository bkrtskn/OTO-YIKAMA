'use client';

import { useState } from 'react';
import { formatTRY } from '@kuzhan/shared';
import type { Catalog, OrderStatusCode } from '@/lib/types';
import { payOrderAction, refundAction, transitionAction } from '../../_lib/actions';
import {
  Field,
  FormMessage,
  Input,
  Select,
  SubmitButton,
  IdempotencyField,
  useFormAction,
} from '../../_components/form';
import { TRANSITION_ACTION_LABELS } from '../../_components/status';

const kurusToInput = (k: number) => (k / 100).toFixed(2).replace('.', ',');

export function TransitionPanel({
  orderId,
  allowed,
  unpaidKurus,
  hasPayments,
}: {
  orderId: string;
  allowed: { to: OrderStatusCode; requiresReason: boolean }[];
  unpaidKurus: number;
  hasPayments: boolean;
}) {
  const { state, onSubmit, pending } = useFormAction(transitionAction);
  const [reasonFor, setReasonFor] = useState<OrderStatusCode | null>(null);
  const simple = allowed.filter((a) => !a.requiresReason);
  const withReason = allowed.filter((a) => a.requiresReason);

  return (
    <div className="flex flex-col gap-3">
      {simple.map((a) => (
        <form key={a.to} onSubmit={onSubmit}>
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="to" value={a.to} />
          <SubmitButton
            size="lg"
            className="w-full"
            variant={a.to === 'DELIVERED' ? 'primary' : 'secondary'}
            pending={pending}
          >
            {TRANSITION_ACTION_LABELS[a.to]}
          </SubmitButton>
          {a.to === 'DELIVERED' && unpaidKurus > 0 && (
            <p className="mt-1.5 text-xs text-amber-700">
              {formatTRY(unpaidKurus)} ödenmedi; teslimde bekleyen alacak olarak kalır.
            </p>
          )}
        </form>
      ))}

      {withReason.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {withReason.map((a) => (
            <button
              key={a.to}
              type="button"
              onClick={() => setReasonFor(reasonFor === a.to ? null : a.to)}
              className="text-sm font-medium text-slate-600 underline-offset-2 hover:underline"
            >
              {a.to === 'WASHING' ? 'Yeniden işleme al' : TRANSITION_ACTION_LABELS[a.to]}
            </button>
          ))}
        </div>
      )}

      {reasonFor && (
        <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="to" value={reasonFor} />
          {reasonFor === 'CANCELLED' && hasPayments && (
            <p className="text-xs text-rose-700">
              Ödemesi alınmış araç iptal edilemez; önce ödemeyi iade edin.
            </p>
          )}
          <Field label="Gerekçe">
            <Input name="reason" required minLength={3} maxLength={300} autoFocus />
          </Field>
          <SubmitButton
            variant={reasonFor === 'CANCELLED' ? 'danger' : 'secondary'}
            pending={pending}
          >
            {reasonFor === 'CANCELLED' ? 'İptali onayla' : 'Onayla'}
          </SubmitButton>
        </form>
      )}
      <FormMessage state={state} />
    </div>
  );
}

export function PaymentForm({
  orderId,
  remainingKurus,
  methods,
}: {
  orderId: string;
  remainingKurus: number;
  methods: Catalog['paymentMethods'];
}) {
  const { state, onSubmit, pending } = useFormAction(payOrderAction);
  return (
    <form
      key={state.nonce}
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3"
    >
      <p className="text-sm font-medium">Ödeme al · kalan {formatTRY(remainingKurus)}</p>
      <input type="hidden" name="orderId" value={orderId} />
      <IdempotencyField />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tutar (TL)">
          <Input
            name="amount"
            inputMode="decimal"
            required
            defaultValue={kurusToInput(remainingKurus)}
          />
        </Field>
        <Field label="Yöntem">
          <Select name="paymentMethodId" required>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Ödemeyi kaydet</SubmitButton>
    </form>
  );
}

export function RefundForm({
  orderId,
  paymentId,
  maxKurus,
}: {
  orderId: string;
  paymentId: string;
  maxKurus: number;
}) {
  const { state, onSubmit, pending } = useFormAction(refundAction);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-medium text-slate-500 hover:underline"
      >
        İade et
      </button>
    );
  }
  return (
    <form
      key={state.nonce}
      onSubmit={onSubmit}
      className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <IdempotencyField />
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={`İade tutarı (en fazla ${formatTRY(maxKurus)})`}>
          <Input name="amount" inputMode="decimal" required defaultValue={kurusToInput(maxKurus)} />
        </Field>
        <Field label="Gerekçe">
          <Input name="note" required minLength={3} maxLength={300} />
        </Field>
      </div>
      <FormMessage state={state} />
      <div className="flex gap-2">
        <SubmitButton variant="danger" size="sm" pending={pending}>
          İadeyi kaydet
        </SubmitButton>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-slate-500 hover:underline"
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

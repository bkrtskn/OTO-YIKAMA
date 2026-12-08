'use client';

import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  allowedNextStatuses,
  formatDateTimeTR,
  formatTRY,
  formatTurkishPhone,
  getTransitionRule,
  type OrderStatus,
} from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Notice, Select } from '@/components/ui/form-controls';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/panel/page-header';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
  TRANSITION_ACTION_LABELS,
} from '@/components/ops/status';
import { SaveButton, kurusToInput, useRun } from '@/components/yonetim/ui';
import {
  payOrder,
  paymentStatusOf,
  refundPayment,
  refundableOf,
  transitionOrder,
  type Order,
} from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function VehicleDetailPage() {
  return (
    <Suspense>
      <Detail />
    </Suspense>
  );
}

function Detail() {
  const { state } = useStore();
  const sp = useSearchParams();
  const o = state.orders.find((x) => x.id === sp.get('id'));
  if (!o) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Kayıt bulunamadı.{' '}
          <Link href="/yonetim/araclar" className="font-medium text-brand hover:underline">
            Araç listesine dön
          </Link>
        </CardContent>
      </Card>
    );
  }
  const customer = state.customers.find((c) => c.id === o.customerId);
  const typeName = state.vehicleTypes.find((t) => t.id === o.vehicleTypeId)?.name;
  const payments = state.payments
    .filter((p) => p.orderId === o.id)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const remaining = o.settlement === 'ACCOUNT' ? 0 : o.totalKurus - o.paidKurus;
  const canPay = o.settlement === 'DIRECT' && o.status !== 'CANCELLED' && remaining > 0;
  const methodName = (id: string) => state.paymentMethods.find((m) => m.id === id)?.name ?? '?';

  return (
    <>
      <Link
        href="/yonetim/araclar"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Araç giriş / çıkış
      </Link>
      <PageHeader
        title={o.plateDisplay}
        description={`Kayıt ${o.orderNo} · ${o.customerName}${typeName ? ` · ${typeName}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={paymentStatusOf(o)} settlement={o.settlement} />
          </div>
        }
      />
      {sp.get('yeni') && o.status === 'WAITING' && (
        <p
          role="status"
          className="mb-4 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="size-5" aria-hidden /> Araç kabul edildi. Peşin ödeme varsa
          aşağıdan alabilirsiniz.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Hizmetler ve tutar</CardTitle>
            </CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <tbody>
                  {o.items.map((i) => (
                    <tr key={i.serviceId} className="border-b border-slate-100">
                      <td className="py-2">{i.name}</td>
                      <td className="py-2 text-right tabular-nums text-slate-500">
                        {i.discountKurus > 0 && <s>{formatTRY(i.unitPriceKurus)}</s>}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatTRY(i.lineTotalKurus)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="mt-3 flex flex-col gap-1 text-sm">
                {o.discountKurus > 0 && (
                  <Row label="İndirim" value={`−${formatTRY(o.discountKurus)}`} />
                )}
                <Row label="Toplam" value={formatTRY(o.totalKurus)} strong />
                {o.settlement === 'DIRECT' ? (
                  <>
                    <Row label="Ödenen" value={formatTRY(o.paidKurus)} />
                    <Row label="Kalan" value={formatTRY(remaining)} strong={remaining > 0} />
                  </>
                ) : (
                  <p className="mt-1 text-slate-600">
                    Cariye yazılır
                    {o.status === 'DELIVERED'
                      ? ' (borç kaydedildi)'
                      : ' (teslimde borç kaydedilir)'}
                    .{' '}
                    <Link
                      href={`/yonetim/cari/hesap?id=${o.customerId}`}
                      className="font-medium text-brand hover:underline"
                    >
                      Cari hesaba git
                    </Link>
                  </p>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Ödemeler</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500">Henüz ödeme yok.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-slate-100 text-sm">
                  {payments.map((p) => {
                    const refundable = refundableOf(state, p.id);
                    return (
                      <li key={p.id} className="flex flex-col gap-2 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            <span className="font-medium">
                              {p.type === 'REFUND' ? 'İade' : 'Ödeme'}
                            </span>{' '}
                            · {methodName(p.methodId)}
                            <span className="block text-xs text-slate-500">
                              {formatDateTimeTR(p.receivedAt)}
                              {p.note && ` · ${p.note}`}
                            </span>
                          </span>
                          <span
                            className={
                              p.type === 'REFUND'
                                ? 'tabular-nums text-rose-700'
                                : 'font-semibold tabular-nums'
                            }
                          >
                            {p.type === 'REFUND' ? '−' : ''}
                            {formatTRY(p.amountKurus)}
                          </span>
                        </div>
                        {p.type === 'PAYMENT' && refundable > 0 && (
                          <RefundForm paymentId={p.id} maxKurus={refundable} />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {canPay && <PaymentForm order={o} remaining={remaining} />}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          {allowedNextStatuses(o.status).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Durum</CardTitle>
              </CardHeader>
              <CardContent>
                <TransitionPanel order={o} unpaid={remaining} />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Bilgiler</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-2 text-sm">
                <Row label="Müşteri" value={o.customerName} />
                {customer?.phoneE164 && (
                  <Row
                    label="Telefon"
                    value={
                      <a href={`tel:${customer.phoneE164}`} className="text-brand hover:underline">
                        {formatTurkishPhone(customer.phoneE164)}
                      </a>
                    }
                  />
                )}
                {o.brandModel && <Row label="Araç" value={o.brandModel} />}
                <Row label="Giriş" value={formatDateTimeTR(o.acceptedAt)} />
                {o.deliveredAt && <Row label="Çıkış" value={formatDateTimeTR(o.deliveredAt)} />}
                {o.cancelledAt && <Row label="İptal" value={formatDateTimeTR(o.cancelledAt)} />}
                {o.cancelReason && <Row label="İptal nedeni" value={o.cancelReason} />}
                {o.notes && <Row label="Not" value={o.notes} />}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Geçmiş</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-3 border-l border-slate-200 pl-4 text-sm">
                {o.history.map((h, i) => (
                  <li key={i}>
                    <p className="font-medium text-slate-900">{ORDER_STATUS_LABELS[h.to]}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateTimeTR(h.at)}
                      {h.reason && ` · ${h.reason}`}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className={strong ? 'text-right font-semibold tabular-nums' : 'text-right tabular-nums'}>
        {value}
      </dd>
    </div>
  );
}

function TransitionPanel({ order, unpaid }: { order: Order; unpaid: number }) {
  const { exec, result, pending } = useRun();
  const [reasonFor, setReasonFor] = useState<OrderStatus | null>(null);
  const next = allowedNextStatuses(order.status);
  const simple = next.filter((to) => !getTransitionRule(order.status, to)!.requiresReason);
  const withReason = next.filter((to) => getTransitionRule(order.status, to)!.requiresReason);

  const submitReason = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
    if (await exec((s) => transitionOrder(s, order.id, reasonFor!, reason), 'Durum güncellendi.'))
      setReasonFor(null);
  };

  return (
    <div className="flex flex-col gap-3">
      {simple.map((to) => (
        <div key={to}>
          <Button
            size="lg"
            className="w-full"
            variant={to === 'DELIVERED' ? 'primary' : 'secondary'}
            disabled={pending}
            onClick={() => void exec((s) => transitionOrder(s, order.id, to), 'Durum güncellendi.')}
          >
            {TRANSITION_ACTION_LABELS[to]}
          </Button>
          {to === 'DELIVERED' && unpaid > 0 && (
            <p className="mt-1.5 text-xs text-amber-700">
              {formatTRY(unpaid)} ödenmedi; teslimde bekleyen alacak olarak kalır.
            </p>
          )}
        </div>
      ))}
      {withReason.length > 0 && (
        <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-3">
          {withReason.map((to) => (
            <button
              key={to}
              type="button"
              onClick={() => setReasonFor(reasonFor === to ? null : to)}
              className="text-sm font-medium text-slate-600 underline-offset-2 hover:underline"
            >
              {to === 'WASHING' ? 'Yeniden işleme al' : TRANSITION_ACTION_LABELS[to]}
            </button>
          ))}
        </div>
      )}
      {reasonFor && (
        <form onSubmit={submitReason} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
          {reasonFor === 'CANCELLED' && order.paidKurus > 0 && (
            <p className="text-xs text-rose-700">
              Ödemesi alınmış araç iptal edilemez; önce ödemeyi iade edin.
            </p>
          )}
          <Field label="Gerekçe">
            <Input name="reason" required minLength={3} maxLength={300} autoFocus />
          </Field>
          <SaveButton
            pending={pending}
            variant={reasonFor === 'CANCELLED' ? 'danger' : 'secondary'}
          >
            {reasonFor === 'CANCELLED' ? 'İptali onayla' : 'Onayla'}
          </SaveButton>
        </form>
      )}
      {result && <Notice ok={result.ok} message={result.message} />}
    </div>
  );
}

function PaymentForm({ order, remaining }: { order: Order; remaining: number }) {
  const { state } = useStore();
  const { exec, result, pending } = useRun();
  const [formKey, setFormKey] = useState(0);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (
      await exec(
        (s) => payOrder(s, order.id, String(fd.get('methodId')), String(fd.get('amount'))),
        'Ödeme kaydedildi.',
      )
    ) {
      setFormKey((k) => k + 1);
    }
  };
  return (
    <form
      key={formKey}
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3"
    >
      <p className="text-sm font-medium">Ödeme al · kalan {formatTRY(remaining)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tutar (TL)">
          <Input
            name="amount"
            inputMode="decimal"
            required
            defaultValue={kurusToInput(remaining)}
          />
        </Field>
        <Field label="Yöntem">
          <Select name="methodId" required>
            {state.paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {result && <Notice ok={result.ok} message={result.message} />}
      <SaveButton pending={pending}>Ödemeyi kaydet</SaveButton>
    </form>
  );
}

function RefundForm({ paymentId, maxKurus }: { paymentId: string; maxKurus: number }) {
  const { exec, result, pending } = useRun();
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
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (
      await exec(
        (s) => refundPayment(s, paymentId, String(fd.get('amount')), String(fd.get('note'))),
        'İade kaydedildi.',
      )
    )
      setOpen(false);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={`İade tutarı (en fazla ${formatTRY(maxKurus)})`}>
          <Input name="amount" inputMode="decimal" required defaultValue={kurusToInput(maxKurus)} />
        </Field>
        <Field label="Gerekçe">
          <Input name="note" required minLength={3} maxLength={300} />
        </Field>
      </div>
      {result && <Notice ok={result.ok} message={result.message} />}
      <div className="flex gap-2">
        <SaveButton variant="danger" size="sm" pending={pending}>
          İadeyi kaydet
        </SaveButton>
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

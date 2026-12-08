import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  formatDateTimeTR,
  formatTRY,
  formatTurkishPhone,
} from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { Catalog, OrderDetail } from '@/lib/types';
import { OrderStatusBadge, PaymentStatusBadge } from '../../_components/status';
import { PaymentForm, RefundForm, TransitionPanel } from './order-actions';

export const metadata = { title: 'Araç detayı' };

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ yeni?: string }>;
}) {
  const { id } = await params;
  const { yeni } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [res, catalog] = await Promise.all([
    apiGet<OrderDetail>(`/orders/${id}`),
    apiGet<Catalog>('/catalog'),
  ]);
  if (!res.ok) {
    if (res.error.status === 404) notFound();
    return <ApiErrorState error={res.error} />;
  }
  const o = res.data;
  const canPay = o.settlement === 'DIRECT' && o.status !== 'CANCELLED' && o.remainingKurus > 0;

  return (
    <>
      <Link
        href="/panel/araclar"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Araç giriş / çıkış
      </Link>
      <PageHeader
        title={o.plate}
        description={`Kayıt ${o.orderNo} · ${o.customerName}${o.vehicleType ? ` · ${o.vehicleType.name}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={o.paymentStatus} settlement={o.settlement} />
          </div>
        }
      />

      {yeni && (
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
                    <tr key={i.id} className="border-b border-slate-100">
                      <td className="py-2">{i.serviceName}</td>
                      <td className="py-2 text-right tabular-nums text-slate-500">
                        {i.discountKurus > 0 && (
                          <s className="mr-2">{formatTRY(i.unitPriceKurus)}</s>
                        )}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatTRY(i.lineTotalKurus)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="mt-3 flex flex-col gap-1 text-sm">
                {o.manualDiscountKurus > 0 && (
                  <Row label="İndirim" value={`−${formatTRY(o.manualDiscountKurus)}`} />
                )}
                <Row label="Toplam" value={formatTRY(o.totalKurus)} strong />
                {o.settlement === 'DIRECT' ? (
                  <>
                    <Row label="Ödenen" value={formatTRY(o.paidKurus)} />
                    <Row
                      label="Kalan"
                      value={formatTRY(o.remainingKurus)}
                      strong={o.remainingKurus > 0}
                    />
                  </>
                ) : (
                  <p className="mt-1 text-slate-600">
                    Cariye yazılır
                    {o.status === 'DELIVERED'
                      ? ' (borç kaydedildi)'
                      : ' (teslimde borç kaydedilir)'}
                    .{' '}
                    {o.customer.accountId && (
                      <Link
                        href={`/panel/cari/${o.customer.accountId}`}
                        className="font-medium text-brand hover:underline"
                      >
                        Cari hesaba git
                      </Link>
                    )}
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
              {o.payments.length === 0 ? (
                <p className="text-sm text-slate-500">Henüz ödeme yok.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-slate-100 text-sm">
                  {o.payments.map((p) => (
                    <li key={p.id} className="flex flex-col gap-2 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          <span className="font-medium">
                            {p.type === 'REFUND' ? 'İade' : 'Ödeme'}
                          </span>{' '}
                          · {p.methodName}
                          <span className="block text-xs text-slate-500">
                            {formatDateTimeTR(p.receivedAt)}
                            {p.note && ` · ${p.note}`}
                          </span>
                        </span>
                        <span
                          className={
                            p.type === 'REFUND'
                              ? 'tabular-nums text-rose-700'
                              : 'tabular-nums font-semibold'
                          }
                        >
                          {p.type === 'REFUND' ? '−' : ''}
                          {formatTRY(p.amountKurus)}
                        </span>
                      </div>
                      {p.type === 'PAYMENT' && p.refundableKurus > 0 && (
                        <RefundForm orderId={o.id} paymentId={p.id} maxKurus={p.refundableKurus} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canPay && catalog.ok && (
                <PaymentForm
                  orderId={o.id}
                  remainingKurus={o.remainingKurus}
                  methods={catalog.data.paymentMethods}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          {o.allowedNext.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Durum</CardTitle>
              </CardHeader>
              <CardContent>
                <TransitionPanel
                  orderId={o.id}
                  allowed={o.allowedNext}
                  unpaidKurus={o.settlement === 'DIRECT' ? o.remainingKurus : 0}
                  hasPayments={o.paidKurus > 0}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Bilgiler</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-2 text-sm">
                <Row label="Müşteri" value={o.customer.fullName} />
                {o.customer.phoneE164 && (
                  <Row
                    label="Telefon"
                    value={
                      <a
                        href={`tel:${o.customer.phoneE164}`}
                        className="text-brand hover:underline"
                      >
                        {formatTurkishPhone(o.customer.phoneE164)}
                      </a>
                    }
                  />
                )}
                {(o.vehicle.brand || o.vehicle.model) && (
                  <Row
                    label="Araç"
                    value={[o.vehicle.brand, o.vehicle.model].filter(Boolean).join(' ')}
                  />
                )}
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
                {o.history.map((h) => (
                  <li key={h.id}>
                    <p className="font-medium text-slate-900">{ORDER_STATUS_LABELS[h.toStatus]}</p>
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

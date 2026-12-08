'use client';

import Link from 'next/link';
import { Car, Plus } from 'lucide-react';
import { formatTRY, toBusinessDate } from '@kuzhan/shared';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/panel/page-header';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
  TRANSITION_ACTION_LABELS,
} from '@/components/ops/status';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form-controls';
import { timeTR, useRun, ymdTR } from '@/components/yonetim/ui';
import { allowedNextStatuses } from '@kuzhan/shared';
import { isActive, paymentStatusOf, transitionOrder, type Order } from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function BoardPage() {
  const { state } = useStore();
  const today = toBusinessDate(new Date());
  const active = state.orders
    .filter(isActive)
    .sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt));
  const closedToday = state.orders
    .filter((o) => {
      const at = o.deliveredAt ?? o.cancelledAt;
      return !isActive(o) && at && toBusinessDate(new Date(at)) === today;
    })
    .sort((a, b) =>
      (b.deliveredAt ?? b.cancelledAt ?? '').localeCompare(a.deliveredAt ?? a.cancelledAt ?? ''),
    );
  const delivered = closedToday.filter((o) => o.status === 'DELIVERED').length;
  const typeName = (id: string | null) => state.vehicleTypes.find((t) => t.id === id)?.name;

  return (
    <>
      <PageHeader
        title="Araç giriş / çıkış"
        description={`${ymdTR(today)} · içeride ${active.length} araç · bugün çıkan ${delivered}`}
        actions={
          <ButtonLink href="/yonetim/arac-girisi" size="lg">
            <Plus className="size-5" aria-hidden /> Araç girişi
          </ButtonLink>
        }
      />

      <section aria-labelledby="iceride" className="mb-8">
        <h2
          id="iceride"
          className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500"
        >
          İçerideki araçlar
        </h2>
        {active.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <Car className="size-10 text-slate-300" aria-hidden />
              <p className="text-sm text-slate-500">Şu an içeride araç yok.</p>
              <ButtonLink href="/yonetim/arac-girisi" variant="secondary">
                Araç kabul et
              </ButtonLink>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {active.map((o) => (
              <ActiveCard key={o.id} order={o} typeName={typeName(o.vehicleTypeId)} />
            ))}
          </div>
        )}
      </section>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Bugün çıkan / iptal edilen</CardTitle>
            <CardDescription>Geçmiş günler için Raporlar ekranını kullanın.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {closedToday.length === 0 ? (
            <p className="text-sm text-slate-500">Bugün henüz çıkış yok.</p>
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Plaka</th>
                    <th className="px-2 py-2 font-medium">Müşteri</th>
                    <th className="px-2 py-2 font-medium">Giriş</th>
                    <th className="px-2 py-2 font-medium">Çıkış</th>
                    <th className="px-2 py-2 text-right font-medium">Tutar</th>
                    <th className="px-5 py-2 font-medium">Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {closedToday.map((o) => (
                    <tr key={o.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2.5">
                        <Link
                          href={`/yonetim/arac?id=${o.id}`}
                          className="font-semibold text-slate-900 hover:underline"
                        >
                          {o.plateDisplay}
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">{o.customerName}</td>
                      <td className="px-2 py-2.5 tabular-nums">{timeTR(o.acceptedAt)}</td>
                      <td className="px-2 py-2.5 tabular-nums">{timeTR(o.deliveredAt)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {formatTRY(o.totalKurus)}
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <OrderStatusBadge status={o.status} />
                          {o.status === 'DELIVERED' && (
                            <PaymentStatusBadge
                              status={paymentStatusOf(o)}
                              settlement={o.settlement}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function ActiveCard({ order, typeName }: { order: Order; typeName?: string }) {
  const { exec, result, pending } = useRun();
  const forward = allowedNextStatuses(order.status).filter(
    (s) => s !== 'CANCELLED' && !(order.status === 'READY' && s === 'WASHING'),
  );
  const unpaid = order.settlement === 'DIRECT' && order.paidKurus < order.totalKurus;

  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={`/yonetim/arac?id=${order.id}`}
              className="text-lg font-bold tracking-wide text-slate-900 hover:underline"
            >
              {order.plateDisplay}
            </Link>
            <p className="truncate text-sm text-slate-500">
              {order.customerName}
              {typeName && ` · ${typeName}`}
            </p>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-sm text-slate-700">{order.items.map((i) => i.name).join(', ')}</p>
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500">Giriş {timeTR(order.acceptedAt)}</span>
          <span className="flex items-center gap-2">
            <span className="font-semibold tabular-nums">{formatTRY(order.totalKurus)}</span>
            <PaymentStatusBadge status={paymentStatusOf(order)} settlement={order.settlement} />
          </span>
        </div>
        <div className="mt-auto flex flex-col gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-2">
            {forward.map((to) => (
              <Button
                key={to}
                variant={to === 'DELIVERED' ? 'primary' : 'secondary'}
                className="flex-1"
                disabled={pending}
                onClick={() => void exec((s) => transitionOrder(s, order.id, to))}
              >
                {TRANSITION_ACTION_LABELS[to]}
              </Button>
            ))}
            <Link
              href={`/yonetim/arac?id=${order.id}`}
              className="inline-flex h-11 items-center justify-center rounded-lg px-3 text-sm font-medium text-brand hover:bg-slate-50"
            >
              {unpaid ? 'Ödeme al' : 'Detay'}
            </Link>
          </div>
          {order.status === 'READY' && unpaid && (
            <p className="text-xs text-amber-700">
              Ödeme alınmadı ({formatTRY(order.totalKurus - order.paidKurus)}). Teslim ederseniz
              bekleyen alacak olarak kalır.
            </p>
          )}
          {result && !result.ok && <Notice ok={false} message={result.message} />}
        </div>
      </CardContent>
    </Card>
  );
}

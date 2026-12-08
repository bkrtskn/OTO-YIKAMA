import Link from 'next/link';
import { Car, Plus } from 'lucide-react';
import { formatDateTR, formatTRY } from '@kuzhan/shared';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { OrderBoard, OrderListItem } from '@/lib/types';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/ops/status';
import { QuickActions } from './quick-actions';

export const metadata = { title: 'Araç giriş / çıkış' };

const time = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('tr-TR', {
        timeZone: 'Europe/Istanbul',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    : '—';

export default async function OrdersBoardPage() {
  const board = await apiGet<OrderBoard>('/orders/board');
  if (!board.ok) return <ApiErrorState error={board.error} />;
  const { active, closedToday, businessDate } = board.data;
  const delivered = closedToday.filter((o) => o.status === 'DELIVERED');

  return (
    <>
      <PageHeader
        title="Araç giriş / çıkış"
        description={`İş günü ${formatDateTR(`${businessDate}T12:00:00Z`)} · içeride ${active.length} araç · bugün çıkan ${delivered.length}`}
        actions={
          <ButtonLink href="/panel/araclar/yeni" size="lg">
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
              <ButtonLink href="/panel/araclar/yeni" variant="secondary">
                İlk aracı kabul et
              </ButtonLink>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {active.map((o) => (
              <ActiveCard key={o.id} order={o} />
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
                          href={`/panel/araclar/${o.id}`}
                          className="font-semibold text-slate-900 hover:underline"
                        >
                          {o.plate}
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-slate-700">{o.customerName}</td>
                      <td className="px-2 py-2.5 tabular-nums">{time(o.acceptedAt)}</td>
                      <td className="px-2 py-2.5 tabular-nums">{time(o.deliveredAt)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {formatTRY(o.totalKurus)}
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <OrderStatusBadge status={o.status} />
                          {o.status === 'DELIVERED' && (
                            <PaymentStatusBadge
                              status={o.paymentStatus}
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

function ActiveCard({ order }: { order: OrderListItem }) {
  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={`/panel/araclar/${order.id}`}
              className="text-lg font-bold tracking-wide text-slate-900 hover:underline"
            >
              {order.plate}
            </Link>
            <p className="truncate text-sm text-slate-500">
              {order.customerName}
              {order.vehicleType && ` · ${order.vehicleType}`}
            </p>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-sm text-slate-700">{order.services.join(', ')}</p>
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500">Giriş {time(order.acceptedAt)}</span>
          <span className="flex items-center gap-2">
            <span className="font-semibold tabular-nums">{formatTRY(order.totalKurus)}</span>
            <PaymentStatusBadge status={order.paymentStatus} settlement={order.settlement} />
          </span>
        </div>
        <QuickActions order={order} />
      </CardContent>
    </Card>
  );
}

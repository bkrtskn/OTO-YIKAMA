'use client';

import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, Printer } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  addBusinessDays,
  businessDaySpan,
  formatDateTimeTR,
  formatTRY,
  formatTurkishPhone,
  isBusinessDate,
  startOfBusinessWeek,
  toBusinessDate,
} from '@kuzhan/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/panel/page-header';
import { PaymentStatusBadge } from '@/components/ops/status';
import { ymdTR } from '@/components/yonetim/ui';
import { cn } from '@/lib/cn';
import { paymentStatusOf, type Order, type YState } from '@/lib/yonetim/model';
import { movements, summary } from '@/lib/yonetim/reports';
import { useStore } from '@/lib/yonetim/store';

export default function ReportsPage() {
  return (
    <Suspense>
      <Reports />
    </Suspense>
  );
}

function presets(today: string) {
  return [
    { key: 'bugun', label: 'Bugün', from: today, to: today },
    { key: 'dun', label: 'Dün', from: addBusinessDays(today, -1), to: addBusinessDays(today, -1) },
    { key: 'hafta', label: 'Bu hafta', from: startOfBusinessWeek(today), to: today },
    { key: 'ay', label: 'Bu ay', from: `${today.slice(0, 8)}01`, to: today },
    { key: '30', label: 'Son 30 gün', from: addBusinessDays(today, -29), to: today },
  ];
}

function Reports() {
  const { state } = useStore();
  const sp = useSearchParams();
  const today = toBusinessDate(new Date());
  let from = sp.get('from') ?? today;
  let to = sp.get('to') ?? from;
  if (!isBusinessDate(from)) from = today;
  if (!isBusinessDate(to) || to < from) to = from;
  if (businessDaySpan(from, to) > 366) from = addBusinessDays(to, -365);

  const s = useMemo(() => summary(state, from, to), [state, from, to]);
  const moves = useMemo(() => movements(state, from, to), [state, from, to]);
  const ranges = presets(today);
  const activePreset = ranges.find((p) => p.from === from && p.to === to)?.key;
  const t = s.totals;
  const p = s.previous;
  const maxMethod = Math.max(1, ...s.byMethod.map((m) => m.netKurus));

  return (
    <>
      <PageHeader
        title="Raporlar"
        description={from === to ? ymdTR(from) : `${ymdTR(from)} – ${ymdTR(to)}`}
        actions={
          <div className="flex gap-2 print:hidden">
            <Button
              variant="secondary"
              onClick={() => downloadCsv(state, moves, from, to)}
              disabled={moves.length === 0}
            >
              <Download className="size-4" aria-hidden /> CSV
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden /> Yazdır
            </Button>
          </div>
        }
      />

      <div className="mb-6 flex flex-col gap-3 print:hidden lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Hazır tarih aralıkları" className="flex flex-wrap gap-2">
          {ranges.map((r) => (
            <Link
              key={r.key}
              href={`/yonetim?from=${r.from}&to=${r.to}`}
              aria-current={activePreset === r.key ? 'true' : undefined}
              className={cn(
                'inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium ring-1 ring-inset',
                activePreset === r.key
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
              )}
            >
              {r.label}
            </Link>
          ))}
        </nav>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Başlangıç
            <input
              type="date"
              name="from"
              defaultValue={from}
              max={today}
              className="h-9 rounded-lg border border-slate-300 px-2 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Bitiş
            <input
              type="date"
              name="to"
              defaultValue={to}
              max={today}
              className="h-9 rounded-lg border border-slate-300 px-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="h-9 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800"
          >
            Göster
          </button>
        </form>
      </div>

      {state.services.length === 0 && (
        <Card className="mb-6">
          <CardContent className="text-sm text-slate-600">
            Başlamak için önce{' '}
            <Link href="/yonetim/hizmetler" className="font-medium text-brand hover:underline">
              hizmetlerinizi ve fiyatlarınızı
            </Link>{' '}
            ekleyin, sonra{' '}
            <Link href="/yonetim/arac-girisi" className="font-medium text-brand hover:underline">
              araç girişi
            </Link>{' '}
            yapın.
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-6">
        <section aria-labelledby="arac-baslik">
          <h2
            id="arac-baslik"
            className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Araç giriş / çıkış
          </h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Giren araç"
              value={String(t.acceptedCount)}
              cur={t.acceptedCount}
              prev={p.acceptedCount}
            />
            <Stat
              label="Çıkan araç (teslim)"
              value={String(t.deliveredCount)}
              cur={t.deliveredCount}
              prev={p.deliveredCount}
            />
            <Stat
              label="İptal"
              value={String(t.cancelledCount)}
              note={t.cancelledKurus > 0 ? `${formatTRY(t.cancelledKurus)} potansiyel` : undefined}
            />
            <Stat label="Şu an içeride" value={String(s.activeCount)} note="Anlık" />
          </div>
        </section>

        <section aria-labelledby="finans-baslik">
          <h2
            id="finans-baslik"
            className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Muhasebe
          </h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Ciro"
              info="Dönemde teslim edilen araçların indirim sonrası toplamı (teslim tarihine göre)."
              value={formatTRY(t.revenueKurus)}
              cur={t.revenueKurus}
              prev={p.revenueKurus}
              note={t.discountKurus > 0 ? `İndirim ${formatTRY(t.discountKurus)}` : undefined}
            />
            <Stat
              label="Tahsilat"
              info="Dönemde alınan para − iadeler (ödeme tarihine göre). Cari tahsilatlar dahil."
              value={formatTRY(t.collectionKurus)}
              cur={t.collectionKurus}
              prev={p.collectionKurus}
            />
            <Stat
              label="Bekleyen alacak"
              info="Teslim edilmiş ama ödenmemiş araçlar (anlık)."
              value={formatTRY(s.directReceivableKurus)}
              note={`${s.unpaid.length} araç · anlık`}
              warn={s.directReceivableKurus > 0}
            />
            <Stat
              label="Cari (veresiye) alacak"
              info="Cari hesapların toplam borç bakiyesi (anlık)."
              value={formatTRY(s.accountReceivableKurus)}
              note={`${s.balances.length} hesap · anlık`}
              warn={s.accountReceivableKurus > 0}
            />
          </div>
          {s.advanceKurus > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              İçerideki araçlardan peşin alınan: {formatTRY(s.advanceKurus)}
            </p>
          )}
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Tahsilat · ödeme yöntemine göre</CardTitle>
                <CardDescription>Nakit tutar kasaya girer; kart ve havale bankaya.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3">
                {s.byMethod.map((m) => (
                  <li
                    key={m.id}
                    className="text-sm"
                    title={`${m.name}: ${m.count} ödeme, iade ${formatTRY(m.refundedKurus)}`}
                  >
                    <div className="mb-1 flex justify-between gap-2">
                      <span className="text-slate-700">
                        {m.name} <span className="text-slate-400">· {m.count} ödeme</span>
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatTRY(m.netKurus)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100" aria-hidden>
                      <div
                        className="h-2 rounded-full bg-brand"
                        style={{ width: `${Math.max(0, (m.netKurus / maxMethod) * 100)}%` }}
                      />
                    </div>
                    {m.refundedKurus > 0 && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        İade: {formatTRY(m.refundedKurus)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cari bakiyeler</CardTitle>
                <CardDescription>Borcu olan cari hesaplar (anlık)</CardDescription>
              </div>
              <Link
                href="/yonetim/cari"
                className="text-sm font-medium text-brand hover:underline print:hidden"
              >
                Tümü
              </Link>
            </CardHeader>
            <CardContent>
              {s.balances.length === 0 ? (
                <p className="text-sm text-slate-500">Borçlu cari hesap yok.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-slate-100 text-sm">
                  {s.balances.slice(0, 20).map((b) => (
                    <li key={b.customer.id} className="flex justify-between gap-2 py-2">
                      <Link
                        href={`/yonetim/cari/hesap?id=${b.customer.id}`}
                        className="text-slate-800 hover:underline"
                      >
                        {b.customer.fullName}
                      </Link>
                      <span className="font-semibold tabular-nums text-rose-700">
                        {formatTRY(b.balanceKurus)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {s.unpaid.length > 0 && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Teslim edildi, ödenmedi</CardTitle>
                <CardDescription>Ödemesi alınmamış araçlar (en eskiden yeniye)</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-0">
              <Table head={['Plaka', 'Müşteri', 'Teslim', 'Kalan']} alignRight={[3]}>
                {s.unpaid.map((o) => {
                  const phone = state.customers.find((c) => c.id === o.customerId)?.phoneE164;
                  return (
                    <tr key={o.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2">
                        <Link
                          href={`/yonetim/arac?id=${o.id}`}
                          className="font-semibold hover:underline"
                        >
                          {o.plateDisplay}
                        </Link>
                      </td>
                      <td className="px-2 py-2">
                        {o.customerName}
                        {phone && (
                          <span className="text-slate-500"> · {formatTurkishPhone(phone)}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 tabular-nums">
                        {o.deliveredAt ? formatDateTimeTR(o.deliveredAt) : '—'}
                      </td>
                      <td className="px-5 py-2 text-right font-semibold tabular-nums text-rose-700">
                        {formatTRY(o.totalKurus - o.paidKurus)}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </CardContent>
          </Card>
        )}

        {s.range.days > 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Günlük döküm</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Table
                head={['Gün', 'Giren', 'Çıkan', 'İptal', 'Ciro', 'Tahsilat']}
                alignRight={[1, 2, 3, 4, 5]}
              >
                {s.daily.map((r) => (
                  <tr key={r.date} className="border-b border-slate-100">
                    <td className="px-5 py-2">
                      <Link
                        href={`/yonetim?from=${r.date}&to=${r.date}`}
                        className="hover:underline"
                      >
                        {ymdTR(r.date)}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.acceptedCount}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.deliveredCount}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-500">
                      {r.cancelledCount || ''}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatTRY(r.revenueKurus)}
                    </td>
                    <td className="px-5 py-2 text-right tabular-nums">
                      {formatTRY(r.collectionKurus)}
                    </td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="px-5 py-2">Toplam</td>
                  <td className="px-2 py-2 text-right tabular-nums">{t.acceptedCount}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{t.deliveredCount}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{t.cancelledCount}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatTRY(t.revenueKurus)}</td>
                  <td className="px-5 py-2 text-right tabular-nums">
                    {formatTRY(t.collectionKurus)}
                  </td>
                </tr>
              </Table>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Giren / çıkan araçlar</CardTitle>
              <CardDescription>
                Dönemde kabul edilen, teslim edilen veya iptal edilen tüm kayıtlar
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-0">
            {moves.length === 0 ? (
              <p className="px-5 text-sm text-slate-500">Bu dönemde araç hareketi yok.</p>
            ) : (
              <Table
                head={['Plaka', 'Müşteri', 'Hizmet', 'Giriş', 'Çıkış', 'Tutar', 'Durum']}
                alignRight={[5]}
                minWidth={860}
              >
                {moves.map((o) => (
                  <tr key={o.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-5 py-2">
                      <Link
                        href={`/yonetim/arac?id=${o.id}`}
                        className="font-semibold hover:underline"
                      >
                        {o.plateDisplay}
                      </Link>
                    </td>
                    <td className="px-2 py-2">{o.customerName}</td>
                    <td className="px-2 py-2 text-slate-600">
                      {o.items.map((i) => i.name).join(', ')}
                    </td>
                    <td className="px-2 py-2 tabular-nums">{formatDateTimeTR(o.acceptedAt)}</td>
                    <td className="px-2 py-2 tabular-nums">
                      {o.deliveredAt
                        ? formatDateTimeTR(o.deliveredAt)
                        : o.cancelledAt
                          ? 'İptal'
                          : '—'}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatTRY(o.totalKurus)}</td>
                    <td className="px-5 py-2">
                      <div className="flex flex-wrap gap-1">
                        <span className="text-slate-700">{ORDER_STATUS_LABELS[o.status]}</span>
                        {o.status !== 'CANCELLED' && (
                          <PaymentStatusBadge
                            status={paymentStatusOf(o)}
                            settlement={o.settlement}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </CardContent>
        </Card>

        <p className="text-xs text-slate-500">
          Karşılaştırma: önceki dönem {ymdTR(s.previousRange.from)} – {ymdTR(s.previousRange.to)}.
          Tarihler İstanbul saatine göredir.
        </p>
      </div>
    </>
  );
}

function Table({
  head,
  alignRight = [],
  minWidth = 560,
  children,
}: {
  head: string[];
  alignRight?: number[];
  minWidth?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
          <tr className="border-b border-slate-200">
            {head.map((h, i) => (
              <th
                key={h}
                className={cn(
                  'py-2 font-medium',
                  i === 0 ? 'px-5' : i === head.length - 1 ? 'px-5' : 'px-2',
                  alignRight.includes(i) && 'text-right',
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Stat({
  label,
  value,
  note,
  info,
  prev,
  cur,
  warn,
}: {
  label: string;
  value: string;
  note?: string;
  info?: string;
  prev?: number;
  cur?: number;
  warn?: boolean;
}) {
  let change: string | null = null;
  if (prev !== undefined && cur !== undefined && prev > 0) {
    const pct = Math.round(((cur - prev) / prev) * 100);
    change = `${pct > 0 ? '+' : ''}${pct}% önceki döneme göre`;
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <p className="text-xs font-medium text-slate-500" title={info}>
          {label}
          {info && <span className="sr-only">: {info}</span>}
        </p>
        <p
          className={cn(
            'text-xl font-semibold tabular-nums sm:text-2xl',
            warn ? 'text-amber-700' : 'text-slate-900',
          )}
        >
          {value}
        </p>
        {(change || note) && <p className="text-xs text-slate-500">{change ?? note}</p>}
      </CardContent>
    </Card>
  );
}

/** Excel (Türkçe) uyumlu CSV: UTF-8 BOM, ";" ayraç */
function downloadCsv(state: YState, rows: Order[], from: string, to: string) {
  const esc = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const tl = (k: number) => (k / 100).toFixed(2).replace('.', ',');
  const typeName = (id: string | null) => state.vehicleTypes.find((t) => t.id === id)?.name ?? '';
  const header = [
    'Kayıt no',
    'Plaka',
    'Müşteri',
    'Araç tipi',
    'Hizmetler',
    'Giriş',
    'Çıkış',
    'Durum',
    'Ödeme',
    'Tutar (TL)',
    'Ödenen (TL)',
  ];
  const lines = rows.map((o) =>
    [
      o.orderNo,
      o.plateDisplay,
      o.customerName,
      typeName(o.vehicleTypeId),
      o.items.map((i) => i.name).join(', '),
      formatDateTimeTR(o.acceptedAt),
      o.deliveredAt ? formatDateTimeTR(o.deliveredAt) : '',
      ORDER_STATUS_LABELS[o.status],
      o.settlement === 'ACCOUNT' ? 'Cari' : PAYMENT_STATUS_LABELS[paymentStatusOf(o)],
      tl(o.totalKurus),
      tl(o.paidKurus),
    ]
      .map(esc)
      .join(';'),
  );
  const blob = new Blob([`\uFEFF${[header.join(';'), ...lines].join('\r\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arac-hareketleri_${from}_${to}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

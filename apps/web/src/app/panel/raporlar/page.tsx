import Link from 'next/link';
import {
  ORDER_STATUS_LABELS,
  addBusinessDays,
  formatDateTR,
  formatDateTimeTR,
  formatTRY,
  formatTurkishPhone,
  isBusinessDate,
  startOfBusinessWeek,
  toBusinessDate,
} from '@kuzhan/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { ReportSummary, VehicleMovements } from '@/lib/types';
import { PaymentStatusBadge } from '@/components/ops/status';
import { ReportToolbar } from './report-toolbar';

export const metadata = { title: 'Raporlar' };

const d = (ymd: string) => formatDateTR(`${ymd}T12:00:00Z`);

function presets(today: string) {
  const monthStart = `${today.slice(0, 8)}01`;
  return [
    { key: 'bugun', label: 'Bugün', from: today, to: today },
    { key: 'dun', label: 'Dün', from: addBusinessDays(today, -1), to: addBusinessDays(today, -1) },
    { key: 'hafta', label: 'Bu hafta', from: startOfBusinessWeek(today), to: today },
    { key: 'ay', label: 'Bu ay', from: monthStart, to: today },
    { key: '30', label: 'Son 30 gün', from: addBusinessDays(today, -29), to: today },
  ];
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const today = toBusinessDate(new Date());
  const from = sp.from && isBusinessDate(sp.from) ? sp.from : today;
  const to = sp.to && isBusinessDate(sp.to) ? sp.to : from;
  const qs = `from=${from}&to=${to}`;

  const [summary, moves] = await Promise.all([
    apiGet<ReportSummary>(`/reports/summary?${qs}`),
    apiGet<VehicleMovements>(`/reports/vehicle-movements?${qs}`),
  ]);
  const ranges = presets(today);
  const activePreset = ranges.find((p) => p.from === from && p.to === to)?.key;

  return (
    <>
      <PageHeader
        title="Raporlar"
        description={from === to ? d(from) : `${d(from)} – ${d(to)}`}
        actions={<ReportToolbar movements={moves.ok ? moves.data.rows : []} from={from} to={to} />}
      />

      <div className="mb-6 flex flex-col gap-3 print:hidden lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Hazır tarih aralıkları" className="flex flex-wrap gap-2">
          {ranges.map((p) => (
            <Link
              key={p.key}
              href={`/panel/raporlar?from=${p.from}&to=${p.to}`}
              aria-current={activePreset === p.key ? 'true' : undefined}
              className={cn(
                'inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium ring-1 ring-inset',
                activePreset === p.key
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
              )}
            >
              {p.label}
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

      {!summary.ok ? (
        <ApiErrorState error={summary.error} />
      ) : (
        <SummaryView s={summary.data} moves={moves.ok ? moves.data : null} />
      )}
    </>
  );
}

function SummaryView({ s, moves }: { s: ReportSummary; moves: VehicleMovements | null }) {
  const t = s.totals;
  const p = s.previous;
  const multiDay = s.range.days > 1;
  const maxMethod = Math.max(1, ...s.collectionsByMethod.map((m) => m.netKurus));

  return (
    <div className="flex flex-col gap-6">
      {/* Araç hareketleri */}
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
            prev={p.acceptedCount}
            cur={t.acceptedCount}
          />
          <Stat
            label="Çıkan araç (teslim)"
            value={String(t.deliveredCount)}
            prev={p.deliveredCount}
            cur={t.deliveredCount}
          />
          <Stat
            label="İptal"
            value={String(t.cancelledCount)}
            note={t.cancelledKurus > 0 ? `${formatTRY(t.cancelledKurus)} potansiyel` : undefined}
          />
          <Stat label="Şu an içeride" value={String(s.snapshot.activeCount)} note="Anlık" />
        </div>
      </section>

      {/* Muhasebe */}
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
            prev={p.revenueKurus}
            cur={t.revenueKurus}
            note={t.discountKurus > 0 ? `İndirim ${formatTRY(t.discountKurus)}` : undefined}
          />
          <Stat
            label="Tahsilat"
            info="Dönemde gerçekten alınan para − iadeler (ödeme tarihine göre). Cari tahsilatlar dahil."
            value={formatTRY(t.collectionKurus)}
            prev={p.collectionKurus}
            cur={t.collectionKurus}
          />
          <Stat
            label="Bekleyen alacak"
            info="Teslim edilmiş ama ödenmemiş araçlar (anlık, tarih filtresinden bağımsız)."
            value={formatTRY(s.snapshot.directReceivableKurus)}
            note={`${s.snapshot.directReceivableCount} araç · anlık`}
            tone={s.snapshot.directReceivableKurus > 0 ? 'warn' : undefined}
          />
          <Stat
            label="Cari (veresiye) alacak"
            info="Cari hesapların toplam borç bakiyesi (anlık)."
            value={formatTRY(s.snapshot.accountReceivableKurus)}
            note={`${s.snapshot.accountDebtorCount} hesap · anlık`}
            tone={s.snapshot.accountReceivableKurus > 0 ? 'warn' : undefined}
          />
        </div>
        {s.snapshot.advanceKurus > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            İçerideki araçlardan peşin alınan (henüz teslim edilmemiş):{' '}
            {formatTRY(s.snapshot.advanceKurus)}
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
              {s.collectionsByMethod.map((m) => (
                <li
                  key={m.paymentMethodId}
                  className="text-sm"
                  title={`${m.name}: ${m.paymentCount} ödeme, iade ${formatTRY(m.refundedKurus)}`}
                >
                  <div className="mb-1 flex justify-between gap-2">
                    <span className="text-slate-700">
                      {m.name} <span className="text-slate-400">· {m.paymentCount} ödeme</span>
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
              href="/panel/cari"
              className="text-sm font-medium text-brand hover:underline print:hidden"
            >
              Tümü
            </Link>
          </CardHeader>
          <CardContent>
            {s.accountBalances.length === 0 ? (
              <p className="text-sm text-slate-500">Borçlu cari hesap yok.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-slate-100 text-sm">
                {s.accountBalances.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2 py-2">
                    <Link href={`/panel/cari/${a.id}`} className="text-slate-800 hover:underline">
                      {a.companyName ?? a.customerName}
                    </Link>
                    <span className="font-semibold tabular-nums text-rose-700">
                      {formatTRY(a.balanceKurus)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {s.unpaidDelivered.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Teslim edildi, ödenmedi</CardTitle>
              <CardDescription>
                Peşin çalışılan ama ödemesi alınmamış araçlar (en eskiden yeniye)
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Plaka</th>
                    <th className="px-2 py-2 font-medium">Müşteri</th>
                    <th className="px-2 py-2 font-medium">Teslim</th>
                    <th className="px-5 py-2 text-right font-medium">Kalan</th>
                  </tr>
                </thead>
                <tbody>
                  {s.unpaidDelivered.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2">
                        <Link
                          href={`/panel/araclar/${u.id}`}
                          className="font-semibold hover:underline"
                        >
                          {u.plate}
                        </Link>
                      </td>
                      <td className="px-2 py-2">
                        {u.customerName}
                        {u.phoneE164 && (
                          <span className="text-slate-500">
                            {' '}
                            · {formatTurkishPhone(u.phoneE164)}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 tabular-nums">
                        {u.deliveredAt ? formatDateTimeTR(u.deliveredAt) : '—'}
                      </td>
                      <td className="px-5 py-2 text-right font-semibold tabular-nums text-rose-700">
                        {formatTRY(u.remainingKurus)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {multiDay && (
        <Card>
          <CardHeader>
            <CardTitle>Günlük döküm</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Gün</th>
                    <th className="px-2 py-2 text-right font-medium">Giren</th>
                    <th className="px-2 py-2 text-right font-medium">Çıkan</th>
                    <th className="px-2 py-2 text-right font-medium">İptal</th>
                    <th className="px-2 py-2 text-right font-medium">Ciro</th>
                    <th className="px-5 py-2 text-right font-medium">Tahsilat</th>
                  </tr>
                </thead>
                <tbody>
                  {s.daily.map((r) => (
                    <tr key={r.date} className="border-b border-slate-100">
                      <td className="px-5 py-2">
                        <Link
                          href={`/panel/raporlar?from=${r.date}&to=${r.date}`}
                          className="hover:underline"
                        >
                          {d(r.date)}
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
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatTRY(t.revenueKurus)}
                    </td>
                    <td className="px-5 py-2 text-right tabular-nums">
                      {formatTRY(t.collectionKurus)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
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
          {!moves ? (
            <p className="px-5 text-sm text-rose-700">Araç listesi yüklenemedi.</p>
          ) : moves.rows.length === 0 ? (
            <p className="px-5 text-sm text-slate-500">Bu dönemde araç hareketi yok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Plaka</th>
                    <th className="px-2 py-2 font-medium">Müşteri</th>
                    <th className="px-2 py-2 font-medium">Hizmet</th>
                    <th className="px-2 py-2 font-medium">Giriş</th>
                    <th className="px-2 py-2 font-medium">Çıkış</th>
                    <th className="px-2 py-2 text-right font-medium">Tutar</th>
                    <th className="px-5 py-2 font-medium">Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2">
                        <Link
                          href={`/panel/araclar/${r.id}`}
                          className="font-semibold hover:underline"
                        >
                          {r.plate}
                        </Link>
                      </td>
                      <td className="px-2 py-2">{r.customerName}</td>
                      <td className="px-2 py-2 text-slate-600">{r.services}</td>
                      <td className="px-2 py-2 tabular-nums">{formatDateTimeTR(r.acceptedAt)}</td>
                      <td className="px-2 py-2 tabular-nums">
                        {r.deliveredAt
                          ? formatDateTimeTR(r.deliveredAt)
                          : r.cancelledAt
                            ? 'İptal'
                            : '—'}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatTRY(r.totalKurus)}
                      </td>
                      <td className="px-5 py-2">
                        <div className="flex flex-wrap gap-1">
                          <span className="text-slate-700">{ORDER_STATUS_LABELS[r.status]}</span>
                          {r.status !== 'CANCELLED' && (
                            <PaymentStatusBadge
                              status={r.paymentStatus}
                              settlement={r.settlement}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {moves.truncated && (
                <p className="px-5 pt-2 text-xs text-slate-500">
                  İlk 500 kayıt gösteriliyor; daha kısa bir aralık seçin.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-slate-500">
        Karşılaştırma: önceki dönem {d(s.previousRange.from)} – {d(s.previousRange.to)}. Tarihler
        İstanbul saatine göredir.
      </p>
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
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  info?: string;
  prev?: number;
  cur?: number;
  tone?: 'warn';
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
            tone === 'warn' ? 'text-amber-700' : 'text-slate-900',
          )}
        >
          {value}
        </p>
        {(change || note) && <p className="text-xs text-slate-500">{change ?? note}</p>}
      </CardContent>
    </Card>
  );
}

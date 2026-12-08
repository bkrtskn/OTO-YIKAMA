import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, ShieldAlert } from 'lucide-react';
import { formatDateTR, formatTRY, toBusinessDate } from '@kuzhan/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { HealthResult, ReportSummary } from '@/lib/types';

export const metadata = { title: 'Genel bakış' };

const PHASES: { title: string; done: boolean }[] = [
  { title: 'Altyapı, veritabanı, tasarım sistemi', done: true },
  { title: 'Araç giriş / çıkış ve durum takibi (temel)', done: true },
  { title: 'Tahsilat, iade, cari hesap (temel)', done: true },
  { title: 'Muhasebe ve araç raporları (temel)', done: true },
  { title: 'Giriş, roller ve yetkiler', done: false },
  { title: 'Kasa gün sonu ve giderler', done: false },
  { title: 'Müşteri yönetimi, WhatsApp bildirimleri', done: false },
];

export default async function DashboardPage() {
  const today = toBusinessDate(new Date());
  const [health, summary] = await Promise.all([
    apiGet<HealthResult>('/system/health'),
    apiGet<ReportSummary>(`/reports/summary?from=${today}&to=${today}`),
  ]);

  return (
    <>
      <PageHeader
        title="Genel bakış"
        description={health.ok ? `İş günü: ${formatDateTR(health.data.serverTime)}` : undefined}
      />

      <div
        role="note"
        className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
      >
        <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p>
          <strong className="font-semibold">Geliştirme sürümü.</strong> Giriş ve yetki sistemi henüz yok: panele
          erişen herkes kayıt ve ödeme girebilir. İnternete açık bir sunucuda gerçek verilerle kullanmayın.
        </p>
      </div>

      {summary.ok && (
        <Link href="/panel/raporlar" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Bugünün raporu">
          {[
            ['İçeride', String(summary.data.snapshot.activeCount)],
            ['Bugün giren / çıkan', `${summary.data.totals.acceptedCount} / ${summary.data.totals.deliveredCount}`],
            ['Bugün ciro', formatTRY(summary.data.totals.revenueKurus)],
            ['Bugün tahsilat', formatTRY(summary.data.totals.collectionKurus)],
          ].map(([label, value]) => (
            <Card key={label} className="p-4 transition-colors hover:border-brand">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900 sm:text-2xl">{value}</p>
            </Card>
          ))}
        </Link>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Sistem</CardTitle>
              <CardDescription>API ve veritabanı bağlantısı</CardDescription>
            </div>
            {health.ok ? (
              <Badge tone={health.data.status === 'ok' ? 'success' : 'danger'}>
                {health.data.status === 'ok' ? 'Çalışıyor' : 'Sorunlu'}
              </Badge>
            ) : (
              <Badge tone="danger">Ulaşılamıyor</Badge>
            )}
          </CardHeader>
          <CardContent>
            {health.ok ? (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-slate-500">Veritabanı</dt>
                  <dd className="font-medium">{health.data.database.connected ? 'Bağlı' : 'Bağlı değil'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Sürüm</dt>
                  <dd className="font-medium">v{health.data.version}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-rose-700">{health.error.message}</p>
            )}
            <Link
              href="/panel/sistem"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
            >
              Ayrıntılar <ArrowRight className="size-4" aria-hidden />
            </Link>
          </CardContent>
        </Card>

        <Card className="md:col-span-1 xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Geliştirme durumu</CardTitle>
              <CardDescription>
                Tamamlanan ve sıradaki modüller.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-2.5 text-sm">
              {PHASES.map((p) => (
                <li key={p.title} className="flex items-center gap-2.5">
                  {p.done ? (
                    <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label="Tamamlandı" />
                  ) : (
                    <Circle className="size-5 shrink-0 text-slate-300" aria-label="Bekliyor" />
                  )}
                  <span className={p.done ? 'text-slate-900' : 'text-slate-500'}>
                    {p.title}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { formatDateTR, formatTRY, formatTurkishPhone, isBusinessDate } from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { AccountStatement, Catalog } from '@/lib/types';
import { AccountPaymentForm } from './account-payment-form';
import { Field, Input } from '../../_components/form';

export const metadata = { title: 'Cari ekstre' };

const d = (ymd: string) => formatDateTR(`${ymd}T12:00:00Z`);

export default async function AccountStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const qs = new URLSearchParams();
  if (sp.from && isBusinessDate(sp.from)) qs.set('from', sp.from);
  if (sp.to && isBusinessDate(sp.to)) qs.set('to', sp.to);

  const [res, catalog] = await Promise.all([
    apiGet<AccountStatement>(`/accounts/${id}${qs.size ? `?${qs}` : ''}`),
    apiGet<Catalog>('/catalog'),
  ]);
  if (!res.ok) {
    if (res.error.status === 404) notFound();
    return <ApiErrorState error={res.error} />;
  }
  const s = res.data;
  const c = s.account.customer;

  return (
    <>
      <Link
        href="/panel/cari"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Cari hesaplar
      </Link>
      <PageHeader
        title={c.companyName ?? c.fullName}
        description={c.phoneE164 ? formatTurkishPhone(c.phoneE164) : undefined}
        actions={
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-slate-500">Güncel bakiye</p>
            <p
              className={`text-2xl font-semibold tabular-nums ${s.balanceKurus > 0 ? 'text-rose-700' : 'text-slate-900'}`}
            >
              {formatTRY(s.balanceKurus)}
            </p>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-col sm:flex-row sm:items-end">
            <CardTitle>
              Ekstre · {d(s.from)} – {d(s.to)}
            </CardTitle>
            <form className="flex flex-wrap items-end gap-2" method="get">
              <Field label="Başlangıç">
                <Input type="date" name="from" defaultValue={s.from} className="h-9" />
              </Field>
              <Field label="Bitiş">
                <Input type="date" name="to" defaultValue={s.to} className="h-9" />
              </Field>
              <button
                type="submit"
                className="h-9 rounded-lg bg-slate-100 px-3 text-sm font-medium hover:bg-slate-200"
              >
                Göster
              </button>
            </form>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Tarih</th>
                    <th className="px-2 py-2 font-medium">Açıklama</th>
                    <th className="px-2 py-2 text-right font-medium">Borç</th>
                    <th className="px-2 py-2 text-right font-medium">Alacak</th>
                    <th className="px-5 py-2 text-right font-medium">Bakiye</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <td className="px-5 py-2" colSpan={4}>
                      Devreden bakiye
                    </td>
                    <td className="px-5 py-2 text-right font-medium tabular-nums">
                      {formatTRY(s.openingKurus)}
                    </td>
                  </tr>
                  {s.lines.map((l) => (
                    <tr key={l.id} className="border-b border-slate-100">
                      <td className="px-5 py-2 tabular-nums">{d(l.businessDate)}</td>
                      <td className="px-2 py-2">
                        {l.order ? (
                          <Link href={`/panel/araclar/${l.order.id}`} className="hover:underline">
                            {l.description}
                          </Link>
                        ) : (
                          l.description
                        )}
                        {l.paymentMethodName && (
                          <span className="text-slate-500"> · {l.paymentMethodName}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {l.direction === 'DEBIT' ? formatTRY(l.amountKurus) : ''}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {l.direction === 'CREDIT' ? formatTRY(l.amountKurus) : ''}
                      </td>
                      <td className="px-5 py-2 text-right tabular-nums">
                        {formatTRY(l.balanceKurus)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="px-5 py-2" colSpan={4}>
                      Dönem sonu bakiye
                    </td>
                    <td className="px-5 py-2 text-right tabular-nums">
                      {formatTRY(s.closingKurus)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {s.lines.length === 0 && (
              <p className="px-5 pt-2 text-sm text-slate-500">Bu dönemde hareket yok.</p>
            )}
          </CardContent>
        </Card>

        <div>
          {s.balanceKurus > 0 && catalog.ok ? (
            <AccountPaymentForm
              accountId={s.account.id}
              balanceKurus={s.balanceKurus}
              methods={catalog.data.paymentMethods}
            />
          ) : (
            <Card>
              <CardContent className="text-sm text-slate-500">
                Bu cari hesabın borcu yok.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

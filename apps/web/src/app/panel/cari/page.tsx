import Link from 'next/link';
import { formatDateTR, formatTRY, formatTurkishPhone } from '@kuzhan/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { AccountListItem } from '@/lib/types';

export const metadata = { title: 'Cari hesaplar' };

export default async function AccountsPage() {
  const res = await apiGet<AccountListItem[]>('/accounts');
  if (!res.ok) return <ApiErrorState error={res.error} />;
  const accounts = res.data;
  const total = accounts.reduce((a, x) => a + Math.max(0, x.balanceKurus), 0);

  return (
    <>
      <PageHeader
        title="Cari hesaplar"
        description={`Veresiye çalışılan müşteriler · toplam alacak ${formatTRY(total)}`}
      />
      <Card>
        <CardContent className="p-0">
          {accounts.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">
              Henüz cari hesap yok. Araç girişinde &quot;Cariye yaz&quot; seçildiğinde müşterinin
              cari hesabı otomatik açılır.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-3 font-medium">Müşteri</th>
                    <th className="px-2 py-3 font-medium">Telefon</th>
                    <th className="px-2 py-3 font-medium">Son hareket</th>
                    <th className="px-5 py-3 text-right font-medium">Bakiye</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                    >
                      <td className="px-5 py-3">
                        <Link
                          href={`/panel/cari/${a.id}`}
                          className="font-medium text-slate-900 hover:underline"
                        >
                          {a.companyName ?? a.customerName}
                        </Link>
                        {!a.isActive && (
                          <Badge className="ml-2" tone="neutral">
                            Pasif
                          </Badge>
                        )}
                      </td>
                      <td className="px-2 py-3 text-slate-600">
                        {a.phoneE164 ? formatTurkishPhone(a.phoneE164) : '—'}
                      </td>
                      <td className="px-2 py-3 text-slate-600">
                        {a.lastActivityDate ? formatDateTR(`${a.lastActivityDate}T12:00:00Z`) : '—'}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-semibold tabular-nums ${a.balanceKurus > 0 ? 'text-rose-700' : 'text-slate-500'}`}
                      >
                        {formatTRY(a.balanceKurus)}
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

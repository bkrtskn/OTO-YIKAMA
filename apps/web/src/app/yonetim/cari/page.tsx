'use client';

import Link from 'next/link';
import { formatTRY, formatTurkishPhone } from '@kuzhan/shared';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/panel/page-header';
import { ymdTR } from '@/components/yonetim/ui';
import { accountBalance, accountCustomers } from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function AccountsPage() {
  const { state } = useStore();
  const rows = accountCustomers(state)
    .map((c) => {
      const txs = state.accountTx.filter((t) => t.customerId === c.id);
      return {
        c,
        balance: accountBalance(state, c.id),
        last:
          txs
            .map((t) => t.businessDate)
            .sort()
            .at(-1) ?? null,
      };
    })
    .sort((a, b) => b.balance - a.balance || a.c.fullName.localeCompare(b.c.fullName, 'tr'));
  const total = rows.reduce((a, r) => a + Math.max(0, r.balance), 0);

  return (
    <>
      <PageHeader
        title="Cari hesaplar"
        description={`Veresiye çalışılan müşteriler · toplam alacak ${formatTRY(total)}`}
      />
      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">
              Henüz cari hesap yok. Araç girişinde &quot;Cariye yaz&quot; seçildiğinde müşteri
              burada görünür.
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
                  {rows.map(({ c, balance, last }) => (
                    <tr
                      key={c.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                    >
                      <td className="px-5 py-3">
                        <Link
                          href={`/yonetim/cari/hesap?id=${c.id}`}
                          className="font-medium text-slate-900 hover:underline"
                        >
                          {c.fullName}
                        </Link>
                      </td>
                      <td className="px-2 py-3 text-slate-600">
                        {c.phoneE164 ? formatTurkishPhone(c.phoneE164) : '—'}
                      </td>
                      <td className="px-2 py-3 text-slate-600">{last ? ymdTR(last) : '—'}</td>
                      <td
                        className={`px-5 py-3 text-right font-semibold tabular-nums ${balance > 0 ? 'text-rose-700' : 'text-slate-500'}`}
                      >
                        {formatTRY(balance)}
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

'use client';

import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import {
  addBusinessDays,
  formatTRY,
  formatTurkishPhone,
  isBusinessDate,
  toBusinessDate,
} from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Notice, Select } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/panel/page-header';
import { SaveButton, kurusToInput, useRun, ymdTR } from '@/components/yonetim/ui';
import { accountBalance, payAccount } from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function AccountStatementPage() {
  return (
    <Suspense>
      <Statement />
    </Suspense>
  );
}

function Statement() {
  const { state } = useStore();
  const sp = useSearchParams();
  const customer = state.customers.find((c) => c.id === sp.get('id'));
  if (!customer) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Cari hesap bulunamadı.{' '}
          <Link href="/yonetim/cari" className="font-medium text-brand hover:underline">
            Cari hesaplara dön
          </Link>
        </CardContent>
      </Card>
    );
  }
  const today = toBusinessDate(new Date());
  const toQ = sp.get('to');
  const fromQ = sp.get('from');
  const to = toQ && isBusinessDate(toQ) ? toQ : today;
  const from = fromQ && isBusinessDate(fromQ) && fromQ <= to ? fromQ : addBusinessDays(to, -89);

  const txs = state.accountTx
    .filter((t) => t.customerId === customer.id)
    .sort(
      (a, b) =>
        a.businessDate.localeCompare(b.businessDate) || a.createdAt.localeCompare(b.createdAt),
    );
  const signed = (t: (typeof txs)[number]) =>
    t.direction === 'DEBIT' ? t.amountKurus : -t.amountKurus;
  const opening = txs.filter((t) => t.businessDate < from).reduce((a, t) => a + signed(t), 0);
  let running = opening;
  const lines = txs
    .filter((t) => t.businessDate >= from && t.businessDate <= to)
    .map((t) => {
      running += signed(t);
      return { ...t, balance: running };
    });
  const balance = accountBalance(state, customer.id);
  const methodOf = (paymentId: string | null) => {
    const p = paymentId ? state.payments.find((x) => x.id === paymentId) : undefined;
    return p ? state.paymentMethods.find((m) => m.id === p.methodId)?.name : undefined;
  };

  return (
    <>
      <Link
        href="/yonetim/cari"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Cari hesaplar
      </Link>
      <PageHeader
        title={customer.fullName}
        description={customer.phoneE164 ? formatTurkishPhone(customer.phoneE164) : undefined}
        actions={
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-slate-500">Güncel bakiye</p>
            <p
              className={`text-2xl font-semibold tabular-nums ${balance > 0 ? 'text-rose-700' : 'text-slate-900'}`}
            >
              {formatTRY(balance)}
            </p>
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-col sm:flex-row sm:items-end">
            <CardTitle>
              Ekstre · {ymdTR(from)} – {ymdTR(to)}
            </CardTitle>
            <form className="flex flex-wrap items-end gap-2" method="get">
              <input type="hidden" name="id" value={customer.id} />
              <Field label="Başlangıç">
                <Input type="date" name="from" defaultValue={from} className="h-9" />
              </Field>
              <Field label="Bitiş">
                <Input type="date" name="to" defaultValue={to} className="h-9" />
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
                      {formatTRY(opening)}
                    </td>
                  </tr>
                  {lines.map((l) => (
                    <tr key={l.id} className="border-b border-slate-100">
                      <td className="px-5 py-2 tabular-nums">{ymdTR(l.businessDate)}</td>
                      <td className="px-2 py-2">
                        {l.orderId ? (
                          <Link href={`/yonetim/arac?id=${l.orderId}`} className="hover:underline">
                            {l.description}
                          </Link>
                        ) : (
                          l.description
                        )}
                        {methodOf(l.paymentId) && (
                          <span className="text-slate-500"> · {methodOf(l.paymentId)}</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {l.direction === 'DEBIT' ? formatTRY(l.amountKurus) : ''}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {l.direction === 'CREDIT' ? formatTRY(l.amountKurus) : ''}
                      </td>
                      <td className="px-5 py-2 text-right tabular-nums">{formatTRY(l.balance)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="px-5 py-2" colSpan={4}>
                      Dönem sonu bakiye
                    </td>
                    <td className="px-5 py-2 text-right tabular-nums">{formatTRY(running)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {lines.length === 0 && (
              <p className="px-5 pt-2 text-sm text-slate-500">Bu dönemde hareket yok.</p>
            )}
          </CardContent>
        </Card>
        <div>
          {balance > 0 ? (
            <AccountPayment customerId={customer.id} balance={balance} />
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

function AccountPayment({ customerId, balance }: { customerId: string; balance: number }) {
  const { state } = useStore();
  const { exec, result, pending } = useRun();
  const [formKey, setFormKey] = useState(0);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const ok = await exec(
      (s) =>
        payAccount(
          s,
          customerId,
          String(fd.get('methodId')),
          String(fd.get('amount')),
          String(fd.get('note') ?? ''),
        ),
      'Cari tahsilat kaydedildi.',
    );
    if (ok) setFormKey((k) => k + 1);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tahsilat al</CardTitle>
      </CardHeader>
      <CardContent>
        <form key={formKey} onSubmit={submit} className="flex flex-col gap-3">
          <Field label="Tutar (TL)" hint={`Bakiye ${formatTRY(balance)}`}>
            <Input
              name="amount"
              inputMode="decimal"
              required
              defaultValue={kurusToInput(balance)}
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
          <Field label="Not (isteğe bağlı)">
            <Input name="note" maxLength={300} />
          </Field>
          {result && <Notice ok={result.ok} message={result.message} />}
          <SaveButton pending={pending}>Tahsilatı kaydet</SaveButton>
        </form>
      </CardContent>
    </Card>
  );
}

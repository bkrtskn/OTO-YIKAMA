import { addBusinessDays, businessDaySpan, toBusinessDate } from '@kuzhan/shared';
import { accountBalance, accountCustomers, isActive, type Order, type YState } from './model';

export interface Totals {
  acceptedCount: number;
  deliveredCount: number;
  cancelledCount: number;
  revenueKurus: number;
  grossKurus: number;
  discountKurus: number;
  collectionKurus: number;
  cancelledKurus: number;
}

const empty = (): Totals => ({
  acceptedCount: 0,
  deliveredCount: 0,
  cancelledCount: 0,
  revenueKurus: 0,
  grossKurus: 0,
  discountKurus: 0,
  collectionKurus: 0,
  cancelledKurus: 0,
});

const day = (iso: string | null) => (iso ? toBusinessDate(new Date(iso)) : null);
const inRange = (d: string | null, from: string, to: string) => d !== null && d >= from && d <= to;

/** Rapor metrikleri — tanımlar sunucu sürümüyle aynı (docs/03 §11.2) */
export function dailyTotals(s: YState, from: string, to: string) {
  const days = businessDaySpan(from, to);
  const rows = new Map<string, Totals>();
  for (let i = 0; i < days; i++) rows.set(addBusinessDays(from, i), empty());

  for (const o of s.orders) {
    const a = day(o.acceptedAt);
    if (inRange(a, from, to)) rows.get(a!)!.acceptedCount++;
    if (o.status === 'DELIVERED') {
      const d = day(o.deliveredAt);
      if (inRange(d, from, to)) {
        const r = rows.get(d!)!;
        r.deliveredCount++;
        r.revenueKurus += o.totalKurus;
        r.grossKurus += o.subtotalKurus;
        r.discountKurus += o.discountKurus;
      }
    }
    if (o.status === 'CANCELLED') {
      const c = day(o.cancelledAt);
      if (inRange(c, from, to)) {
        const r = rows.get(c!)!;
        r.cancelledCount++;
        r.cancelledKurus += o.totalKurus;
      }
    }
  }
  for (const p of s.payments) {
    if (inRange(p.businessDate, from, to)) {
      rows.get(p.businessDate)!.collectionKurus +=
        p.type === 'PAYMENT' ? p.amountKurus : -p.amountKurus;
    }
  }
  return [...rows.entries()].map(([date, t]) => ({ date, ...t }));
}

export function sumTotals(rows: Totals[]): Totals {
  return rows.reduce((acc, r) => {
    for (const k of Object.keys(acc) as (keyof Totals)[]) acc[k] += r[k];
    return acc;
  }, empty());
}

export function summary(s: YState, from: string, to: string) {
  const days = businessDaySpan(from, to);
  const daily = dailyTotals(s, from, to);
  const prevTo = addBusinessDays(from, -1);
  const prevFrom = addBusinessDays(prevTo, -(days - 1));

  const byMethod = s.paymentMethods.map((m) => {
    const ps = s.payments.filter((p) => p.methodId === m.id && inRange(p.businessDate, from, to));
    const paid = ps.filter((p) => p.type === 'PAYMENT').reduce((a, p) => a + p.amountKurus, 0);
    const refunded = ps.filter((p) => p.type === 'REFUND').reduce((a, p) => a + p.amountKurus, 0);
    return {
      ...m,
      paidKurus: paid,
      refundedKurus: refunded,
      netKurus: paid - refunded,
      count: ps.filter((p) => p.type === 'PAYMENT').length,
    };
  });

  const active = s.orders.filter(isActive);
  const unpaid = s.orders
    .filter(
      (o) => o.status === 'DELIVERED' && o.settlement === 'DIRECT' && o.paidKurus < o.totalKurus,
    )
    .sort((a, b) => (a.deliveredAt ?? '').localeCompare(b.deliveredAt ?? ''));
  const balances = accountCustomers(s)
    .map((c) => ({ customer: c, balanceKurus: accountBalance(s, c.id) }))
    .filter((b) => b.balanceKurus > 0)
    .sort((a, b) => b.balanceKurus - a.balanceKurus);

  return {
    range: { from, to, days },
    previousRange: { from: prevFrom, to: prevTo },
    daily,
    totals: sumTotals(daily),
    previous: sumTotals(dailyTotals(s, prevFrom, prevTo)),
    byMethod,
    activeCount: active.length,
    advanceKurus: active.reduce((a, o) => a + o.paidKurus, 0),
    unpaid,
    directReceivableKurus: unpaid.reduce((a, o) => a + o.totalKurus - o.paidKurus, 0),
    balances,
    accountReceivableKurus: balances.reduce((a, b) => a + b.balanceKurus, 0),
  };
}

/** Dönemde kabul, teslim veya iptal edilen araçlar (yeniden eskiye) */
export function movements(s: YState, from: string, to: string): Order[] {
  return s.orders
    .filter(
      (o) =>
        inRange(day(o.acceptedAt), from, to) ||
        inRange(day(o.deliveredAt), from, to) ||
        inRange(day(o.cancelledAt), from, to),
    )
    .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt));
}

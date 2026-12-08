import { Injectable } from '@nestjs/common';
import { addBusinessDays, businessDaySpan, toBusinessDate } from '@kuzhan/shared';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import { parseInput, zBusinessDate } from '../../common/validation';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AccountsService } from '../finance/accounts.service';

const MAX_RANGE_DAYS = 366;
const MOVEMENT_LIMIT = 500;

export const RangeSchema = z.object({
  from: zBusinessDate.optional(),
  to: zBusinessDate.optional(),
});

interface Totals {
  acceptedCount: number;
  deliveredCount: number;
  cancelledCount: number;
  /** Ciro: teslim edilen araçların net toplamı (teslim tarihine göre) */
  revenueKurus: number;
  grossKurus: number;
  discountKurus: number;
  /** Tahsilat: ödemeler − iadeler (ödeme tarihine göre) */
  collectionKurus: number;
  /** İptal edilen araçların kaybedilen potansiyel tutarı */
  cancelledKurus: number;
}

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

/**
 * İşletme sahibi raporları (docs/03 §11). Her metrik burada tek bir SQL
 * tanımıyla hesaplanır; dashboard ve rapor ekranları aynı servisi kullanır.
 * Gruplama İstanbul iş gününe göredir.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
  ) {}

  resolveRange(query: unknown) {
    const q = parseInput(RangeSchema, query);
    const today = toBusinessDate(new Date());
    const to = q.to ?? q.from ?? today;
    const from = q.from ?? to;
    if (from > to)
      throw new AppError('VALIDATION_ERROR', 'Başlangıç tarihi bitiş tarihinden sonra olamaz.');
    const days = businessDaySpan(from, to);
    if (days > MAX_RANGE_DAYS)
      throw new AppError('VALIDATION_ERROR', `En fazla ${MAX_RANGE_DAYS} günlük rapor alınabilir.`);
    return { from, to, days };
  }

  async summary(query: unknown) {
    const { from, to, days } = this.resolveRange(query);
    const prevTo = addBusinessDays(from, -1);
    const prevFrom = addBusinessDays(prevTo, -(days - 1));

    const [daily, previous, byMethod, snapshot, unpaid, accounts] = await Promise.all([
      this.daily(from, to),
      this.totals(prevFrom, prevTo),
      this.collectionsByMethod(from, to),
      this.snapshot(),
      this.unpaidDelivered(),
      this.accounts.list(),
    ]);

    const totals = daily.reduce<Totals>((acc, d) => {
      acc.acceptedCount += d.acceptedCount;
      acc.deliveredCount += d.deliveredCount;
      acc.cancelledCount += d.cancelledCount;
      acc.revenueKurus += d.revenueKurus;
      acc.grossKurus += d.grossKurus;
      acc.discountKurus += d.discountKurus;
      acc.collectionKurus += d.collectionKurus;
      acc.cancelledKurus += d.cancelledKurus;
      return acc;
    }, emptyTotals());

    const debtors = accounts.filter((a) => a.balanceKurus > 0);
    return {
      range: { from, to, days },
      previousRange: { from: prevFrom, to: prevTo },
      totals,
      previous,
      daily,
      collectionsByMethod: byMethod,
      snapshot: {
        ...snapshot,
        accountReceivableKurus: debtors.reduce((a, d) => a + d.balanceKurus, 0),
        accountDebtorCount: debtors.length,
      },
      unpaidDelivered: unpaid,
      accountBalances: debtors.slice(0, 20),
    };
  }

  /** Giren/çıkan araç listesi: dönemde kabul edilen, teslim edilen veya iptal edilen her kayıt */
  async movements(query: unknown) {
    const { from, to } = this.resolveRange(query);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        order_no: string;
        plate_snapshot: string;
        customer_name_snapshot: string;
        vehicle_type: string | null;
        services: string | null;
        status: string;
        payment_status: string;
        settlement: string;
        total_kurus: number;
        paid_kurus: number;
        accepted_at: Date;
        delivered_at: Date | null;
        cancelled_at: Date | null;
      }[]
    >`
      SELECT o.id, o.order_no, o.plate_snapshot, o.customer_name_snapshot, vt.name AS vehicle_type,
             (SELECT string_agg(i.service_name_snapshot, ', ' ORDER BY i.created_at) FROM vehicle_order_items i WHERE i.order_id = o.id) AS services,
             o.status::text, o.payment_status::text, o.settlement::text, o.total_kurus, o.paid_kurus,
             o.accepted_at, o.delivered_at, o.cancelled_at
      FROM vehicle_orders o
      LEFT JOIN vehicle_types vt ON vt.id = o.vehicle_type_id
      WHERE (o.accepted_at AT TIME ZONE 'Europe/Istanbul')::date BETWEEN ${from}::date AND ${to}::date
         OR (o.delivered_at AT TIME ZONE 'Europe/Istanbul')::date BETWEEN ${from}::date AND ${to}::date
         OR (o.cancelled_at AT TIME ZONE 'Europe/Istanbul')::date BETWEEN ${from}::date AND ${to}::date
      ORDER BY o.accepted_at DESC
      LIMIT ${MOVEMENT_LIMIT + 1}`;

    return {
      range: { from, to },
      truncated: rows.length > MOVEMENT_LIMIT,
      rows: rows.slice(0, MOVEMENT_LIMIT).map((r) => ({
        id: r.id,
        orderNo: r.order_no,
        plate: r.plate_snapshot,
        customerName: r.customer_name_snapshot,
        vehicleType: r.vehicle_type,
        services: r.services ?? '',
        status: r.status,
        paymentStatus: r.payment_status,
        settlement: r.settlement,
        totalKurus: r.total_kurus,
        paidKurus: r.paid_kurus,
        acceptedAt: r.accepted_at.toISOString(),
        deliveredAt: r.delivered_at?.toISOString() ?? null,
        cancelledAt: r.cancelled_at?.toISOString() ?? null,
      })),
    };
  }

  private async daily(from: string, to: string) {
    const rows = await this.prisma.$queryRaw<
      {
        d: Date;
        accepted: bigint;
        delivered: bigint;
        cancelled: bigint;
        revenue: bigint;
        gross: bigint;
        discount: bigint;
        cancelled_amount: bigint;
        collection: bigint;
      }[]
    >`
      WITH days AS (
        SELECT generate_series(${from}::date, ${to}::date, interval '1 day')::date AS d
      ),
      acc AS (
        SELECT (accepted_at AT TIME ZONE 'Europe/Istanbul')::date AS d, count(*) AS n
        FROM vehicle_orders
        WHERE accepted_at >= (${from}::date - 1) AND accepted_at < (${to}::date + 2)
        GROUP BY 1
      ),
      del AS (
        SELECT (delivered_at AT TIME ZONE 'Europe/Istanbul')::date AS d, count(*) AS n,
               sum(total_kurus) AS revenue, sum(subtotal_kurus) AS gross,
               sum(manual_discount_kurus + campaign_discount_kurus) AS discount
        FROM vehicle_orders
        WHERE status = 'DELIVERED' AND delivered_at >= (${from}::date - 1) AND delivered_at < (${to}::date + 2)
        GROUP BY 1
      ),
      can AS (
        SELECT (cancelled_at AT TIME ZONE 'Europe/Istanbul')::date AS d, count(*) AS n, sum(total_kurus) AS amount
        FROM vehicle_orders
        WHERE status = 'CANCELLED' AND cancelled_at >= (${from}::date - 1) AND cancelled_at < (${to}::date + 2)
        GROUP BY 1
      ),
      pay AS (
        SELECT business_date AS d,
               sum(CASE WHEN type = 'PAYMENT' THEN amount_kurus ELSE -amount_kurus END) AS net
        FROM payments
        WHERE business_date BETWEEN ${from}::date AND ${to}::date
        GROUP BY 1
      )
      SELECT days.d,
             COALESCE(acc.n, 0)::bigint AS accepted,
             COALESCE(del.n, 0)::bigint AS delivered,
             COALESCE(can.n, 0)::bigint AS cancelled,
             COALESCE(del.revenue, 0)::bigint AS revenue,
             COALESCE(del.gross, 0)::bigint AS gross,
             COALESCE(del.discount, 0)::bigint AS discount,
             COALESCE(can.amount, 0)::bigint AS cancelled_amount,
             COALESCE(pay.net, 0)::bigint AS collection
      FROM days
      LEFT JOIN acc ON acc.d = days.d
      LEFT JOIN del ON del.d = days.d
      LEFT JOIN can ON can.d = days.d
      LEFT JOIN pay ON pay.d = days.d
      ORDER BY days.d`;

    return rows.map((r) => ({
      date: r.d.toISOString().slice(0, 10),
      acceptedCount: n(r.accepted),
      deliveredCount: n(r.delivered),
      cancelledCount: n(r.cancelled),
      revenueKurus: n(r.revenue),
      grossKurus: n(r.gross),
      discountKurus: n(r.discount),
      cancelledKurus: n(r.cancelled_amount),
      collectionKurus: n(r.collection),
    }));
  }

  private async totals(from: string, to: string): Promise<Totals> {
    return (await this.daily(from, to)).reduce<Totals>((acc, d) => {
      for (const k of Object.keys(acc) as (keyof Totals)[]) acc[k] += d[k];
      return acc;
    }, emptyTotals());
  }

  private async collectionsByMethod(from: string, to: string) {
    const rows = await this.prisma.$queryRaw<
      { id: string; name: string; kind: string; paid: bigint; refunded: bigint; count: bigint }[]
    >`
      SELECT m.id, m.name, m.kind::text,
             COALESCE(sum(p.amount_kurus) FILTER (WHERE p.type = 'PAYMENT'), 0)::bigint AS paid,
             COALESCE(sum(p.amount_kurus) FILTER (WHERE p.type = 'REFUND'), 0)::bigint AS refunded,
             count(p.id) FILTER (WHERE p.type = 'PAYMENT')::bigint AS count
      FROM payment_methods m
      LEFT JOIN payments p ON p.payment_method_id = m.id AND p.business_date BETWEEN ${from}::date AND ${to}::date
      GROUP BY m.id
      ORDER BY m.sort_order, m.name`;
    return rows.map((r) => ({
      paymentMethodId: r.id,
      name: r.name,
      kind: r.kind,
      paidKurus: n(r.paid),
      refundedKurus: n(r.refunded),
      netKurus: n(r.paid) - n(r.refunded),
      paymentCount: n(r.count),
    }));
  }

  /** Anlık durum (tarih filtresinden bağımsız) */
  private async snapshot() {
    const [row] = await this.prisma.$queryRaw<
      { active: bigint; advances: bigint; receivable: bigint; receivable_count: bigint }[]
    >`
      SELECT
        count(*) FILTER (WHERE status IN ('WAITING','TAKEN_IN','WASHING','READY'))::bigint AS active,
        COALESCE(sum(paid_kurus) FILTER (WHERE status IN ('WAITING','TAKEN_IN','WASHING','READY')), 0)::bigint AS advances,
        COALESCE(sum(total_kurus - paid_kurus) FILTER (WHERE status = 'DELIVERED' AND settlement = 'DIRECT'), 0)::bigint AS receivable,
        count(*) FILTER (WHERE status = 'DELIVERED' AND settlement = 'DIRECT' AND total_kurus > paid_kurus)::bigint AS receivable_count
      FROM vehicle_orders`;
    return {
      activeCount: n(row?.active),
      advanceKurus: n(row?.advances),
      directReceivableKurus: n(row?.receivable),
      directReceivableCount: n(row?.receivable_count),
    };
  }

  private async unpaidDelivered() {
    const rows = await this.prisma.vehicleOrder.findMany({
      where: { status: 'DELIVERED', settlement: 'DIRECT', paymentStatus: { not: 'PAID' } },
      orderBy: { deliveredAt: 'asc' },
      take: 50,
      select: {
        id: true,
        orderNo: true,
        plateSnapshot: true,
        customerNameSnapshot: true,
        totalKurus: true,
        paidKurus: true,
        deliveredAt: true,
        customer: { select: { phoneE164: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      orderNo: r.orderNo,
      plate: r.plateSnapshot,
      customerName: r.customerNameSnapshot,
      phoneE164: r.customer.phoneE164,
      totalKurus: r.totalKurus,
      remainingKurus: r.totalKurus - r.paidKurus,
      deliveredAt: r.deliveredAt?.toISOString() ?? null,
    }));
  }
}

function emptyTotals(): Totals {
  return {
    acceptedCount: 0,
    deliveredCount: 0,
    cancelledCount: 0,
    revenueKurus: 0,
    grossKurus: 0,
    discountKurus: 0,
    collectionKurus: 0,
    cancelledKurus: 0,
  };
}

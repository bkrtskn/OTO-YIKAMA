import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { addBusinessDays, toBusinessDate } from '@kuzhan/shared';
import { dateOnly, notFound, parseInput } from '../../common/validation';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { StatementQuerySchema } from './finance.schemas';

export interface AccountListItem {
  id: string;
  customerId: string;
  customerName: string;
  companyName: string | null;
  phoneE164: string | null;
  balanceKurus: number;
  creditLimitKurus: number | null;
  lastActivityDate: string | null;
  isActive: boolean;
}

/** Cari hesaplar: bakiye = Σ BORÇ − Σ ALACAK (docs/02 §7.4) */
@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<AccountListItem[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        customer_id: string;
        full_name: string;
        company_name: string | null;
        phone_e164: string | null;
        credit_limit_kurus: number | null;
        is_active: boolean;
        balance: bigint;
        last_date: Date | null;
      }[]
    >`
      SELECT a.id, a.customer_id, c.full_name, c.company_name, c.phone_e164, a.credit_limit_kurus, a.is_active,
             COALESCE(SUM(CASE WHEN t.direction = 'DEBIT' THEN t.amount_kurus ELSE -t.amount_kurus END), 0)::bigint AS balance,
             MAX(t.business_date) AS last_date
      FROM customer_accounts a
      JOIN customers c ON c.id = a.customer_id
      LEFT JOIN account_transactions t ON t.account_id = a.id
      GROUP BY a.id, c.id
      ORDER BY balance DESC, c.full_name ASC`;
    return rows.map((r) => ({
      id: r.id,
      customerId: r.customer_id,
      customerName: r.full_name,
      companyName: r.company_name,
      phoneE164: r.phone_e164,
      balanceKurus: Number(r.balance),
      creditLimitKurus: r.credit_limit_kurus,
      lastActivityDate: r.last_date ? r.last_date.toISOString().slice(0, 10) : null,
      isActive: r.is_active,
    }));
  }

  /** Ekstre: açılış bakiyesi + dönem hareketleri (yürüyen bakiye) + kapanış */
  async statement(accountId: string, query: unknown) {
    const q = parseInput(StatementQuerySchema, query);
    const today = toBusinessDate(new Date());
    const to = q.to ?? today;
    const from = q.from ?? addBusinessDays(to, -89);

    const account = await this.prisma.customerAccount.findUnique({
      where: { id: accountId },
      include: {
        customer: { select: { id: true, fullName: true, companyName: true, phoneE164: true } },
      },
    });
    if (!account) throw notFound('Cari hesap');

    const [openingRows, txs] = await Promise.all([
      this.prisma.accountTransaction.groupBy({
        by: ['direction'],
        where: { accountId, businessDate: { lt: dateOnly(from) } },
        _sum: { amountKurus: true },
      }),
      this.prisma.accountTransaction.findMany({
        where: { accountId, businessDate: { gte: dateOnly(from), lte: dateOnly(to) } },
        orderBy: [{ businessDate: 'asc' }, { createdAt: 'asc' }],
        include: {
          order: { select: { id: true, orderNo: true, plateSnapshot: true } },
          payment: { select: { type: true, paymentMethod: { select: { name: true } } } },
        },
      }),
    ]);
    const sum = (d: 'DEBIT' | 'CREDIT') =>
      openingRows.find((r) => r.direction === d)?._sum.amountKurus ?? 0;
    const opening = sum('DEBIT') - sum('CREDIT');

    let running = opening;
    const lines = txs.map((t) => {
      running += t.direction === 'DEBIT' ? t.amountKurus : -t.amountKurus;
      return {
        id: t.id,
        businessDate: t.businessDate.toISOString().slice(0, 10),
        direction: t.direction,
        amountKurus: t.amountKurus,
        description: t.description,
        order: t.order,
        paymentMethodName: t.payment?.paymentMethod.name ?? null,
        balanceKurus: running,
      };
    });

    const balance = await this.currentBalance(accountId);
    return {
      account: {
        id: account.id,
        isActive: account.isActive,
        creditLimitKurus: account.creditLimitKurus,
        paymentTermDays: account.paymentTermDays,
        customer: account.customer,
      },
      from,
      to,
      openingKurus: opening,
      closingKurus: running,
      balanceKurus: balance,
      lines,
    };
  }

  /** Cari hesabı yoksa açar (araç "cariye yaz" ile kabul edildiğinde) */
  async ensureForCustomer(tx: Prisma.TransactionClient, customerId: string) {
    const existing = await tx.customerAccount.findUnique({ where: { customerId } });
    if (existing) return existing;
    return tx.customerAccount.create({ data: { customerId } });
  }

  private async currentBalance(accountId: string) {
    const rows = await this.prisma.accountTransaction.groupBy({
      by: ['direction'],
      where: { accountId },
      _sum: { amountKurus: true },
    });
    const sum = (d: 'DEBIT' | 'CREDIT') =>
      rows.find((r) => r.direction === d)?._sum.amountKurus ?? 0;
    return sum('DEBIT') - sum('CREDIT');
  }
}

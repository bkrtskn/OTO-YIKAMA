import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { derivePaymentStatus, formatTRY, toBusinessDate } from '@kuzhan/shared';
import { AppError } from '../../common/errors/app-error';
import {
  conflict,
  dateOnly,
  isUniqueViolation,
  notFound,
  parseInput,
  unprocessable,
} from '../../common/validation';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ActorService } from '../actor/actor.service';
import { AuditService } from '../actor/audit.service';
import { type PaymentInput, PaymentInputSchema, RefundInputSchema } from './finance.schemas';

type Tx = Prisma.TransactionClient;

/**
 * Tahsilat ve iade (docs/02 §7). Kurallar:
 * - Ödeme/iade kayıtları silinmez; düzeltme iade ile yapılır.
 * - Sadece NAKİT hareketler kasaya yazılır.
 * - Sipariş ödemesi `paid_kurus` ve `payment_status` cache'ini aynı transaction'da günceller.
 * - Fazla ödeme ve fazla iade engellenir.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actor: ActorService,
    private readonly audit: AuditService,
  ) {}

  /** Araç (sipariş) için ödeme al */
  async payOrder(orderId: string, input: unknown) {
    const data = parseInput(PaymentInputSchema, input);
    const existing = await this.findByIdempotencyKey(data.idempotencyKey);
    if (existing) return existing;
    const userId = await this.actor.currentUserId();

    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await tx.vehicleOrder.findUnique({ where: { id: orderId } });
        if (!order) throw notFound('Araç kaydı');
        if (order.status === 'CANCELLED')
          throw conflict('ORDER_CANCELLED', 'İptal edilmiş araca ödeme alınamaz.');
        if (order.settlement === 'ACCOUNT') {
          throw conflict('ORDER_ON_ACCOUNT', 'Bu araç cariye yazıldı; ödeme cari hesaptan alınır.');
        }
        const remaining = order.totalKurus - order.paidKurus;
        if (data.amountKurus > remaining) {
          throw unprocessable(
            'OVERPAYMENT',
            remaining === 0
              ? 'Bu aracın ödemesi zaten tamamlandı.'
              : `Kalan tutar ${formatTRY(remaining)}; daha fazlası alınamaz.`,
          );
        }
        const payment = await this.createPayment(tx, userId, { ...data, orderId });
        const paid = order.paidKurus + data.amountKurus;
        await this.updateOrderPaid(tx, order.id, order.paidKurus, paid, order.totalKurus);
        await this.audit.log(tx, {
          actorUserId: userId,
          action: 'payment.create',
          entity: 'payment',
          entityId: payment.id,
          after: { orderId, amountKurus: data.amountKurus, paymentMethodId: data.paymentMethodId },
        });
        return payment;
      });
    } catch (err) {
      return this.recoverIdempotent(err, data.idempotencyKey);
    }
  }

  /** Cari hesaptan tahsilat (bakiye bazlı, docs/02 §7.4) */
  async payAccount(accountId: string, input: unknown) {
    const data = parseInput(PaymentInputSchema, input);
    const existing = await this.findByIdempotencyKey(data.idempotencyKey);
    if (existing) return existing;
    const userId = await this.actor.currentUserId();

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const account = await tx.customerAccount.findUnique({ where: { id: accountId } });
          if (!account) throw notFound('Cari hesap');
          const balance = await this.accountBalance(tx, accountId);
          if (data.amountKurus > balance) {
            throw unprocessable(
              'OVERPAYMENT',
              balance <= 0
                ? 'Bu cari hesabın borcu yok.'
                : `Cari bakiye ${formatTRY(balance)}; daha fazlası alınamaz.`,
            );
          }
          const payment = await this.createPayment(tx, userId, { ...data, accountId });
          await tx.accountTransaction.create({
            data: {
              accountId,
              direction: 'CREDIT',
              amountKurus: data.amountKurus,
              paymentId: payment.id,
              businessDate: dateOnly(toBusinessDate(payment.receivedAt)),
              description: data.note || 'Cari tahsilat',
            },
          });
          await this.audit.log(tx, {
            actorUserId: userId,
            action: 'account.payment',
            entity: 'payment',
            entityId: payment.id,
            after: {
              accountId,
              amountKurus: data.amountKurus,
              paymentMethodId: data.paymentMethodId,
            },
          });
          return payment;
        },
        // Bakiye kontrolü ile kayıt arasında başka tahsilat girmesin
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      return this.recoverIdempotent(err, data.idempotencyKey);
    }
  }

  /** Ödemenin tamamını veya bir kısmını iade et */
  async refund(paymentId: string, input: unknown) {
    const data = parseInput(RefundInputSchema, input);
    const existing = await this.findByIdempotencyKey(data.idempotencyKey);
    if (existing) return existing;
    const userId = await this.actor.currentUserId();

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const original = await tx.payment.findUnique({
            where: { id: paymentId },
            include: { refunds: true },
          });
          if (!original || original.type !== 'PAYMENT') throw notFound('Ödeme');
          const refundable =
            original.amountKurus - original.refunds.reduce((a, r) => a + r.amountKurus, 0);
          if (data.amountKurus > refundable) {
            throw unprocessable(
              'OVER_REFUND',
              refundable === 0
                ? 'Bu ödeme zaten tamamen iade edildi.'
                : `En fazla ${formatTRY(refundable)} iade edilebilir.`,
            );
          }

          const refund = await this.createPayment(tx, userId, {
            paymentMethodId: original.paymentMethodId,
            amountKurus: data.amountKurus,
            note: data.note,
            idempotencyKey: data.idempotencyKey,
            orderId: original.orderId,
            accountId: original.accountId,
            refundOfId: original.id,
          });

          if (original.orderId) {
            const order = await tx.vehicleOrder.findUniqueOrThrow({
              where: { id: original.orderId },
            });
            await this.updateOrderPaid(
              tx,
              order.id,
              order.paidKurus,
              order.paidKurus - data.amountKurus,
              order.totalKurus,
            );
          }
          if (original.accountId) {
            // Cari tahsilatın iadesi borcu geri yükler
            await tx.accountTransaction.create({
              data: {
                accountId: original.accountId,
                direction: 'DEBIT',
                amountKurus: data.amountKurus,
                paymentId: refund.id,
                businessDate: dateOnly(toBusinessDate(refund.receivedAt)),
                description: `İade: ${data.note}`,
              },
            });
          }
          await this.audit.log(tx, {
            actorUserId: userId,
            action: 'payment.refund',
            entity: 'payment',
            entityId: refund.id,
            after: { refundOfId: original.id, amountKurus: data.amountKurus, note: data.note },
          });
          return refund;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      return this.recoverIdempotent(err, data.idempotencyKey);
    }
  }

  async accountBalance(tx: Tx, accountId: string): Promise<number> {
    const rows = await tx.accountTransaction.groupBy({
      by: ['direction'],
      where: { accountId },
      _sum: { amountKurus: true },
    });
    const sum = (d: 'DEBIT' | 'CREDIT') =>
      rows.find((r) => r.direction === d)?._sum.amountKurus ?? 0;
    return sum('DEBIT') - sum('CREDIT');
  }

  private async createPayment(
    tx: Tx,
    userId: string,
    p: PaymentInput & { orderId?: string | null; accountId?: string | null; refundOfId?: string },
  ) {
    const method = await tx.paymentMethod.findUnique({ where: { id: p.paymentMethodId } });
    if (!method || !method.isActive) throw notFound('Ödeme yöntemi');
    const receivedAt = new Date();
    const businessDate = toBusinessDate(receivedAt);
    const isRefund = Boolean(p.refundOfId);

    if (method.kind === 'CASH') {
      const closed = await tx.cashDayClose.findUnique({
        where: { businessDate: dateOnly(businessDate) },
      });
      if (closed)
        throw conflict('CASH_DAY_CLOSED', 'Bugünün kasası kapatıldı; nakit hareket yazılamaz.');
    }

    const payment = await tx.payment.create({
      data: {
        type: isRefund ? 'REFUND' : 'PAYMENT',
        orderId: p.orderId ?? null,
        accountId: p.accountId ?? null,
        paymentMethodId: method.id,
        amountKurus: p.amountKurus,
        refundOfId: p.refundOfId ?? null,
        receivedAt,
        businessDate: dateOnly(businessDate),
        receivedById: userId,
        idempotencyKey: p.idempotencyKey ?? null,
        note: p.note || null,
      },
      include: { paymentMethod: { select: { name: true, kind: true } } },
    });

    if (method.kind === 'CASH') {
      await tx.cashTransaction.create({
        data: {
          direction: isRefund ? 'OUT' : 'IN',
          source: isRefund ? 'REFUND' : 'PAYMENT',
          amountKurus: p.amountKurus,
          paymentId: payment.id,
          businessDate: dateOnly(businessDate),
          description: p.note || null,
          createdById: userId,
        },
      });
    }
    return payment;
  }

  /** İyimser kilit: arada başka ödeme girdiyse 409 */
  private async updateOrderPaid(
    tx: Tx,
    orderId: string,
    expectedPaid: number,
    newPaid: number,
    total: number,
  ) {
    const res = await tx.vehicleOrder.updateMany({
      where: { id: orderId, paidKurus: expectedPaid },
      data: { paidKurus: newPaid, paymentStatus: derivePaymentStatus(total, newPaid) },
    });
    if (res.count === 0) {
      throw new AppError(
        'CONFLICT',
        'Kayıt başka bir işlemle değişti. Sayfayı yenileyin.',
        HttpStatus.CONFLICT,
      );
    }
  }

  private async findByIdempotencyKey(key: string | undefined) {
    if (!key) return null;
    return this.prisma.payment.findUnique({
      where: { idempotencyKey: key },
      include: { paymentMethod: { select: { name: true, kind: true } } },
    });
  }

  private async recoverIdempotent(err: unknown, key: string | undefined) {
    if (key && isUniqueViolation(err)) {
      const existing = await this.findByIdempotencyKey(key);
      if (existing) return existing;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') {
      throw conflict('CONFLICT', 'Aynı anda başka bir işlem yapıldı. Lütfen tekrar deneyin.');
    }
    throw err;
  }
}

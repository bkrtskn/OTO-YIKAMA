import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUSES,
  PLATE_MAX_LENGTH,
  PLATE_MIN_LENGTH,
  allocateKurus,
  allowedNextStatuses,
  getTransitionRule,
  isTurkishPlate,
  normalizePlate,
  formatPlate,
  normalizeTurkishPhone,
  remainingKurus,
  sumKurus,
  timestampFieldFor,
  toBusinessDate,
  type OrderStatus,
} from '@kuzhan/shared';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import {
  conflict,
  dateOnly,
  isUniqueViolation,
  notFound,
  parseInput,
  unprocessable,
  zKurus,
  zUuid,
} from '../../common/validation';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ActorService } from '../actor/actor.service';
import { AuditService } from '../actor/audit.service';
import { CatalogService } from '../catalog/catalog.service';
import { AccountsService } from '../finance/accounts.service';

const ACTIVE = ACTIVE_ORDER_STATUSES as OrderStatus[];

export const CreateOrderSchema = z.object({
  plate: z
    .string()
    .transform(normalizePlate)
    .pipe(
      z
        .string()
        .min(PLATE_MIN_LENGTH, 'Plaka girilmelidir.')
        .max(PLATE_MAX_LENGTH, `Plaka en fazla ${PLATE_MAX_LENGTH} karakter olabilir.`),
    ),
  customerName: z.string().trim().min(2, 'Müşteri adı en az 2 karakter olmalıdır.').max(120),
  phone: z.string().trim().max(30).optional(),
  vehicleTypeId: zUuid.nullable(),
  brand: z.string().trim().max(40).optional(),
  model: z.string().trim().max(40).optional(),
  serviceIds: z
    .array(zUuid)
    .min(1, 'En az bir hizmet seçilmelidir.')
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, 'Aynı hizmet iki kez seçilemez.'),
  manualDiscountKurus: zKurus.min(0, 'İndirim negatif olamaz.').default(0),
  settlement: z.enum(['DIRECT', 'ACCOUNT']).default('DIRECT'),
  notes: z.string().trim().max(500).optional(),
});

export const TransitionSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(300).optional(),
});

const ORDER_DETAIL_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  statusHistory: {
    orderBy: { createdAt: 'asc' },
    include: { changedBy: { select: { fullName: true } } },
  },
  payments: {
    orderBy: { receivedAt: 'asc' },
    include: {
      paymentMethod: { select: { name: true, kind: true } },
      refunds: { select: { amountKurus: true } },
    },
  },
  customer: {
    select: { id: true, fullName: true, phoneE164: true, account: { select: { id: true } } },
  },
  vehicle: { select: { id: true, plateDisplay: true, brand: true, model: true } },
  vehicleType: { select: { id: true, name: true } },
} satisfies Prisma.VehicleOrderInclude;

type OrderDetailRow = Prisma.VehicleOrderGetPayload<{ include: typeof ORDER_DETAIL_INCLUDE }>;

const ORDER_LIST_SELECT = {
  id: true,
  orderNo: true,
  plateSnapshot: true,
  customerNameSnapshot: true,
  status: true,
  paymentStatus: true,
  settlement: true,
  totalKurus: true,
  paidKurus: true,
  acceptedAt: true,
  readyAt: true,
  deliveredAt: true,
  vehicleType: { select: { name: true } },
  items: { select: { serviceNameSnapshot: true } },
} satisfies Prisma.VehicleOrderSelect;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actor: ActorService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogService,
    private readonly accounts: AccountsService,
  ) {}

  /** Araç kabul — tek transaction (docs/02 §6.1) */
  async create(input: unknown) {
    const data = parseInput(CreateOrderSchema, input);
    let phoneE164: string | null = null;
    if (data.phone) {
      phoneE164 = normalizeTurkishPhone(data.phone);
      if (!phoneE164)
        throw new AppError('VALIDATION_ERROR', 'Telefon numarası geçersiz (ör. 0554 498 68 21).');
    }
    const prices = await this.catalog.resolvePrices(data.serviceIds, data.vehicleTypeId);
    const subtotal = sumKurus(prices.map((p) => p.priceKurus));
    if (data.manualDiscountKurus > subtotal) {
      throw unprocessable('DISCOUNT_TOO_HIGH', 'İndirim, hizmet toplamından büyük olamaz.');
    }
    // İndirim kalemlere kuruş kaybı olmadan dağıtılır (hizmet bazlı gelir raporu tutsun)
    const discounts = allocateKurus(
      data.manualDiscountKurus,
      prices.map((p) => p.priceKurus),
    );
    const userId = await this.actor.currentUserId();

    // Sıra numarası çakışırsa (aynı anda iki kabul) birkaç kez yeniden dene
    for (let attempt = 0; ; attempt++) {
      try {
        const id = await this.prisma.$transaction((tx) =>
          this.createInTx(tx, data, phoneE164, prices, discounts, subtotal, userId),
        );
        return this.get(id);
      } catch (err) {
        if (isUniqueViolation(err) && attempt < 4) {
          const target = String((err as Prisma.PrismaClientKnownRequestError).meta?.target ?? '');
          if (target.includes('order_no')) continue;
          throw conflict('ORDER_ALREADY_ACTIVE', 'Bu araç zaten işlemde.');
        }
        throw err;
      }
    }
  }

  private async createInTx(
    tx: Prisma.TransactionClient,
    data: z.infer<typeof CreateOrderSchema>,
    phoneE164: string | null,
    prices: Awaited<ReturnType<CatalogService['resolvePrices']>>,
    discounts: number[],
    subtotal: number,
    userId: string,
  ): Promise<string> {
    const now = new Date();

    // 1) Araç (normalize plakaya göre tekil)
    const vehicle = await tx.vehicle.upsert({
      where: { plateNormalized: data.plate },
      create: {
        plateNormalized: data.plate,
        plateDisplay: formatPlate(data.plate),
        isForeignPlate: !isTurkishPlate(data.plate),
        vehicleTypeId: data.vehicleTypeId,
        brand: data.brand || null,
        model: data.model || null,
      },
      update: {
        deletedAt: null,
        ...(data.vehicleTypeId ? { vehicleTypeId: data.vehicleTypeId } : {}),
        ...(data.brand ? { brand: data.brand } : {}),
        ...(data.model ? { model: data.model } : {}),
      },
    });

    const active = await tx.vehicleOrder.findFirst({
      where: { vehicleId: vehicle.id, status: { in: ACTIVE } },
      select: { orderNo: true },
    });
    if (active)
      throw conflict('ORDER_ALREADY_ACTIVE', `Bu araç zaten işlemde (kayıt ${active.orderNo}).`);

    // 2) Müşteri: telefonla eşleşen → araca bağlı müşteri → yeni müşteri
    let customer = phoneE164
      ? await tx.customer.findFirst({
          where: { phoneE164, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        })
      : null;
    if (!customer && !phoneE164) {
      const link = await tx.customerVehicle.findFirst({
        where: { vehicleId: vehicle.id, unlinkedAt: null, customer: { deletedAt: null } },
        orderBy: [{ isPrimary: 'desc' }, { linkedAt: 'desc' }],
        include: { customer: true },
      });
      customer = link?.customer ?? null;
    }
    if (!customer) {
      customer = await tx.customer.create({ data: { fullName: data.customerName, phoneE164 } });
    }
    const linked = await tx.customerVehicle.findFirst({
      where: { customerId: customer.id, vehicleId: vehicle.id, unlinkedAt: null },
    });
    if (!linked) {
      const others = await tx.customerVehicle.count({
        where: { vehicleId: vehicle.id, unlinkedAt: null },
      });
      await tx.customerVehicle.create({
        data: { customerId: customer.id, vehicleId: vehicle.id, isPrimary: others === 0 },
      });
    }

    // 3) Cari
    if (data.settlement === 'ACCOUNT') {
      const account = await this.accounts.ensureForCustomer(tx, customer.id);
      if (!account.isActive) throw conflict('ACCOUNT_INACTIVE', 'Müşterinin cari hesabı pasif.');
    }

    // 4) Sıra no: YYMMDD-NNN (İstanbul iş günü)
    const day = toBusinessDate(now).replace(/-/g, '').slice(2);
    const todayCount = await tx.vehicleOrder.count({
      where: { orderNo: { startsWith: `${day}-` } },
    });
    const orderNo = `${day}-${String(todayCount + 1).padStart(3, '0')}`;

    const total = subtotal - data.manualDiscountKurus;
    const order = await tx.vehicleOrder.create({
      data: {
        orderNo,
        customerId: customer.id,
        vehicleId: vehicle.id,
        vehicleTypeId: data.vehicleTypeId ?? vehicle.vehicleTypeId,
        customerNameSnapshot: customer.fullName,
        plateSnapshot: vehicle.plateDisplay,
        settlement: data.settlement,
        subtotalKurus: subtotal,
        manualDiscountKurus: data.manualDiscountKurus,
        totalKurus: total,
        paymentStatus: total === 0 ? 'PAID' : 'UNPAID',
        estimatedMinutes: prices.reduce((a, p) => a + p.durationMinutes, 0),
        acceptedAt: now,
        notes: data.notes || null,
        createdById: userId,
        items: {
          create: prices.map((p, i) => ({
            serviceId: p.serviceId,
            serviceNameSnapshot: p.name,
            unitPriceKurus: p.priceKurus,
            discountKurus: discounts[i]!,
            lineTotalKurus: p.priceKurus - discounts[i]!,
            vatRateBps: p.vatRateBps,
          })),
        },
        statusHistory: { create: { toStatus: 'WAITING', changedById: userId } },
      },
    });

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        firstVisitAt: customer.firstVisitAt ?? now,
        lastVisitAt: now,
        visitCount: { increment: 1 },
      },
    });
    await this.audit.log(tx, {
      actorUserId: userId,
      action: 'order.create',
      entity: 'vehicle_order',
      entityId: order.id,
      after: {
        orderNo,
        plate: vehicle.plateDisplay,
        totalKurus: total,
        settlement: data.settlement,
      },
    });
    return order.id;
  }

  /** Durum değiştir (docs/02 §6.2) */
  async transition(orderId: string, input: unknown) {
    const data = parseInput(TransitionSchema, input);
    const userId = await this.actor.currentUserId();

    await this.prisma.$transaction(async (tx) => {
      const order = await tx.vehicleOrder.findUnique({ where: { id: orderId } });
      if (!order) throw notFound('Araç kaydı');
      const from = order.status as OrderStatus;
      const rule = getTransitionRule(from, data.to);
      if (!rule) throw conflict('ORDER_INVALID_TRANSITION', 'Bu durum değişikliği yapılamaz.');
      if (rule.requiresReason && !data.reason) {
        throw new AppError(
          'REASON_REQUIRED',
          'Bu işlem için gerekçe girilmelidir.',
          HttpStatus.BAD_REQUEST,
        );
      }
      if (data.to === 'CANCELLED' && order.paidKurus > 0) {
        throw conflict(
          'ORDER_HAS_PAYMENTS',
          'Ödemesi alınmış araç iptal edilemez; önce iade yapın.',
        );
      }

      const now = new Date();
      const field = timestampFieldFor(data.to);
      const stamp: Prisma.VehicleOrderUpdateManyMutationInput = {};
      if (field === 'workStartedAt') {
        if (!order.workStartedAt) stamp.workStartedAt = now;
      } else if (field) {
        stamp[field] = now;
      }
      if (data.to === 'CANCELLED') stamp.cancelReason = data.reason ?? null;

      // İyimser kilit: aynı anda iki kişi basarsa ikincisi 409 alır
      const res = await tx.vehicleOrder.updateMany({
        where: { id: orderId, status: from },
        data: { status: data.to, ...stamp },
      });
      if (res.count === 0) {
        throw new AppError(
          'CONFLICT',
          'Kayıt başka bir işlemle değişti. Sayfayı yenileyin.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.vehicleStatusHistory.create({
        data: {
          orderId,
          fromStatus: from,
          toStatus: data.to,
          changedById: userId,
          reason: data.reason || null,
        },
      });

      // Teslimde ciro tanınır; cariye yazılan araç bu anda cari borcuna eklenir
      if (data.to === 'DELIVERED' && order.settlement === 'ACCOUNT' && order.totalKurus > 0) {
        const account = await this.accounts.ensureForCustomer(tx, order.customerId);
        await tx.accountTransaction.create({
          data: {
            accountId: account.id,
            direction: 'DEBIT',
            amountKurus: order.totalKurus,
            orderId: order.id,
            businessDate: dateOnly(toBusinessDate(now)),
            description: `Araç ${order.orderNo} · ${order.plateSnapshot}`,
          },
        });
      }
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'order.transition',
        entity: 'vehicle_order',
        entityId: orderId,
        before: { status: from },
        after: { status: data.to, reason: data.reason ?? null },
      });
    });
    return this.get(orderId);
  }

  /** Operasyon ekranı: içerideki araçlar + bugün çıkanlar */
  async board() {
    const today = toBusinessDate(new Date());
    const [active, deliveredToday] = await Promise.all([
      this.prisma.vehicleOrder.findMany({
        where: { status: { in: ACTIVE } },
        orderBy: { acceptedAt: 'asc' },
        select: ORDER_LIST_SELECT,
      }),
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM vehicle_orders
        WHERE status IN ('DELIVERED', 'CANCELLED')
          AND (COALESCE(delivered_at, cancelled_at) AT TIME ZONE 'Europe/Istanbul')::date = ${today}::date`.then(
        (rows) =>
          this.prisma.vehicleOrder.findMany({
            where: { id: { in: rows.map((r) => r.id) } },
            orderBy: [{ deliveredAt: 'desc' }, { cancelledAt: 'desc' }],
            select: { ...ORDER_LIST_SELECT, cancelledAt: true },
          }),
      ),
    ]);
    return {
      businessDate: today,
      active: active.map(toListItem),
      closedToday: deliveredToday.map(toListItem),
    };
  }

  async get(orderId: string) {
    const order = await this.prisma.vehicleOrder.findUnique({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) throw notFound('Araç kaydı');
    return toDetail(order);
  }
}

type ListRow = Prisma.VehicleOrderGetPayload<{ select: typeof ORDER_LIST_SELECT }>;

function toListItem(o: ListRow) {
  return {
    id: o.id,
    orderNo: o.orderNo,
    plate: o.plateSnapshot,
    customerName: o.customerNameSnapshot,
    vehicleType: o.vehicleType?.name ?? null,
    services: o.items.map((i) => i.serviceNameSnapshot),
    status: o.status,
    paymentStatus: o.paymentStatus,
    settlement: o.settlement,
    totalKurus: o.totalKurus,
    paidKurus: o.paidKurus,
    acceptedAt: o.acceptedAt.toISOString(),
    readyAt: o.readyAt?.toISOString() ?? null,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    allowedNext: allowedNextStatuses(o.status as OrderStatus),
  };
}

function toDetail(o: OrderDetailRow) {
  return {
    id: o.id,
    orderNo: o.orderNo,
    plate: o.plateSnapshot,
    customerName: o.customerNameSnapshot,
    customer: {
      id: o.customer.id,
      fullName: o.customer.fullName,
      phoneE164: o.customer.phoneE164,
      accountId: o.customer.account?.id ?? null,
    },
    vehicle: o.vehicle,
    vehicleType: o.vehicleType,
    status: o.status,
    paymentStatus: o.paymentStatus,
    settlement: o.settlement,
    subtotalKurus: o.subtotalKurus,
    manualDiscountKurus: o.manualDiscountKurus,
    campaignDiscountKurus: o.campaignDiscountKurus,
    totalKurus: o.totalKurus,
    paidKurus: o.paidKurus,
    remainingKurus: o.settlement === 'ACCOUNT' ? 0 : remainingKurus(o.totalKurus, o.paidKurus),
    estimatedMinutes: o.estimatedMinutes,
    notes: o.notes,
    cancelReason: o.cancelReason,
    acceptedAt: o.acceptedAt.toISOString(),
    workStartedAt: o.workStartedAt?.toISOString() ?? null,
    readyAt: o.readyAt?.toISOString() ?? null,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    allowedNext: allowedNextStatuses(o.status as OrderStatus).map((to) => ({
      to,
      requiresReason: getTransitionRule(o.status as OrderStatus, to)!.requiresReason,
    })),
    items: o.items.map((i) => ({
      id: i.id,
      serviceName: i.serviceNameSnapshot,
      unitPriceKurus: i.unitPriceKurus,
      quantity: i.quantity,
      discountKurus: i.discountKurus,
      lineTotalKurus: i.lineTotalKurus,
    })),
    history: o.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      changedBy: h.changedBy?.fullName ?? null,
      at: h.createdAt.toISOString(),
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      type: p.type,
      amountKurus: p.amountKurus,
      methodName: p.paymentMethod.name,
      methodKind: p.paymentMethod.kind,
      receivedAt: p.receivedAt.toISOString(),
      note: p.note,
      refundOfId: p.refundOfId,
      refundableKurus:
        p.type === 'PAYMENT' ? p.amountKurus - p.refunds.reduce((a, r) => a + r.amountKurus, 0) : 0,
    })),
  };
}

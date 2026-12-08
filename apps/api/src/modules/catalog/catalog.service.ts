import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  conflict,
  isUniqueViolation,
  notFound,
  parseInput,
  unprocessable,
  zPositiveKurus,
  zUuid,
} from '../../common/validation';

const zPrice = z.object({
  vehicleTypeId: zUuid.nullable(),
  priceKurus: zPositiveKurus,
});

export const CreateServiceSchema = z.object({
  name: z.string().trim().min(2, 'Hizmet adı en az 2 karakter olmalıdır.').max(80),
  description: z.string().trim().max(500).optional(),
  durationMinutes: z.number().int().min(1, 'Süre en az 1 dakika olmalıdır.').max(600),
  prices: z
    .array(zPrice)
    .min(1, 'En az bir fiyat girilmelidir.')
    .refine(
      (p) => new Set(p.map((x) => x.vehicleTypeId ?? '')).size === p.length,
      'Aynı araç tipi için iki fiyat girilemez.',
    ),
});

export const SetPriceSchema = zPrice;

export interface ServiceWithPrices {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  isActive: boolean;
  /** vehicleTypeId → kuruş. null anahtarı "tüm araç tipleri" için "*" ile gösterilir. */
  prices: { vehicleTypeId: string | null; priceKurus: number; validFrom: string }[];
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async getCatalog() {
    const now = new Date();
    const [vehicleTypes, paymentMethods, services] = await Promise.all([
      this.prisma.vehicleType.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true },
      }),
      this.prisma.paymentMethod.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, kind: true },
      }),
      this.prisma.service.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: {
          prices: {
            where: { validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }] },
            orderBy: { validFrom: 'desc' },
          },
        },
      }),
    ]);

    return {
      vehicleTypes,
      paymentMethods,
      services: services.map((s): ServiceWithPrices => ({
        id: s.id,
        name: s.name,
        description: s.description,
        durationMinutes: s.durationMinutes,
        isActive: s.isActive,
        prices: s.prices.map((p) => ({
          vehicleTypeId: p.vehicleTypeId,
          priceKurus: p.priceKurus,
          validFrom: p.validFrom.toISOString(),
        })),
      })),
    };
  }

  async createService(input: unknown) {
    const data = parseInput(CreateServiceSchema, input);
    await this.assertVehicleTypes(data.prices.map((p) => p.vehicleTypeId));
    try {
      return await this.prisma.service.create({
        data: {
          name: data.name,
          description: data.description || null,
          durationMinutes: data.durationMinutes,
          prices: {
            create: data.prices.map((p) => ({
              vehicleTypeId: p.vehicleTypeId,
              priceKurus: p.priceKurus,
            })),
          },
        },
        select: { id: true, name: true },
      });
    } catch (err) {
      if (isUniqueViolation(err))
        throw conflict('SERVICE_EXISTS', 'Bu isimde bir hizmet zaten var.');
      throw err;
    }
  }

  /**
   * Fiyat değişikliği: eski fiyat kapatılır (valid_to = şimdi), yeni satır açılır.
   * Geçmiş araç kayıtları kendi fiyat snapshot'ını taşıdığı için etkilenmez.
   */
  async setPrice(serviceId: string, input: unknown) {
    const data = parseInput(SetPriceSchema, input);
    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, deletedAt: null },
    });
    if (!service) throw notFound('Hizmet');
    await this.assertVehicleTypes([data.vehicleTypeId]);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.servicePrice.updateMany({
        where: { serviceId, vehicleTypeId: data.vehicleTypeId, validTo: null },
        data: { validTo: now },
      }),
      this.prisma.servicePrice.create({
        data: {
          serviceId,
          vehicleTypeId: data.vehicleTypeId,
          priceKurus: data.priceKurus,
          validFrom: now,
        },
      }),
    ]);
    return { ok: true };
  }

  async setActive(serviceId: string, isActive: boolean) {
    const res = await this.prisma.service.updateMany({
      where: { id: serviceId, deletedAt: null },
      data: { isActive },
    });
    if (res.count === 0) throw notFound('Hizmet');
    return { ok: true };
  }

  /**
   * Kabul anındaki fiyatları çözer: önce araç tipine özel fiyat, yoksa
   * "tüm tipler" fiyatı. Fiyatı olmayan veya pasif hizmet varsa hata.
   */
  async resolvePrices(serviceIds: string[], vehicleTypeId: string | null, at = new Date()) {
    const services = await this.prisma.service.findMany({
      where: { id: { in: serviceIds }, deletedAt: null },
      include: {
        prices: {
          where: {
            validFrom: { lte: at },
            AND: [
              { OR: [{ validTo: null }, { validTo: { gt: at } }] },
              { OR: [{ vehicleTypeId: null }, ...(vehicleTypeId ? [{ vehicleTypeId }] : [])] },
            ],
          },
          orderBy: { validFrom: 'desc' },
        },
      },
    });

    return serviceIds.map((id) => {
      const s = services.find((x) => x.id === id);
      if (!s) throw notFound('Hizmet');
      if (!s.isActive)
        throw unprocessable('SERVICE_INACTIVE', `"${s.name}" hizmeti pasif durumda.`);
      // Önce araç tipine özel fiyat, yoksa "tüm tipler" fiyatı
      const price =
        (vehicleTypeId ? s.prices.find((p) => p.vehicleTypeId === vehicleTypeId) : undefined) ??
        s.prices.find((p) => p.vehicleTypeId === null);
      if (!price) {
        throw unprocessable(
          'PRICE_NOT_FOUND',
          `"${s.name}" hizmeti için bu araç tipine tanımlı fiyat yok.`,
        );
      }
      return {
        serviceId: s.id,
        name: s.name,
        priceKurus: price.priceKurus,
        vatRateBps: s.vatRateBps,
        durationMinutes: s.durationMinutes,
      };
    });
  }

  private async assertVehicleTypes(ids: (string | null)[]) {
    const real = ids.filter((x): x is string => x !== null);
    if (real.length === 0) return;
    const n = await this.prisma.vehicleType.count({ where: { id: { in: real } } });
    if (n !== new Set(real).size) throw notFound('Araç tipi');
  }
}

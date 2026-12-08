/**
 * Araç kabul → durum → tahsilat → cari → rapor akışı (gerçek PostgreSQL).
 * Veritabanı diğer testlerle paylaşıldığı için rapor kontrolleri "önce/sonra farkı" ile yapılır.
 */
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toBusinessDate } from '@kuzhan/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';

const suffix = Date.now().toString(36).slice(-5).toUpperCase();
// Her çalıştırmada benzersiz plaka/telefon (önceki çalıştırmaların verisiyle çakışmasın)
const L = () => 'ABCDEFGHJKLMNPRSTUVYZ'[Math.floor(Math.random() * 21)];
const plate = (prov: string) =>
  `${prov} ${L()}${L()}${L()} ${100 + Math.floor(Math.random() * 900)}`;
const phone = () => `0532 ${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const today = toBusinessDate(new Date());

describe('Araç kabul, tahsilat, cari ve raporlar (entegrasyon)', () => {
  let app: INestApplication;
  let http: () => ReturnType<typeof request>;
  let catalog: {
    vehicleTypes: { id: string; name: string }[];
    paymentMethods: { id: string; name: string; kind: string }[];
  };
  let washId: string;
  let waxId: string;
  const cash = () => catalog.paymentMethods.find((m) => m.kind === 'CASH')!.id;
  const card = () => catalog.paymentMethods.find((m) => m.kind === 'CARD')!.id;
  const car = () => catalog.vehicleTypes.find((t) => t.name === 'Otomobil')!.id;
  const suv = () => catalog.vehicleTypes.find((t) => t.name.startsWith('SUV'))!.id;

  const summary = async () =>
    (await http().get(`/api/v1/reports/summary?from=${today}&to=${today}`).expect(200)).body;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    http = () => request(app.getHttpServer());

    catalog = (await http().get('/api/v1/catalog').expect(200)).body;
    const wash = await http()
      .post('/api/v1/catalog/services')
      .send({
        name: `Dış yıkama ${suffix}`,
        durationMinutes: 30,
        prices: [
          { vehicleTypeId: null, priceKurus: 50000 },
          { vehicleTypeId: suv(), priceKurus: 60000 },
        ],
      })
      .expect(201);
    washId = wash.body.id;
    const wax = await http()
      .post('/api/v1/catalog/services')
      .send({
        name: `Cila ${suffix}`,
        durationMinutes: 20,
        prices: [{ vehicleTypeId: null, priceKurus: 25000 }],
      })
      .expect(201);
    waxId = wax.body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('750 TL örneği: kabul, 300 nakit + 450 kart, teslim → ciro ve tahsilat raporda', async () => {
    const before = await summary();

    const p1 = plate('34');
    const tel = phone();
    const created = await http()
      .post('/api/v1/orders')
      .send({
        plate: p1.toLowerCase(),
        customerName: 'Deneme Müşteri',
        phone: tel,
        vehicleTypeId: car(),
        serviceIds: [washId, waxId],
      })
      .expect(201);
    const order = created.body;
    expect(order.totalKurus).toBe(75000);
    expect(order.status).toBe('WAITING');
    expect(order.orderNo).toMatch(/^\d{6}-\d{3}$/);
    expect(order.customer.phoneE164).toBe(`+90${tel.replace(/\D/g, '').slice(1)}`);

    // Aynı araç ikinci kez kabul edilemez (farklı yazımla bile)
    const dup = await http()
      .post('/api/v1/orders')
      .send({
        plate: p1.replace(/ /g, '-'),
        customerName: 'Başka Kişi',
        vehicleTypeId: car(),
        serviceIds: [washId],
      })
      .expect(409);
    expect(dup.body.error.code).toBe('ORDER_ALREADY_ACTIVE');

    await http()
      .post(`/api/v1/orders/${order.id}/payments`)
      .send({ paymentMethodId: cash(), amountKurus: 30000 })
      .expect(201);
    const over = await http()
      .post(`/api/v1/orders/${order.id}/payments`)
      .send({ paymentMethodId: card(), amountKurus: 50000 })
      .expect(422);
    expect(over.body.error.code).toBe('OVERPAYMENT');
    await http()
      .post(`/api/v1/orders/${order.id}/payments`)
      .send({ paymentMethodId: card(), amountKurus: 45000 })
      .expect(201);

    // Ödemesi alınmış araç iptal edilemez
    const cancel = await http()
      .post(`/api/v1/orders/${order.id}/transition`)
      .send({ to: 'CANCELLED', reason: 'deneme' })
      .expect(409);
    expect(cancel.body.error.code).toBe('ORDER_HAS_PAYMENTS');

    // Tanımsız geçiş
    await http()
      .post(`/api/v1/orders/${order.id}/transition`)
      .send({ to: 'DELIVERED' })
      .expect(409);

    for (const to of ['WASHING', 'READY', 'DELIVERED']) {
      await http().post(`/api/v1/orders/${order.id}/transition`).send({ to }).expect(201);
    }
    const detail = (await http().get(`/api/v1/orders/${order.id}`).expect(200)).body;
    expect(detail.status).toBe('DELIVERED');
    expect(detail.paymentStatus).toBe('PAID');
    expect(detail.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'WAITING',
      'WASHING',
      'READY',
      'DELIVERED',
    ]);

    const after = await summary();
    expect(after.totals.acceptedCount - before.totals.acceptedCount).toBe(1);
    expect(after.totals.deliveredCount - before.totals.deliveredCount).toBe(1);
    expect(after.totals.revenueKurus - before.totals.revenueKurus).toBe(75000);
    expect(after.totals.collectionKurus - before.totals.collectionKurus).toBe(75000);
    const methodDelta = (kind: string) =>
      after.collectionsByMethod.find((m: { kind: string }) => m.kind === kind).netKurus -
      before.collectionsByMethod.find((m: { kind: string }) => m.kind === kind).netKurus;
    expect(methodDelta('CASH')).toBe(30000);
    expect(methodDelta('CARD')).toBe(45000);

    const moves = (
      await http().get(`/api/v1/reports/vehicle-movements?from=${today}&to=${today}`).expect(200)
    ).body;
    const row = moves.rows.find((r: { id: string }) => r.id === order.id);
    expect(row.deliveredAt).not.toBeNull();
    expect(row.services).toContain('Dış yıkama');
  });

  it('araç tipine özel fiyat ve indirimin kalemlere dağıtımı', async () => {
    const res = await http()
      .post('/api/v1/orders')
      .send({
        plate: plate('06'),
        customerName: 'SUV Sahibi',
        vehicleTypeId: suv(),
        serviceIds: [washId, waxId],
        manualDiscountKurus: 8501,
      })
      .expect(201);
    expect(res.body.subtotalKurus).toBe(85000);
    expect(res.body.totalKurus).toBe(76499);
    const lineSum = res.body.items.reduce(
      (a: number, i: { lineTotalKurus: number }) => a + i.lineTotalKurus,
      0,
    );
    expect(lineSum).toBe(76499);

    // Ödemesiz araç gerekçeyle iptal edilir; ciroya girmez, iptal sayısına girer
    const before = await summary();
    await http()
      .post(`/api/v1/orders/${res.body.id}/transition`)
      .send({ to: 'CANCELLED' })
      .expect(400);
    await http()
      .post(`/api/v1/orders/${res.body.id}/transition`)
      .send({ to: 'CANCELLED', reason: 'Müşteri vazgeçti' })
      .expect(201);
    const after = await summary();
    expect(after.totals.cancelledCount - before.totals.cancelledCount).toBe(1);
    expect(after.totals.revenueKurus).toBe(before.totals.revenueKurus);
  });

  it('cariye yaz: teslimde borç, cari tahsilat, iade borcu geri yükler', async () => {
    const created = await http()
      .post('/api/v1/orders')
      .send({
        plate: plate('35'),
        customerName: 'Kurumsal Firma',
        phone: phone(),
        vehicleTypeId: car(),
        serviceIds: [washId],
        settlement: 'ACCOUNT',
      })
      .expect(201);
    const order = created.body;
    const accountId = order.customer.accountId as string;
    expect(accountId).toBeTruthy();

    // Cariye yazılan araca doğrudan ödeme alınamaz
    const direct = await http()
      .post(`/api/v1/orders/${order.id}/payments`)
      .send({ paymentMethodId: cash(), amountKurus: 100 })
      .expect(409);
    expect(direct.body.error.code).toBe('ORDER_ON_ACCOUNT');

    const before = await summary();
    for (const to of ['TAKEN_IN', 'READY', 'DELIVERED']) {
      await http().post(`/api/v1/orders/${order.id}/transition`).send({ to }).expect(201);
    }
    let stmt = (await http().get(`/api/v1/accounts/${accountId}`).expect(200)).body;
    expect(stmt.balanceKurus).toBe(50000);

    const mid = await summary();
    expect(mid.totals.revenueKurus - before.totals.revenueKurus).toBe(50000);
    expect(mid.totals.collectionKurus).toBe(before.totals.collectionKurus);
    expect(mid.snapshot.accountReceivableKurus - before.snapshot.accountReceivableKurus).toBe(
      50000,
    );

    await http()
      .post(`/api/v1/accounts/${accountId}/payments`)
      .send({ paymentMethodId: card(), amountKurus: 60000 })
      .expect(422);
    const key = `test-${suffix}-acc-pay`;
    const pay = await http()
      .post(`/api/v1/accounts/${accountId}/payments`)
      .send({ paymentMethodId: cash(), amountKurus: 20000, idempotencyKey: key })
      .expect(201);
    // Aynı anahtarla tekrar: yeni kayıt açılmaz
    const again = await http()
      .post(`/api/v1/accounts/${accountId}/payments`)
      .send({ paymentMethodId: cash(), amountKurus: 20000, idempotencyKey: key })
      .expect(201);
    expect(again.body.id).toBe(pay.body.id);

    stmt = (await http().get(`/api/v1/accounts/${accountId}`).expect(200)).body;
    expect(stmt.balanceKurus).toBe(30000);
    expect(stmt.lines.at(-1).balanceKurus).toBe(30000);

    await http()
      .post(`/api/v1/payments/${pay.body.id}/refunds`)
      .send({ amountKurus: 5000, note: 'Yanlış tutar' })
      .expect(201);
    await http()
      .post(`/api/v1/payments/${pay.body.id}/refunds`)
      .send({ amountKurus: 20000, note: 'Fazla iade' })
      .expect(422);
    stmt = (await http().get(`/api/v1/accounts/${accountId}`).expect(200)).body;
    expect(stmt.balanceKurus).toBe(35000);

    const end = await summary();
    expect(end.totals.collectionKurus - before.totals.collectionKurus).toBe(15000);
    const list = (await http().get('/api/v1/accounts').expect(200)).body;
    expect(list.find((a: { id: string }) => a.id === accountId).balanceKurus).toBe(35000);
  });

  it('teslim edilip ödenmeyen araç bekleyen alacakta görünür', async () => {
    const created = await http()
      .post('/api/v1/orders')
      .send({
        plate: plate('16'),
        customerName: 'Veresiye',
        vehicleTypeId: null,
        serviceIds: [waxId],
      })
      .expect(201);
    for (const to of ['WASHING', 'READY', 'DELIVERED']) {
      await http().post(`/api/v1/orders/${created.body.id}/transition`).send({ to }).expect(201);
    }
    const s = await summary();
    const unpaid = s.unpaidDelivered.find((u: { id: string }) => u.id === created.body.id);
    expect(unpaid.remainingKurus).toBe(25000);
    expect(s.snapshot.directReceivableKurus).toBeGreaterThanOrEqual(25000);
  });

  it('geçersiz tarih aralığı reddedilir', async () => {
    await http().get('/api/v1/reports/summary?from=2026-12-10&to=2026-12-01').expect(400);
    await http().get('/api/v1/reports/summary?from=2026-13-01').expect(400);
    await http().get('/api/v1/reports/summary?from=2020-01-01&to=2026-12-01').expect(400);
  });
});

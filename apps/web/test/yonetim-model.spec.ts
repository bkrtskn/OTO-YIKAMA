import { describe, expect, it } from 'vitest';
import { toBusinessDate } from '@kuzhan/shared';
import {
  RuleError,
  accountBalance,
  addService,
  createOrder,
  initialState,
  parseBackup,
  payAccount,
  payOrder,
  paymentStatusOf,
  refundPayment,
  setServicePrice,
  transitionOrder,
  type NewOrderInput,
  type YState,
} from '../src/lib/yonetim/model';
import { movements, summary } from '../src/lib/yonetim/reports';

const today = toBusinessDate(new Date());

function setup() {
  let s = initialState();
  const car = s.vehicleTypes[0]!.id;
  const suv = s.vehicleTypes[1]!.id;
  s = addService(s, {
    name: 'Dış yıkama',
    durationMinutes: 30,
    prices: [
      { vehicleTypeId: null, price: '500' },
      { vehicleTypeId: suv, price: '600' },
    ],
  });
  s = addService(s, {
    name: 'Cila',
    durationMinutes: 20,
    prices: [{ vehicleTypeId: null, price: '250' }],
  });
  const [wash, wax] = s.services.map((x) => x.id) as [string, string];
  const cash = s.paymentMethods.find((m) => m.kind === 'CASH')!.id;
  const card = s.paymentMethods.find((m) => m.kind === 'CARD')!.id;
  return { s, car, suv, wash, wax, cash, card };
}

const order = (o: Partial<NewOrderInput> & Pick<NewOrderInput, 'serviceIds'>): NewOrderInput => ({
  plate: '34 ABC 123',
  customerName: 'Ahmet Yılmaz',
  phone: '',
  vehicleTypeId: null,
  brandModel: '',
  discount: '',
  settlement: 'DIRECT',
  notes: '',
  ...o,
});

function deliver(s: YState, id: string) {
  for (const to of ['WASHING', 'READY', 'DELIVERED'] as const) s = transitionOrder(s, id, to);
  return s;
}

describe('yönetim (tarayıcı sürümü) iş kuralları', () => {
  it('750 TL örneği: 300 nakit + 450 kart → ödendi, ciro ve tahsilat 750', () => {
    const t = setup();
    const { state, orderId } = createOrder(
      t.s,
      order({ serviceIds: [t.wash, t.wax], vehicleTypeId: t.car, phone: '0532 111 22 33' }),
    );
    let s = state;
    expect(s.orders[0]!.totalKurus).toBe(75000);
    expect(s.orders[0]!.orderNo).toMatch(/^\d{6}-001$/);
    expect(() => payOrder(s, orderId, t.card, '500')).not.toThrow();
    s = payOrder(s, orderId, t.cash, '300');
    expect(() => payOrder(s, orderId, t.card, '451')).toThrow(RuleError);
    s = payOrder(s, orderId, t.card, '450');
    expect(paymentStatusOf(s.orders[0]!)).toBe('PAID');
    expect(() => transitionOrder(s, orderId, 'CANCELLED', 'deneme')).toThrow(/iade/);
    s = deliver(s, orderId);

    const r = summary(s, today, today);
    expect(r.totals).toMatchObject({
      acceptedCount: 1,
      deliveredCount: 1,
      revenueKurus: 75000,
      collectionKurus: 75000,
    });
    expect(r.byMethod.find((m) => m.kind === 'CASH')!.netKurus).toBe(30000);
    expect(r.byMethod.find((m) => m.kind === 'CARD')!.netKurus).toBe(45000);
    expect(movements(s, today, today)).toHaveLength(1);
  });

  it('aynı araç içerideyken farklı yazımla tekrar kabul edilemez', () => {
    const t = setup();
    const { state } = createOrder(t.s, order({ serviceIds: [t.wash] }));
    expect(() => createOrder(state, order({ plate: '34-abc-123', serviceIds: [t.wash] }))).toThrow(
      /içeride/,
    );
  });

  it('araç tipine özel fiyat ve indirimin kalemlere dağıtımı', () => {
    const t = setup();
    const { state } = createOrder(
      t.s,
      order({ serviceIds: [t.wash, t.wax], vehicleTypeId: t.suv, discount: '85,01' }),
    );
    const o = state.orders[0]!;
    expect(o.subtotalKurus).toBe(85000);
    expect(o.totalKurus).toBe(76499);
    expect(o.items.reduce((a, i) => a + i.lineTotalKurus, 0)).toBe(76499);
  });

  it('fiyat değişince eski kayıt eski fiyatla kalır', () => {
    const t = setup();
    const { state } = createOrder(t.s, order({ serviceIds: [t.wash] }));
    const s = setServicePrice(state, t.wash, null, '550');
    expect(s.orders[0]!.totalKurus).toBe(50000);
    const second = createOrder(s, order({ plate: '06 XY 45', serviceIds: [t.wash] }));
    expect(second.state.orders[1]!.totalKurus).toBe(55000);
  });

  it('cariye yaz: teslimde borç, tahsilat, iade borcu geri yükler', () => {
    const t = setup();
    const { state, orderId } = createOrder(
      t.s,
      order({
        serviceIds: [t.wash],
        settlement: 'ACCOUNT',
        customerName: 'Kuzey Lojistik',
        phone: '0312 444 55 66',
      }),
    );
    let s = state;
    expect(() => payOrder(s, orderId, t.cash, '100')).toThrow(/cari/i);
    const customerId = s.orders[0]!.customerId;
    expect(accountBalance(s, customerId)).toBe(0);
    s = deliver(s, orderId);
    expect(accountBalance(s, customerId)).toBe(50000);
    expect(() => payAccount(s, customerId, t.card, '600')).toThrow(RuleError);
    s = payAccount(s, customerId, t.cash, '200');
    expect(accountBalance(s, customerId)).toBe(30000);
    const payId = s.payments.at(-1)!.id;
    expect(() => refundPayment(s, payId, '250', 'fazla')).toThrow(RuleError);
    s = refundPayment(s, payId, '50', 'Yanlış tutar');
    expect(accountBalance(s, customerId)).toBe(35000);

    const r = summary(s, today, today);
    expect(r.totals.revenueKurus).toBe(50000);
    expect(r.totals.collectionKurus).toBe(15000);
    expect(r.accountReceivableKurus).toBe(35000);
  });

  it('ödemesiz iptal gerekçe ister; ciroya girmez', () => {
    const t = setup();
    const { state, orderId } = createOrder(t.s, order({ serviceIds: [t.wash] }));
    expect(() => transitionOrder(state, orderId, 'CANCELLED')).toThrow(/gerekçe/);
    const s = transitionOrder(state, orderId, 'CANCELLED', 'Müşteri vazgeçti');
    const r = summary(s, today, today);
    expect(r.totals.cancelledCount).toBe(1);
    expect(r.totals.revenueKurus).toBe(0);
  });

  it('teslim edilip ödenmeyen araç bekleyen alacakta görünür', () => {
    const t = setup();
    const { state, orderId } = createOrder(t.s, order({ serviceIds: [t.wax] }));
    const s = deliver(state, orderId);
    const r = summary(s, today, today);
    expect(r.directReceivableKurus).toBe(25000);
    expect(r.unpaid).toHaveLength(1);
  });

  it('yedek dosyası doğrulanır', () => {
    const t = setup();
    expect(parseBackup(JSON.stringify(t.s)).services).toHaveLength(2);
    expect(() => parseBackup('{"foo":1}')).toThrow(RuleError);
    expect(() => parseBackup('bozuk')).toThrow(RuleError);
  });
});

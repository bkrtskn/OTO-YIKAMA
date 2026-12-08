/**
 * İşletme yönetimi — tarayıcıda çalışan sürüm (GitHub Pages).
 *
 * Tüm kayıtlar bu cihazın tarayıcısında (IndexedDB) tutulur. Hesap kuralları
 * sunucu sürümüyle aynıdır ve @kuzhan/shared içindeki ortak fonksiyonları kullanır:
 * - Para kuruş cinsinden tamsayı
 * - Ciro teslim tarihine, tahsilat ödeme tarihine göre (İstanbul iş günü)
 * - Ödeme/iade kayıtları silinmez; düzeltme iade ile yapılır
 */
import {
  ACTIVE_ORDER_STATUSES,
  allocateKurus,
  derivePaymentStatus,
  formatPlate,
  formatTRY,
  getTransitionRule,
  normalizePlate,
  normalizeTurkishPhone,
  parseTRYToKurus,
  timestampFieldFor,
  toBusinessDate,
  type OrderStatus,
  type PaymentStatus,
} from '@kuzhan/shared';

export const STATE_VERSION = 1;

export type MethodKind = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type Settlement = 'DIRECT' | 'ACCOUNT';

export interface VehicleType {
  id: string;
  name: string;
}
export interface PaymentMethod {
  id: string;
  name: string;
  kind: MethodKind;
}
export interface PriceRow {
  vehicleTypeId: string | null;
  priceKurus: number;
  validFrom: string;
  validTo: string | null;
}
export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  isActive: boolean;
  prices: PriceRow[];
}
export interface Customer {
  id: string;
  fullName: string;
  phoneE164: string | null;
  createdAt: string;
}
export interface OrderItem {
  serviceId: string;
  name: string;
  unitPriceKurus: number;
  discountKurus: number;
  lineTotalKurus: number;
}
export interface HistoryEntry {
  from: OrderStatus | null;
  to: OrderStatus;
  at: string;
  reason: string | null;
}
export interface Order {
  id: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  plate: string;
  plateDisplay: string;
  vehicleTypeId: string | null;
  brandModel: string | null;
  items: OrderItem[];
  status: OrderStatus;
  settlement: Settlement;
  subtotalKurus: number;
  discountKurus: number;
  totalKurus: number;
  paidKurus: number;
  acceptedAt: string;
  workStartedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  notes: string | null;
  history: HistoryEntry[];
}
export interface Payment {
  id: string;
  type: 'PAYMENT' | 'REFUND';
  orderId: string | null;
  /** Cari tahsilatta müşteri */
  accountCustomerId: string | null;
  methodId: string;
  amountKurus: number;
  refundOfId: string | null;
  receivedAt: string;
  businessDate: string;
  note: string | null;
}
export interface AccountTx {
  id: string;
  customerId: string;
  direction: 'DEBIT' | 'CREDIT';
  amountKurus: number;
  orderId: string | null;
  paymentId: string | null;
  businessDate: string;
  description: string;
  createdAt: string;
}
export interface YState {
  version: typeof STATE_VERSION;
  createdAt: string;
  lastBackupAt: string | null;
  pinHash: string | null;
  vehicleTypes: VehicleType[];
  paymentMethods: PaymentMethod[];
  services: Service[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  accountTx: AccountTx[];
}

/** Kullanıcıya gösterilecek Türkçe iş kuralı hatası */
export class RuleError extends Error {}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function initialState(): YState {
  return {
    version: STATE_VERSION,
    createdAt: new Date().toISOString(),
    lastBackupAt: null,
    pinHash: null,
    vehicleTypes: ['Otomobil', 'SUV / Arazi', 'Ticari / Minibüs', 'Motosiklet'].map((name) => ({
      id: uid(),
      name,
    })),
    paymentMethods: [
      { id: uid(), name: 'Nakit', kind: 'CASH' },
      { id: uid(), name: 'Kredi / Banka kartı', kind: 'CARD' },
      { id: uid(), name: 'Havale / EFT', kind: 'BANK_TRANSFER' },
    ],
    services: [],
    customers: [],
    orders: [],
    payments: [],
    accountTx: [],
  };
}

const ACTIVE = ACTIVE_ORDER_STATUSES as readonly OrderStatus[];
export const isActive = (o: Order) => ACTIVE.includes(o.status);

export function paymentStatusOf(o: Order): PaymentStatus {
  return derivePaymentStatus(o.totalKurus, o.paidKurus);
}

export function currentPrice(
  service: Service,
  vehicleTypeId: string | null,
  at = new Date().toISOString(),
) {
  const live = service.prices.filter(
    (p) => p.validFrom <= at && (p.validTo === null || p.validTo > at),
  );
  const latest = (rows: PriceRow[]) =>
    rows.sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  return (
    (vehicleTypeId ? latest(live.filter((p) => p.vehicleTypeId === vehicleTypeId)) : undefined) ??
    latest(live.filter((p) => p.vehicleTypeId === null)) ??
    null
  );
}

export function accountBalance(s: YState, customerId: string): number {
  return s.accountTx
    .filter((t) => t.customerId === customerId)
    .reduce((a, t) => a + (t.direction === 'DEBIT' ? t.amountKurus : -t.amountKurus), 0);
}

/** Cari çalışılan müşteriler (en az bir cari kaydı veya cariye yazılmış aracı olan) */
export function accountCustomers(s: YState): Customer[] {
  const ids = new Set([
    ...s.accountTx.map((t) => t.customerId),
    ...s.orders.filter((o) => o.settlement === 'ACCOUNT').map((o) => o.customerId),
  ]);
  return s.customers.filter((c) => ids.has(c.id));
}

// ───────────────────────── İşlemler ─────────────────────────
// Her işlem mevcut durumu kopyalayıp yeni durum döner; hata varsa RuleError fırlatır.

export interface NewServiceInput {
  name: string;
  durationMinutes: number;
  prices: { vehicleTypeId: string | null; price: string }[];
}

export function addService(s: YState, input: NewServiceInput): YState {
  const name = input.name.trim();
  if (name.length < 2) throw new RuleError('Hizmet adı en az 2 karakter olmalıdır.');
  if (s.services.some((x) => x.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) {
    throw new RuleError('Bu isimde bir hizmet zaten var.');
  }
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 1)
    throw new RuleError('Süre en az 1 dakika olmalıdır.');
  const now = new Date().toISOString();
  const prices: PriceRow[] = [];
  for (const p of input.prices) {
    if (!p.price.trim()) continue;
    const k = parseTRYToKurus(p.price);
    if (k === null || k <= 0) throw new RuleError(`Fiyat geçersiz: ${p.price}`);
    prices.push({ vehicleTypeId: p.vehicleTypeId, priceKurus: k, validFrom: now, validTo: null });
  }
  if (prices.length === 0) throw new RuleError('En az bir fiyat girilmelidir.');
  return {
    ...s,
    services: [
      ...s.services,
      { id: uid(), name, durationMinutes: input.durationMinutes, isActive: true, prices },
    ],
  };
}

/** Fiyat değişikliği: eski fiyat kapanır, yeni satır açılır. Eski araç kayıtları etkilenmez. */
export function setServicePrice(
  s: YState,
  serviceId: string,
  vehicleTypeId: string | null,
  price: string,
): YState {
  const k = parseTRYToKurus(price);
  if (k === null || k <= 0) throw new RuleError('Fiyat geçersiz (ör. 450 veya 450,50).');
  const now = new Date().toISOString();
  return {
    ...s,
    services: s.services.map((sv) =>
      sv.id !== serviceId
        ? sv
        : {
            ...sv,
            prices: [
              ...sv.prices.map((p) =>
                p.vehicleTypeId === vehicleTypeId && p.validTo === null
                  ? { ...p, validTo: now }
                  : p,
              ),
              { vehicleTypeId, priceKurus: k, validFrom: now, validTo: null },
            ],
          },
    ),
  };
}

export function setServiceActive(s: YState, serviceId: string, isActive: boolean): YState {
  return {
    ...s,
    services: s.services.map((sv) => (sv.id === serviceId ? { ...sv, isActive } : sv)),
  };
}

export interface NewOrderInput {
  plate: string;
  customerName: string;
  phone: string;
  vehicleTypeId: string | null;
  brandModel: string;
  serviceIds: string[];
  discount: string;
  settlement: Settlement;
  notes: string;
}

export function createOrder(s: YState, input: NewOrderInput): { state: YState; orderId: string } {
  const plate = normalizePlate(input.plate);
  if (plate.length < 2 || plate.length > 15) throw new RuleError('Plaka girilmelidir.');
  const customerName = input.customerName.trim();
  if (customerName.length < 2) throw new RuleError('Müşteri adı en az 2 karakter olmalıdır.');
  let phoneE164: string | null = null;
  if (input.phone.trim()) {
    phoneE164 = normalizeTurkishPhone(input.phone);
    if (!phoneE164) throw new RuleError('Telefon numarası geçersiz (ör. 0554 498 68 21).');
  }
  if (input.serviceIds.length === 0) throw new RuleError('En az bir hizmet seçilmelidir.');
  const active = s.orders.find((o) => o.plate === plate && isActive(o));
  if (active) throw new RuleError(`Bu araç zaten içeride (kayıt ${active.orderNo}).`);

  const now = new Date();
  const nowIso = now.toISOString();
  const lines = input.serviceIds.map((id) => {
    const sv = s.services.find((x) => x.id === id);
    if (!sv) throw new RuleError('Seçilen hizmet bulunamadı.');
    if (!sv.isActive) throw new RuleError(`"${sv.name}" hizmeti pasif durumda.`);
    const price = currentPrice(sv, input.vehicleTypeId, nowIso);
    if (!price)
      throw new RuleError(`"${sv.name}" hizmeti için bu araç tipine fiyat tanımlı değil.`);
    return { sv, price: price.priceKurus };
  });
  const subtotal = lines.reduce((a, l) => a + l.price, 0);
  let discount = 0;
  if (input.discount.trim()) {
    const d = parseTRYToKurus(input.discount);
    if (d === null) throw new RuleError('İndirim geçersiz (ör. 50 veya 50,00).');
    discount = d;
  }
  if (discount > subtotal) throw new RuleError('İndirim, hizmet toplamından büyük olamaz.');
  // İndirim kalemlere kuruş kaybı olmadan dağıtılır
  const parts = allocateKurus(
    discount,
    lines.map((l) => l.price),
  );

  // Müşteri: telefonla eşleşen → aynı plakanın son müşterisi → yeni
  let customer = phoneE164 ? s.customers.find((c) => c.phoneE164 === phoneE164) : undefined;
  if (!customer && !phoneE164) {
    const last = [...s.orders].reverse().find((o) => o.plate === plate);
    const prev = last && s.customers.find((c) => c.id === last.customerId);
    if (prev && prev.fullName.toLocaleLowerCase('tr') === customerName.toLocaleLowerCase('tr'))
      customer = prev;
  }
  const customers = [...s.customers];
  if (!customer) {
    customer = { id: uid(), fullName: customerName, phoneE164, createdAt: nowIso };
    customers.push(customer);
  }

  const day = toBusinessDate(now).replace(/-/g, '').slice(2);
  const todayCount = s.orders.filter((o) => o.orderNo.startsWith(`${day}-`)).length;
  const order: Order = {
    id: uid(),
    orderNo: `${day}-${String(todayCount + 1).padStart(3, '0')}`,
    customerId: customer.id,
    customerName: customer.fullName,
    plate,
    plateDisplay: formatPlate(plate),
    vehicleTypeId: input.vehicleTypeId,
    brandModel: input.brandModel.trim() || null,
    items: lines.map((l, i) => ({
      serviceId: l.sv.id,
      name: l.sv.name,
      unitPriceKurus: l.price,
      discountKurus: parts[i]!,
      lineTotalKurus: l.price - parts[i]!,
    })),
    status: 'WAITING',
    settlement: input.settlement,
    subtotalKurus: subtotal,
    discountKurus: discount,
    totalKurus: subtotal - discount,
    paidKurus: 0,
    acceptedAt: nowIso,
    workStartedAt: null,
    readyAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancelReason: null,
    notes: input.notes.trim() || null,
    history: [{ from: null, to: 'WAITING', at: nowIso, reason: null }],
  };
  return { state: { ...s, customers, orders: [...s.orders, order] }, orderId: order.id };
}

export function transitionOrder(
  s: YState,
  orderId: string,
  to: OrderStatus,
  reason?: string,
): YState {
  const o = s.orders.find((x) => x.id === orderId);
  if (!o) throw new RuleError('Araç kaydı bulunamadı.');
  const rule = getTransitionRule(o.status, to);
  if (!rule) throw new RuleError('Bu durum değişikliği yapılamaz. Sayfayı yenileyin.');
  const why = reason?.trim() || null;
  if (rule.requiresReason && !why) throw new RuleError('Bu işlem için gerekçe girilmelidir.');
  if (to === 'CANCELLED' && o.paidKurus > 0)
    throw new RuleError('Ödemesi alınmış araç iptal edilemez; önce iade yapın.');

  const now = new Date();
  const at = now.toISOString();
  const field = timestampFieldFor(to);
  const next: Order = {
    ...o,
    status: to,
    history: [...o.history, { from: o.status, to, at, reason: why }],
  };
  if (field === 'workStartedAt') next.workStartedAt = o.workStartedAt ?? at;
  else if (field) next[field] = at;
  if (to === 'CANCELLED') next.cancelReason = why;

  let accountTx = s.accountTx;
  // Teslimde ciro tanınır; cariye yazılan araç bu anda cari borcuna eklenir
  if (to === 'DELIVERED' && o.settlement === 'ACCOUNT' && o.totalKurus > 0) {
    accountTx = [
      ...accountTx,
      {
        id: uid(),
        customerId: o.customerId,
        direction: 'DEBIT',
        amountKurus: o.totalKurus,
        orderId: o.id,
        paymentId: null,
        businessDate: toBusinessDate(now),
        description: `Araç ${o.orderNo} · ${o.plateDisplay}`,
        createdAt: at,
      },
    ];
  }
  return { ...s, orders: s.orders.map((x) => (x.id === orderId ? next : x)), accountTx };
}

function parseAmount(value: string, label = 'Tutar'): number {
  const k = parseTRYToKurus(value);
  if (k === null || k <= 0) throw new RuleError(`${label} geçersiz (ör. 750 veya 750,50).`);
  return k;
}

function newPayment(s: YState, p: Omit<Payment, 'id' | 'receivedAt' | 'businessDate'>): Payment {
  if (!s.paymentMethods.some((m) => m.id === p.methodId))
    throw new RuleError('Ödeme yöntemi seçilmelidir.');
  const now = new Date();
  return { ...p, id: uid(), receivedAt: now.toISOString(), businessDate: toBusinessDate(now) };
}

export function payOrder(
  s: YState,
  orderId: string,
  methodId: string,
  amount: string,
  note = '',
): YState {
  const o = s.orders.find((x) => x.id === orderId);
  if (!o) throw new RuleError('Araç kaydı bulunamadı.');
  if (o.status === 'CANCELLED') throw new RuleError('İptal edilmiş araca ödeme alınamaz.');
  if (o.settlement === 'ACCOUNT')
    throw new RuleError('Bu araç cariye yazıldı; ödeme Cari hesaplar ekranından alınır.');
  const k = parseAmount(amount);
  const remaining = o.totalKurus - o.paidKurus;
  if (k > remaining) {
    throw new RuleError(
      remaining === 0
        ? 'Bu aracın ödemesi zaten tamamlandı.'
        : `Kalan tutar ${formatTRY(remaining)}; daha fazlası alınamaz.`,
    );
  }
  const p = newPayment(s, {
    type: 'PAYMENT',
    orderId,
    accountCustomerId: null,
    methodId,
    amountKurus: k,
    refundOfId: null,
    note: note.trim() || null,
  });
  return {
    ...s,
    payments: [...s.payments, p],
    orders: s.orders.map((x) => (x.id === orderId ? { ...x, paidKurus: x.paidKurus + k } : x)),
  };
}

export function payAccount(
  s: YState,
  customerId: string,
  methodId: string,
  amount: string,
  note = '',
): YState {
  const k = parseAmount(amount);
  const balance = accountBalance(s, customerId);
  if (k > balance)
    throw new RuleError(
      balance <= 0
        ? 'Bu cari hesabın borcu yok.'
        : `Cari bakiye ${formatTRY(balance)}; daha fazlası alınamaz.`,
    );
  const p = newPayment(s, {
    type: 'PAYMENT',
    orderId: null,
    accountCustomerId: customerId,
    methodId,
    amountKurus: k,
    refundOfId: null,
    note: note.trim() || null,
  });
  return {
    ...s,
    payments: [...s.payments, p],
    accountTx: [
      ...s.accountTx,
      {
        id: uid(),
        customerId,
        direction: 'CREDIT',
        amountKurus: k,
        orderId: null,
        paymentId: p.id,
        businessDate: p.businessDate,
        description: p.note ?? 'Cari tahsilat',
        createdAt: p.receivedAt,
      },
    ],
  };
}

export function refundableOf(s: YState, paymentId: string): number {
  const p = s.payments.find((x) => x.id === paymentId);
  if (!p || p.type !== 'PAYMENT') return 0;
  return (
    p.amountKurus -
    s.payments.filter((r) => r.refundOfId === paymentId).reduce((a, r) => a + r.amountKurus, 0)
  );
}

export function refundPayment(s: YState, paymentId: string, amount: string, note: string): YState {
  const original = s.payments.find((x) => x.id === paymentId);
  if (!original || original.type !== 'PAYMENT') throw new RuleError('Ödeme bulunamadı.');
  if (note.trim().length < 3) throw new RuleError('İade gerekçesi en az 3 karakter olmalıdır.');
  const k = parseAmount(amount, 'İade tutarı');
  const max = refundableOf(s, paymentId);
  if (k > max)
    throw new RuleError(
      max === 0
        ? 'Bu ödeme zaten tamamen iade edildi.'
        : `En fazla ${formatTRY(max)} iade edilebilir.`,
    );
  const r = newPayment(s, {
    type: 'REFUND',
    orderId: original.orderId,
    accountCustomerId: original.accountCustomerId,
    methodId: original.methodId,
    amountKurus: k,
    refundOfId: original.id,
    note: note.trim(),
  });
  let next: YState = { ...s, payments: [...s.payments, r] };
  if (original.orderId) {
    next = {
      ...next,
      orders: next.orders.map((o) =>
        o.id === original.orderId ? { ...o, paidKurus: o.paidKurus - k } : o,
      ),
    };
  }
  if (original.accountCustomerId) {
    next = {
      ...next,
      accountTx: [
        ...next.accountTx,
        {
          id: uid(),
          customerId: original.accountCustomerId,
          direction: 'DEBIT',
          amountKurus: k,
          orderId: null,
          paymentId: r.id,
          businessDate: r.businessDate,
          description: `İade: ${note.trim()}`,
          createdAt: r.receivedAt,
        },
      ],
    };
  }
  return next;
}

/** Yedek dosyasını doğrular (eksik/bozuk dosya yüklenmesin) */
export function parseBackup(text: string): YState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RuleError('Dosya okunamadı: geçerli bir yedek dosyası değil.');
  }
  const d = data as Partial<YState>;
  const arrays: (keyof YState)[] = [
    'vehicleTypes',
    'paymentMethods',
    'services',
    'customers',
    'orders',
    'payments',
    'accountTx',
  ];
  if (!d || d.version !== STATE_VERSION || arrays.some((k) => !Array.isArray(d[k]))) {
    throw new RuleError('Bu dosya bu sistemin yedek dosyası değil veya sürümü uyumsuz.');
  }
  return d as YState;
}

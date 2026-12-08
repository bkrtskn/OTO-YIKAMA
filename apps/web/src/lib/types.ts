// API yanıt tipleri (Faz 2'de paylaşılan Zod şemalarına taşınacak)

export interface DayHours {
  open: string;
  close: string;
}

export type WorkingHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHours | null>>;

export interface PublicSite {
  businessName: string;
  slogan: string | null;
  primaryColor: string;
  phone: string | null;
  whatsappPhone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  map: { lat: number; lng: number } | null;
  workingHours: WorkingHours;
  socialLinks: Record<string, string>;
}

export interface HealthResult {
  status: 'ok' | 'degraded';
  version: string;
  serverTime: string;
  businessDate: string;
  timeZone: string;
  uptimeSeconds: number;
  database: {
    connected: boolean;
    latencyMs: number | null;
    serverVersion: string | null;
    appliedMigrations: number | null;
  };
}

// ───────────── Operasyon ve finans ─────────────

export type OrderStatusCode = 'WAITING' | 'TAKEN_IN' | 'WASHING' | 'READY' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatusCode = 'UNPAID' | 'PARTIAL' | 'PAID';
export type SettlementCode = 'DIRECT' | 'ACCOUNT';
export type PaymentMethodKindCode = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';

export interface Catalog {
  vehicleTypes: { id: string; name: string }[];
  paymentMethods: { id: string; name: string; kind: PaymentMethodKindCode }[];
  services: {
    id: string;
    name: string;
    description: string | null;
    durationMinutes: number;
    isActive: boolean;
    prices: { vehicleTypeId: string | null; priceKurus: number; validFrom: string }[];
  }[];
}

export interface OrderListItem {
  id: string;
  orderNo: string;
  plate: string;
  customerName: string;
  vehicleType: string | null;
  services: string[];
  status: OrderStatusCode;
  paymentStatus: PaymentStatusCode;
  settlement: SettlementCode;
  totalKurus: number;
  paidKurus: number;
  acceptedAt: string;
  readyAt: string | null;
  deliveredAt: string | null;
  allowedNext: OrderStatusCode[];
}

export interface OrderBoard {
  businessDate: string;
  active: OrderListItem[];
  closedToday: OrderListItem[];
}

export interface OrderDetail {
  id: string;
  orderNo: string;
  plate: string;
  customerName: string;
  customer: { id: string; fullName: string; phoneE164: string | null; accountId: string | null };
  vehicle: { id: string; plateDisplay: string; brand: string | null; model: string | null };
  vehicleType: { id: string; name: string } | null;
  status: OrderStatusCode;
  paymentStatus: PaymentStatusCode;
  settlement: SettlementCode;
  subtotalKurus: number;
  manualDiscountKurus: number;
  campaignDiscountKurus: number;
  totalKurus: number;
  paidKurus: number;
  remainingKurus: number;
  estimatedMinutes: number | null;
  notes: string | null;
  cancelReason: string | null;
  acceptedAt: string;
  workStartedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  allowedNext: { to: OrderStatusCode; requiresReason: boolean }[];
  items: {
    id: string;
    serviceName: string;
    unitPriceKurus: number;
    quantity: number;
    discountKurus: number;
    lineTotalKurus: number;
  }[];
  history: {
    id: string;
    fromStatus: OrderStatusCode | null;
    toStatus: OrderStatusCode;
    reason: string | null;
    changedBy: string | null;
    at: string;
  }[];
  payments: {
    id: string;
    type: 'PAYMENT' | 'REFUND';
    amountKurus: number;
    methodName: string;
    methodKind: PaymentMethodKindCode;
    receivedAt: string;
    note: string | null;
    refundOfId: string | null;
    refundableKurus: number;
  }[];
}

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

export interface AccountStatement {
  account: {
    id: string;
    isActive: boolean;
    creditLimitKurus: number | null;
    paymentTermDays: number | null;
    customer: { id: string; fullName: string; companyName: string | null; phoneE164: string | null };
  };
  from: string;
  to: string;
  openingKurus: number;
  closingKurus: number;
  balanceKurus: number;
  lines: {
    id: string;
    businessDate: string;
    direction: 'DEBIT' | 'CREDIT';
    amountKurus: number;
    description: string | null;
    order: { id: string; orderNo: string; plateSnapshot: string } | null;
    paymentMethodName: string | null;
    balanceKurus: number;
  }[];
}

export interface ReportTotals {
  acceptedCount: number;
  deliveredCount: number;
  cancelledCount: number;
  revenueKurus: number;
  grossKurus: number;
  discountKurus: number;
  collectionKurus: number;
  cancelledKurus: number;
}

export interface ReportSummary {
  range: { from: string; to: string; days: number };
  previousRange: { from: string; to: string };
  totals: ReportTotals;
  previous: ReportTotals;
  daily: (ReportTotals & { date: string })[];
  collectionsByMethod: {
    paymentMethodId: string;
    name: string;
    kind: PaymentMethodKindCode;
    paidKurus: number;
    refundedKurus: number;
    netKurus: number;
    paymentCount: number;
  }[];
  snapshot: {
    activeCount: number;
    advanceKurus: number;
    directReceivableKurus: number;
    directReceivableCount: number;
    accountReceivableKurus: number;
    accountDebtorCount: number;
  };
  unpaidDelivered: {
    id: string;
    orderNo: string;
    plate: string;
    customerName: string;
    phoneE164: string | null;
    totalKurus: number;
    remainingKurus: number;
    deliveredAt: string | null;
  }[];
  accountBalances: AccountListItem[];
}

export interface VehicleMovements {
  range: { from: string; to: string };
  truncated: boolean;
  rows: {
    id: string;
    orderNo: string;
    plate: string;
    customerName: string;
    vehicleType: string | null;
    services: string;
    status: OrderStatusCode;
    paymentStatus: PaymentStatusCode;
    settlement: SettlementCode;
    totalKurus: number;
    paidKurus: number;
    acceptedAt: string;
    deliveredAt: string | null;
    cancelledAt: string | null;
  }[];
}

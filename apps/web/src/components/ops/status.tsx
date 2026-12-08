import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '@kuzhan/shared';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { OrderStatusCode, PaymentStatusCode, SettlementCode } from '@/lib/types';

const ORDER_TONES: Record<OrderStatusCode, BadgeTone> = {
  WAITING: 'warning',
  TAKEN_IN: 'info',
  WASHING: 'info',
  READY: 'brand',
  DELIVERED: 'success',
  CANCELLED: 'neutral',
};

const PAYMENT_TONES: Record<PaymentStatusCode, BadgeTone> = {
  UNPAID: 'danger',
  PARTIAL: 'warning',
  PAID: 'success',
};

export function OrderStatusBadge({ status }: { status: OrderStatusCode }) {
  return <Badge tone={ORDER_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export function PaymentStatusBadge({
  status,
  settlement,
}: {
  status: PaymentStatusCode;
  settlement: SettlementCode;
}) {
  if (settlement === 'ACCOUNT') return <Badge tone="info">Cariye yazıldı</Badge>;
  return <Badge tone={PAYMENT_TONES[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

/** Durum değiştirme butonlarındaki eylem metinleri */
export const TRANSITION_ACTION_LABELS: Record<OrderStatusCode, string> = {
  WAITING: 'Bekliyor',
  TAKEN_IN: 'Yıkamaya al',
  WASHING: 'Yıkamaya başla',
  READY: 'Hazır',
  DELIVERED: 'Teslim et (çıkış)',
  CANCELLED: 'İptal et',
};

import { z } from 'zod';
import { zBusinessDate, zPositiveKurus, zUuid } from '../../common/validation';

export const PaymentInputSchema = z.object({
  paymentMethodId: zUuid,
  amountKurus: zPositiveKurus,
  note: z.string().trim().max(300).optional(),
  /** Çift tıklama / ağ tekrarı koruması: aynı anahtarla ikinci istek yeni kayıt açmaz. */
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});
export type PaymentInput = z.infer<typeof PaymentInputSchema>;

export const RefundInputSchema = z.object({
  amountKurus: zPositiveKurus,
  note: z.string().trim().min(3, 'İade gerekçesi en az 3 karakter olmalıdır.').max(300),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export const StatementQuerySchema = z.object({
  from: zBusinessDate.optional(),
  to: zBusinessDate.optional(),
});

'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { formatTRY } from '@kuzhan/shared';
import type { OrderListItem } from '@/lib/types';
import { transitionAction } from '../_lib/actions';
import { FormMessage, SubmitButton, initialActionState } from '../_components/form';
import { TRANSITION_ACTION_LABELS } from '@/components/ops/status';

/**
 * Kart üzerindeki tek dokunuşluk ileri durum butonları. Gerekçe isteyen
 * geçişler (iptal, geri alma) ve ödeme detay sayfasında yapılır.
 */
export function QuickActions({ order }: { order: OrderListItem }) {
  const [state, action] = useActionState(transitionAction, initialActionState);
  const forward = order.allowedNext.filter(
    (s) => s !== 'CANCELLED' && !(order.status === 'READY' && s === 'WASHING'),
  );
  const unpaid = order.settlement === 'DIRECT' && order.paidKurus < order.totalKurus;

  return (
    <div className="mt-auto flex flex-col gap-2 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap gap-2">
        {forward.map((to) => (
          <form key={to} action={action} className="flex-1">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="to" value={to} />
            <SubmitButton
              size="md"
              variant={to === 'DELIVERED' ? 'primary' : 'secondary'}
              className="w-full"
            >
              {TRANSITION_ACTION_LABELS[to]}
            </SubmitButton>
          </form>
        ))}
        <Link
          href={`/panel/araclar/${order.id}`}
          className="inline-flex h-11 items-center justify-center rounded-lg px-3 text-sm font-medium text-brand hover:bg-slate-50"
        >
          {unpaid ? 'Ödeme al' : 'Detay'}
        </Link>
      </div>
      {order.status === 'READY' && unpaid && (
        <p className="text-xs text-amber-700">
          Ödeme alınmadı ({formatTRY(order.totalKurus - order.paidKurus)}). Teslim ederseniz
          bekleyen alacak olarak kalır.
        </p>
      )}
      <FormMessage state={state} />
    </div>
  );
}

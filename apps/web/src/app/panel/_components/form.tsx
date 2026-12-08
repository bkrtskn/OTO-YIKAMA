'use client';

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useFormStatus } from 'react-dom';
import { Notice } from '@/components/ui/form-controls';
import { Button } from '@/components/ui/button';
import type { ActionState } from '../_lib/actions';

export const initialActionState: ActionState = { ok: false };

export { Field, Input, Select, Textarea } from '@/components/ui/form-controls';

export function SubmitButton({
  children,
  variant,
  size,
  className,
  pending: pendingProp,
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** onSubmit ile gönderilen formlarda (useFormAction) bekleme durumu */
  pending?: boolean;
}) {
  const status = useFormStatus();
  const pending = pendingProp ?? status.pending;
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending} className={className}>
      {pending ? 'Kaydediliyor…' : children}
    </Button>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  return <Notice ok={state.ok} message={state.message} />;
}

function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Form her açıldığında (ve başarılı kayıttan sonra yeniden oluşturulduğunda)
 * yeni bir anahtar üretir. Ağ tekrarı / çift gönderimde aynı ödeme iki kez yazılmaz.
 */
export function IdempotencyField() {
  const [key] = useState(newIdempotencyKey);
  return <input type="hidden" name="idempotencyKey" value={key} suppressHydrationWarning />;
}

/**
 * React 19'da `<form action>` her gönderimden sonra alanları sıfırlar; hata
 * durumunda kullanıcının yazdıkları kaybolmasın diye form onSubmit ile
 * gönderilir. Başarıdan sonra temizlemek için forma `key={state.nonce}` verin.
 */
export function useFormAction(
  serverAction: (state: ActionState, fd: FormData) => Promise<ActionState>,
) {
  const [state, dispatch, pending] = useActionState(serverAction, initialActionState);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
  return { state, onSubmit, pending };
}

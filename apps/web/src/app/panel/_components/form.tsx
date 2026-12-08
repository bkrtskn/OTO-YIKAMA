'use client';

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { useFormStatus } from 'react-dom';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { ActionState } from '../_lib/actions';

export const initialActionState: ActionState = { ok: false };

const control =
  'block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30';

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(control, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(control, 'pr-8', props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(control, 'h-auto min-h-20 py-2', props.className)} />;
}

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
  if (!state.message) return null;
  return (
    <p
      role={state.ok ? 'status' : 'alert'}
      className={cn(
        'flex items-start gap-2 rounded-lg px-3 py-2 text-sm',
        state.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800',
      )}
    >
      {state.ok ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
      ) : (
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      )}
      {state.message}
    </p>
  );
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

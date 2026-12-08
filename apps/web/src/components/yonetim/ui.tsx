'use client';

import { useState, type ReactNode } from 'react';
import { formatDateTR } from '@kuzhan/shared';
import { Button } from '@/components/ui/button';
import type { YState } from '@/lib/yonetim/model';
import { useStore, type RunResult } from '@/lib/yonetim/store';

/** Form gönderimi: işlemi çalıştırır, sonucu mesaj olarak tutar */
export function useRun() {
  const { run } = useStore();
  const [result, setResult] = useState<RunResult | null>(null);
  const [pending, setPending] = useState(false);
  const exec = async (op: (s: YState) => YState, success?: string) => {
    setPending(true);
    const r = await run(op, success);
    setResult(r);
    setPending(false);
    return r.ok;
  };
  return { exec, result, pending, clear: () => setResult(null) };
}

export function SaveButton({
  children,
  pending,
  variant,
  size,
  className,
}: {
  children: ReactNode;
  pending: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending} className={className}>
      {pending ? 'Kaydediliyor…' : children}
    </Button>
  );
}

export const ymdTR = (ymd: string) => formatDateTR(`${ymd}T12:00:00Z`);
export const timeTR = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('tr-TR', {
        timeZone: 'Europe/Istanbul',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    : '—';
export const kurusToInput = (k: number) => (k / 100).toFixed(2).replace('.', ',');

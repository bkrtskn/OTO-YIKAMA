'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BarChart3, Car, DatabaseBackup, Lock, Plus, Tags, Wallet } from 'lucide-react';
import { PanelShell } from '@/components/panel/panel-shell';
import type { NavGroup } from '@/components/panel/nav';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice } from '@/components/ui/form-controls';
import { STATIC_SITE } from '@/content/static-site';
import { initialState } from '@/lib/yonetim/model';
import { sha256 } from '@/lib/yonetim/storage';
import { StoreProvider, useStore } from '@/lib/yonetim/store';

const NAV: NavGroup[] = [
  { items: [{ href: '/yonetim', label: 'Raporlar', icon: BarChart3 }] },
  {
    label: 'Operasyon',
    items: [
      { href: '/yonetim/arac-girisi', label: 'Araç girişi', icon: Plus },
      { href: '/yonetim/araclar', label: 'Araç giriş / çıkış', icon: Car },
    ],
  },
  { label: 'Muhasebe', items: [{ href: '/yonetim/cari', label: 'Cari hesaplar', icon: Wallet }] },
  {
    label: 'Ayarlar',
    items: [
      { href: '/yonetim/hizmetler', label: 'Hizmetler ve fiyatlar', icon: Tags },
      { href: '/yonetim/yedek', label: 'Yedekleme', icon: DatabaseBackup },
    ],
  },
];

const UNLOCK_KEY = 'kuzhan-yonetim-acik';

export function YonetimApp({ children }: { children: ReactNode }) {
  return (
    <StoreProvider fallback={<p className="p-6 text-sm text-slate-500">Yükleniyor…</p>}>
      <Gate>{children}</Gate>
    </StoreProvider>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const [unlocked, setUnlocked] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setUnlocked(sessionStorage.getItem(UNLOCK_KEY) === state.pinHash);
    } catch {
      setUnlocked(false);
    }
  }, [state.pinHash]);

  const lock = () => {
    try {
      sessionStorage.removeItem(UNLOCK_KEY);
    } catch {
      /* yoksay */
    }
    setUnlocked(false);
  };

  if (unlocked === null) return null;
  if (state.pinHash === null) return <PinSetup />;
  if (state.pinHash !== '' && !unlocked) return <PinUnlock onUnlock={() => setUnlocked(true)} />;

  return (
    <PanelShell
      businessName={STATIC_SITE.businessName}
      nav={NAV}
      homeHref="/yonetim"
      footer={
        <div className="flex flex-col gap-3">
          {state.pinHash !== '' && (
            <button
              type="button"
              onClick={lock}
              className="flex items-center gap-2 text-slate-300 hover:text-white"
            >
              <Lock className="size-4" aria-hidden /> Kilitle
            </button>
          )}
          <Link href="/" className="hover:text-white">
            ← Siteye dön
          </Link>
          <span>Kayıtlar bu cihazda saklanır.</span>
        </div>
      }
    >
      <BackupReminder />
      {children}
    </PanelShell>
  );
}

function BackupReminder() {
  const { state } = useStore();
  if (state.orders.length === 0) return null;
  const last = state.lastBackupAt ? Date.parse(state.lastBackupAt) : 0;
  const days = Math.floor((Date.now() - last) / 86_400_000);
  if (state.lastBackupAt && days < 7) return null;
  return (
    <div
      role="note"
      className="mb-6 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        <strong className="font-semibold">Yedek alın.</strong>{' '}
        {state.lastBackupAt ? `Son yedek ${days} gün önce.` : 'Henüz hiç yedek alınmadı.'} Kayıtlar
        sadece bu cihazda; tarayıcı verisi silinirse kaybolur.
      </p>
      <Link href="/yonetim/yedek" className="shrink-0 font-semibold underline">
        Şimdi yedek al
      </Link>
    </div>
  );
}

function CenteredCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">{title}</h1>
        <p className="mb-5 text-sm text-slate-500">{STATIC_SITE.businessName} · İşletme yönetimi</p>
        {children}
      </div>
    </div>
  );
}

function PinSetup() {
  const { state, replace } = useStore();
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const pin = String(fd.get('pin') ?? '');
    if (!/^\d{4,8}$/.test(pin)) return setError('PIN 4–8 rakam olmalıdır.');
    if (pin !== String(fd.get('pin2') ?? '')) return setError('PIN tekrarı uyuşmuyor.');
    const hash = await sha256(`kuzhan:${pin}`);
    sessionStorage.setItem(UNLOCK_KEY, hash);
    await replace({ ...state, pinHash: hash });
  };
  return (
    <CenteredCard title="PIN belirleyin">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm text-slate-600">
          Bu bölüm müşterilerin görmemesi gereken ciro ve borç bilgilerini içerir. Bu cihazda
          açarken sorulacak bir PIN belirleyin.
        </p>
        <Field label="PIN (4–8 rakam)">
          <Input
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            required
            autoFocus
          />
        </Field>
        <Field label="PIN tekrar">
          <Input
            name="pin2"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            required
          />
        </Field>
        <Notice ok={false} message={error} />
        <Button type="submit" size="lg">
          Kaydet ve devam et
        </Button>
        <button
          type="button"
          onClick={() => void replace({ ...state, pinHash: '' })}
          className="text-sm text-slate-500 hover:underline"
        >
          PIN kullanmadan devam et
        </button>
      </form>
    </CenteredCard>
  );
}

function PinUnlock({ onUnlock }: { onUnlock: () => void }) {
  const { state } = useStore();
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const pin = String(new FormData(e.currentTarget).get('pin') ?? '');
    const hash = await sha256(`kuzhan:${pin}`);
    if (hash !== state.pinHash) return setError('PIN hatalı.');
    sessionStorage.setItem(UNLOCK_KEY, hash);
    onUnlock();
  };
  return (
    <CenteredCard title="Giriş">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="PIN">
          <Input
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            required
            autoFocus
          />
        </Field>
        <Notice ok={false} message={error} />
        <Button type="submit" size="lg">
          Aç
        </Button>
        <ForgotPin />
      </form>
    </CenteredCard>
  );
}

function ForgotPin() {
  const { replace } = useStore();
  const [confirm, setConfirm] = useState('');
  return (
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer text-center hover:underline">PIN&apos;i unuttum</summary>
      <div className="mt-2 flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
        <p>
          PIN güvenlik için kurtarılamaz. Tüm kayıtları bu cihazdan silip baştan başlayabilirsiniz.
          Yedek dosyanız varsa sonra Yedekleme ekranından geri yükleyebilir ve yeni PIN
          belirleyebilirsiniz.
        </p>
        <Field label='Onay için "SİL" yazın'>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-9" />
        </Field>
        <Button
          variant="danger"
          size="sm"
          disabled={confirm.trim().toLocaleUpperCase('tr') !== 'SİL'}
          onClick={() => void replace(initialState())}
        >
          Bu cihazdaki tüm kayıtları sil
        </Button>
      </div>
    </details>
  );
}

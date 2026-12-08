'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { RuleError, initialState, type YState } from './model';
import { loadState, requestPersistence, saveState } from './storage';

export type RunResult = { ok: true; message?: string } | { ok: false; message: string };

interface StoreValue {
  state: YState;
  /** İşlemi uygular ve kaydeder. Kural hatasında durum değişmez. */
  run: (op: (s: YState) => YState, successMessage?: string) => Promise<RunResult>;
  replace: (s: YState) => Promise<void>;
}

const Ctx = createContext<StoreValue | null>(null);
const CHANNEL = 'kuzhan-yonetim';

export function StoreProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const [state, setState] = useState<YState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const ref = useRef<YState | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      loadState()
        .then(async (s) => {
          let next = s;
          if (!next) {
            next = initialState();
            await saveState(next);
          }
          if (!cancelled) {
            ref.current = next;
            setState(next);
          }
        })
        .catch(() =>
          setLoadError('Kayıtlar okunamadı. Tarayıcı depolamasına izin verildiğinden emin olun.'),
        );
    void load();
    void requestPersistence();
    // Başka sekmede değişiklik olursa yeniden oku
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(CHANNEL);
      channel.current.onmessage = () => void load();
    }
    return () => {
      cancelled = true;
      channel.current?.close();
    };
  }, []);

  const commit = useCallback(async (next: YState) => {
    await saveState(next);
    ref.current = next;
    setState(next);
    channel.current?.postMessage('changed');
  }, []);

  const run = useCallback<StoreValue['run']>(
    async (op, successMessage) => {
      if (!ref.current) return { ok: false, message: 'Kayıtlar henüz yüklenmedi.' };
      let next: YState;
      try {
        next = op(ref.current);
      } catch (e) {
        if (e instanceof RuleError) return { ok: false, message: e.message };
        console.error(e);
        return { ok: false, message: 'Beklenmeyen bir hata oluştu.' };
      }
      try {
        await commit(next);
      } catch {
        return {
          ok: false,
          message: 'Kayıt yapılamadı: tarayıcı depolaması dolu veya kapalı olabilir.',
        };
      }
      return { ok: true, message: successMessage };
    },
    [commit],
  );

  if (loadError) return <p className="p-6 text-sm text-rose-700">{loadError}</p>;
  if (!state) return <>{fallback}</>;
  return <Ctx.Provider value={{ state, run, replace: commit }}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore StoreProvider içinde kullanılmalı');
  return v;
}

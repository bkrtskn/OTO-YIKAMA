'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { formatDateTimeTR } from '@kuzhan/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Notice } from '@/components/ui/form-controls';
import { PageHeader } from '@/components/panel/page-header';
import { RuleError, initialState, parseBackup } from '@/lib/yonetim/model';
import { useStore } from '@/lib/yonetim/store';

export default function BackupPage() {
  const { state, replace } = useStore();
  const [msg, setMsg] = useState<{ ok: boolean; message: string }>();
  const [confirm, setConfirm] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const download = async () => {
    const now = new Date().toISOString();
    const data = { ...state, lastBackupAt: now };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oto-yikama-yedek_${now.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await replace(data);
    setMsg({
      ok: true,
      message:
        'Yedek indirildi. Dosyayı telefonunuza, e-postanıza veya Google Drive’a da kaydedin.',
    });
  };

  const restore = async (file: File) => {
    try {
      const parsed = parseBackup(await file.text());
      if (
        !window.confirm(
          'Bu cihazdaki mevcut kayıtlar yedek dosyasındakilerle DEĞİŞTİRİLECEK. Devam edilsin mi?',
        )
      )
        return;
      // Geri yüklemeden sonra bu cihaz için yeni PIN sorulur
      await replace({ ...parsed, pinHash: null });
      setMsg({ ok: true, message: 'Yedek geri yüklendi.' });
    } catch (e) {
      setMsg({ ok: false, message: e instanceof RuleError ? e.message : 'Yedek yüklenemedi.' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <>
      <PageHeader
        title="Yedekleme"
        description="Kayıtlar sadece bu cihazın tarayıcısında saklanır. Düzenli yedek alın."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Yedek al</CardTitle>
              <CardDescription>
                {state.lastBackupAt
                  ? `Son yedek: ${formatDateTimeTR(state.lastBackupAt)}`
                  : 'Henüz yedek alınmadı.'}{' '}
                · {state.orders.length} araç kaydı, {state.payments.length} ödeme
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-slate-600">
              Tüm kayıtlar tek bir dosya olarak indirilir. Başka bir cihaza geçmek veya tarayıcı
              verisi silinirse geri yüklemek için bu dosyayı kullanırsınız.
            </p>
            <Button onClick={() => void download()} size="lg">
              <Download className="size-5" aria-hidden /> Yedeği indir
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Yedekten geri yükle</CardTitle>
              <CardDescription>
                Bu cihazdaki kayıtların yerine yedek dosyasındakiler gelir.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              id="yedek-dosya"
              onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])}
            />
            <label
              htmlFor="yedek-dosya"
              className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg bg-white px-5 font-medium text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              <Upload className="size-5" aria-hidden /> Yedek dosyası seç
            </label>
          </CardContent>
        </Card>

        {msg && (
          <div className="lg:col-span-2">
            <Notice ok={msg.ok} message={msg.message} />
          </div>
        )}

        <Card className="border-rose-200 lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Tüm kayıtları sil</CardTitle>
              <CardDescription>
                Bu cihazdaki bütün araç, ödeme ve cari kayıtları silinir. Geri alınamaz.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label='Onay için "SİL" yazın'>
              <Input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="h-10 w-40"
              />
            </Field>
            <Button
              variant="danger"
              disabled={confirm.trim().toLocaleUpperCase('tr') !== 'SİL'}
              onClick={async () => {
                await replace(initialState());
                setConfirm('');
              }}
            >
              Hepsini sil
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

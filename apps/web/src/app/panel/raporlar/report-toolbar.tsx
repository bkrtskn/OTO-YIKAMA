'use client';

import { Download, Printer } from 'lucide-react';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, formatDateTimeTR } from '@kuzhan/shared';
import { Button } from '@/components/ui/button';
import type { VehicleMovements } from '@/lib/types';

/** Excel (Türkçe) uyumlu CSV: UTF-8 BOM, ";" ayraç, virgüllü ondalık */
function toCsv(rows: VehicleMovements['rows']): string {
  const esc = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const tl = (k: number) => (k / 100).toFixed(2).replace('.', ',');
  const header = [
    'Kayıt no',
    'Plaka',
    'Müşteri',
    'Araç tipi',
    'Hizmetler',
    'Giriş',
    'Çıkış',
    'Durum',
    'Ödeme',
    'Tutar (TL)',
    'Ödenen (TL)',
  ];
  const lines = rows.map((r) =>
    [
      r.orderNo,
      r.plate,
      r.customerName,
      r.vehicleType ?? '',
      r.services,
      formatDateTimeTR(r.acceptedAt),
      r.deliveredAt ? formatDateTimeTR(r.deliveredAt) : '',
      ORDER_STATUS_LABELS[r.status],
      r.settlement === 'ACCOUNT' ? 'Cari' : PAYMENT_STATUS_LABELS[r.paymentStatus],
      tl(r.totalKurus),
      tl(r.paidKurus),
    ]
      .map(esc)
      .join(';'),
  );
  return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}`;
}

export function ReportToolbar({
  movements,
  from,
  to,
}: {
  movements: VehicleMovements['rows'];
  from: string;
  to: string;
}) {
  const download = () => {
    const blob = new Blob([toCsv(movements)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arac-hareketleri_${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="flex gap-2 print:hidden">
      <Button variant="secondary" onClick={download} disabled={movements.length === 0}>
        <Download className="size-4" aria-hidden /> CSV
      </Button>
      <Button variant="secondary" onClick={() => window.print()}>
        <Printer className="size-4" aria-hidden /> Yazdır
      </Button>
    </div>
  );
}

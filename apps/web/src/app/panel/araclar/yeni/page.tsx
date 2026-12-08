import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { apiGet } from '@/lib/api';
import type { Catalog } from '@/lib/types';
import { NewOrderForm } from './new-order-form';

export const metadata = { title: 'Araç girişi' };

export default async function NewOrderPage() {
  const catalog = await apiGet<Catalog>('/catalog');
  return (
    <>
      <Link
        href="/panel/araclar"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden /> Araç giriş / çıkış
      </Link>
      <PageHeader
        title="Araç girişi"
        description="Plaka, müşteri ve hizmetleri girin. Fiyat araç tipine göre otomatik hesaplanır."
      />
      {!catalog.ok ? (
        <ApiErrorState error={catalog.error} />
      ) : catalog.data.services.filter((s) => s.isActive).length === 0 ? (
        <Card>
          <CardContent className="text-sm text-slate-600">
            Henüz hizmet tanımlanmamış. Önce{' '}
            <Link href="/panel/hizmetler" className="font-medium text-brand hover:underline">
              Hizmetler ve fiyatlar
            </Link>{' '}
            ekranından en az bir hizmet ekleyin.
          </CardContent>
        </Card>
      ) : (
        <NewOrderForm catalog={catalog.data} />
      )}
    </>
  );
}

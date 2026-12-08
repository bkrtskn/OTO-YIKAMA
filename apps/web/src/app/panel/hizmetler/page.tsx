import { formatTRY } from '@kuzhan/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorState } from '@/components/panel/api-error-state';
import { PageHeader } from '@/components/panel/page-header';
import { apiGet } from '@/lib/api';
import type { Catalog } from '@/lib/types';
import { NewServiceForm, PriceForm, ToggleServiceButton } from './service-forms';

export const metadata = { title: 'Hizmetler ve fiyatlar' };

export default async function ServicesPage() {
  const res = await apiGet<Catalog>('/catalog');
  if (!res.ok) return <ApiErrorState error={res.error} />;
  const { services, vehicleTypes } = res.data;
  const typeName = (id: string | null) =>
    id ? (vehicleTypes.find((t) => t.id === id)?.name ?? '?') : 'Tüm araç tipleri';

  return (
    <>
      <PageHeader
        title="Hizmetler ve fiyatlar"
        description="Fiyat değiştiğinde eski araç kayıtları kendi fiyatıyla kalır; yeni fiyat sadece yeni girişlere uygulanır."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {services.length === 0 && (
            <Card>
              <CardContent className="text-sm text-slate-500">
                Henüz hizmet yok. Sağdaki formdan ilk hizmeti ekleyin.
              </CardContent>
            </Card>
          )}
          {services.map((s) => (
            <Card key={s.id} className={s.isActive ? undefined : 'opacity-60'}>
              <CardHeader>
                <div>
                  <CardTitle>
                    {s.name} {!s.isActive && <Badge className="ml-1">Pasif</Badge>}
                  </CardTitle>
                  <p className="text-xs text-slate-500">{s.durationMinutes} dk</p>
                </div>
                <ToggleServiceButton serviceId={s.id} isActive={s.isActive} />
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <ul className="flex flex-wrap gap-2 text-sm">
                  {s.prices.map((p) => (
                    <li
                      key={p.vehicleTypeId ?? 'all'}
                      className="rounded-lg bg-slate-100 px-2.5 py-1"
                    >
                      {typeName(p.vehicleTypeId)}:{' '}
                      <strong className="tabular-nums">{formatTRY(p.priceKurus)}</strong>
                    </li>
                  ))}
                </ul>
                <PriceForm serviceId={s.id} vehicleTypes={vehicleTypes} />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Yeni hizmet</CardTitle>
          </CardHeader>
          <CardContent>
            <NewServiceForm vehicleTypes={vehicleTypes} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

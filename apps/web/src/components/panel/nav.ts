import { Activity, BarChart3, Car, LayoutDashboard, Tags, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

/**
 * Panel menüsü. KURAL: Bir modül çalışır hâle gelmeden menüye eklenmez
 * (çalışmayan buton/ekran yok). Her faz kendi menü öğesini ekler;
 * Faz 2'de öğeler yetki anahtarına göre filtrelenecek.
 */
export const PANEL_NAV: NavGroup[] = [
  {
    items: [{ href: '/panel', label: 'Genel bakış', icon: LayoutDashboard }],
  },
  {
    label: 'Operasyon',
    items: [{ href: '/panel/araclar', label: 'Araç giriş / çıkış', icon: Car }],
  },
  {
    label: 'Muhasebe',
    items: [
      { href: '/panel/raporlar', label: 'Raporlar', icon: BarChart3 },
      { href: '/panel/cari', label: 'Cari hesaplar', icon: Wallet },
    ],
  },
  {
    label: 'Tanımlar',
    items: [{ href: '/panel/hizmetler', label: 'Hizmetler ve fiyatlar', icon: Tags }],
  },
  {
    label: 'Sistem',
    items: [{ href: '/panel/sistem', label: 'Sistem durumu', icon: Activity }],
  },
];

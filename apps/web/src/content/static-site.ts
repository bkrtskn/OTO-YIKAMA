import type { PublicSite } from '@/lib/types';

/**
 * GitHub Pages (statik yayın) için işletme bilgileri.
 * Statik yayında API ve veritabanı yoktur; site bu dosyadan okur.
 * Değerler apps/api/prisma/seed.ts ile aynıdır. Telefon, WhatsApp, adres ve
 * e-posta eklendiğinde ilgili alanları doldurmanız yeterlidir.
 */
export const STATIC_SITE: PublicSite = {
  businessName: 'KUZHAN Oto Yıkama',
  slogan: 'Aracınız ilk günkü gibi parlasın.',
  primaryColor: '#0e7490',
  phone: null,
  whatsappPhone: null,
  email: null,
  address: null,
  city: null,
  map: null,
  workingHours: {
    mon: { open: '08:30', close: '19:00' },
    tue: { open: '08:30', close: '19:00' },
    wed: { open: '08:30', close: '19:00' },
    thu: { open: '08:30', close: '19:00' },
    fri: { open: '08:30', close: '19:00' },
    sat: { open: '08:30', close: '19:00' },
    sun: null,
  },
  socialLinks: {},
};

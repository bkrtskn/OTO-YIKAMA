import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { YonetimApp } from './yonetim-app';

export const metadata: Metadata = {
  title: 'İşletme yönetimi',
  robots: { index: false, follow: false },
};

export default function YonetimLayout({ children }: { children: ReactNode }) {
  return <YonetimApp>{children}</YonetimApp>;
}

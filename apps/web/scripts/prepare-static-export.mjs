// GitHub Pages yayını için web uygulamasını statik dışa aktarıma hazırlar.
// SADECE .github/workflows/pages.yml içinde, temiz bir checkout üzerinde çalışır;
// yerelde çalıştırmayın (dosya siler ve değiştirir).
//
// - Panel API'ye bağlı olduğu için statik yayında yer almaz.
// - PWA manifesti panel içindir (start_url: /panel), kaldırılır.
// - Kök layout'taki force-dynamic, statik dışa aktarımla uyumsuzdur.
// - robots.txt ve sitemap.xml route'ları statik dışa aktarımda force-static ister.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.STATIC_EXPORT !== '1') {
  console.error('Bu betik yalnızca STATIC_EXPORT=1 ile (Pages iş akışında) çalışır.');
  process.exit(1);
}

const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app');

rmSync(join(app, 'panel'), { recursive: true, force: true });
rmSync(join(app, 'manifest.ts'), { force: true });

const layoutPath = join(app, 'layout.tsx');
const layout = readFileSync(layoutPath, 'utf8');
const updated = layout.replace(
  "export const dynamic = 'force-dynamic';",
  "export const dynamic = 'force-static';",
);
if (updated === layout) {
  console.error("layout.tsx içinde \"export const dynamic = 'force-dynamic';\" bulunamadı.");
  process.exit(1);
}
writeFileSync(layoutPath, updated);

for (const file of ['robots.ts', 'sitemap.ts']) {
  const filePath = join(app, file);
  writeFileSync(filePath, `export const dynamic = 'force-static';\n${readFileSync(filePath, 'utf8')}`);
}

console.log('Statik dışa aktarım hazır: panel ve manifest çıkarıldı, layout/robots/sitemap force-static.');

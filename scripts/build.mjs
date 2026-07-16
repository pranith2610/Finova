import { cpSync, mkdirSync, existsSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

const filesToCopy = ['index.html', 'styles.css', 'js', 'README.md'];
for (const item of filesToCopy) {
  const src = path.join(rootDir, item);
  const dest = path.join(distDir, item);
  if (!existsSync(src)) continue;
  cpSync(src, dest, { recursive: true });
}

const indexPath = path.join(distDir, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(/href="styles.css"/g, 'href="./styles.css"');
html = html.replace(/src="js\/app.js"/g, 'src="./js/app.js"');
writeFileSync(indexPath, html);

console.log('Build complete. Output in dist/');

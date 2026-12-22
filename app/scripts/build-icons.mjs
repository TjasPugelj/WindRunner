// WindRunner – app icon builder
// Draws the logo (yellow wind on indigo) as SVG and lets a headless browser turn it into the PNGs
// that app.json points at. Only needed when the logo changes:
//   node scripts/build-icons.mjs [path to Edge or Chrome]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const BROWSER = process.argv[2] ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const INDIGO = '#3D5AFE', YELLOW = '#FFC233', INK = '#111827';

// Three gusts of wind, drawn on a 1024 canvas around the centre (512, 512).
const wind = (color, width = 58) => `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M262 424 H494 a70 70 0 1 0 -70 -70"/>
  <path d="M206 532 H738 a92 92 0 1 0 -92 -92"/>
  <path d="M302 632 H620 a74 74 0 1 1 -74 74"/>
</g>`;
const at = (scale, inner) => `<g transform="translate(512 512) scale(${scale}) translate(-518 -524)">${inner}</g>`;
// the tilted yellow tile from the home screen
const tile = (size) => `<g transform="rotate(-8 512 512)"><rect x="${512 - size / 2}" y="${512 - size / 2}" width="${size}" height="${size}" rx="${size * 0.3}" fill="${YELLOW}"/>${at(size / 1000, wind(INK, 64))}</g>`;
const background = `<rect width="1024" height="1024" fill="${INDIGO}"/>
  <circle cx="900" cy="120" r="330" fill="#fff" opacity=".12"/><circle cx="430" cy="20" r="150" fill="#fff" opacity=".08"/>`;

const images = {
  'icon.png': [1024, background + tile(640)],
  'favicon.png': [48, `<rect width="1024" height="1024" rx="230" fill="${YELLOW}"/>${at(1.15, wind(INK, 80))}`],
  'splash-icon.png': [1024, tile(860)],
  // Android cuts adaptive icons to a circle/squircle: the logo has to stay in the middle two thirds
  'android-icon-background.png': [1024, background],
  'android-icon-foreground.png': [1024, tile(480)],
  'android-icon-monochrome.png': [1024, at(0.72, wind('#fff', 62))],
};

const tmp = mkdtempSync(join(tmpdir(), 'windrunner-icons-'));
for (const [name, [size, body]] of Object.entries(images)) {
  const html = join(tmp, name + '.html');
  writeFileSync(html, `<style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`);
  execFileSync(BROWSER, [
    '--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', '--force-device-scale-factor=1',
    `--user-data-dir=${join(tmp, 'profile')}`, `--window-size=${size},${size}`, `--screenshot=${join(OUT, name)}`, pathToFileURL(html).href,
  ], { stdio: 'ignore' });
  console.log(`${name}  ${size}x${size}`);
}
try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the browser may still hold its profile for a moment */ }

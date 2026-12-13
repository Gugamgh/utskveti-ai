// Builds the whole Netlify site into web/site/:
//   /        the 3D pitch deck (copied from ../pitch)
//   /demo/   this web app, built with base /demo/
//   /api/*   forwarded to the FastAPI backend at BACKEND_URL (a Netlify environment variable),
//            so the browser stays on one origin and the backend needs no CORS change.
// Run: npm run build:netlify   (BACKEND_URL=https://... optional locally)
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const web = fileURLToPath(new URL('..', import.meta.url));
const site = fileURLToPath(new URL('../site', import.meta.url));
const pitch = fileURLToPath(new URL('../../pitch', import.meta.url));

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

// 1. the pitch deck at the site root
if (!existsSync(pitch)) throw new Error(`pitch folder not found at ${pitch}`);
cpSync(pitch, site, { recursive: true, filter: (src) => !src.endsWith('README.md') });

// 2. the web app under /demo/
await build({ root: web, base: '/demo/', logLevel: 'warn', build: { outDir: `${site}/demo`, emptyOutDir: true } });

// 3. routing: /api/* → backend, /demo → /demo/
const backend = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
const rules = ['/demo  /demo/  301'];
if (backend) rules.unshift(`/api/*  ${backend}/api/:splat  200!`);
writeFileSync(`${site}/_redirects`, `${rules.join('\n')}\n`);

console.log(backend
  ? `site ready: pitch at /, demo at /demo/, /api → ${backend}`
  : 'site ready: pitch at /, demo at /demo/ (BACKEND_URL not set: the demo will show the server as unreachable)');

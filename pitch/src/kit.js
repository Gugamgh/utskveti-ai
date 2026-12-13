// Shared pieces for every slide: brand colours, materials, labels, Georgian number format, the 3D logo.
import * as THREE from 'three';
import { CSS2DObject } from '../vendor/CSS2DRenderer.js';

export const BRAND = 'უწყვეტა AI';

export const C = {
  bg: 0x1a1411,
  ink: 0x221b18,
  flame: 0xf36d21,
  teal: 0x2bad8c,
  hat: 0xf2b705,
  red: 0xe0312a,
  concrete: 0xe6e0d8,
  steel: 0x5b524c,
  dark: 0x2d2521,
};
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');

// 12 345,6 — thousands with a thin space, decimal comma (Georgian convention)
export function num(v, d = 0) {
  const s = Math.abs(v).toFixed(d).split('.');
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (v < 0 ? '−' : '') + s.join(',');
}
export const gel = (v, d = 0) => `${num(v, d)} ₾`;

export function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.15, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, transparent: o.opacity != null, opacity: o.opacity ?? 1 });
}
export function glow(color, ei = 1.4) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: ei, roughness: 0.4 });
}

export function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
}

// HTML label pinned to a 3D point: stays sharp, uses the page's Georgian font
export function label(html, cls = '', pos = [0, 0, 0]) {
  const el = document.createElement('div');
  el.className = `lbl ${cls}`;
  el.innerHTML = html;
  const o = new CSS2DObject(el);
  o.position.set(...pos);
  return o;
}

export function floor(size = 40, color = C.dark) {
  const g = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 64), mat(color, { rough: 0.95, metal: 0 }));
  plane.rotation.x = -Math.PI / 2;
  g.add(plane);
  const grid = new THREE.GridHelper(size, size / 2, 0x4a3f39, 0x332a25);
  grid.position.y = 0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  g.add(grid);
  return g;
}

// hazard tape: yellow/dark stripes on a thin bar (the app's stage motif)
export function hazard(len, w = 0.3) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 16;
  const x = c.getContext('2d');
  x.fillStyle = '#1a1411'; x.fillRect(0, 0, 128, 16);
  x.fillStyle = '#f2b705';
  for (let i = -16; i < 144; i += 16) { x.beginPath(); x.moveTo(i, 16); x.lineTo(i + 8, 16); x.lineTo(i + 16, 0); x.lineTo(i + 8, 0); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(len / 2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), new THREE.MeshBasicMaterial({ map: t }));
  m.rotation.x = -Math.PI / 2;
  m.userData.tex = t;
  return m;
}

// ---------- the logo: a factory roofline that rises into a chimney with a signal ----------
// Points traced from the 1024 px logo, scaled to 1 unit = 100 px, y up.
export const LOGO_PATH = [[220, 747], [315, 747], [315, 540], [405, 605], [405, 540], [498, 605], [498, 540], [592, 605], [592, 378], [662, 378], [662, 747], [802, 747]];
export const LOGO_SVG = (size = 28) => `
<svg width="${size}" height="${size}" viewBox="0 0 1024 1024" aria-hidden="true">
  <rect width="1024" height="1024" rx="200" fill="#221b18"/>
  <polyline points="${LOGO_PATH.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#f36d21" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="627" cy="291" r="40" fill="#2bad8c"/>
  <path d="M547 256 Q512 314 547 372 M707 256 Q742 314 707 372" fill="none" stroke="#2bad8c" stroke-width="22" stroke-linecap="round"/>
</svg>`;

export function logo3D() {
  const g = new THREE.Group();
  const P = LOGO_PATH.map(([x, y]) => new THREE.Vector3((x - 512) / 100, (512 - y) / 100, 0));
  const r = 0.2;
  const orange = glow(C.flame, 0.9);
  const segs = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const len = a.distanceTo(b);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), orange);
    s.position.copy(a).lerp(b, 0.5);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(s);
    segs.push(s);
  }
  P.forEach((p) => { const j = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), orange); j.position.copy(p); g.add(j); segs.push(j); });
  const teal = glow(C.teal, 1.2);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 20), teal);
  dot.position.set(1.15, 2.21, 0);
  g.add(dot);
  const arcs = [];
  for (const side of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.11, 12, 40, 1.15), teal);
    a.position.set(1.15, 1.98, 0);
    a.rotation.z = side < 0 ? Math.PI - 0.575 : -0.575;
    g.add(a);
    arcs.push(a);
  }
  g.userData = { segs, dot, arcs };
  return g;
}

// Lucide-style line icons, inlined so the deck works offline
const ICONS = {
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  split: '<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/><path d="m15 9 6-6"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  siren: '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"/><path d="M21 12h1"/><path d="M18.5 4.5 18 5"/><path d="M2 12h1"/><path d="M12 2v1"/><path d="m4.929 4.929.707.707"/><path d="M12 12v6"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  factory: '<path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
export function icon(name, size = 16, cls = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ico ${cls}" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export const stat = (key, labelText, color, sub = '') => `
  <div class="stat" style="--c:${color}">
    <div class="stat-l">${labelText}</div>
    <div class="stat-v" data-val="${key}">–</div>
    ${sub ? `<div class="stat-s">${sub}</div>` : ''}
  </div>`;
export function setVal(root, key, text) {
  const el = root?.querySelector(`[data-val="${key}"]`);
  if (el && el.textContent !== text) el.textContent = text;
}
export const callout = (html, tone = 'flame') => `<div class="callout callout-${tone}">${icon('info', 16)}<div>${html}</div></div>`;

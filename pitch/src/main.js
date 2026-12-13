// Slide engine (same idea as microbyoto.me): every slide is a 3D scene placed along x; the camera flies between them,
// the glass panel on the right holds the words, Space runs the slide's own animation.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from '../vendor/CSS2DRenderer.js';
import { icon } from './kit.js';
import intro from './slides/s0-intro.js';
import leak from './slides/s1-leak.js';
import gap from './slides/s2-gap.js';
import flow from './slides/s4-flow.js';
import incident from './slides/s5-incident.js';
import filter from './slides/s6-filter.js';
import ai from './slides/s7-ai.js';
import money from './slides/s8-money.js';
import pilot from './slides/s10-pilot.js';
import team from './slides/s11-team.js';

const gsap = window.gsap;
const SPACING = 80;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- renderer / scene ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels') });

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1411);
scene.fog = new THREE.FogExp2(0x1a1411, 0.011);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 700);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 6;
controls.maxDistance = 110;
controls.maxPolarAngle = Math.PI * 0.495;

scene.add(new THREE.HemisphereLight(0xffe2cc, 0x1a1411, 1.0));
const key = new THREE.DirectionalLight(0xffffff, 1.7);
key.position.set(30, 45, 25);
scene.add(key);
const rim = new THREE.DirectionalLight(0x2bad8c, 0.8);
rim.position.set(-30, 12, -30);
scene.add(rim);
scene.add(embers());

// ---------- slides ----------
const ctx = { THREE, scene, gsap, camera, controls, renderer, canvas, reduce };
const slides = [intro, leak, gap, flow, incident, filter, ai, money, pilot, team].map((make, i) => {
  const s = make({ ...ctx, index: i + 1 });
  s.group.position.x += i * SPACING;
  scene.add(s.group);
  s.origin = new THREE.Vector3(i * SPACING, 0, 0);
  s.labels = [];
  s.group.traverse((o) => { if (o instanceof CSS2DObject) s.labels.push(o); });
  return s;
});

let current = -1;
const panel = document.getElementById('panel-body');
const nav = document.getElementById('thumbs');

nav.innerHTML = slides.map((s, i) => `
  <button data-go="${i}" class="thumb" aria-label="სლაიდი ${i + 1}: ${s.title}">
    <div class="thumb-img"><img alt="" data-thumb="${i}"><span class="thumb-num">${i + 1}</span></div>
    <div style="min-width:0">
      <div class="thumb-k">${icon(s.icon, 11)} ${s.kicker}</div>
      <div class="thumb-t">${s.short ?? s.title}</div>
    </div>
  </button>`).join('');
nav.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); });

document.getElementById('prev').onclick = () => go(current - 1);
document.getElementById('next').onclick = () => go(current + 1);
document.getElementById('play').onclick = () => { slides[current]?.space?.(); flash(); };
document.getElementById('reset').onclick = () => flyTo(current, 1.2);
document.getElementById('full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.();
};
document.getElementById('menu').onclick = () => document.body.classList.toggle('nav-open');

// ---------- collapsible info panel (button or I); the 3D view re-centres on the freed space ----------
let panelOpen = localStorage.getItem('pitch-panel') !== 'closed';
function setPanel(open, animate = true) {
  panelOpen = open;
  localStorage.setItem('pitch-panel', open ? 'open' : 'closed');
  document.body.classList.toggle('panel-closed', !open);
  const b = document.getElementById('info');
  b.setAttribute('aria-expanded', String(open));
  b.title = open ? 'ინფოს დაკეცვა (I)' : 'ინფოს გაშლა (I)';
  resize();
  if (current >= 0) flyTo(current, animate ? 0.7 : 0.01);
}
document.getElementById('info').onclick = () => setPanel(!panelOpen);
document.getElementById('panel-close').onclick = () => setPanel(false);

// The visible stage is narrower than the window (sidebar + panel), so pull the camera back to keep each scene in frame.
function viewOf(s) {
  const w = window.innerWidth, h = window.innerHeight;
  const stage = w >= 1024 ? w - 236 - (panelOpen ? 430 : 0) - 48 : w;
  const stageH = w >= 1024 || !panelOpen ? h : h * 0.54;
  const k = w >= 1024 ? Math.min(1.7, Math.max(1, 0.76 * (16 / 9) / (stage / stageH))) : Math.min(3, 1.15 * (16 / 9) / (stage / stageH));
  const tgt = s.origin.clone().add(new THREE.Vector3(...s.view.target));
  const off = new THREE.Vector3(...s.view.pos).sub(new THREE.Vector3(...s.view.target)).multiplyScalar(k);
  return { pos: tgt.clone().add(off), tgt };
}

function flyTo(i, dur = 1.8) {
  const s = slides[i];
  const { pos, tgt } = viewOf(s);
  gsap.killTweensOf(camera.position); gsap.killTweensOf(controls.target);
  if (reduce || dur < 0.05) { camera.position.copy(pos); controls.target.copy(tgt); return; }
  controls.enabled = false;
  const tl = gsap.timeline({ onComplete: () => { controls.enabled = true; } });
  const mid = camera.position.clone().lerp(pos, 0.5); mid.y += dur > 1.5 ? 10 : 0; // swoop up between slides
  tl.to(camera.position, { keyframes: [{ x: mid.x, y: mid.y, z: mid.z }, { x: pos.x, y: pos.y, z: pos.z }], duration: dur, ease: 'power2.inOut' }, 0);
  tl.to(controls.target, { x: tgt.x, y: tgt.y, z: tgt.z, duration: dur, ease: 'power2.inOut' }, 0);
}

function go(i) {
  i = Math.max(0, Math.min(slides.length - 1, i));
  if (i === current) return;
  const prev = slides[current];
  prev?.leave?.();
  current = i;
  slides.forEach((s, k) => s.labels.forEach((l) => { if (!l.userData.own) l.visible = k === i; })); // "own" labels are shown by their slide
  document.body.dataset.slide = String(i + 1);
  document.body.classList.remove('nav-open');
  nav.querySelectorAll('[data-go]').forEach((b) => b.classList.toggle('active', +b.dataset.go === i));
  nav.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  document.getElementById('counter').textContent = `${i + 1} / ${slides.length}`;
  document.getElementById('progress').style.width = `${((i + 1) / slides.length) * 100}%`;
  document.getElementById('prev').disabled = i === 0;
  document.getElementById('next').disabled = i === slides.length - 1;
  document.getElementById('play-label').textContent = slides[i].spaceLabel || 'ანიმაცია';

  const s = slides[i];
  gsap.to(panel, {
    opacity: 0, x: 24, duration: prev ? 0.2 : 0, onComplete: () => {
      panel.innerHTML = `
        <div class="kicker">${icon(s.icon, 14)} ${i + 1} · ${s.kicker}</div>
        <h1 class="title">${s.title}</h1>
        ${s.html}`;
      panel.scrollTop = 0;
      s.mount?.(panel);
      s.enter?.();
      gsap.fromTo(panel, { opacity: 0, x: 24 }, { opacity: 1, x: 0, duration: 0.35, ease: 'power2.out' });
    },
  });
  if (location.hash !== `#${i + 1}`) history.replaceState(null, '', `#${i + 1}`);
  flyTo(i, prev ? 1.8 : 0.01);
}

// ---------- keyboard ----------
window.addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
  if (typing && e.target.type !== 'range') return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(current + 1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(current - 1); }
  else if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); slides[current]?.space?.(); flash(); }
  else if (e.key === 'r' || e.key === 'R') flyTo(current, 1.2);
  else if (e.key === 'f' || e.key === 'F') document.getElementById('full').click();
  else if (e.key === 'i' || e.key === 'I') setPanel(!panelOpen);
  else if (/^[0-9]$/.test(e.key)) go(e.key === '0' ? 9 : +e.key - 1);
});
// arrow keys keep changing slides even when a slider has focus
document.addEventListener('keydown', (e) => {
  if (e.target.type === 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) e.target.blur();
}, true);

function flash() {
  const b = document.getElementById('play');
  b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
}

// ---------- layout: centre the 3D view between the sidebar and the panel ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  const wide = w >= 1024;
  const L = wide ? document.getElementById('sidebar').getBoundingClientRect().right : 0;
  const R = wide && panelOpen ? document.getElementById('panel').offsetWidth + 12 : 0;
  const shiftY = wide || !panelOpen ? 0 : h * 0.2; // small screens: the panel is a bottom sheet, lift the scene
  camera.setViewOffset(w, h, (R - L) / 2, shiftY, w, h);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', () => { resize(); clearTimeout(window.__rf); window.__rf = setTimeout(() => current >= 0 && flyTo(current, 0.6), 250); });
new ResizeObserver(resize).observe(document.getElementById('panel'));
resize();

// ---------- loop ----------
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  controls.update();
  slides.forEach((s, i) => s.update?.(dt, t, i === current));
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- thumbnails: snapshot each slide's 3D view ----------
function snapshots() {
  const keep = { pos: camera.position.clone(), tgt: controls.target.clone() };
  const fog = scene.fog; scene.fog = null; renderer.toneMappingExposure = 1.35;
  slides.forEach((s, i) => {
    const v = viewOf(s);
    camera.position.copy(v.tgt).add(v.pos.clone().sub(v.tgt).multiplyScalar(0.78)); // closer than the live view: thumbs are tiny
    camera.lookAt(v.tgt);
    camera.clearViewOffset();
    camera.aspect = 16 / 10; camera.updateProjectionMatrix();
    renderer.setSize(320, 200, false);
    renderer.render(scene, camera);
    const img = nav.querySelector(`[data-thumb="${i}"]`);
    if (img) img.src = renderer.domElement.toDataURL('image/jpeg', 0.82);
  });
  scene.fog = fog; renderer.toneMappingExposure = 1.05;
  camera.position.copy(keep.pos); controls.target.copy(keep.tgt);
  resize();
}

const start = Math.max(0, Math.min(slides.length - 1, (parseInt(location.hash.slice(1), 10) || 1) - 1));
slides.forEach((s) => s.update?.(0, 0, true));
snapshots();
setPanel(panelOpen, false);
go(start);
frame();
document.getElementById('loading')?.remove();

// slow sparks drifting up through the whole hall, like a foundry
function embers() {
  const n = 1400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = -60 + Math.random() * (SPACING * 10 + 120);
    pos[i * 3 + 1] = Math.random() * 90 - 10;
    pos[i * 3 + 2] = -90 + Math.random() * 130;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xff9a5c, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0.45, depthWrite: false }));
}

window.__app = { go, slides, camera, controls, get current() { return current; } };

// 8 · Business model: three plans as pillars (the dark sliver at the bottom is our cost), and a live payback calculator.
import * as THREE from 'three';
import { C, box, floor, glow, label, mat, num, gel, setVal, stat } from '../kit.js';

const PLANS = [
  { id: 'starter', name: 'სტარტერი', price: 900, d: '1–2 ხაზი' },
  { id: 'standard', name: 'სტანდარტი', price: 1400, d: '3–5 ხაზი · FINA / ORIS / 1C ექსპორტი · შეკვეთები' },
  { id: 'pro', name: 'პრო', price: 1800, d: 'ულიმიტო ხაზი · მრიცხველის / PLC API' },
];
const COST = 50; // ₾ a month per factory: Gemini + WhatsApp Cloud API + hosting (~40–60)
const K = 1 / 190; // 1 ₾ = K units of height

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(46));

  const pillars = PLANS.map((p, i) => {
    const x = (i - 1) * 6.5;
    const h = p.price * K;
    const cost = box(3.6, COST * K * 3, 3.6, mat(0x4a3f39), x, (COST * K * 3) / 2, 0); // drawn 3× so it is visible at all
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1, 3.6), glow(i === 1 ? C.flame : C.hat, i === 1 ? 0.45 : 0.18));
    body.userData = { h, base: COST * K * 3 };
    body.scale.y = h - body.userData.base;
    body.position.set(x, body.userData.base + body.scale.y / 2, 0);
    group.add(cost, body);
    group.add(label(p.name, 'tag', [x, -0.3, 2.6]));
    const pl = label(gel(p.price), 'num', [x, h + 1, 0]);
    group.add(pl);
    return { body, pl, x };
  });
  group.add(label('~90% მარჟა', 'tag flame', [10, 5.2, 0]));
  group.add(label('ხარჯი ~40–60 ₾', 'small', [10, 0.7, 0]));

  const s = { loss: 12000, share: 30, plan: 'starter' }; // 900 ₾ at 3 600 ₾ saved a month → 7,5 days
  let root = null;

  function calc() {
    const plan = PLANS.find((p) => p.id === s.plan);
    const saved = s.loss * (s.share / 100);
    const days = plan.price / (saved / 30);
    setVal(root, 'saved', gel(Math.round(saved)));
    setVal(root, 'days', `${num(days, days < 10 ? 1 : 0)} დღე`);
    setVal(root, 'roi', `×${num(saved / plan.price, 1)}`);
    setVal(root, 'margin', `${num((1 - COST / plan.price) * 100, 0)}%`);
    root?.querySelectorAll('[data-plan]').forEach((b) => b.classList.toggle('on', b.dataset.plan === s.plan));
    const o = root?.querySelector('[data-o="loss"]'); if (o) o.textContent = gel(s.loss);
    const o2 = root?.querySelector('[data-o="share"]'); if (o2) o2.textContent = `${s.share}%`;
    pillars.forEach(({ body }, i) => {
      const on = PLANS[i].id === s.plan;
      gsap.to(body.material, { emissiveIntensity: on ? 0.55 : 0.12, duration: 0.3 });
      body.material.color.set(on ? C.flame : C.hat);
      body.material.emissive.set(on ? C.flame : C.hat);
    });
  }
  function rise() {
    pillars.forEach(({ body }, i) => {
      const { h, base } = body.userData;
      gsap.killTweensOf(body.scale);
      body.scale.y = 0.01;
      gsap.to(body.scale, { y: h - base, duration: reduce ? 0 : 1.2, delay: reduce ? 0 : i * 0.15, ease: 'power3.out', onUpdate: () => { body.position.y = base + body.scale.y / 2; } });
    });
  }

  const html = `
    <div class="prices">
      ${PLANS.map((p) => `<button class="price" data-plan="${p.id}"><span><b>${p.name}</b></span><span class="p">${gel(p.price)}<span style="font-size:14px;color:#7d726a"> / თვე</span></span><span class="d">${p.d}</span></button>`).join('')}
    </div>
    <div class="kicker">როდის იხდის თავს</div>
    <label class="range-l"><div class="range-h"><span>ხაზის დანაკარგი თვეში</span><b data-o="loss"></b></div>
      <input type="range" id="s8-loss" min="2000" max="30000" step="500" value="${s.loss}"></label>
    <label class="range-l" style="--c:#2bad8c"><div class="range-h"><span>რამდენს ვაჩერებთ</span><b data-o="share"></b></div>
      <input type="range" id="s8-share" min="10" max="60" step="5" value="${s.share}"></label>
    <div class="stats">
      ${stat('days', 'გამოწერა იხდის თავს', '#f36d21', 'პირველივე თვეში')}
      ${stat('saved', 'დაზოგილი თვეში', '#2bad8c')}
      ${stat('roi', 'უკუგება', '#f2b705', 'დაზოგილი / ტარიფი')}
      ${stat('margin', 'ჩვენი მარჟა', '#8fb3ff', 'ხარჯი ~40–60 ₾ / ქარხანა')}
    </div>
    <p class="src">მაგალითი: ~12 000 ₾ დანაკარგის 30% = ~3 600 ₾ თვეში. ფასს იხდის დირექტორი, იყენებს ოპერატორი.</p>
  `;

  return {
    group, kicker: 'ბიზნეს-მოდელი', icon: 'coins', short: 'ფასი და უკუგება',
    title: 'SaaS გამოწერა, რომელიც 7–10 დღეში იხდის თავს',
    view: { pos: [0, 10, 26], target: [0, 4, 0] },
    html,
    mount(el) {
      root = el;
      el.querySelectorAll('[data-plan]').forEach((b) => { b.onclick = () => { s.plan = b.dataset.plan; calc(); }; });
      el.querySelector('#s8-loss').oninput = (e) => { s.loss = +e.target.value; calc(); };
      el.querySelector('#s8-share').oninput = (e) => { s.share = +e.target.value; calc(); };
      calc();
    },
    enter() { rise(); },
    spaceLabel: 'სვეტების აწევა',
    space() { rise(); },
    leave() { root = null; },
    update(dt, t) { pillars.forEach(({ body }, i) => { body.rotation.y = Math.sin(t * 0.5 + i) * 0.05; }); },
  };
}

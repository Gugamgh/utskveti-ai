// 9 · Market and growth: 1 200 factories as a field of lights; 150 switch on (= ARR), then arcs reach the next countries.
import * as THREE from 'three';
import { C, floor, glow, label, mat, num, setVal, stat } from '../kit.js';

const TOTAL = 1200;
const OURS = 150;
const PRICE = 1400; // average plan, ₾ / month
const NEXT = [
  { name: 'სომხეთი', p: [-6, 0, 12] },
  { name: 'აზერბაიჯანი', p: [9, 0, 10] },
  { name: 'უზბეკეთი', p: [20, 0, 2] },
  { name: 'ყაზახეთი', p: [17, 0, -10] },
];

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(60));

  // 1 200 factories around Georgia, golden-angle spiral so it reads as one country-sized cluster
  const geo = new THREE.SphereGeometry(0.17, 10, 8);
  const dots = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25 }), TOTAL);
  const dim = new THREE.Color(0x6b5f57), lit = new THREE.Color(C.flame);
  const M = new THREE.Matrix4();
  const order = [];
  for (let i = 0; i < TOTAL; i++) {
    const r = 0.27 * Math.sqrt(i), a = i * 2.39996;
    M.setPosition(-6 + Math.cos(a) * r, 0.35, Math.sin(a) * r * 0.7);
    dots.setMatrixAt(i, M);
    dots.setColorAt(i, dim);
    order.push(i);
  }
  // a fixed shuffle so the same 150 light up every time
  for (let i = order.length - 1; i > 0; i--) { const j = (i * 7919) % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  group.add(dots);
  group.add(label('საქართველო · 1 200+ მცირე და საშუალო ქარხანა', 'tag', [-6, 3.2, 0]));

  // next markets
  const pins = NEXT.map((n) => {
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 20), glow(C.teal, 0.8));
    pin.rotation.x = Math.PI;
    pin.position.set(n.p[0], 0.8, n.p[2]);
    group.add(pin);
    const l = label(n.name, 'tag teal', [n.p[0], 2.4, n.p[2]]);
    group.add(l);
    // arc from Georgia
    const a = new THREE.Vector3(-6, 0.4, 0), b = new THREE.Vector3(n.p[0], 0.4, n.p[2]);
    const mid = a.clone().lerp(b, 0.5); mid.y = 4 + a.distanceTo(b) * 0.18;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.07, 8), glow(C.teal, 1.2));
    tube.geometry.setDrawRange(0, 0);
    group.add(tube);
    return { pin, tube };
  });

  const arr = label('0 ₾ ARR', 'huge', [-6, 8, 0]);
  group.add(arr);

  const st = { n: 0, arc: 0 };
  let root = null;
  function paint() {
    const k = Math.round(st.n);
    for (let i = 0; i < TOTAL; i++) dots.setColorAt(order[i], i < k ? lit : dim);
    dots.instanceColor.needsUpdate = true;
    const money = k * PRICE * 12;
    arr.element.textContent = `${num(money / 1e6, 2)} მლნ ₾ ARR`;
    setVal(root, 'f', num(k));
    setVal(root, 'arr', `${num(money / 1e6, 1)} მლნ ₾`);
    pins.forEach(({ tube }) => { tube.geometry.setDrawRange(0, Math.floor(tube.geometry.index.count * st.arc)); });
  }
  function play() {
    gsap.killTweensOf(st);
    st.n = 0; st.arc = 0;
    if (reduce) { st.n = OURS; st.arc = 1; paint(); return; }
    gsap.timeline({ onUpdate: paint })
      .to(st, { n: OURS, duration: 2.4, ease: 'power2.inOut', onUpdate: paint })
      .to(st, { arc: 1, duration: 1.6, ease: 'power2.out', onUpdate: paint });
  }
  st.n = OURS; st.arc = 1; paint(); // thumbnail shows the end state

  const html = `
    <div class="stats">
      ${stat('f', 'ქარხანა (ჩვენი წილი)', '#f36d21', '1 200+-დან')}
      ${stat('arr', 'წლიური შემოსავალი', '#2bad8c', `საშუალოდ ${num(PRICE)} ₾ / თვე`)}
    </div>
    <p class="lead">საქართველოში 1 200+ მცირე და საშუალო გადამამუშავებელი საწარმოა. <b>150 ქარხანა ≈ 2,5 მლნ ₾</b> წლიური შემოსავალი.</p>
    <div class="kicker">შემდეგი ნაბიჯი</div>
    <p class="lead">სამხრეთ კავკასია და ცენტრალური აზია: იგივე საბჭოთა და ევროპული დაზგები და <b>რუსული საწარმოო ტერმინოლოგია</b>, რაც ბოტს უკვე ესმის.</p>
    <div class="kicker">ჩვენი რეალური კონკურენტი</div>
    <div class="chips"><span class="chip">ქაღალდის რვეული</span><span class="chip">Excel</span><span class="chip">ძვირი ERP</span></div>
    <div class="kicker">ფაზა 2 · პილოტის შემდეგ</div>
    <ul class="list">
      <li><span class="n teal">→</span><span>ქაღალდის ჟურნალის ფოტოდან წაკითხვა (OCR)</span></li>
      <li><span class="n teal">→</span><span>RS.ge ზედნადებების სინქრონიზაცია</span></li>
      <li><span class="n teal">→</span><span>PLC / მრიცხველის პირდაპირი სიგნალი</span></li>
    </ul>
  `;

  return {
    group, kicker: 'ზრდა', icon: 'globe', short: 'ბაზარი და ექსპანსია',
    title: '150 ქარხანა საქართველოში = ~2,5 მლნ ₾ წელიწადში',
    view: { pos: [4, 20, 30], target: [4, 1, 0] },
    html,
    mount(el) { root = el; paint(); },
    enter() { play(); },
    spaceLabel: 'ქარხნების ჩართვა',
    space() { play(); },
    leave() { root = null; },
    update(dt, t) { pins.forEach(({ pin }, i) => { pin.position.y = 0.9 + Math.sin(t * 2 + i) * 0.2; }); },
  };
}

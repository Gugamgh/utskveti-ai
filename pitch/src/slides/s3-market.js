// 3 · The market in numbers (ISET Policy Institute, 2025): 3D bars for ERP / IoT / AI use by company size, EU line on top.
import * as THREE from 'three';
import { C, box, floor, glow, label, mat, num } from '../kit.js';

// percentages from „SME Digitalization in Georgia: 2024 Snapshot“ (ISET PI, Aug 2025; Geostat + Eurostat)
const GROUPS = [
  { name: 'ERP სისტემა', bars: [['მცირე', 6], ['საშუალო', 36.7], ['მსხვილი', 68]], eu: 42, euText: 'EU SME 42%' },
  { name: 'ქსელში ჩართული დანადგარი (IoT)', bars: [['საშუალო', 38.2]] },
  { name: 'AI წარმოებაში', bars: [['მცირე', 2], ['საშუალო', 7.9], ['მსხვილი', 20]], eu: 13, euText: 'EU მცირე 13%' },
];
const SCALE = 0.14; // 1 % = 0.14 units

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(52));
  const bars = [];
  const colors = { 'მცირე': C.flame, 'საშუალო': C.hat, 'მსხვილი': C.teal };

  GROUPS.forEach((g, gi) => {
    const gx = (gi - 1) * 14;
    const n = g.bars.length;
    group.add(box(n * 3 + 1.4, 0.25, 4.4, mat(0x2d2521), gx, 0.12, 0));
    group.add(label(g.name, 'tag', [gx, -0.2, 3.4]));
    g.bars.forEach(([size, v], bi) => {
      const x = gx + (bi - (n - 1) / 2) * 3;
      const h = v * SCALE;
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, 2.2), glow(colors[size], 0.35));
      m.position.set(x, 0.25, 0);
      m.userData = { h, v };
      m.scale.y = 0.001;
      group.add(m);
      const vl = label(`${num(v, v % 1 ? 1 : 0)}%`, 'num', [x, h + 1.2, 0]);
      const sl = label(size, 'small', [x, 0.9, 1.4]);
      group.add(vl, sl);
      bars.push({ m, vl });
    });
    if (g.eu) {
      const y = g.eu * SCALE + 0.25;
      const line = box(n * 3 + 1.6, 0.08, 0.08, glow(0x8fb3ff, 1.2), gx, y, 1.3);
      group.add(line);
      group.add(label(g.euText, 'tag', [gx + (n * 3) / 2 + 1.6, y, 1.3]));
    }
  });

  const grow = () => {
    bars.forEach(({ m, vl }, i) => {
      gsap.killTweensOf(m.scale);
      m.scale.y = 0.001;
      m.position.y = 0.25;
      vl.element.style.opacity = '0';
      const d = reduce ? 0 : 1.2;
      gsap.to(m.scale, { y: m.userData.h, duration: d, delay: reduce ? 0 : i * 0.12, ease: 'power3.out', onUpdate: () => { m.position.y = 0.25 + m.scale.y / 2; }, onComplete: () => { vl.element.style.opacity = '1'; } });
    });
  };
  // the static snapshot (thumbnail) shows the finished chart
  bars.forEach(({ m }) => { m.scale.y = m.userData.h; m.position.y = 0.25 + m.userData.h / 2; });

  const html = `
    <div class="stats three">
      <div class="stat" style="--c:#f36d21"><div class="stat-l">SME ERP-ის გარეშე</div><div class="stat-v">93%</div><div class="stat-s">EU-ში 58%</div></div>
      <div class="stat" style="--c:#f2b705"><div class="stat-l">დანადგარები ქსელის გარეშე</div><div class="stat-v">~62%</div><div class="stat-s">საშუალო ქარხნები</div></div>
      <div class="stat" style="--c:#2bad8c"><div class="stat-l">AI წარმოებაში</div><div class="stat-v">2–8%</div><div class="stat-s">მცირე და საშუალო</div></div>
    </div>
    <p class="lead">მსხვილი ქარხნების 68%-ს აქვს ERP, მაგრამ საშუალოების 63%-ს და მცირეების 94%-ს არა. <b>ჩვენი ბაზარი სწორედ ეს 93%-ია.</b></p>
    <ul class="list">
      <li><span class="n">$</span><span>ახალი უცხოური საწარმოო ხაზი საქართველოში <b>2-ჯერ ძვირი</b> ჯდება, სესხი მოკლევადიანი და ძვირია</span></li>
      <li><span class="n">%</span><span>მანქანა-დანადგარები მთელ იმპორტში მხოლოდ <b>1,7%</b>-ია, სავაჭრო სალდო <b>−$10 მლრდ</b></span></li>
      <li><span class="n teal">✓</span><span>გამოსავალი: არსებული დაზგების <b>ჭკვიანი მონიტორინგი</b>, არა €500 000-იანი ახალი ხაზი</span></li>
    </ul>
    <div class="callout callout-teal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><path d="M20 6 9 17l-5-5"/></svg><div>რადგან 60%-ზე მეტს დანადგარები ქსელში არ აქვს, <b>აპარატურის გარეშე გაშვება</b> გადამწყვეტია: მუშას მხოლოდ WhatsApp სჭირდება.</div></div>
    <div class="src">წყარო: ISET Policy Institute, „SME Digitalization in Georgia: 2024 Snapshot“ (2025, საქსტატი + Eurostat).</div>
  `;

  return {
    group, kicker: 'ბაზარი', icon: 'chart', short: 'ციფრები: ERP, IoT, AI',
    title: 'ქართული ქარხნების 93% ჯერ კიდევ ქაღალდზე მუშაობს',
    view: { pos: [0, 12, 36], target: [0, 4, 0] },
    html,
    enter() { grow(); },
    spaceLabel: 'სვეტების აწევა',
    space() { grow(); },
    leave() {},
  };
}

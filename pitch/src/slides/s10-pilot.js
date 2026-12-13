// 10 · Pilot #1 and the close: the logo assembles in 3D from scattered parts; Space scatters / rebuilds it.
import * as THREE from 'three';
import { C, LOGO_SVG, floor, label, logo3D } from '../kit.js';

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(40));

  const logo = logo3D();
  logo.scale.setScalar(1.6);
  logo.position.set(0, 6.2, 0);
  group.add(logo);
  const parts = [...logo.userData.segs, logo.userData.dot, ...logo.userData.arcs];
  parts.forEach((p) => {
    p.userData.home = { p: p.position.clone(), r: p.rotation.clone() };
    p.userData.away = new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
    p.userData.spin = new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  });
  group.add(label('უწყვეტი <span style="color:#f36d21">AI</span>', 'title3d', [0, 0.9, 2]));
  group.add(label('არსებული დაზგები · ციფრული ქარხანა · კაპიტალური ინვესტიციის გარეშე', 'small', [0, -0.2, 2]));

  const st = { k: 1 }; // 1 = assembled
  let assembled = true;
  function setK() {
    const k = st.k;
    parts.forEach((p) => {
      const { home, away, spin } = p.userData;
      p.position.set(away.x + (home.p.x - away.x) * k, away.y + (home.p.y - away.y) * k, away.z + (home.p.z - away.z) * k);
      p.rotation.set(spin.x * (1 - k) + home.r.x * k, spin.y * (1 - k) + home.r.y * k, spin.z * (1 - k) + home.r.z * k);
    });
  }
  function to(on) {
    assembled = on;
    gsap.killTweensOf(st);
    gsap.to(st, { k: on ? 1 : 0, duration: reduce ? 0 : 1.8, ease: on ? 'power3.inOut' : 'power2.out', onUpdate: setK });
  }

  const html = `
    <div class="team" style="margin-bottom:14px">${LOGO_SVG(46)}<div><div style="font-weight:800;font-stretch:80%;font-size:20px">უწყვეტი <span style="color:#f36d21">AI</span></div><div style="font-size:12px;color:#7d726a">Team 8DEX · HACKTORY · ქუთაისი · 13.12.2026</div></div></div>
    <div class="kicker">პილოტი #1 · ბაია-ფუდი (Baia Food)</div>
    <p class="lead">სნეკბარები და ჯანსაღი ტკბილეული (შვრია, ჩირი, თხილი, შოკოლადი) სუპერმარკეტებისთვის, აფთიაქებისთვის და ექსპორტზე. ჰაკათონის ბრიფში ეს პლატფორმა <b>მათ მოითხოვეს</b>.</p>
    <ul class="list">
      <li><span class="n">1</span><span>აღრიცხვა Excel-სა და ფურცლებშია გაფანტული → <b>ერთი სივრცე</b></span></li>
      <li><span class="n">2</span><span>ნედლეულის ნაშთები და შეკვეთების ვადები → <b>ავტომატური კონტროლი</b></span></li>
      <li><span class="n">3</span><span>ISO 22000 / HACCP: პარტია · ცვლა · ოპერატორი · ხაზი → <b>მიკვლევადობა</b></span></li>
    </ul>
    <div class="callout callout-hat"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg><div>დემოში ციფრები სადემონსტრაციოა, სტრუქტურა კი 1:1 მათ წარმოებაზეა აწყობილი.</div></div>
    <div class="kicker">ერთი ძრავი, ნებისმიერი ქარხანა</div>
    <div class="chips"><span class="chip">კვება</span><span class="chip">ცემენტი</span><span class="chip">კაბელი</span><span class="chip">ავეჯი</span><span class="chip">სამშენებლო მასალა</span></div>
    <p class="lead">ჩასართავად 4 რამ გვჭირდება: ხაზის ნორმა და გაჩერების წუთის ფასი, რეცეპტურა (BOM), წუნის დასაშვები %, საწყობის მინიმალური ნაშთები.</p>
  `;

  return {
    group, kicker: 'პილოტი', icon: 'factory', short: 'პილოტი #1 და შემდეგი ნაბიჯი',
    title: 'ბაია-ფუდი პირველი პილოტია. შემდეგი შეიძლება თქვენი ქარხანა იყოს',
    view: { pos: [0, 7, 22], target: [0, 4.6, 0] },
    html,
    enter() { st.k = 0; setK(); setTimeout(() => to(true), reduce ? 0 : 1500); },
    spaceLabel: 'ლოგოს აწყობა',
    space() { to(!assembled); },
    leave() {},
    update(dt, t) {
      logo.rotation.y = Math.sin(t * 0.4) * 0.35;
      logo.userData.dot.material.emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.5;
      logo.userData.arcs.forEach((a, i) => { a.material.opacity = 1; a.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.04); });
    },
  };
}

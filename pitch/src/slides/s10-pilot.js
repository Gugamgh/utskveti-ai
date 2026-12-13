// Pilot #1: a snack-bar line. Bars ride into a carton; Space pulls one bar out and shows its batch trace
// (batch · shift · operator · line · raw lots), the ISO 22000 / HACCP traceability the pilot asked for.
import * as THREE from 'three';
import { C, box, floor, glow, hazard, label, mat } from '../kit.js';

const TRACE = [
  ['პარტია', '1312-2E'],
  ['ცვლა', 'დღის · 08:00–20:00'],
  ['ხაზი', 'ხაზი 2 · შეფუთვა'],
  ['ოპერატორი', 'ოპერატორი #4'],
  ['ნედლეული', 'შვრია L-0412 · თხილი L-0398'],
];

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(44));

  // mixer drum on the left feeding the line
  const mixer = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3.4, 32), mat(0x8a8079, { metal: 0.7, rough: 0.3 }));
  drum.rotation.z = Math.PI / 2;
  drum.position.y = 4.2;
  mixer.add(drum, box(0.5, 2.6, 3, mat(C.steel), -1.4, 1.3, 0), box(0.5, 2.6, 3, mat(C.steel), 1.4, 1.3, 0));
  mixer.position.set(-12, 0, 0);
  group.add(mixer);
  group.add(label('შვრია · ჩირი · თხილი · შოკოლადი', 'small', [-12, 7, 0]));

  // conveyor
  group.add(box(18, 0.5, 2.6, mat(0x2b2420, { rough: 0.8 }), -1, 1.6, 0));
  const tape = hazard(18, 0.35);
  tape.position.set(-1, 1.87, 1.5);
  group.add(tape);
  for (let x = -9; x <= 7; x += 4) group.add(box(0.4, 1.6, 2.2, mat(C.steel), x, 0.8, 0));

  // carton at the end, branded with the pilot's name
  const carton = new THREE.Group();
  carton.add(box(4.2, 3, 3.6, mat(0xb98a5a, { rough: 0.95 }), 0, 1.5, 0));
  carton.add(box(4.25, 0.5, 3.65, glow(C.flame, 0.35), 0, 2.2, 0));
  carton.position.set(10.5, 0, 0);
  group.add(carton);
  group.add(label('ბაია-ფუდი', 'tag flame', [10.5, 4.1, 0]));

  // snack bars: wrapped in orange with a teal stripe
  const wrap = mat(C.flame, { rough: 0.4, emissive: C.flame, ei: 0.15 });
  const stripe = glow(C.teal, 0.6);
  const bars = [];
  for (let i = 0; i < 8; i++) {
    const b = new THREE.Group();
    b.add(box(1.7, 0.36, 0.75, wrap), box(0.28, 0.38, 0.77, stripe));
    b.userData.x = -9 + i * 2.3;
    b.position.set(b.userData.x, 2.05, 0);
    group.add(b);
    bars.push(b);
  }

  // the inspected bar and its trace card
  const hero = new THREE.Group();
  hero.add(box(1.7, 0.36, 0.75, wrap), box(0.28, 0.38, 0.77, stripe));
  hero.visible = false;
  group.add(hero);
  const card = label(`<div style="font-size:11px;letter-spacing:.14em;color:#7fd6c4;margin-bottom:4px">ISO 22000 · HACCP</div>${TRACE.map(([k, v]) => `<div style="display:flex;gap:10px;justify-content:space-between"><span style="color:#b3a89e">${k}</span><b>${v}</b></div>`).join('')}`, 'tag teal trace', [0, 9.2, 0]);
  card.userData.own = true;
  card.visible = false;
  group.add(card);

  let open = false;
  function inspect(on) {
    open = on;
    gsap.killTweensOf(hero.position); gsap.killTweensOf(hero.rotation); gsap.killTweensOf(hero.scale);
    if (on) {
      hero.visible = true;
      hero.position.set(1, 2.05, 0); hero.rotation.set(0, 0, 0); hero.scale.setScalar(1);
      const d = reduce ? 0 : 1;
      gsap.to(hero.position, { y: 6.2, duration: d, ease: 'power3.out' });
      gsap.to(hero.scale, { x: 2.2, y: 2.2, z: 2.2, duration: d, ease: 'power3.out' });
      gsap.to(hero.rotation, { y: Math.PI * 2 - 0.4, x: 0.35, duration: d * 1.4, ease: 'power2.out' });
      setTimeout(() => { card.visible = true; card.element.style.opacity = '1'; }, reduce ? 0 : 700);
    } else {
      card.visible = false;
      gsap.to(hero.position, { y: 2.05, duration: reduce ? 0 : 0.6, ease: 'power2.in', onComplete: () => { hero.visible = false; } });
      gsap.to(hero.scale, { x: 1, y: 1, z: 1, duration: reduce ? 0 : 0.6 });
    }
  }

  const html = `
    <p class="lead">სნეკბარები და ჯანსაღი ტკბილეული (შვრია, ჩირი, თხილი, შოკოლადი) სუპერმარკეტებისთვის, აფთიაქებისთვის და ექსპორტზე. ჰაკათონის ბრიფში ეს პლატფორმა <b>მათ მოითხოვეს</b>.</p>
    <ul class="list">
      <li><span class="n">1</span><span>აღრიცხვა Excel-სა და ფურცლებშია გაფანტული → <b>ერთი სივრცე</b></span></li>
      <li><span class="n">2</span><span>ნედლეულის ნაშთები და შეკვეთების ვადები → <b>ავტომატური კონტროლი</b></span></li>
      <li><span class="n teal">3</span><span>ISO 22000 / HACCP: პარტია · ცვლა · ოპერატორი · ხაზი → <b>მიკვლევადობა</b> ერთი დაჭერით</span></li>
    </ul>
    <div class="row"><button id="s10-go" class="btn-primary">პარტიის მიკვლევა <span class="kbd">Space</span></button></div>
    <div class="callout callout-hat"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg><div>დემოში ციფრები სადემონსტრაციოა, სტრუქტურა კი 1:1 მათ წარმოებაზეა აწყობილი.</div></div>
    <div class="kicker">ერთი ძრავი, ნებისმიერი ქარხანა</div>
    <div class="chips"><span class="chip">კვება</span><span class="chip">ცემენტი</span><span class="chip">კაბელი</span><span class="chip">ავეჯი</span><span class="chip">სამშენებლო მასალა</span></div>
    <p class="lead">ჩასართავად 4 რამ გვჭირდება: ხაზის ნორმა და გაჩერების წუთის ფასი, რეცეპტურა (BOM), წუნის დასაშვები %, საწყობის მინიმალური ნაშთები.</p>
  `;

  return {
    group, kicker: 'პილოტი', icon: 'factory', short: 'პილოტი #1: ბაია-ფუდი',
    title: 'ბაია-ფუდი პირველი პილოტია. შემდეგი შეიძლება თქვენი ქარხანა იყოს',
    view: { pos: [0, 9, 26], target: [0, 4, 0] },
    html,
    mount(el) { el.querySelector('#s10-go').onclick = () => this.space(); },
    enter() { inspect(false); setTimeout(() => inspect(true), reduce ? 0 : 1900); },
    spaceLabel: 'პარტიის მიკვლევა',
    space() { inspect(!open); },
    leave() { open = false; card.visible = false; hero.visible = false; },
    update(dt, t) {
      drum.rotation.x += dt * 1.2;
      tape.userData.tex.offset.x -= dt * 0.5;
      for (const b of bars) {
        b.userData.x += dt * 1.8;
        if (b.userData.x > 8.6) b.userData.x -= 18.4;
        b.position.x = b.userData.x;
        b.visible = b.userData.x < 8.4;
      }
      if (open) hero.rotation.y += dt * 0.25;
    },
  };
}

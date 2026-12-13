// 1 · The hook: a production line that quietly leaks money. Coins fall off the end of the belt; Space runs a month.
import * as THREE from 'three';
import { C, box, floor, glow, gel, hazard, label, mat, setVal, stat } from '../kit.js';

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(46));

  // conveyor
  const belt = box(22, 0.5, 3, mat(0x2b2420, { rough: 0.8 }), 0, 1.6, 0);
  group.add(belt);
  const rails = hazard(22, 0.35);
  rails.position.set(0, 1.87, 1.7);
  group.add(rails);
  const rails2 = hazard(22, 0.35);
  rails2.position.set(0, 1.87, -1.7);
  group.add(rails2);
  for (let x = -10; x <= 10; x += 2.5) {
    group.add(box(0.4, 1.6, 0.4, mat(C.steel), x, 0.8, 1.2));
    group.add(box(0.4, 1.6, 0.4, mat(C.steel), x, 0.8, -1.2));
  }
  // the machine
  const machine = new THREE.Group();
  machine.add(box(5, 4.4, 4.6, mat(0x3a302a, { metal: 0.4 }), 0, 2.2, 0));
  machine.add(box(5.2, 0.4, 4.8, mat(C.flame, { emissive: C.flame, ei: 0.25 }), 0, 4.5, 0));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 14), glow(C.teal, 1.6));
  lamp.position.set(1.6, 5.2, 1.2);
  machine.add(lamp);
  machine.position.set(-12, 0, 0);
  group.add(machine);

  // product boxes riding the belt
  const items = [];
  for (let i = 0; i < 7; i++) {
    const b = box(1.3, 1.1, 1.3, mat(0xc9a27a, { rough: 0.9 }));
    b.userData.x = -9 + i * 3.1;
    b.position.set(b.userData.x, 2.4, 0);
    group.add(b);
    items.push(b);
  }

  // coins dropping off the end of the line: lost money
  const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24);
  const coinMat = glow(C.flame, 0.7);
  const coins = [];
  for (let i = 0; i < 46; i++) {
    const c = new THREE.Mesh(coinGeo, coinMat);
    c.userData = { t: Math.random() * 3, spin: Math.random() * 4 + 2, dx: Math.random() * 3, dz: (Math.random() - 0.5) * 2.4 };
    group.add(c);
    coins.push(c);
  }
  // pile below
  const pile = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.2, 32), coinMat);
  pile.position.set(14.2, 0.6, 0);
  group.add(pile);

  const tag = label('ფარული დანაკარგი', 'tag flame', [14.2, 3.2, 0]);
  group.add(tag);
  const counter = label('−12 000 ₾ / თვე', 'huge', [0, 9.5, 0]);
  group.add(counter);
  group.add(label('ერთი პრობლემური ხაზი', 'tag', [0, 7.6, 0]));

  let speed = 1;
  let month = { v: 0 };
  let root = null;
  const show = () => {
    counter.element.textContent = `−${gel(Math.round(month.v))}`;
    setVal(root, 'loss', gel(Math.round(month.v)));
    setVal(root, 'day', gel(Math.round(month.v / 30)));
  };
  const runMonth = () => {
    gsap.killTweensOf(month);
    month.v = 0;
    if (reduce) { month.v = 12000; show(); return; }
    gsap.to(month, { v: 12000, duration: 3.2, ease: 'power1.inOut', onUpdate: show });
  };

  const html = `
    <p class="lead">დანაკარგი ჩანს მხოლოდ თვის ბოლოს, ინვენტარიზაციაზე, როცა უკვე გვიანია. მანამდე ის ქაღალდის რვეულსა და Excel-შია დამალული.</p>
    <div class="stats">
      ${stat('loss', 'დანაკარგი თვეში', '#f36d21', 'ერთ პრობლემურ ხაზზე')}
      ${stat('day', 'ყოველდღე', '#f2b705', 'სანამ ვინმე შეამჩნევს')}
    </div>
    <ul class="list">
      <li><span class="n">1</span><span><b>გაჩერებები</b>: ხაზი დგას, ხელფასი და დენი კი იხარჯება</span></li>
      <li><span class="n">2</span><span><b>წუნი</b>: ნორმაზე მეტი, და არავინ იცის რომელ ცვლაში</span></li>
      <li><span class="n">3</span><span><b>ნედლეული</b>: ჩამოწერილზე მეტი იხარჯება, სხვაობა არავის ახსოვს</span></li>
    </ul>
    <div class="quote">„ერთი პრობლემური ხაზი თვეში ~12 000 ₾-ს კარგავს. ჩვენ ამას ვაჩენთ იმავე წუთს, არა თვის ბოლოს.“</div>
    <div class="kicker" style="margin-top:16px">ISET-ის კვლევა · 2025</div>
    <p class="lead">რატომ ხდება ეს: ქართული მცირე და საშუალო საწარმოები ციფრულად ჯერ კიდევ ქაღალდზე მუშაობენ.</p>
    <div class="stats three">
      <div class="stat" style="--c:#f36d21"><div class="stat-l">SME ERP-ის გარეშე</div><div class="stat-v">93%</div><div class="stat-s">EU-ში 58%</div></div>
      <div class="stat" style="--c:#f2b705"><div class="stat-l">დანადგარები ქსელის გარეშე</div><div class="stat-v">~62%</div><div class="stat-s">საშუალო საწარმოები</div></div>
      <div class="stat" style="--c:#2bad8c"><div class="stat-l">AI წარმოებაში</div><div class="stat-v">2–8%</div><div class="stat-s">მცირე და საშუალო</div></div>
    </div>
    <ul class="list">
      <li><span class="n">%</span><span>ERP აქვს მცირე საწარმოების <b>6%</b>-ს, საშუალოების <b>36,7%</b>-ს, მსხვილების <b>68%</b>-ს (EU SME: 42%)</span></li>
      <li><span class="n">AI</span><span>AI იყენებს მცირეების <b>2%</b> (EU: 13%), საშუალოების <b>7,9%</b>, მსხვილების <b>20%</b></span></li>
      <li><span class="n">$</span><span>ახალი უცხოური ხაზი საქართველოში <b>2-ჯერ ძვირი</b> ჯდება; მანქანა-დანადგარები იმპორტის მხოლოდ <b>1,7%</b>-ია, სავაჭრო სალდო <b>−$10 მლრდ</b></span></li>
      <li><span class="n teal">✓</span><span>დასკვნა: ახალი €500 000-იანი ხაზის ნაცვლად, <b>არსებული დაზგების ჭკვიანი აღრიცხვა</b>, აპარატურის გარეშე</span></li>
    </ul>
    <div class="src">წყარო: ISET Policy Institute, „SME Digitalization in Georgia: 2024 Snapshot“ (2025; საქსტატი + Eurostat).</div>
  `;

  return {
    group, kicker: 'პრობლემა', icon: 'coins', short: 'ხაზი, რომელიც ფულს კარგავს',
    title: 'ერთი პრობლემური ხაზი თვეში ~12 000 ₾-ს კარგავს',
    view: { pos: [2, 11, 27], target: [1, 4, 0] },
    html,
    mount(el) { root = el; month.v = 12000; show(); },
    enter() { runMonth(); },
    spaceLabel: 'თვე ერთ წამში',
    space() { runMonth(); speed = 2.5; setTimeout(() => { speed = 1; }, 3200); },
    leave() { root = null; },
    update(dt, t, active) {
      if (!active && t > 0) return;
      lamp.material.emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.5;
      rails.userData.tex.offset.x -= dt * 0.6 * speed;
      rails2.userData.tex.offset.x -= dt * 0.6 * speed;
      for (const b of items) {
        b.userData.x += dt * 2.2 * speed;
        if (b.userData.x > 10.5) b.userData.x -= 21;
        b.position.x = b.userData.x;
      }
      for (const c of coins) {
        const u = c.userData;
        u.t += dt * speed;
        const k = (u.t % 2.6) / 2.6;
        c.position.set(10.8 + k * 3.4 + u.dx * k * 0.3, 2.4 + 1.2 * k - 6 * k * k, u.dz * k);
        c.rotation.x = u.t * u.spin;
        c.visible = c.position.y > 0.6;
      }
    },
  };
}

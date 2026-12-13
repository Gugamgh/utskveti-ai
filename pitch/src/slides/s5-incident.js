// 5 · The live moment: „ხაზი 2 გაიჭედა“ → a stopwatch starts and the loss counts every second. Space starts / stops it.
import * as THREE from 'three';
import { C, box, floor, glow, hazard, label, mat, num, setVal, stat } from '../kit.js';

const PER_MIN = 18; // ₾ per minute of stop, from the line's config (demo value)

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(46));

  const belt = box(20, 0.5, 3, mat(0x2b2420, { rough: 0.8 }), 0, 1.6, 0);
  group.add(belt);
  const tape = hazard(20, 0.4);
  tape.position.set(0, 1.87, 1.75);
  group.add(tape);
  for (let x = -9; x <= 9; x += 3) group.add(box(0.4, 1.6, 2.6, mat(C.steel), x, 0.8, 0));

  // the packing unit that jams
  const unit = new THREE.Group();
  unit.add(box(4, 5, 4.4, mat(0x3a302a, { metal: 0.4 }), 0, 2.5, 0));
  const beaconBase = box(0.8, 0.5, 0.8, mat(0x222222), 0, 5.25, 0);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 20), glow(C.teal, 1.4));
  beacon.position.set(0, 5.95, 0);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.6, 6, 24, 1, true), new THREE.MeshBasicMaterial({ color: C.red, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  beam.rotation.z = Math.PI / 2;
  beam.position.set(3, 5.95, 0);
  const pivot = new THREE.Group();
  pivot.position.set(0, 0, 0);
  pivot.add(beam);
  const beamHolder = new THREE.Group();
  beamHolder.position.set(0, 0, 0);
  beamHolder.add(pivot);
  unit.add(beaconBase, beacon, beamHolder);
  unit.position.set(4, 0, 0);
  group.add(unit);
  group.add(label('შეფუთვის კვანძი · ხაზი 2', 'tag', [4, 8, 0]));

  const items = [];
  for (let i = 0; i < 6; i++) {
    const b = box(1.2, 1, 1.2, mat(0xc9a27a, { rough: 0.9 }));
    b.userData.x = -9 + i * 2.6;
    b.position.set(b.userData.x, 2.35, 0);
    group.add(b);
    items.push(b);
  }

  const timer = label('00:00', 'huge red', [-5, 9.2, 0]);
  const money = label('0,00 ₾', 'huge', [-5, 6.6, 0]);
  const status = label('მუშაობს', 'tag teal', [-5, 4.6, 0]);
  group.add(timer, money, status);

  let running = false;
  let started = 0;
  let elapsed = 0;
  let root = null;

  function setStopped(on) {
    running = on;
    if (on) { started = performance.now(); elapsed = 0; }
    beacon.material.color.set(on ? C.red : C.teal);
    beacon.material.emissive.set(on ? C.red : C.teal);
    status.element.textContent = on ? 'გაჩერებულია' : (elapsed > 0 ? `ჩაირთო · ${fmt(elapsed)}` : 'მუშაობს');
    status.element.className = `lbl tag ${on ? 'red' : 'teal'}`;
    root?.querySelector('#s5-go-l') && (root.querySelector('#s5-go-l').textContent = on ? '„ჩაირთო“' : '„ხაზი 2 გაიჭედა“');
  }
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const html = `
    <div class="wa">
      <div class="b me">ხაზი 2 გაიჭედა</div>
      <div class="b bot">🔴 ავარია · ხაზი 2 · ყოველი წუთი ≈ ${PER_MIN} ₾</div>
    </div>
    <div class="row"><button id="s5-go" class="btn-primary"><span id="s5-go-l">„ხაზი 2 გაიჭედა“</span> <span class="kbd">Space</span></button></div>
    <div class="stats">
      ${stat('t', 'გაჩერებულია', '#ff5a4f')}
      ${stat('m', 'ზარალი ახლა', '#f36d21', `≈ ${PER_MIN} ₾ / წთ · ითვლება ყოველ წამს`)}
    </div>
    <p class="lead">ოპერატორი წერს ერთ ფრაზას: იწყება წამზომი, დირექტორის ეკრანზე ზარალი ყოველ წამს იზრდება. PLC-ის მიერთებისას სიგნალს თავად დაზგა აგზავნის.</p>
    <div class="callout callout-hat"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/></svg><div><b>ფარული შენელება</b> უფრო ძვირია, ვიდრე ავარია: 14 500 ცალი ნორმის 19 000-ის ნაცვლად. სისტემა ამას ნორმასთან შედარებით ავლენს და <b>წინასწარ</b> აფრთხილებს შეკვეთის დაგვიანებაზე.</div></div>
  `;

  return {
    group, kicker: 'ცოცხალი დემო', icon: 'siren', short: 'ავარია: ზარალი ყოველ წამს',
    title: 'ხაზი გაჩერდა: ზარალს დირექტორი ყოველ წამს ხედავს',
    view: { pos: [1, 10, 25], target: [-1, 4.6, 0] },
    html,
    mount(el) {
      root = el;
      el.querySelector('#s5-go').onclick = () => this.space();
      setStopped(running);
    },
    enter() { elapsed = 0; setStopped(false); setTimeout(() => { if (root && !running) setStopped(true); }, reduce ? 0 : 1800); },
    spaceLabel: 'გაჩერება / ჩართვა',
    space() { setStopped(!running); },
    leave() { root = null; running = false; elapsed = 0; },
    update(dt, t) {
      if (running) elapsed = (performance.now() - started) / 1000;
      const loss = (elapsed / 60) * PER_MIN;
      timer.element.textContent = fmt(elapsed);
      money.element.textContent = `${num(loss, 2)} ₾`;
      setVal(root, 't', fmt(elapsed));
      setVal(root, 'm', `${num(loss, 2)} ₾`);
      // stopped: belt and boxes freeze, the beacon sweeps red; running: the line moves again
      beam.material.opacity = running ? 0.18 : 0;
      beamHolder.rotation.y += running ? dt * 4 : 0;
      beacon.material.emissiveIntensity = running ? 2 + Math.sin(t * 10) : 1.4;
      if (!running) {
        tape.userData.tex.offset.x -= dt * 0.6;
        for (const b of items) { b.userData.x += dt * 2; if (b.userData.x > 2) b.userData.x -= 13; b.position.x = b.userData.x; }
      }
    },
  };
}

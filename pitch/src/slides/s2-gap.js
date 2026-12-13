// 2 · Two worlds: the shop floor and the office, with paper and Excel in the gap. Space: the pages fold into a bridge.
import * as THREE from 'three';
import { C, box, glow, label, mat } from '../kit.js';

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();

  // left island: the shop floor
  const left = new THREE.Group();
  left.add(new THREE.Mesh(new THREE.CylinderGeometry(9, 7.5, 2.4, 6), mat(0x3a302a, { rough: 0.9 })));
  left.children[0].position.y = -1.2;
  const roof = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0, 1.9, 1.6, 3, 1), mat(0x5b524c));
    r.rotation.z = Math.PI / 2; r.rotation.y = Math.PI / 2;
    r.position.set(-3 + i * 2.6, 3.6, 0);
    roof.add(r);
  }
  left.add(roof);
  left.add(box(8.2, 2.8, 4, mat(0x4a3f39), -0.4, 1.4, 0));
  const chimney = box(1, 6, 1, mat(C.flame, { emissive: C.flame, ei: 0.3 }), 3.6, 3, -0.6);
  left.add(chimney);
  left.position.set(-15, 0, 0);
  group.add(left);
  group.add(label('საამქრო', 'tag flame', [-15, 8, 0]));
  group.add(label('სადაც საქმე კეთდება', 'small', [-15, 6.9, 0]));

  // right island: the office / accounting
  const right = new THREE.Group();
  right.add(new THREE.Mesh(new THREE.CylinderGeometry(9, 7.5, 2.4, 6), mat(0x2c3a37, { rough: 0.9 })));
  right.children[0].position.y = -1.2;
  const tower = box(5, 7, 4, mat(0x35504b, { metal: 0.3 }), 0, 3.5, 0);
  right.add(tower);
  for (let y = 1; y < 7; y += 1.2) for (let x = -1.6; x <= 1.6; x += 1.07) right.add(box(0.6, 0.6, 0.05, glow(C.teal, 0.5), x, y, 2.03));
  right.position.set(15, 0, 0);
  group.add(right);
  group.add(label('ოფისი · ბუღალტერია', 'tag teal', [15, 9.4, 0]));
  group.add(label('1C · FINA · ORIS', 'small', [15, 8.3, 0]));

  // the gap: loose paper and spreadsheet tiles drifting about
  const sheets = [];
  const paper = mat(0xf3eee8, { rough: 1 });
  const excel = mat(0x1f6b33, { emissive: 0x1f6b33, ei: 0.3 });
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), i % 4 === 0 ? excel : paper);
    s.material.side = THREE.DoubleSide;
    const home = new THREE.Vector3((Math.random() - 0.5) * 12, 1 + Math.random() * 7, (Math.random() - 0.5) * 7);
    // bridge slot: a flat deck from island to island
    const slot = new THREE.Vector3(-6.5 + (i % 13) * 1.08, 0.25, i < 13 ? -0.75 : 0.75);
    s.userData = { home, slot, seed: Math.random() * 10 };
    s.position.copy(home);
    group.add(s);
    sheets.push(s);
  }
  const gapTag = label('რვეული · კალკულატორი · Excel', 'tag hat', [0, 9.6, 0]);
  group.add(gapTag);

  // the bridge glow that appears when the sheets lock in
  const bridge = box(14.4, 0.3, 3.4, glow(C.flame, 0.0), 0, 0.05, 0);
  bridge.material.transparent = true; bridge.material.opacity = 0;
  group.add(bridge);
  const bridgeTag = label('უწყვეტა AI', 'tag flame off', [0, 2.6, 0]);
  group.add(bridgeTag);

  const state = { k: 0 };
  let built = false;
  const build = (on) => {
    built = on;
    gsap.to(state, { k: on ? 1 : 0, duration: reduce ? 0 : 1.6, ease: 'power3.inOut' });
    bridgeTag.element.classList.toggle('off', !on);
    gapTag.element.classList.toggle('off', on);
  };

  const html = `
    <div class="quote">„ქარხანაში ორი სამყაროა: <b>საამქრო</b>, სადაც საქმე კეთდება, და <b>ოფისი / ბუღალტერია</b> (1C, FINA, ORIS), სადაც ციფრებს ითვლიან. მათ შორის დღეს სიცარიელეა: ქაღალდის რვეული და Excel.“</div>
    <p class="lead"><b>უწყვეტა AI</b> სწორედ ამ შუა რგოლს ავსებს. ერთიანი ოპერატიული სივრცე, რომელიც საამქროს რეალურ მუშაობას <b>იმავე წუთს</b> აქცევს ფინანსურ და სასაწყობე ციფრებად.</p>
    <ul class="list">
      <li><span class="n red">✕</span><span>ჩვენ <b>არ ვართ ბუღალტერია</b>: 1C / FINA / ORIS რჩება, ჩვენ მათ მზა ფაილს ვაწვდით</span></li>
      <li><span class="n red">✕</span><span>ჩვენ <b>არ ვცვლით დაზგებს</b>: არსებული ხაზები, ახალი აპარატურის გარეშე</span></li>
      <li><span class="n teal">✓</span><span>ჩვენ ვართ <b>ხიდი</b>: მუშა WhatsApp-ში წერს, დირექტორი ციფრებს მაშინვე ხედავს</span></li>
    </ul>
  `;

  return {
    group, kicker: 'სიცარიელე შუაში', icon: 'split', short: 'ორი სამყარო და სიცარიელე',
    title: 'საამქროსა და ბუღალტერიას შორის დღეს მხოლოდ ქაღალდია',
    view: { pos: [0, 13, 34], target: [0, 3, 0] },
    html,
    enter() { build(false); }, // the bridge appears only when the presenter presses Space
    spaceLabel: 'ხიდის აშენება',
    space() { build(!built); },
    leave() {},
    update(dt, t) {
      const k = state.k;
      for (const s of sheets) {
        const u = s.userData;
        const fx = u.home.x + Math.sin(t * 0.6 + u.seed) * 0.5;
        const fy = u.home.y + Math.sin(t * 0.9 + u.seed) * 0.4;
        s.position.set(fx + (u.slot.x - fx) * k, fy + (u.slot.y - fy) * k, u.home.z + (u.slot.z - u.home.z) * k);
        s.rotation.set((Math.sin(t * 0.7 + u.seed) * 0.8) * (1 - k) - Math.PI / 2 * k, (t * 0.3 + u.seed) * (1 - k), 0);
      }
      bridge.material.opacity = k * 0.9;
      bridge.material.emissiveIntensity = k * (0.8 + Math.sin(t * 2) * 0.2);
      chimney.material.emissiveIntensity = 0.3 + Math.sin(t * 2.4) * 0.15;
    },
  };
}

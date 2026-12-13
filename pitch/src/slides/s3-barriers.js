// 4 barriers and our answer: a road toward a digital factory, blocked by four concrete barriers.
// Each Space press clears the next one: the barrier sinks, a teal gate rises, the answer appears and the cart drives on.
import * as THREE from 'three';
import { C, box, floor, glow, hazard, label, logo3D, mat } from '../kit.js';

const ROWS = [
  { bar: '1. ძვირია', barSub: '€50 000+ ERP და სენსორები', ans: '0 ₾ აპარატურაზე', ansSub: '900 ₾/თვიდან, უკუგება 7–10 დღეში' },
  { bar: '2. ძველ დაზგებს არ აქვს ინტერფეისი', barSub: '', ans: 'WhatsApp + ±3% მასის ბალანსი', ansSub: 'სენსორების გარეშე' },
  { bar: '3. ახალი სისტემის სწავლა რთულია', barSub: '', ans: 'ნული ტრენინგი', ansSub: 'ჩვეულებრივი ქართული ტექსტი ან ხმოვანი' },
  { bar: '4. ერთბაშად დანერგვა რისკიანია', barSub: '', ans: '1 ხაზი · 1 პროცესი', ansSub: '14-დღიანი პილოტი წარმოების გაჩერების გარეშე' },
];
const Z = [7, 1, -5, -11]; // barriers along the road, nearest first
const START = 12.5, END = -17;

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(52));

  // the road
  group.add(box(6.4, 0.08, 34, mat(0x2b2420, { rough: 0.9 }), 0, 0.04, -2.5));
  for (let z = START; z > END; z -= 2.4) group.add(box(0.18, 0.1, 1.1, mat(0x8a8079), 0, 0.06, z));
  group.add(box(0.15, 0.1, 34, glow(C.flame, 0.5), -3.25, 0.06, -2.5), box(0.15, 0.1, 34, glow(C.flame, 0.5), 3.25, 0.06, -2.5));

  // destination: the factory logo at the end of the road
  const logo = logo3D();
  logo.scale.setScalar(0.75);
  logo.position.set(0, 4, END - 1.5);
  group.add(logo);
  group.add(label('ციფრული ქარხანა', 'tag teal', [0, 0.6, END - 1.5]));

  const concrete = mat(0x6b625b, { rough: 0.95 });
  const items = ROWS.map((r, i) => {
    const z = Z[i];
    // barrier: concrete block with a hazard stripe across the front
    const barrier = new THREE.Group();
    barrier.add(box(6, 2, 0.9, concrete, 0, 1, 0));
    const stripe = hazard(6, 0.55);
    stripe.rotation.x = 0;
    stripe.position.set(0, 1.25, 0.46);
    barrier.add(stripe);
    barrier.position.z = z;
    group.add(barrier);
    // the answer: a teal gate that rises where the barrier stood
    const gate = new THREE.Group();
    const teal = glow(C.teal, 1.1);
    gate.add(box(0.3, 3.4, 0.3, teal, -3.1, 1.7, 0), box(0.3, 3.4, 0.3, teal, 3.1, 1.7, 0), box(6.5, 0.3, 0.3, teal, 0, 3.4, 0));
    gate.position.z = z;
    gate.scale.y = 0.001;
    gate.visible = false;
    group.add(gate);
    const left = label(`<div class="bl"><b>${r.bar}</b>${r.barSub ? `<br>${r.barSub}` : ''}</div>`, 'bar', [-3.6, 1.3, z]);
    const right = label(`<div class="br hide"><b>${r.ans}</b><br>${r.ansSub}</div>`, 'bar', [3.6, 1.3, z]);
    group.add(left, right);
    return { barrier, gate, left: left.element.firstElementChild, right: right.element.firstElementChild };
  });

  // the cart carrying the factory's data down the road
  const cart = new THREE.Group();
  cart.add(box(1.8, 0.9, 2.4, mat(0x3a302a, { metal: 0.4 }), 0, 0.75, 0), box(1.6, 0.7, 1.4, glow(C.flame, 0.8), 0, 1.5, -0.2));
  cart.position.z = START;
  group.add(cart);

  let step = 0;
  let root = null;
  const stopAt = (s) => (s < ROWS.length ? Z[s] + 1.9 : END + 2.5);

  function show(i, on, fast) {
    const it = items[i];
    const d = reduce || fast ? 0 : 1;
    gsap.killTweensOf(it.barrier.position); gsap.killTweensOf(it.gate.scale);
    gsap.to(it.barrier.position, { y: on ? -2.3 : 0, duration: d * 0.9, ease: on ? 'power2.in' : 'power2.out' });
    if (on) it.gate.visible = true;
    gsap.to(it.gate.scale, { y: on ? 1 : 0.001, duration: d * 0.8, delay: on ? d * 0.5 : 0, ease: 'back.out(1.6)', onComplete: () => { if (!on) it.gate.visible = false; } });
    it.left.classList.toggle('done', on);
    it.right.classList.toggle('hide', !on);
    root?.querySelectorAll(`[data-row="${i}"]`).forEach((c) => c.classList.toggle('on', on));
  }
  function driveTo(s, fast) {
    gsap.killTweensOf(cart.position);
    gsap.to(cart.position, { z: stopAt(s), duration: reduce || fast ? 0 : 1.6, delay: reduce || fast ? 0 : 0.6, ease: 'power2.inOut' });
  }
  function reset(fast) {
    step = 0;
    ROWS.forEach((_, i) => show(i, false, fast));
    gsap.killTweensOf(cart.position);
    cart.position.z = START;
    driveTo(0, fast);
  }
  function next() {
    if (step >= ROWS.length) { reset(false); return; }
    show(step, true, false);
    step += 1;
    driveTo(step, false);
  }

  const html = `
    <p class="lead">ქარხნები ციფრულ აღრიცხვაზე ოთხი მიზეზის გამო არ გადადიან. თითოეულს ჩვენ ცალკე ვპასუხობთ.</p>
    <div class="bars-t">
      <div class="h">ბარიერი</div><div class="h" style="color:#7fd6c4">უწყვეტა AI</div>
      ${ROWS.map((r, i) => `
        <div class="c l" data-row="${i}"><b>${r.bar}</b>${r.barSub ? `<span>${r.barSub}</span>` : ''}</div>
        <div class="c r" data-row="${i}"><b>${r.ans}</b><span>${r.ansSub}</span></div>`).join('')}
    </div>
    <p class="src" style="margin-top:10px">Space: შემდეგი ბარიერი · მეხუთე დაჭერა თავიდან იწყებს</p>
  `;

  return {
    group, kicker: 'ბარიერები', icon: 'alert', short: '4 ბარიერი და ჩვენი პასუხი',
    title: '4 ბარიერი და ჩვენი პასუხი',
    view: { pos: [0, 12, 21], target: [0, 0.5, -3] },
    html,
    mount(el) { root = el; },
    enter() { reset(true); },
    spaceLabel: 'შემდეგი ბარიერი',
    space() { next(); },
    leave() { root = null; },
    update(dt, t) {
      cart.position.y = Math.abs(Math.sin(t * 6)) * 0.05;
      logo.rotation.y = Math.sin(t * 0.5) * 0.4;
      logo.userData.dot.material.emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.5;
      items.forEach(({ gate }, i) => { gate.children.forEach((m) => { m.material.emissiveIntensity = 1 + Math.sin(t * 2.5 + i) * 0.3; }); });
    },
  };
}

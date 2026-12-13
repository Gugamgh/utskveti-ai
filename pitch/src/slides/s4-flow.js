// 4 · How it works: one WhatsApp message → the rules engine → four connected modules. Space sends a message.
import * as THREE from 'three';
import { C, box, floor, glow, label, mat } from '../kit.js';

const MODULES = [
  { name: 'წარმოება', sub: 'ცვლა · წუნი · ₾', color: C.flame },
  { name: 'საწყობი და შესყიდვა', sub: 'ავტომატური ჩამოწერა', color: C.hat },
  { name: 'შეკვეთები', sub: 'ვადის პროგნოზი', color: C.teal },
  { name: 'ბუღალტერია', sub: 'FINA · ORIS · 1C', color: 0x8fb3ff },
];
const STEPS = ['ქაღალდის რვეული', 'კალკულატორი', 'Excel-ში გადატანა', 'ნაშთების ხელით დათვლა', 'თვის ბოლომდე ლოდინი'];

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(56));

  // the operator's phone
  const phone = new THREE.Group();
  phone.add(box(3.2, 6, 0.4, mat(0x111111, { metal: 0.6, rough: 0.3 })));
  const screen = box(2.8, 5.3, 0.05, mat(0x0b141a, { emissive: 0x0b141a }), 0, 0, 0.23);
  phone.add(screen);
  const bubble = box(2.1, 0.9, 0.06, glow(0x25d366, 0.6), 0.25, 1.3, 0.27);
  phone.add(bubble);
  phone.add(box(1.7, 0.7, 0.06, mat(0x202c33), -0.35, 0.1, 0.27));
  phone.position.set(-16, 4, 0);
  phone.rotation.y = 0.35;
  group.add(phone);
  group.add(label('მუშა · WhatsApp', 'tag', [-16, 8.2, 0]));
  group.add(label('ხმოვანი ან ტექსტი', 'small', [-16, 0.6, 0]));

  // the rules engine core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), glow(C.flame, 0.6));
  core.material.flatShading = true;
  core.position.set(-3, 4, 0);
  group.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.08, 8, 64), glow(C.hat, 1));
  ring.position.copy(core.position);
  group.add(ring);
  group.add(label('წესების ძრავი', 'tag flame', [-3, 7.6, 0]));
  group.add(label('ციფრებს ითვლის, არა AI', 'small', [-3, 0.6, 0]));

  // four modules fanning out on the right
  const tiles = MODULES.map((m, i) => {
    const y = 8.4 - i * 2.7;
    const t = new THREE.Group();
    const slab = box(7, 2.1, 0.5, mat(0x2d2521, { rough: 0.7 }));
    const edge = box(0.22, 2.1, 0.55, glow(m.color, 0.9), -3.6, 0, 0);
    t.add(slab, edge);
    t.position.set(11, y, 0);
    t.rotation.y = -0.25;
    group.add(t);
    group.add(label(`<b>${m.name}</b> <span style="color:#b3a89e;font-weight:400">· ${m.sub}</span>`, 'tag', [11, y, 0.6]));
    return { t, edge, color: m.color };
  });
  group.add(label('დირექტორის პანელი', 'tag teal', [11, 10.6, 0]));

  // message particles: phone → core → each module
  const pGeo = new THREE.SphereGeometry(0.28, 14, 10);
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(pGeo, glow(tiles[i].color, 2));
    p.visible = false;
    group.add(p);
    parts.push(p);
  }
  const a = new THREE.Vector3(-15.5, 5.3, 0.5), b = core.position.clone();
  let root = null;
  let sent = 0;

  function send() {
    const d = reduce ? 0.01 : 1;
    parts.forEach((p, i) => {
      const end = tiles[i].t.position.clone();
      gsap.killTweensOf(p.position);
      p.position.copy(a); p.visible = true;
      gsap.timeline()
        .to(p.position, { x: b.x, y: b.y, z: b.z, duration: d, ease: 'power2.in' })
        .to(p.position, { x: end.x, y: end.y, z: end.z, duration: d, ease: 'power2.out', delay: i * 0.08 })
        .add(() => {
          p.visible = false;
          gsap.fromTo(tiles[i].edge.material, { emissiveIntensity: 4 }, { emissiveIntensity: 0.9, duration: 1.2 });
        });
    });
    gsap.fromTo(core.scale, { x: 1, y: 1, z: 1 }, { x: 1.25, y: 1.25, z: 1.25, duration: 0.3, yoyo: true, repeat: 1, delay: d });
    // strike one manual step per message
    sent = Math.min(STEPS.length, sent + (sent === 0 ? STEPS.length : 0));
    root?.querySelectorAll('[data-step]').forEach((li, k) => setTimeout(() => li.classList.add('done'), reduce ? 0 : 900 + k * 220));
  }

  const html = `
    <div class="wa">
      <div class="h">ხაზი 2 · ოპერატორი · ხმოვანი</div>
      <div class="b me">ხაზი 2, დღის ცვლა: 18 400 სნეკბარი, წუნი 38 კგ</div>
      <div class="b bot">შვრია, ჩირი, შოკოლადი რამდენი დაიხარჯა?</div>
      <div class="b me">შვრია 536, ჩირი 345, შოკოლადი 77</div>
      <div class="b bot">✓ შენახულია · საწყობი განახლდა · შეკვეთა „გამა“ +18 400</div>
    </div>
    <p class="lead">მუშა მხოლოდ WhatsApp-ს ხედავს. <b>3 წამში</b> სისტემა აკლებს ნედლეულს საწყობს, ანახლებს შეკვეთას და ითვლის წუნის ზარალს ₾-ში.</p>
    <div class="kicker" style="margin-top:4px">5 ხელით ნაბიჯი → 1 შეტყობინება</div>
    <ul class="list">${STEPS.map((s, i) => `<li data-step="${i}"><span class="n red">${i + 1}</span><span>${s}</span></li>`).join('')}</ul>
    <div class="callout callout-teal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><path d="M20 6 9 17l-5-5"/></svg><div>დირექტორი სურათს <b>იმავე წუთს</b> ხედავს; ბუღალტერს ხვდება უკვე შემოწმებული, 1C / FINA-სთვის გამზადებული ფაილი.</div></div>
  `;

  return {
    group, kicker: 'როგორ მუშაობს', icon: 'message', short: '1 შეტყობინება → 4 მოდული',
    title: 'ერთი შეტყობინება WhatsApp-ში, ოთხი მოდული ერთად',
    view: { pos: [-1, 15, 32], target: [-1, 3.5, 0] },
    html,
    mount(el) { root = el; sent = 0; },
    enter() { setTimeout(send, reduce ? 0 : 1900); },
    spaceLabel: 'შეტყობინების გაგზავნა',
    space() { send(); },
    leave() { root = null; },
    update(dt, t) {
      core.rotation.y += dt * 0.4;
      core.rotation.x += dt * 0.15;
      ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.6) * 0.3;
      ring.rotation.y += dt * 0.5;
      bubble.material.emissiveIntensity = 0.5 + Math.sin(t * 3) * 0.25;
    },
  };
}

// Team: five glass pillars in an arc, one per person, rising one after another under the logo. Space replays.
import * as THREE from 'three';
import { C, LOGO_SVG, box, floor, glow, label, logo3D, mat } from '../kit.js';

const TEAM = [
  { name: 'ოთარ კანტიძე', school: 'ISET', short: 'არქიტექტურა · AI · საწარმოო ლოგიკა', role: 'სისტემის არქიტექტურა, AI ინტეგრაცია და საწარმოო ლოგიკა', color: C.flame, css: '#f36d21' },
  { name: 'გიორგი სამხარაძე', school: 'MACS', short: 'Backend · ბაზა · ±3% ძრავა', role: 'Backend ინჟინერია, მონაცემთა ბაზა და ±3% ვალიდაციის ძრავა', color: C.teal, css: '#2bad8c' },
  { name: 'გიორგი რუსიშვილი', school: 'MACS', short: 'Frontend · UI/UX · პანელი', role: 'Frontend, UI/UX და დირექტორის მართვის პანელი', color: C.hat, css: '#f2b705' },
  { name: 'გუგა მღებრიშვილი', school: 'MACS', short: 'პროდუქტი · WhatsApp · საწყობი', role: 'პროდუქტის სტრუქტურა, WhatsApp ნაკადი და საწყობის მოდული', color: 0x8fb3ff, css: '#8fb3ff' },
  { name: 'გიორგი ღვინჯილია', school: 'ISET', short: 'ეკონომიკა · ბიზნეს-მოდელი · პიჩი', role: 'საწარმოო ეკონომიკა, ბიზნეს-მოდელი და პიჩი', color: 0xff8a4c, css: '#ff8a4c' },
];
const initials = (n) => n.split(' ').map((w) => w[0]).join('');

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(46));

  const pillars = TEAM.map((p, i) => {
    const o = i - 2;
    const g = new THREE.Group();
    g.position.set(o * 5.7, 0, -Math.abs(o) * 1.6);
    g.rotation.y = -o * 0.16;
    const h = 5.2;
    const body = box(4.2, h, 0.5, new THREE.MeshStandardMaterial({ color: 0x2d2521, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.85 }), 0, h / 2, 0);
    const cap = box(4.2, 0.18, 0.56, glow(p.color, 1.1), 0, h, 0);
    const base = box(4.6, 0.3, 1.2, mat(0x3a302a), 0, 0.15, 0);
    g.add(body, cap, base);
    g.userData = { h };
    group.add(g);
    const card = label(`
      <div class="who-i" style="--c:${p.css}">${initials(p.name)}</div>
      <div class="who-n">${p.name}</div>
      <div class="who-s" style="--c:${p.css}">${p.school}</div>
      <div class="who-r">${p.short}</div>`, 'who', [0, h / 2 + 0.2, 0.4]);
    g.add(card);
    return { g, card };
  });

  const logo = logo3D();
  logo.scale.setScalar(0.62);
  logo.position.set(0, 8.9, -1.5);
  group.add(logo);
  group.add(label('Team 8DEX · მადლობა!', 'title3d', [0, 7.4, -1.5]));

  function rise() {
    pillars.forEach(({ g, card }, i) => {
      gsap.killTweensOf(g.position); gsap.killTweensOf(g.scale);
      card.element.style.opacity = '0';
      if (reduce) { g.position.y = 0; g.scale.y = 1; card.element.style.opacity = '1'; return; }
      g.position.y = -6;
      gsap.to(g.position, { y: 0, duration: 1, delay: 0.25 + i * 0.16, ease: 'back.out(1.4)', onComplete: () => { card.element.style.opacity = '1'; } });
    });
  }

  const html = `
    <div class="people">
      ${TEAM.map((p) => `
        <div class="person" style="--c:${p.css}">
          <div class="who-i">${initials(p.name)}</div>
          <div><div class="person-n">${p.name} <span class="who-s">${p.school}</span></div><div class="person-r">${p.role}</div></div>
        </div>`).join('')}
    </div>
    <div class="row"><a class="btn-primary" href="/demo/" target="_blank" rel="noopener" style="text-decoration:none">ცოცხალი დემო ↗</a></div>
    <div class="team" style="margin-top:6px">${LOGO_SVG(40)}<div><div style="font-weight:800;font-stretch:80%;font-size:19px">უწყვეტა <span style="color:#f36d21">AI</span></div><div style="font-size:12px;color:#7d726a">Team 8DEX · HACKTORY 2026 · ქუთაისი</div></div></div>
  `;

  return {
    group, kicker: 'გუნდი', icon: 'users', short: 'Team 8DEX',
    title: 'Team 8DEX: ეკონომისტები და ინჟინრები ერთ გუნდში',
    view: { pos: [0, 6.6, 29], target: [0, 4.6, 0] },
    html,
    enter() { rise(); },
    spaceLabel: 'გუნდის წარდგენა',
    space() { rise(); },
    leave() {},
    update(dt, t) {
      logo.rotation.y = Math.sin(t * 0.5) * 0.4;
      logo.userData.dot.material.emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.5;
      pillars.forEach(({ g }, i) => { g.children[1].material.emissiveIntensity = 0.9 + Math.sin(t * 2 + i) * 0.3; });
    },
  };
}

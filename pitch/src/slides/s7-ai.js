// 7 · AI talks, rules count: a cloud of language (AI, three jobs) next to a block of gears (the rules engine, all numbers).
import * as THREE from 'three';
import { C, box, floor, glow, label, mat } from '../kit.js';

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(48));

  // left: AI as a soft cloud of points that only handles language
  const n = 900, pos = new Float32Array(n * 3), base = [];
  for (let i = 0; i < n; i++) {
    const r = 3.6 * Math.cbrt(Math.random());
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    const v = [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)];
    base.push(v);
    pos.set(v, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const cloud = new THREE.Points(geo, new THREE.PointsMaterial({ color: C.teal, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }));
  cloud.position.set(-9, 5, 0);
  group.add(cloud);
  group.add(label('AI · Gemini', 'tag teal', [-9, 10.2, 0]));
  group.add(label(['მუშის ტექსტი / ხმა → ველები', 'დირექტორის კითხვის აზრი', 'ახალი ქარხნის კონფიგურაცია']
    .map((t, i) => `${i + 1}. ${t}`).join('<br>'), 'small', [-9, 0.2, 0]));

  // right: deterministic gears doing every number
  const gears = [];
  const gearMat = mat(C.flame, { metal: 0.55, rough: 0.35, emissive: C.flame, ei: 0.12 });
  [[8, 6.2, 2.6, 1], [12.2, 3.6, 1.8, -1.45], [5.2, 2.6, 1.5, -1.7]].forEach(([x, y, r, dir]) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.8, 40), gearMat));
    const teeth = Math.round(r * 7);
    for (let k = 0; k < teeth; k++) {
      const a = (k / teeth) * Math.PI * 2;
      const tooth = box(0.5, 0.8, 0.55, gearMat, Math.cos(a) * (r + 0.2), 0, Math.sin(a) * (r + 0.2));
      tooth.rotation.y = -a;
      g.add(tooth);
    }
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.9, 24), mat(0x2b2420)));
    g.rotation.x = Math.PI / 2;
    g.position.set(x, y, 0);
    g.userData.dir = dir / r;
    group.add(g);
    gears.push(g);
  });
  group.add(label('წესების ძრავი', 'tag flame', [8.6, 10.2, 0]));
  group.add(label('₾ · % · მასის ბალანსი · ნაშთი', 'small', [8.6, 0.9, 0]));

  // a "wall" between them: AI never touches the numbers
  const wall = box(0.12, 8, 6, new THREE.MeshBasicMaterial({ color: C.hat, transparent: true, opacity: 0.12, depthWrite: false }), -1.6, 4, 0);
  group.add(wall);

  const state = { pulse: 0 };
  const html = `
    <div class="quote">„AI ლაპარაკობს, ციფრებს წესები ითვლის.“ <b>ნულოვანი ჰალუცინაცია</b>: არც ერთ ₾-ს, %-ს, მასის ბალანსს ან ნაშთს AI არ ითვლის.</div>
    <div class="kicker">AI-ს მხოლოდ 3 ენობრივი ამოცანა აქვს</div>
    <ul class="list">
      <li><span class="n teal">1</span><span>მუშის თავისუფალი ქართული / ლათინური / რუსული ტექსტი და <b>ხმოვანი</b> → სტრუქტურული მონაცემი</span></li>
      <li><span class="n teal">2</span><span>დირექტორის კითხვის <b>განზრახვის</b> ამოცნობა („სად ვკარგავთ ყველაზე მეტს?“)</span></li>
      <li><span class="n teal">3</span><span>ახალი ქარხნის აღწერიდან <b>კონფიგურაციის</b> გენერაცია, 10 წუთში</span></li>
    </ul>
    <div class="kicker">კონფიდენციალურობა</div>
    <p class="lead">Gemini-ს არასდროს ეგზავნება კომპანიის სახელი, მუშის სახელი, ტელეფონი ან კლიენტის ვინაობა, მხოლოდ ანონიმური ტექსტი და რიცხვები. ბაზა იზოლირებულია კომპანიის მიხედვით და, სურვილის შემთხვევაში, ქარხნის <b>ლოკალურ სერვერზე</b> დგება.</p>
    <div class="callout callout-hat"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg><div><b>გულწრფელად, დღევანდელი MVP:</b> ბოტი Meta-ს სატესტო ნომერზეა (პილოტში ჩაირთვება ოფიციალური); ავარია ტექსტით იგზავნება, ხმოვანი მუშაობს ცვლის ანგარიშზე. ქაღალდის ფოტოდან წაკითხვა (OCR) და RS.ge ზედნადებები ფაზა 2-ია.</div></div>
  `;

  return {
    group, kicker: 'AI-ს როლი', icon: 'cpu', short: 'AI ლაპარაკობს, წესები ითვლის',
    title: 'AI ლაპარაკობს, ციფრებს წესები ითვლის',
    view: { pos: [0, 9, 27], target: [0, 4.6, 0] },
    html,
    enter() {},
    spaceLabel: 'ძრავის ამუშავება',
    space() { gsap.fromTo(state, { pulse: 1 }, { pulse: 0, duration: reduce ? 0 : 2.4, ease: 'power2.out' }); },
    leave() {},
    update(dt, t) {
      const speed = 0.6 + state.pulse * 4;
      gears.forEach((g) => { g.rotation.y += dt * g.userData.dir * speed * 2; });
      const p = geo.attributes.position;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = base[i];
        const w = 1 + Math.sin(t * 1.4 + x * 1.3 + y) * 0.05 + state.pulse * 0.15 * Math.sin(t * 8 + i);
        p.setXYZ(i, x * w, y * w, z * w);
      }
      p.needsUpdate = true;
      cloud.rotation.y += dt * 0.15;
    },
  };
}

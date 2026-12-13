// 6 · Trust: a wrong number never reaches the books. Four gates; good records pass, a bad one is stopped at its gate.
import * as THREE from 'three';
import { C, box, floor, glow, label, mat } from '../kit.js';

const GATES = [
  { name: 'AI აზუსტებს', sub: 'გამოტოვებულ ველს იქვე კითხულობს', color: C.teal },
  { name: 'მასის ბალანსი ±3%', sub: 'ნედლეული = გამოშვება + წუნი', color: C.hat },
  { name: 'ისტორიული ანომალია', sub: '190 000 → ზედმეტი ნული', color: C.flame },
  { name: 'მრიცხველი / PLC', sub: 'ობიექტური გადამოწმება', color: 0x8fb3ff },
];
// which record is stopped where (gate index), and what it shows
const RECORDS = [
  { text: '✓ 18 400', stop: -1 },
  { text: '1 000 კგ → 850', stop: 1 },
  { text: '✓ 17 900', stop: -1 },
  { text: '190 000', stop: 2 },
  { text: '✓ 18 650', stop: -1 },
];

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(50));
  group.add(box(34, 0.2, 2.4, mat(0x2b2420), 0, 0.1, 0));

  const gates = GATES.map((g, i) => {
    const x = -9 + i * 6.5;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.16, 12, 48), glow(g.color, 0.8));
    frame.position.set(x, 2.6, 0);
    frame.rotation.y = Math.PI / 2;
    const film = new THREE.Mesh(new THREE.CircleGeometry(2.3, 40), new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    film.position.copy(frame.position);
    film.rotation.y = Math.PI / 2;
    group.add(frame, film);
    group.add(label(`${i + 1}. ${g.name}`, 'tag', [x, 5.8, 0]));
    return { frame, film, x, color: g.color };
  });
  group.add(label('ცვლის ანგარიში', 'tag hat', [-16, 4.8, 0]));
  group.add(label('ბაზა · ბუღალტერია', 'tag teal', [17, 4.8, 0]));
  group.add(box(2.6, 3, 2.6, mat(0x35504b), 17, 1.5, 0));

  const recs = RECORDS.map((r) => {
    const bad = r.stop >= 0;
    const m = box(1.5, 1.5, 1.5, glow(bad ? C.red : C.teal, 0.5));
    m.visible = false;
    group.add(m);
    const l = label(r.text, `tag ${bad ? 'red' : 'teal'}`, [0, 1.4, 0]);
    l.visible = false;
    l.userData.own = true; // shown only while its record is moving
    m.add(l);
    return { m, l, r };
  });

  let tl = null;
  function run() {
    tl?.kill();
    tl = gsap.timeline();
    recs.forEach(({ m, l, r }, i) => {
      const stopX = r.stop >= 0 ? gates[r.stop].x - 1.6 : 17;
      m.position.set(-16, 1.1, 0);
      m.scale.setScalar(1);
      m.visible = true; l.visible = true;
      if (reduce) { m.position.x = stopX; return; }
      const at = i * 0.75;
      tl.to(m.position, { x: stopX, duration: 2.6 * (stopX + 16) / 33, ease: 'none' }, at);
      if (r.stop >= 0) {
        const g = gates[r.stop];
        tl.add(() => {
          gsap.fromTo(g.film.material, { opacity: 0.55 }, { opacity: 0.07, duration: 1.2 });
          gsap.fromTo(m.position, { y: 1.1 }, { y: 1.6, duration: 0.15, yoyo: true, repeat: 3 });
        });
      } else {
        tl.to(m.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3 }).add(() => { l.visible = false; });
      }
    });
  }

  const html = `
    <p class="lead">მუშამ შეიძლება შეცდომით ან განზრახ არასწორი ციფრი ჩაწეროს. ოთხი ფენა ამას <b>ბაზამდე</b> აჩერებს, არა თვის ბოლოს ინვენტარიზაციაზე.</p>
    <ul class="list">
      <li><span class="n teal">1</span><span><b>AI დაზუსტება</b>: გამოტოვებულ ველს ბოტი იქვე, WhatsApp-ში კითხულობს</span></li>
      <li><span class="n" style="background:rgb(242 183 5/.15);color:#f2b705">2</span><span><b>±3% მასის ბალანსი</b>: შესული ნედლეული = გამოშვება + წუნი. 1 000 კგ შევიდა, 850 გამოვიდა → 150 კგ <b>იმავე წუთს</b> ჩანს</span></li>
      <li><span class="n">3</span><span><b>ისტორიული ანომალია</b>: ზედმეტი ნული (190 000 ნაცვლად 19 000) მაშინვე იბლოკება</span></li>
      <li><span class="n" style="background:rgb(143 179 255/.15);color:#8fb3ff">4</span><span><b>მრიცხველი / PLC</b>: ანგარიში დენის მრიცხველს ედარება, სხვაობა 3%-ზე მეტია → გაფრთხილება</span></li>
    </ul>
    <div class="callout callout-teal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg><div>ბუღალტერთან მხოლოდ <b>შემოწმებული</b> ციფრი მიდის: ფილტრი ემსახურება როგორც ISO 22000 / HACCP მიკვლევადობას, ისე ქურდობის პრევენციას.</div></div>
  `;

  return {
    group, kicker: 'ნდობა', icon: 'shield', short: '4-დონიანი ფილტრი',
    title: 'არასწორი ციფრი ბაზამდე ვერ აღწევს',
    view: { pos: [0, 11, 27], target: [0, 2.6, 0] },
    html,
    enter() { setTimeout(run, reduce ? 0 : 1700); },
    spaceLabel: 'ჩანაწერების გაშვება',
    space() { run(); },
    leave() { tl?.kill(); recs.forEach(({ m, l }) => { m.visible = false; l.visible = false; }); },
    update(dt, t) { gates.forEach((g, i) => { g.frame.rotation.x = Math.sin(t * 0.8 + i) * 0.08; }); },
  };
}

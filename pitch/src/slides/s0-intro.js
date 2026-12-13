// 0 · Intro: the logo draws itself. The roofline is traced stroke by stroke, the chimney rises, the signal dot drops in
// and starts broadcasting rings. Space replays it.
import * as THREE from 'three';
import { C, floor, glow, label, logo3D } from '../kit.js';

export default function create({ gsap, reduce }) {
  const group = new THREE.Group();
  group.add(floor(40));

  const logo = logo3D();
  logo.scale.setScalar(1.7);
  logo.position.set(0, 8.7, 0);
  group.add(logo);
  const { segs, dot, arcs } = logo.userData;
  // segs = the path's cylinders in drawing order, then a sphere at every corner
  const bars = segs.filter((m) => m.geometry.type === 'CylinderGeometry');
  const joints = segs.filter((m) => m.geometry.type === 'SphereGeometry');
  // remember where each cylinder starts and ends so it can grow from its start point
  bars.forEach((b) => {
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(b.quaternion);
    const len = b.geometry.parameters.height;
    b.userData = { mid: b.position.clone(), a: b.position.clone().sub(dir.clone().multiplyScalar(len / 2)), dir, len, k: 1 };
  });
  joints.forEach((j) => { j.userData.k = 1; });
  dot.userData.home = dot.position.clone();

  // signal rings that keep pulsing out of the dot once it lands
  const rings = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: C.teal, transparent: true, opacity: 0, depthWrite: false }));
    r.position.copy(dot.position);
    logo.add(r);
    return r;
  });

  // a warm glow on the floor under the logo
  const pool = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.12, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.03;
  group.add(pool);

  const title = label('უწყვეტა <span style="color:#f36d21">AI</span>', 'title3d intro', [0, 2.5, 1]);
  const tag = label('საამქროდან დირექტორამდე, უწყვეტად', 'tag flame', [0, -0.2, 1]);
  group.add(title, tag);

  const st = { t: 1, rings: 1 };
  function apply(p) {
    // p: 0 → 1 across the whole drawing
    const per = 0.62 / bars.length;
    bars.forEach((b, i) => {
      const k = Math.min(1, Math.max(0, (p - i * per) / per));
      const u = b.userData;
      b.visible = k > 0.001;
      b.scale.y = Math.max(0.001, k);
      b.position.copy(u.a).addScaledVector(u.dir, (u.len * k) / 2);
    });
    joints.forEach((j, i) => {
      const k = Math.min(1, Math.max(0, (p - i * per) / (per * 0.6)));
      j.visible = k > 0.001;
      j.scale.setScalar(Math.max(0.001, k));
    });
    const d = Math.min(1, Math.max(0, (p - 0.66) / 0.16));
    dot.visible = d > 0;
    const bounce = d < 1 ? 1 - Math.abs(Math.sin(d * Math.PI * 2.5)) * (1 - d) : 1;
    dot.position.copy(dot.userData.home).add(new THREE.Vector3(0, (1 - d) * 5 * bounce, 0));
    const a = Math.min(1, Math.max(0, (p - 0.8) / 0.2));
    arcs.forEach((arc) => { arc.visible = a > 0; arc.scale.setScalar(Math.max(0.001, a)); });
    const tt = Math.min(1, Math.max(0, (p - 0.75) / 0.25));
    title.element.style.opacity = String(tt);
    title.element.style.transform = `translateY(${(1 - tt) * 16}px)`;
    tag.element.style.opacity = String(Math.min(1, Math.max(0, (p - 0.88) / 0.12)));
  }
  function play() {
    gsap.killTweensOf(st);
    if (reduce) { st.t = 1; apply(1); return; }
    st.t = 0; st.rings = 0; apply(0);
    gsap.to(st, { t: 1, duration: 3.4, ease: 'none', delay: 0.5, onUpdate: () => apply(st.t) });
    gsap.to(st, { rings: 1, duration: 0.6, delay: 3.4 });
  }
  apply(1); // the thumbnail shows the finished logo

  const html = `
    <p class="lead" style="font-size:16px;color:#f3eee8">ქარხნის ციფრული ოპერატიული სივრცე: მუშა წერს WhatsApp-ში, დირექტორი <b>იმავე წუთს</b> ხედავს ზარალს ₾-ში, საწყობს და შეკვეთებს.</p>
    <ul class="list">
      <li><span class="n">1</span><span><b>ახალი აპარატურის გარეშე</b>: არსებული დაზგები, მუშას მხოლოდ WhatsApp სჭირდება</span></li>
      <li><span class="n">2</span><span><b>₾ ზარალი რეალურ დროში</b>: არა თვის ბოლოს, ინვენტარიზაციაზე</span></li>
      <li><span class="n teal">3</span><span><b>ბუღალტერიასთან ერთად</b>: 1C · FINA · ORIS-ისთვის მზა ფაილი</span></li>
    </ul>
    <div class="team" style="margin-top:4px">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#f36d21" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/></svg>
      <div><div style="font-weight:700">HACKTORY 2026 · ქუთაისი</div><div style="font-size:12px;color:#7d726a">Team 8DEX · ISET + MACS</div></div>
    </div>
    <p class="src" style="margin-top:12px">→ ან Space: შემდეგი ნაბიჯი · I: ამ პანელის დაკეცვა</p>
  `;

  return {
    group, kicker: 'HACKTORY 2026 · Team 8DEX', icon: 'factory', short: 'უწყვეტა AI',
    title: 'საამქროს მონაცემები, უწყვეტად: WhatsApp-იდან დირექტორის ეკრანამდე',
    view: { pos: [0, 7, 24], target: [0, 5.6, 0] },
    html,
    enter() { play(); },
    spaceLabel: 'ლოგოს თავიდან აწყობა',
    space() { play(); },
    leave() {},
    update(dt, t) {
      logo.rotation.y = Math.sin(t * 0.35) * 0.3;
      dot.material.emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.5;
      pool.material.opacity = 0.1 + Math.sin(t * 1.3) * 0.03;
      rings.forEach((r, i) => {
        const k = ((t * 0.55 + i / 3) % 1);
        r.scale.setScalar(1 + k * 4);
        r.material.opacity = (1 - k) * 0.55 * st.rings;
      });
    },
  };
}

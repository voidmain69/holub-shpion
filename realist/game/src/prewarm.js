// Прогрів: поки гравець у лобі, під землею по черзі малюється по одному екземпляру всього, що з'явиться в матчі.
// Без цього перша кішка, перший постріл чи годування смикали картинку на 0,2–0,6 с.
import * as THREE from 'three/webgpu';
import { Fx } from './fx.js';
import { CatView } from './cats.js';
import { RatsView } from './rats.js';
import { Person } from './people.js';
import { ShahedsView } from './shaheds.js';
import { BirdView, gun, gunMat } from './birds.js';
import { LOOT, poop, mat, crease } from './stuff.js';
import { models } from './view.js';
import { CM, F } from '../../../shared/config.js';
export function prewarm(scene) {
  const Y = -70, at = { x: 0, y: Y, z: 0, yaw: 0 }, show = (o) => { o.traverse((q) => { q.frustumCulled = false; }); o.position.y = Y; scene.add(o); return () => o.removeFromParent(); }, L = [];
  for (let i = 0; i < 4; i++) L.push(() => { const c = new CatView(i).add(scene); for (const q of c.g.children) q.frustumCulled = false; c.update({ ...at, mode: CM.WALK }, 0.016, 0, 0, Y); return () => c.remove(); });
  L.push(() => { const v = new RatsView(scene, null, null); v.sync(new Map([['w', { ...at, mode: 1, skin: 0 }]]), 0); v.update(0.3, 0); return () => v.dispose(); });
  L.push(() => show(new Person(0).g)); for (const k in LOOT) L.push(() => { const [g, m] = LOOT[k](models); return show(new THREE.Mesh(g, mat(m))); });
  L.push(() => { const [g, m] = poop(); return show(new THREE.Mesh(g, mat(m))); }, () => show(new THREE.Mesh(crease(gun(0, 0), 0.6), gunMat())));
  L.push(() => { const s = new ShahedsView(scene, null, { puff() {} }); s.sync(new Map([['w', { ...at, pitch: 0, hp: 100, dive: true, tx: 0, ty: Y, tz: 0 }]]), 0); s.update(0.016, 0); for (const o of s.m.values()) o.g.traverse((q) => { q.frustumCulled = false; }); return () => s.clear(); });
  L.push(() => { const f = new Fx(scene), l = [f.pm, f.tm, f.dm, f.gm, f.fm, f.cm, f.sm]; for (const m of l) { m.setMatrixAt(0, new THREE.Matrix4().setPosition(0, Y, 0)); m.count = 1; m.visible = true; } const g = new THREE.Group(); g.position.y = Y; f.beam(g); g.children[0].frustumCulled = false; const r = new THREE.Mesh(new THREE.RingGeometry(1, 2, 8), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); r.frustumCulled = false; g.add(r); scene.add(g); return () => { for (const m of [...l, g]) m.removeFromParent(); }; });
  for (const [s, team, fl] of [[0, 0, F.FLY], [1, 1, 0], [2, 2, F.FLY], [3, 0, 0], [4, 0, 0]]) L.push(() => { const b = new BirdView(s, 1, s); if (team) b.setTeam(team); b.add(scene); b.g.traverse((q) => { q.frustumCulled = false; }); b.update({ ...at, byaw: 0, pitch: 0, flags: fl, weapon: s, mods: 1 }, 0.016, 0, Y, 0); return () => b.remove(); });
  let i = 0, n = 0, off = null; return () => { if (off && ++n < 3) return true; off?.(); off = null; n = 0; if (i >= L.length) return false; try { off = L[i++](); } catch (e) { console.error('прогрів', e); } return true; };
}

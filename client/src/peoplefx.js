// Ефекти людей: капці й камінці в польоті, дротики, газ, приманка.
import * as THREE from 'three/webgpu';
import { charMat } from './geo.js';
import { slipperGeo, stoneGeo } from './humans.js';
import { play } from './sound.js';
import { F } from '../../shared/config.js';
const GREEN = [0x9be36a, 0x7fcf55, 0xb9f08a], rnd = (a, b) => a + Math.random() * (b - a);
export class PeopleFx {
  constructor(scene, fx, shots) { Object.assign(this, { scene, fx, shots }); this.fly = new Map(); this.z = new Map(); }
  clear() { for (const o of this.fly.values()) o.m.removeFromParent(); this.fly.clear(); for (const o of this.z.values()) o.m?.removeFromParent(); this.z.clear(); }
  toss(m, view) { const g = new THREE.Mesh(m.back ? slipperGeo() : stoneGeo(), charMat); g.position.set(m.x, m.y, m.z); if (m.back) g.scale.setScalar(1.25); this.scene.add(g); if (view && m.back) view.empty = true; this.fly.set(m.n, { m: g, v: [m.vx, m.vy, m.vz], back: m.back, view, t: 0 }); }
  back(m) { const o = this.fly.get(m.n); if (o) o.home = true; }
  end(m) { const o = this.fly.get(m.n); if (!o) return; o.m.removeFromParent(); this.fly.delete(m.n); if (o.view) o.view.empty = false; if (m.k === 1) this.fx.burst(m.x, m.y, m.z, 8, { color: [0x8d8a84, 0xc9c1b0], speed: 4, size: 0.12 }); if (m.k === 1) play('land', { vol: 0.5, rate: 1.4, at: m }); if (m.k === 3) play('pickup', { vol: 0.25, rate: 0.8, at: m }); }
  sync(zones) { for (const [id, o] of this.z) if (!zones.has(id)) { o.m?.removeFromParent(); this.z.delete(id); } for (const [id, s] of zones) if (!this.z.has(id)) { const o = { s, t: 0 }; if (s.kind === 1) { o.m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshLambertMaterial({ color: 0xf0c84a }), 90); const M = new THREE.Matrix4(); for (let i = 0; i < 90; i++) { const a = i * 2.4, r = Math.sqrt(i / 90) * s.r * 0.85; o.m.setMatrixAt(i, M.makeTranslation(s.x + Math.sin(a) * r, s.y + 0.06, s.z + Math.cos(a) * r)); } o.m.frustumCulled = false; this.scene.add(o.m); play('peck', { vol: 0.7, rate: 0.6, at: s }); } else play('hiss', { vol: 0.5, rate: 0.7, at: s }); this.z.set(id, o); } }
  gas(x, y, z, vx, vy, vz, a, b, life, al) { this.shots.puff(x, y, z, vx, vy, vz, a, b, life, GREEN[Math.random() * 3 | 0], al); }
  update(dt, birds, tmp) {
    for (const o of this.fly.values()) { o.t += dt; const p = o.m.position, v = o.v; if (o.home && o.view) { const g = o.view.g.position, x = g.x - p.x, y = g.y + 2.4 - p.y, z = g.z - p.z, l = Math.hypot(x, y, z) || 1; v[0] = x / l * 68; v[1] = y / l * 68; v[2] = z / l * 68; if (l < 1) o.m.visible = false; } else v[1] -= (o.back ? 5 : 14) * dt; p.x += v[0] * dt; p.y += v[1] * dt; p.z += v[2] * dt; o.m.rotation.set(o.t * -16, o.t * 3, 0); }
    for (const o of this.z.values()) if (o.s.kind === 2 && (o.t -= dt) < 0) { o.t = 0.07; const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * o.s.r * 0.85; this.gas(o.s.x + Math.sin(a) * r, o.s.y + rnd(0.3, 2.2), o.s.z + Math.cos(a) * r, rnd(-0.4, 0.4), rnd(0.2, 0.7), rnd(-0.4, 0.4), 0.8, 2.2, 1.7, 0.42); }
    for (const b of birds.values()) {
      const c = b.cur; if (b.human && c.flags & F.SPRAY && !(c.flags & F.DEAD) && (b.gasT = (b.gasT ?? 0) - dt) < 0) { b.gasT = 0.035; const p = b.view.muzzle(tmp), k = Math.cos(c.pitch), v = 25, x = -Math.sin(c.yaw) * k, y = Math.sin(c.pitch), z = -Math.cos(c.yaw) * k; this.gas(p.x, p.y, p.z, x * v + rnd(-2, 2), y * v + rnd(-1.5, 2), z * v + rnd(-2, 2), 0.2, 1.7, 0.62, 0.5); if ((b.hiss = (b.hiss ?? 0) - 0.035) < 0) { b.hiss = 0.5; play('hiss', { vol: 0.22, rate: 1.5, at: c }); } }
      if (!b.human && c.flags & F.STUN && !(c.flags & F.DEAD) && (b.zT = (b.zT ?? 0) - dt) < 0) { b.zT = 0.16; this.shots.puff(c.x + rnd(-0.3, 0.3), c.y + 1.4, c.z + rnd(-0.3, 0.3), 0, 1.3, 0, 0.16, 0.05, 0.7, 0xb79bff, 0.9, true); }
    }
  }
}

// Шахеди на клієнті: модель із пропелером, дзижчання, коло удару на землі, вибух (сам вогонь і дим — у shots.js).
import * as THREE from 'three/webgpu';
import { models } from './view.js';
import { twoSideMat } from './geo.js';
import { loop, play } from './sound.js';
import { SHAHED } from '../../shared/config.js';

const lerp = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class ShahedsView {
  constructor(scene, fx, shots) {
    this.scene = scene; this.fx = fx; this.shots = shots; this.m = new Map(); this.fl = [];
    this.ringG = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2); this.ringM = new THREE.MeshBasicMaterial({ color: 0xff3b24, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  }
  sync(state, now) {
    for (const [id, o] of this.m) if (!state.has(id)) this.drop(id, o);
    for (const [id, s] of state) {
      let o = this.m.get(id);
      if (!o) {
        const g = new THREE.Group(), body = new THREE.Mesh(models.shahed, twoSideMat), prop = new THREE.Mesh(models.shahed_prop, twoSideMat), mid = -(models.shahed.boundingBox.min.z + models.shahed.boundingBox.max.z) / 2;
        body.position.z = prop.position.z = mid; g.add(body, prop); g.rotation.order = 'YXZ'; g.userData.cast = true; const ring = new THREE.Mesh(this.ringG, this.ringM); ring.visible = false; this.scene.add(g, ring);
        o = { g, prop, ring, buf: [], cur: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch }, dive: false, snd: loop('shahed'), t: 0 }; this.m.set(id, o);
      }
      o.hp = s.hp; if (s.dive && !o.dive) { o.dive = true; o.at = { x: s.tx, y: s.ty, z: s.tz }; o.ring.position.set(s.tx, s.ty + 0.15, s.tz); o.ring.visible = true; }
      o.buf.push({ t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch }); if (o.buf.length > 24) o.buf.shift();
    }
  }
  drop(id, o) { o.g.removeFromParent(); o.ring.removeFromParent(); o.snd.stop(); this.m.delete(id); }
  update(dt, rt) {
    for (const o of this.m.values()) {
      const B = o.buf, c = o.cur; let i = B.length - 1; while (i > 0 && B[i - 1].t > rt) i--; const q = B[i], a = B[Math.max(0, i - 1)], k = q.t > a.t ? Math.max(0, Math.min(1.6, (rt - a.t) / (q.t - a.t))) : 1;
      c.x = lerp(a.x, q.x, k); c.y = lerp(a.y, q.y, k); c.z = lerp(a.z, q.z, k); c.yaw = a.yaw + wrap(q.yaw - a.yaw) * k; c.pitch = lerp(a.pitch, q.pitch, k);
      o.t += dt; o.g.position.set(c.x, c.y, c.z); o.g.rotation.set(c.pitch, c.yaw, (o.roll = lerp(o.roll ?? 0, Math.max(-0.7, Math.min(0.7, wrap(c.yaw - (o.py ?? c.yaw)) / Math.max(dt, 0.001) * 0.9)), 0.08)) + Math.sin(o.t * 1.7) * 0.05); o.py = c.yaw; if (o.hp < 60 && (o.sm = (o.sm ?? 0) - dt) < 0) { o.sm = 0.07; this.shots.puff(c.x, c.y, c.z, 0, 0.5, 0, 0.6, 2.2, 1.1, 0x4a4a4c, 0.6); } o.prop.rotation.z += dt * 38; o.snd.at(c, o.dive ? 1 : 0.75, o.dive ? 1.35 : 1);
      if (o.dive) o.ring.scale.setScalar(SHAHED.radius * (0.92 + 0.08 * Math.sin(o.t * 18)));
    }
    this.fl = this.fl.filter((f) => { f.t += dt; const k = f.t / 0.38; if (k >= 1) { f.m.removeFromParent(); f.m.material.dispose(); return false; } f.m.scale.setScalar(1 + (f.R - 1) * Math.sqrt(k)); f.m.material.opacity = 0.7 * (1 - k); return true; });
  }
  blast(b, phys) {
    const f = phys.floor(b.x, b.y + 0.5, b.z); this.shots.blast(b.x, b.y, b.z, f);
    if (b.y - f < 4) { // ударна хвиля розходиться рівно до межі ураження
      const m = new THREE.Mesh(this.ringG, new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.position.set(b.x, f + 0.2, b.z); this.scene.add(m); this.fl.push({ m, t: 0, R: b.r ?? SHAHED.radius });
      this.fx.splat(b.x, f + 0.06, b.z, { x: 0, y: 1, z: 0 }, 4.5, 0x26241f);
    }
    play('blast', { vol: 1, at: b, ref: 45, jitter: 0.05 });
  }
  clear() { for (const [id, o] of this.m) this.drop(id, o); for (const f of this.fl) { f.m.removeFromParent(); f.m.material.dispose(); } this.fl = []; }
  dispose() { this.clear(); this.ringG.dispose(); this.ringM.dispose(); }
}

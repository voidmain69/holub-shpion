// Ефекти реалістичної версії: рух частинок — з гри, а вигляд свій: пір'їни, камінці, латунні гільзи, плями, крихти, люди.
import * as THREE from 'three/webgpu';

import { Fx as Base } from 'base:fx.js';
import { models, Q } from './view.js';
import { LOOT, poop, crease, mat } from './stuff.js';
import { gunMat } from './birds.js';
import { live, wx } from './weather.js';
import { Person } from './people.js';
import { isTrophy } from '../../../shared/config.js';

const m4 = new THREE.Matrix4(), OFF = new THREE.Matrix4().makeScale(0, 0, 0), C = new THREE.Color(), COL = new THREE.Color();
const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.count = 0; o.visible = false; o.setColorAt(0, C.set(0xffffff)); return o; };
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
// пір'їна: стрижень, борідки з розривами, пух біля основи
const featherTex = () => canvas(64, 256, (g, w, h) => { const c = w / 2; g.lineCap = 'round'; for (let i = 0; i < 230; i++) { const k = i / 230, y = h - 34 - k * (h - 44), W = 27 * Math.sin(Math.min(1, k * 1.25 + 0.12) * Math.PI * 0.5) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.55) / 0.45) ** 2.2)), gap = Math.sin(i * 1.7) > 0.93; for (const s of [-1, 1]) { const l = 205 + Math.sin(i * 2.3 + s) * 26, u = W * (gap ? 0.6 : 1) * (s < 0 ? 0.8 : 1); g.strokeStyle = `rgba(${l},${l},${l},${k < 0.12 ? 0.55 : 1})`; g.lineWidth = k < 0.12 ? 0.8 : 1.7; g.beginPath(); g.moveTo(c, y); g.quadraticCurveTo(c + s * u * 0.6, y - 5, c + s * u, y - 13 - (k < 0.12 ? Math.sin(i * 5) * 8 : 0)); g.stroke(); } } g.strokeStyle = '#f3efe4'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(c, h - 2); g.lineTo(c, 26); g.stroke(); });
const blotTex = () => canvas(256, 256, (g, w) => { let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }; g.fillStyle = '#fff'; g.translate(w / 2, w / 2); for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = R() * 42; dot(Math.cos(a) * d, Math.sin(a) * d, 18 + R() * 20); } for (let i = 0; i < 17; i++) { const a = i / 17 * 6.28 + R() * 0.3, l = 60 + R() * 58; g.lineWidth = 4 + R() * 9; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.beginPath(); g.moveTo(Math.cos(a) * 34, Math.sin(a) * 34); g.lineTo(Math.cos(a) * l * 0.8, Math.sin(a) * l * 0.8); g.stroke(); dot(Math.cos(a) * l, Math.sin(a) * l, 2 + R() * 6); } });
const rock = () => { const g = new THREE.IcosahedronGeometry(0.62, 0), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 0.72 + 0.45 * Math.abs(Math.sin(x * 9.1 + y * 5.3 + z * 7.7)); P.setXYZ(i, x * k, y * k * 0.75, z * k); } g.computeVertexNormals(); return g; };
export class Fx extends Base {
  constructor(scene) {
    super(scene); const lit = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.92, ...o });
    this.pm.material = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(3.2, 3, 2.6) }); this.tm.material = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(4, 3.6, 2.8), transparent: true, opacity: 0.8 });
    const fg = new THREE.PlaneGeometry(0.85, 1.15, 4, 6).rotateX(-Math.PI / 2), P = fg.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getZ(i) ** 2 * 1.6 - P.getX(i) ** 2 * 2.5); fg.computeVertexNormals();
    this.fm = inst(fg, lit({ map: featherTex(), alphaTest: 0.4, side: THREE.DoubleSide }), 420); this.cm = inst(rock(), lit(), 420); this.sm = inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2), lit({ metalness: 0.9, roughness: 0.28 }), 60); scene.add(this.fm, this.cm, this.sm);
    this.dm.geometry = new THREE.PlaneGeometry(2.5, 2.5); this.dm.material = lit({ map: blotTex(), alphaTest: 0.5, roughness: 0.42, polygonOffset: true, polygonOffsetFactor: -2 });
    this.gm.geometry = new THREE.SphereGeometry(0.055, 6, 4).scale(0.75, 0.6, 1.25); this.gm.material = lit({ roughness: 0.6 });
  }
  setItems(state) {
    super.setItems(state); for (const m of this.items.values()) { if (m.userData.real) continue; m.userData.real = true; const t = m.userData.it.type; if (t === 'weapon') { m.material = gunMat(); m.geometry = crease(m.geometry, 0.6); m.scale.setScalar(1.3); } else if (LOOT[t]) { const [g, k] = LOOT[t](models); m.geometry = g; m.material = mat(k); } m.castShadow = false; if (isTrophy(t)) this.beM.opacity = 0.16; }
  }
  // кіптява після вибуху й вибоїни від куль — справжні сліди, а не ляпки
  splat(x, y, z, n, s = 1, c = null) { const t = live.tracks; if (t && c === 0x26241f) return t.soot(x, y - 0.06, z, s); if (t && s < 0.2 && c != null) { COL.set(c); return t.hole(x, y, z, n, [COL.r * 3.4 + 0.02, COL.g * 3.4 + 0.02, COL.b * 3.4 + 0.02], s * 3.2); } super.splat(x, y, z, n, s, c); }
  bomb(b) { super.bomb(b); const o = this.bombs.get(b.id), [g, k] = b.big ? LOOT.nuke() : poop(); o.m.geometry = g; o.m.material = mat(k); }
  setFeeds(list, phase) {
    super.setFeeds(list, phase); this.feeds.forEach((f, i) => { f.m.removeFromParent(); f.p = new Person(list[i].who, i); f.m = f.p.g; f.m.position.set(f.x, f.y, f.z); this.scene.add(f.m); f.ring.material.color.set(0xd9b45a); f.ring.material.opacity *= 0.6; });
    for (let i = 0; i < this.gm.count; i++) this.gm.setColorAt(i, C.set([0xc79a45, 0xb07f32, 0xd8bb7a][i % 3])); if (this.gm.count) this.gm.instanceColor.needsUpdate = true;
   
  }
  update(dt, eye, phys) {
    for (const p of this.p) if (p.flat && (p.fl == null || p.y > p.fl + 0.07)) { p.x += wx.vx * dt * 0.55; p.z += wx.vz * dt * 0.55; } super.update(dt, eye, phys); let f = 0, c = 0, s = 0; const L = this.p, pm = this.pm, move = (to, n, i) => { pm.getMatrixAt(i, m4); to.setMatrixAt(n, m4); pm.getColorAt(i, COL); to.setColorAt(n, COL); pm.setMatrixAt(i, OFF); };
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (p.st) continue; if (p.flat) move(this.fm, f++, i); else if (p.k && s < 60) move(this.sm, s++, i); else move(this.cm, c++, i); }
    this.flush(this.fm, f); this.flush(this.cm, c); this.flush(this.sm, s);
    for (const q of this.feeds) { q.m.position.y = q.y; q.m.rotation.y = Math.sin(q.t * 0.35) * 1.5; q.p.update(dt, q.on, q.next - q.t); }
  }
}

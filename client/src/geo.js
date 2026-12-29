import * as THREE from 'three/webgpu';
import { normalView, positionViewDirection, vec3 } from 'three/tsl';
import { TEAMS } from '../../shared/config.js';
// Уся гра використовує один формат геометрії: position(f32×3) + color(u8×4) + index. Нормалі рахує шейдер (flat shading).
export const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const twoSideMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
// персонажі: світлий контур по краю силуету, щоб не губилися на тлі стін
export const charMat = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
charMat.emissiveNode = vec3(1, 0.95, 0.82).mul(normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1).pow(2.5).mul(0.5));
// обідок кольору команди: своїх і чужих видно здалеку
const teamM = []; export const teamMat = (t) => { if (!t) return charMat; if (!teamM[t]) { const m = (teamM[t] = charMat.clone()), c = new THREE.Color(TEAMS[t].color); m.emissiveNode = vec3(c.r, c.g, c.b).mul(normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1).pow(2.2).mul(0.95).add(0.03)); } return teamM[t]; };
export const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

export function paint(geo, hex, fn) {
  const n = geo.attributes.position.count, c = new Uint8Array(n * 4), base = rgb(hex); for (let i = 0; i < n; i++) { const q = fn ? fn(geo.attributes.position, i, base) : base; c.set([q[0], q[1], q[2], 255], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', geo.attributes.position); g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
  g.setIndex(geo.index ?? new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); return g;
}
export const box = (w, h, d, hex, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);

const v = new THREE.Vector3();
export function merge(parts) { // [{g, m: Matrix4?}]
  let nv = 0, ni = 0; for (const p of parts) { nv += p.g.attributes.position.count; ni += p.g.index.count; }
  const P = new Float32Array(nv * 3), C = new Uint8Array(nv * 4), I = nv < 65535 ? new Uint16Array(ni) : new Uint32Array(ni); let a = 0, b = 0;
  for (const { g, m } of parts) {
    const pos = g.attributes.position, col = g.attributes.color, idx = g.index; for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (m) v.applyMatrix4(m); P[(a + i) * 3] = v.x; P[(a + i) * 3 + 1] = v.y; P[(a + i) * 3 + 2] = v.z; }
    C.set(col.array, a * 4); for (let i = 0; i < idx.count; i++) I[b + i] = idx.array[i] + a; a += pos.count; b += idx.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
export const mat4 = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz));

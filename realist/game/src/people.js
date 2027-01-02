// Люди, що годують голубів: бабуся в хустці й дід у кепці. Гладкі тіла з окремими рукою й головою, щоб сипали зерно й озиралися.
import * as THREE from 'three/webgpu';
import { float, mx_noise_float, positionLocal, vec3 } from 'three/tsl';
const { sin, cos, min, hypot, PI } = Math;
let M; const cloth = () => { if (M) return M; M = new THREE.MeshStandardNodeMaterial({ vertexColors: true }); const p = positionLocal, a = mx_noise_float(p.mul(vec3(60, 60, 60))), b = mx_noise_float(p.mul(7)); M.colorNode = vec3(a.mul(0.13).add(b.mul(0.12)).add(1)); M.roughnessNode = float(0.88).add(a.mul(0.08)); return M; };
let made; export async function loadPeople(url) { // три частини на людину: тіло, рука, голова
  const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), at = 4 + n;
  made = J.map((p) => { const o = { sh: p.sh, hd: p.hd }; for (const k of ['body', 'arm', 'head']) { const { n, i, off } = p[k], g = new THREE.BufferGeometry(), P = new Int16Array(b, at + off, n * 4), F = new Float32Array(n * 3); for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) F[v * 3 + c] = P[v * 4 + c] / 5000; g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, at + off + n * 8, n * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b, at + off + n * 12, n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b, at + off + n * 16, i), 1)); g.computeBoundingSphere(); o[k] = g; } return o; });
}
let blobM, blobG;
export function softBlob() {
    if (!blobG) { const N = 32, d = new Uint8Array(N * N * 4); for (let a = 0; a < N * N; a++) { const r = min(1, hypot((a % N) - 15.5, (a / N | 0) - 15.5) / 15.5); d.set([0, 0, 0, 255 * (1 - r) ** 1.4], a * 4); } const t = new THREE.DataTexture(d, N, N); t.magFilter = THREE.LinearFilter; t.needsUpdate = true; blobG = new THREE.PlaneGeometry(2.3, 2).rotateX(-PI / 2); blobM = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.6, depthWrite: false }); }
    return [blobG, blobM];
}
export class Person {
  constructor(who, i = 0) {
    const k = who ? 1 : 0, S = made[k], one = (g, p = [0, 0, 0]) => { const o = new THREE.Mesh(g, cloth()); o.position.set(...p); o.receiveShadow = true; this.g.add(o); return o; }; this.g = new THREE.Group(); this.g.userData.cast = true; this.t = i * 3.1; this.body = one(S.body); this.arm = one(S.arm, S.sh); this.head = one(S.head, S.hd); this.arm.rotation.order = 'YXZ'; this.y0 = S.hd[1];
    const [G, B] = softBlob(), b = new THREE.Mesh(G, B); b.position.y = 0.04; b.userData.blob = true; this.g.add(b);
  }
  update(dt, on, left) { const t = (this.t += dt); this.w = (this.w ?? 0) + ((on ? 1 : 0) - (this.w ?? 0)) * (1 - Math.exp(-4 * dt)); const w = this.w, s = sin(t * 5.7);
    this.arm.rotation.set(w * (0.18 + s * 0.3) - (1 - w) * 0.35, w * cos(t * 5.7) * 0.4, 0); this.head.rotation.set(-0.12 * w - 0.1 + sin(t * 0.9) * 0.04, sin(t * 0.6) * 0.35, sin(t * 0.43) * 0.05); this.body.rotation.set(sin(t * 1.3) * 0.008, 0, sin(t * 0.8) * 0.012); this.body.scale.set(1, 1 + sin(t * 1.9) * 0.0025, 1); }
}

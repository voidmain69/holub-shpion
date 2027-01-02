import * as THREE from 'three/webgpu';
import { uv, vec3, length, smoothstep, float, sin, atan, uniform } from 'three/tsl';
import { ShahedsView as Base } from 'base:shaheds.js';
import { crease, droneMat, mat } from './stuff.js';
let disc, discM;
export class ShahedsView extends Base {
  sync(state, now) {
    super.sync(state, now); for (const o of this.m.values()) if (!o.real) { o.real = true; const [body, prop] = o.g.children; body.geometry = crease(body.geometry, 0.75); body.material = droneMat(); prop.geometry = crease(prop.geometry, 0.9); prop.material = mat('matte');
      disc ??= new THREE.CircleGeometry(0.62, 40); if (!discM) { const r = length(uv().sub(0.5)).mul(2); discM = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); discM.colorNode = vec3(0.05, 0.05, 0.055); discM.opacityNode = smoothstep(1, 0.9, r).mul(smoothstep(0.08, 0.3, r)).mul(sin(atan(uv().y.sub(0.5), uv().x.sub(0.5)).mul(2).add(r.mul(1.5))).mul(0.14).add(0.24)); } // розмитий пропелер
      const d = new THREE.Mesh(disc, discM); d.position.z = 0.02; d.renderOrder = 5; prop.add(d); }
  }
}

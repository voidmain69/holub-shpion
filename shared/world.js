// Детермінована генерація міста з готових плиток KayKit: сервер і клієнт отримують той самий світ із seed.
import { gridFor } from './config.js';
import LAD from './ladders.json' with { type: 'json' };

export const TILE = 20;
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// B будинок · y двір · a провулок · p зелень · F фонтан · d звалище · s базар
const BLOCKS = {
  downtown: { map: ['BBB', 'ByB', 'BaB'], names: ['Площа Перната', 'Квартал Сизий', 'Вулиця Дахова', 'Провулок Шепоту'] },
  yard:     { map: ['BpB', 'ppp', 'BpB'], names: ['Двір на Голубиній', 'Бабусин двір', 'Двір «Горішок»', 'Двір Трьох Баків'] },
  park:     { map: ['ppp', 'pFp', 'ppp'], names: ['Парк «Крихта»', 'Сквер Агентів', 'Парк Пір’їни'] },
  dump:     { map: ['BdB', 'ddd', 'ddd'], names: ['Звалище №7', 'Склад «Іржа»', 'Полігон «Бляха»'] },
  market:   { map: ['BsB', 'sss', 'Bss'], names: ['Базар «Зернятко»', 'Ринок Насіння', 'Критий ряд'] },
};
const BUILDINGS = 'ABCDEFGH';
const CARS = ['hatchback', 'police', 'sedan', 'stationwagon', 'taxi'];

export function makeWorld(seed, maxPlayers, models, ladders = false) { // ladders — пожежні драбини на дахи, потрібні лише людям
  const R = rng(seed), n = gridFor(maxPlayers), N = n * 4 + 1, half = N * TILE / 2;
  const W = { seed, n, half, objs: [], boxes: [], containers: [], feeds: [], spawns: [], blocks: [], slabs: [], ladders: [] };
  const pick = (a) => a[Math.floor(R() * a.length)];
  const chance = (p) => R() < p;
  const at = (i) => (i - (N - 1) / 2) * TILE;
  let chunk = 0;
  const obj = (m, x, y, z, ry = 0, s = 1) => W.objs.push({ m, x, y, z, ry, s, chunk });
  const box = (x, y, z, w, h, d, color, solid = true) => W.boxes.push({ x, y, z, w, h, d, color, solid, chunk });
  const loot = (type, m, x, y, z, ry = 0, s = 1) => { obj(m, x, y, z, ry, s); W.containers.push({ id: W.containers.length, type, x, y, z }); };
  const Q = Math.PI / 2;

  // --- квартали ---
  const order = ['downtown', 'yard', 'park', 'dump'];
  while (order.length < n * n) order.push(pick(['downtown', 'downtown', 'market', 'yard', 'market', 'park', 'dump']));
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const used = {};
  for (let bj = 0; bj < n; bj++) for (let bi = 0; bi < n; bi++) {
    chunk = bj * n + bi;
    const type = order[chunk], B = BLOCKS[type], rot = Math.floor(R() * 4);
    const cx = at(bi * 4 + 2), cz = at(bj * 4 + 2), k = (used[type] = (used[type] ?? -1) + 1);
    W.blocks.push({ name: B.names[k % B.names.length] + (k >= B.names.length ? ' ' + 'ⅡⅢⅣⅤⅥ'[Math.floor(k / B.names.length) - 1] : ''), type, x: cx, z: cz });
    W.slabs.push({ x: cx, z: cz });
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      let a = i, b = j; for (let r = 0; r < rot; r++) [a, b] = [-b, a];
      tile(B.map[b + 1][a + 1], cx + i * TILE, cz + j * TILE, i, j);
    }
  }

  function tile(c, x, z, i, j) {
    if (c === 'B') {
      const dirs = []; if (i) dirs.push([i, 0]); if (j) dirs.push([0, j]);
      const d = pick(dirs.length ? dirs : [[0, 1]]), ry = Math.atan2(d[0], d[1]), id = 'building_' + pick(BUILDINGS);
      obj(id, x, -1, z, ry); if (ladders && LAD[id]) climb(LAD[id], x, z, ry);
      // задній дворик кожного будинку має бак — це видно на моделі; робимо його справжньою схованкою
      const roof = models[id].roof.slice(), put = [], cs = Math.cos(ry), sn = Math.sin(ry);
      const spot = () => { while (roof.length) { const p = roof.splice(Math.floor(R() * roof.length), 1)[0]; if (put.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) > 3.6 || q[1] !== p[1])) { put.push(p); return { x: x + p[0] * cs + p[2] * sn, y: p[1] - 1, z: z - p[0] * sn + p[2] * cs }; } } return null; };
      let s;
      if (chance(0.6) && (s = spot())) loot('nest', 'nest', s.x, s.y, s.z, R() * 6);
      if (chance(0.55) && (s = spot())) loot('crate', 'box_A', s.x, s.y, s.z, Math.floor(R() * 4) * Q);
      if (chance(0.7) && (s = spot())) obj('ac', s.x, s.y, s.z, Math.floor(R() * 4) * Q);
      if ((s = spot())) W.spawns.push({ x: s.x, y: s.y + 0.1, z: s.z });
      return;
    }
    obj('base', x, -1, z);
    const corner = (q) => ({ x: x + [-7, 7, 7, -7][q] + (R() - 0.5), z: z + [-7, -7, 7, 7][q] + (R() - 0.5) });
    const cs = [0, 1, 2, 3]; for (let q = 3; q > 0; q--) { const w = Math.floor(R() * (q + 1)); [cs[q], cs[w]] = [cs[w], cs[q]]; }
    const next = () => corner(cs.pop());
    const turn = () => Math.floor(R() * 4) * Q;
    let p;
    if (c === 'y' || c === 'a') {
      p = next(); loot('dumpster', 'dumpster', p.x, 0, p.z, turn());
      p = next(); loot('pile', 'bags', p.x, 0, p.z, R() * 6);
      p = next(); obj('pallet', p.x, 0, p.z, turn());
      if (c === 'y') { feed(x, z); p = next(); obj('tree1', p.x, 0, p.z, R() * 6, 0.9); } else { p = next(); loot('bin', 'trashcan', p.x, 0, p.z); wall(x, z); }
    } else if (c === 'p') {
      box(x, 0, z, TILE, 0.08, TILE, chance(0.5) ? 0x7fae57 : 0x78a552, false);
      const nest = chance(0.55);
      p = next(); if (nest) { obj('tree3', p.x, 0, p.z, R() * 6); loot('nest', 'nest', p.x, 6.2, p.z, R() * 6); } else obj('tree4', p.x, 0, p.z, R() * 6);
      p = next(); obj(chance(0.5) ? 'tree1' : 'tree4', p.x, 0, p.z, R() * 6, 0.8 + R() * 0.3);
      p = next(); if (chance(0.6)) loot('bin', 'trashcan', p.x, 0, p.z); else obj('bench', p.x, 0, p.z, turn());
      p = next(); for (let b = -1; b <= 1; b++) obj('bush', p.x + b * 1.7, 0, p.z, 0, 0.9);
      if (i === 0 && j === 0 || chance(0.35)) feed(x, z); else if (chance(0.5)) wall(x, z);
    } else if (c === 'F') {
      box(x, 0, z, TILE, 0.05, TILE, 0xcfc6b4, false);
      obj('fountain', x, 0, z);
      for (let q = 0; q < 4; q++) { p = corner(q); if (q === 2) loot('bin', 'trashcan', p.x, 0, p.z); else obj('bench', p.x, 0, p.z, q % 2 ? Q / 2 : -Q / 2); }
    } else if (c === 'd') {
      const t = turn(); p = next();
      if (chance(0.65)) { const cx = x + Math.sign(p.x - x) * 6.5, cz = z + Math.sign(p.z - z) * 4.5; obj('cargo', cx, 0, cz, 0); if (chance(0.5)) { obj('cargo', cx, 5, cz, 0); } loot('crate', 'box_A', cx, W.objs.at(-1).y + 5, cz + 1, 0); } else obj('tires', p.x, 0, p.z, R() * 6);
      p = next(); loot('dumpster', 'skip', p.x, 0, p.z, t);
      p = next(); loot('pile', 'bags', p.x, 0, p.z, R() * 6, 1.25);
      p = next(); obj('barrel', p.x, 0, p.z); obj('barrel', p.x + 1.5, 0, p.z + 0.6, 2); if (chance(0.5)) obj('tires', p.x - 2, 0, p.z - 2.4, 1);
      if (i === 0 && j === 0) feed(x, z); else if (chance(0.6)) wall(x, z);
    } else if (c === 's') {
      p = next(); obj('stall', p.x, 0, p.z, turn());
      p = next(); obj('stall', p.x, 0, p.z, turn());
      p = next(); loot(chance(0.5) ? 'pile' : 'bin', 'box_B', p.x, 0, p.z, R()); obj('box_A', p.x + 2, 0, p.z, 0.3);
      p = next(); if (chance(0.6)) loot('bin', 'trashcan', p.x, 0, p.z); else obj('pallet', p.x, 0, p.z, 0);
      if (i === 0 && j === 0) feed(x, z); else if (chance(0.5)) wall(x, z);
    }
  }
  // Драбина стоїть упритул до передньої стіни. x, z — де висить людина, ex, ez, ey — куди вона вилазить
  function climb(l, x, z, ry) {
    const cs = Math.round(Math.cos(ry)), sn = Math.round(Math.sin(ry)), at = (a, b) => ({ x: x + a * cs + b * sn, z: z - a * sn + b * cs }), p = at(l.x, l.z + 0.86), e = at(l.x, l.ez), w = at(l.x, l.z + 0.1), side = cs !== 0, thin = (q, y, a, h, b, c) => { box(q.x, y, q.z, side ? a : b, h, side ? b : a, c, false); W.boxes.at(-1).thin = true; };
    W.ladders.push({ x: p.x, z: p.z, y: 0, top: l.top, nx: sn, nz: cs, ex: e.x, ez: e.z, ey: l.ey });
    for (const s of [-0.5, 0.5]) { thin(at(l.x + s, l.z + 0.1), 0, 0.11, l.top + 1.1, 0.11, 0xd8432f); thin(at(l.x + s, l.z - 0.45), l.top + 1, 0.11, 0.11, 1.1, 0xd8432f); }
    for (let y = 0.45; y < l.top + 0.4; y += 0.62) thin(w, y, 0.95, 0.08, 0.08, 0xf2ede2);
  }
  function feed(x, z) { W.feeds.push({ x, y: 0, z }); }
  function wall(x, z) { // низька стінка посеред двору — укриття для стрільби з-за рогу
    const v = chance(0.5), o = (R() - 0.5) * 4;
    box(x + (v ? o : 0), 0, z + (v ? 0 : o), v ? 0.8 : 6, 2.6, v ? 6 : 0.8, pick([0xb9a88f, 0x9aa3a8, 0xa8705a]));
  }

  // --- вулиці ---
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const rx = i % 4 === 0, rz = j % 4 === 0; if (!rx && !rz) continue;
    chunk = Math.min(n - 1, i >> 2) + Math.min(n - 1, j >> 2) * n;
    const x = at(i), z = at(j);
    if (rx && rz) {
      const L = i === 0, r = i === N - 1, T = j === 0, b = j === N - 1, e = L + r + T + b;
      // tsplit закритий із −X; corner відкритий на +X і +Z
      if (!e) obj('road_junction', x, -1, z);
      else if (e === 1) obj('road_tsplit', x, -1, z, L ? 0 : r ? Math.PI : T ? -Q : Q);
      else obj('road_corner', x, -1, z, L && T ? 0 : L && b ? Q : r && b ? Math.PI : -Q);
      obj('trafficlight_A', x + (r ? -9.6 : 9.6), 0, z + (b ? -9.6 : 9.6), R() < 0.5 ? 0 : Q);
      continue;
    }
    const along = rx ? 0 : Q; // пряма дорога тягнеться вздовж Z
    const mid = (rx ? j : i) % 4 === 2;
    obj(mid && chance(0.6) ? 'road_straight_crossing' : 'road_straight', x, -1, z, along);
    const side = chance(0.5) ? 1 : -1, put = (lat, lon) => (rx ? [x + lat, z + lon] : [x + lon, z + lat]);
    if (!mid) { const [a, b] = put(side * 9.6, 0); obj('streetlight', a, 0, b, rx ? (side > 0 ? 0 : Math.PI) : (side > 0 ? -Q : Q)); }
    if (!mid && chance(0.6)) { const s = chance(0.5) ? 1 : -1, [a, b] = put(s * 6.6, (R() - 0.5) * 6); obj('car_' + pick(CARS), a, -0.3, b, along + (s > 0 ? Math.PI : 0)); }
    if (mid) { const [a, b] = put(-side * 9.2, 5); if (chance(0.5)) loot('bin', 'trashcan', a, 0, b); W.spawns.push({ x, y: -0.2, z }); }
  }
  return W;
}

export const blockAt = (W, x, z) => {
  const s = TILE * 4, i = Math.floor((x + W.half - TILE / 2) / s), j = Math.floor((z + W.half - TILE / 2) / s);
  return i < 0 || j < 0 || i >= W.n || j >= W.n ? -1 : j * W.n + i;
};

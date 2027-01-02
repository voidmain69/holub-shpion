import { schema, t } from '@colyseus/schema';

export const Bird = schema({
  name: t.string(), skin: t.uint8(), hat: t.uint8(), hero: t.uint8(), human: t.uint8(), bot: t.boolean(), team: t.uint8(), place: t.uint8(), wins: t.uint8(),
  x: t.float32(), y: t.float32(), z: t.float32(), yaw: t.float32(), pitch: t.float32(), byaw: t.float32(),
  flags: t.uint32(), weapon: t.uint8(), mods: t.uint16(),
  kills: t.uint16(), deaths: t.uint16(),
}, 'Bird');
export const Item = schema({ type: t.string(), sub: t.uint8(), x: t.float32(), y: t.float32(), z: t.float32() }, 'Item');
export const Feed = schema({ x: t.float32(), y: t.float32(), z: t.float32(), who: t.uint8() }, 'Feed');
export const Shahed = schema({ x: t.float32(), y: t.float32(), z: t.float32(), yaw: t.float32(), pitch: t.float32(), dive: t.boolean(), tx: t.float32(), ty: t.float32(), tz: t.float32(), hp: t.uint8() }, 'Shahed');
export const Cat = schema({ x: t.float32(), y: t.float32(), z: t.float32(), yaw: t.float32(), mode: t.uint8(), skin: t.uint8(), hp: t.uint8() }, 'Cat');
export const Rat = schema({ x: t.float32(), y: t.float32(), z: t.float32(), yaw: t.float32(), mode: t.uint8(), skin: t.uint8() }, 'Rat');
export const Zone = schema({ kind: t.uint8(), x: t.float32(), y: t.float32(), z: t.float32(), r: t.float32() }, 'Zone'); // 1 — приманка, 2 — газ
export const GameState = schema({
  now: t.float64(), seed: t.uint32(), maxPlayers: t.uint8(), title: t.string(), mode: t.string(), level: t.string(), folk: t.boolean(), scoreA: t.uint16(), scoreB: t.uint16(), startAt: t.float64(), win: t.string(), code: t.string(), secret: t.boolean(),
  phase: t.string(), endsAt: t.float64(), zone: t.float32(),
  feedPhase: t.string(), feedAt: t.float64(), feeds: t.array(Feed),
  birds: t.map(Bird), items: t.map(Item), empty: t.map('boolean'), shaheds: t.map(Shahed), cats: t.map(Cat), rats: t.map(Rat), zones: t.map(Zone),
}, 'GameState');

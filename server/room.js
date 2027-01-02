import { Room, matchMaker } from '@colyseus/core';
import { GameState } from './state.js';
import { Game } from './game.js';
import { VoiceRelay } from './voice.js';
import { LIMITS, RULES, MODES, LEVELS, EXTRAS, hasPeople } from '../shared/config.js';

const ACTS = new Set(['fire', 'skill', 'bomb', 'melee', 'slide', 'boost']); // хто діє, той не в меню
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
const int = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : d);

export class PigeonRoom extends Room {
  async onCreate(o = {}) {
    let code; do code = newCode(); while ((await matchMaker.query({ roomId: code })).length); this.roomId = code;
    const max = int(o.maxPlayers, LIMITS.min, LIMITS.max, 8), minutes = LIMITS.minutes.includes(+o.minutes) ? +o.minutes : 10, bots = int(o.bots, 0, LIMITS.bots, 0), secret = !!o.secret, mode = Object.hasOwn(MODES, o.mode) ? o.mode : 'dm';
    const level = Object.hasOwn(LEVELS, o.level) ? o.level : 'normal', on = {}; for (const k in EXTRAS) on[k] = typeof o[k] === 'boolean' ? o[k] : EXTRAS[k].on; on.people = hasPeople(mode, on.people);
    const title = String(o.title ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 24) || 'Явка ' + code;
    this.maxClients = max; this.maxMessagesPerSecond = 180; this.voice = new VoiceRelay(); this.patchRate = null; this.sent = new Map();
    const s = new GameState(); s.title = title; s.code = code; s.secret = secret; s.now = 0; this.state = s;
    this.game = new Game(s, { maxPlayers: max, minutes, bots, mode, level, ...on }, { emit: (t, m) => this.broadcast(t, m), tell: (id, t, m) => this.clients.getById(id)?.send(t, m) });
    await this.setMatchmaking({ metadata: { title, minutes, bots, mode, level, ...on }, private: false, unlisted: secret });

    const hear = (type, fn) => this.onMessage(type, (c, m) => { const p = this.game.p.get(c.sessionId); if (!p) return; if (ACTS.has(type)) p.away = false; fn(p, m); });
    hear('away', (p, m) => this.game.setAway(p, !!m)); hear('m', (p, m) => this.game.onMove(p, m));
    hear('fire', (p, m) => this.game.fire(p, m?.d, m?.t, m?.k)); hear('skill', (p, m) => this.game.people.skill(p, m)); hear('wriggle', (p) => this.game.people.wriggle(p));
    hear('reload', (p) => this.game.reload(p)); hear('slot', (p, m) => this.game.select(p, m | 0));
    hear('bomb', (p) => this.game.bomb(p)); hear('melee', (p) => this.game.melee(p)); hear('slide', (p) => this.game.slide(p)); hear('boost', (p) => this.game.boost(p)); hear('heal', (p) => this.game.heal(p));
    hear('use', (p, m) => this.game.startUse(p, m)); hear('take', (p, m) => this.game.take(p, m)); hear('team', (p) => this.game.switchTeam(p)); hear('tune', (p, m) => this.game.tune(p, m?.slot, m?.mod));
    this.onMessage('ready', (c) => { this.sent.delete(c.sessionId); const p = this.game.p.get(c.sessionId); if (p) c.send('spawn', { epoch: p.epoch, x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.s.yaw }); });
    this.onMessageBytes('v', (c, b) => { if (this.game.p.has(c.sessionId)) this.voice.relay(c.sessionId, b, this.clients, performance.now(), (id) => { const a = this.game.p.get(c.sessionId), b = this.game.p.get(id); return !a?.s.team || a.s.team === b?.s.team; }); }); // у командному режимі чують лише свої
    this.onMessage('deaf', (c, m) => { if (m) this.voice.deaf.add(c.sessionId); else this.voice.deaf.delete(c.sessionId); });
    let last = performance.now();
    this.setTimestep(() => {
      const t = performance.now(); this.game.tick(Math.min(t - last, 250)); last = t; // clock.deltaTime обнуляється й поза цим циклом
      for (const c of this.clients) { const p = this.game.p.get(c.sessionId); if (!p) continue; const v = this.game.view(p), k = JSON.stringify(v); if (this.sent.get(c.sessionId) !== k) { this.sent.set(c.sessionId, k); c.send('me', v); } }
      this.broadcastPatch();
    }, RULES.tickMs);
  }
  onJoin(client, o) { this.game.setAway(this.game.join(client.sessionId, o ?? {}), true); } // доки гра в нього завантажується, він під захистом
  onDrop(client) { this.allowReconnection(client, RULES.rejoinS).catch(() => {}); } // короткий обрив: місце, рахунок і зброя чекають гравця
  onLeave(client) { this.sent.delete(client.sessionId); this.voice.leave(client.sessionId); this.game.leave(client.sessionId); }
  onDispose() { this.game?.dispose(); }
}

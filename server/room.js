import { Room, matchMaker } from '@colyseus/core';
import { GameState } from './state.js';
import { Game } from './game.js';
import { VoiceRelay } from './voice.js';
import { LIMITS, RULES, MODES } from '../shared/config.js';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
const int = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : d);

export class PigeonRoom extends Room {
  async onCreate(o = {}) {
    let code; do code = newCode(); while ((await matchMaker.query({ roomId: code })).length); this.roomId = code;
    const max = int(o.maxPlayers, LIMITS.min, LIMITS.max, 8), minutes = LIMITS.minutes.includes(+o.minutes) ? +o.minutes : 10, bots = int(o.bots, 0, LIMITS.bots, 0), secret = !!o.secret, mode = Object.hasOwn(MODES, o.mode) ? o.mode : 'dm';
    const title = String(o.title ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 24) || 'Явка ' + code;
    this.maxClients = max; this.maxMessagesPerSecond = 180; this.voice = new VoiceRelay(); this.patchRate = null; this.sent = new Map();
    const s = new GameState(); s.title = title; s.code = code; s.secret = secret; s.now = 0; this.state = s;
    this.game = new Game(s, { maxPlayers: max, minutes, bots, mode }, { emit: (t, m) => this.broadcast(t, m), tell: (id, t, m) => this.clients.getById(id)?.send(t, m) });
    await this.setMatchmaking({ metadata: { title, minutes, bots, mode }, private: false, unlisted: secret });

    const on = (type, fn) => this.onMessage(type, (c, m) => { const p = this.game.p.get(c.sessionId); if (p) fn(p, m); });
    on('m', (p, m) => this.game.onMove(p, m));
    on('fire', (p, m) => this.game.fire(p, m?.d, m?.t));
    on('reload', (p) => this.game.reload(p)); on('slot', (p, m) => this.game.select(p, m | 0));
    on('bomb', (p) => this.game.bomb(p)); on('melee', (p) => this.game.melee(p)); on('slide', (p) => this.game.slide(p)); on('boost', (p) => this.game.boost(p)); on('heal', (p) => this.game.heal(p));
    on('use', (p, m) => this.game.startUse(p, m)); on('take', (p, m) => this.game.take(p, m)); on('team', (p) => this.game.switchTeam(p)); on('tune', (p, m) => this.game.tune(p, m?.slot, m?.mod));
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
  onJoin(client, o) { this.game.join(client.sessionId, o ?? {}); }
  onDrop(client) { this.allowReconnection(client, RULES.rejoinS).catch(() => {}); } // короткий обрив: місце, рахунок і зброя чекають гравця
  onLeave(client) { this.sent.delete(client.sessionId); this.voice.leave(client.sessionId); this.game.leave(client.sessionId); }
  onDispose() { this.game?.dispose(); }
}

// Голос: сервер лише пересилає стиснуті пакети Opus тим, хто в кімнаті. Нічого не зберігає й не розкодовує.
export const VOICE = { maxBytes: 600, perSec: 60, backlog: 48 * 1024 };

export class VoiceRelay {
  constructor() { this.rate = new Map(); this.deaf = new Set(); }
  // from — id мовця, clients — [{ sessionId, sendBytes, ref }]; повертає, скільком переслано
  relay(from, data, clients, now, hears = () => true) { // hears — чи чує цей гравець мовця
    if (!(data instanceof Uint8Array) || data.length < 2 || data.length > VOICE.maxBytes) return 0;
    let r = this.rate.get(from); if (!r || now - r.t >= 1000) this.rate.set(from, (r = { t: now, n: 0 })); if (++r.n > VOICE.perSec) return 0;
    const id = Buffer.from(from, 'latin1'), out = new Uint8Array(1 + id.length + data.length); out[0] = id.length; out.set(id, 1); out.set(data, 1 + id.length); let n = 0;
    // у кого черга вже забита, тому голос пропускаємо: гра важливіша за запізнілий звук
    for (const c of clients) if (c.sessionId !== from && hears(c.sessionId) && !this.deaf.has(c.sessionId) && !((c.ref?.bufferedAmount ?? 0) > VOICE.backlog)) { c.sendBytes('v', out); n++; }
    return n;
  }
  leave(id) { this.rate.delete(id); this.deaf.delete(id); }
}

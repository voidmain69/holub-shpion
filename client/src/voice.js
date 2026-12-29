// Голосовий чат: мікрофон → Opus (WebCodecs) → сервер гри → динаміки інших. Без сторонніх сервісів.
import { $ } from './hud.js';
import { keys } from './controls.js';
const SR = 48000, LEAD = 0.12, MAXLAG = 0.7; // запас від ривків мережі та найбільше відставання, с
const get = (k, d) => localStorage.getItem('hs.' + k) ?? d, put = (k, v) => localStorage.setItem('hs.' + k, v);
const MODES = { ptt: 'Утримувати B', open: 'Завжди чути мене', off: 'Не чути нікого' };
export const canTalk = () => !!(globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia && globalThis.AudioEncoder && globalThis.AudioWorkletNode), canHear = () => !!globalThis.AudioDecoder;

export class Voice {
  constructor(room, birds) {
    this.room = room; this.birds = birds; this.who = new Map(); this.muted = new Set(); this.down = false; this.tail = 0; this.hot = 0; this.level = 0; this.state = 'idle'; this.key = '';
    this.mode = MODES[get('voice', 'ptt')] ? get('voice', 'ptt') : 'ptt'; if (this.mode === 'open') this.mode = 'ptt'; // відкритий мікрофон вмикається щоразу свідомо
    this.vol = +get('voiceVol', 1); room.onMessage('v', (b) => this.receive(b)); if (this.mode === 'off') room.send('deaf', true);
    $('#vVol').value = this.vol; $('#vVol').oninput = (e) => { this.vol = +e.target.value; put('voiceVol', this.vol); if (this.out) this.out.gain.value = this.vol; };
    $('#vModes').replaceChildren(...Object.entries(MODES).map(([k, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.k = k; b.onclick = () => this.setMode(k); return b; })); $('#vMic').onclick = () => (this.mic ? this.stopMic() : this.startMic()); this.unwatch = keys.watch(() => this.draw());
  }
  audio() { if (!this.ctx) { this.ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' }); this.out = this.ctx.createGain(); this.out.gain.value = this.vol; this.out.connect(this.ctx.destination); } if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return this.ctx; }
  setMode(m) { const was = this.mode; this.mode = m; put('voice', m === 'open' ? 'ptt' : m); this.down = false; this.tail = this.hot = 0; if (m === 'off') { this.stopMic(); for (const p of this.who.values()) this.drop(p); this.who.clear(); } if ((m === 'off') !== (was === 'off')) this.room.send('deaf', m === 'off'); if (m === 'open' && !this.mic) this.startMic(); this.draw(); }
  // клавіша розмови; перше натискання просить дозвіл на мікрофон
  talk(on) { if (this.mode !== 'ptt') return; if (this.down && !on) this.tail = performance.now() + 220; this.down = on; if (on && !this.mic && this.state !== 'asking') this.startMic(); }

  async startMic() {
    if (this.mic || this.state === 'asking') return; if (!canTalk()) { this.state = 'none'; this.draw(); return; } if (this.mode === 'off') this.setMode('ptt'); this.state = 'asking'; this.draw(); let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); const ctx = this.audio(); await ctx.audioWorklet.addModule('/mic.js');
      if (this.gone || this.mode === 'off') { for (const t of stream.getTracks()) t.stop(); this.state = 'idle'; this.draw(); return; }
      const cfg = { codec: 'opus', sampleRate: SR, numberOfChannels: 1, bitrate: 24000, opus: { application: 'voip', frameDuration: 40000 } }, enc = new AudioEncoder({ output: (c) => this.sendChunk(c), error: (e) => { console.warn('voice', e); this.stopMic(); this.state = 'fail'; this.draw(); } }); enc.configure(cfg);
      const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }); node.port.onmessage = (e) => this.frame(e.data); src.connect(node);
      stream.getTracks()[0].onended = () => { this.stopMic(); this.state = 'fail'; this.draw(); }; this.mic = { stream, src, node, enc, ts: 0 }; this.state = 'on';
    } catch (e) { for (const t of stream?.getTracks() ?? []) t.stop(); console.warn('voice', e); this.state = e.name === 'NotAllowedError' ? 'denied' : e.name === 'NotFoundError' ? 'nomic' : 'fail'; }
    this.draw();
  }
  stopMic() { const m = this.mic; this.mic = null; this.down = false; this.tail = this.hot = 0; if (this.mode === 'open') this.mode = 'ptt'; if (m) { m.node.port.onmessage = null; m.src.disconnect(); for (const t of m.stream.getTracks()) { t.onended = null; t.stop(); } if (m.enc.state !== 'closed') m.enc.close(); } this.state = 'idle'; this.draw(); }
  get live() { const t = performance.now(); return !!this.mic && (this.mode === 'open' ? t < this.hot : this.mode === 'ptt' && (this.down || t < this.tail)); }
  frame(pcm) {
    const m = this.mic; if (!m) return; let s = 0; for (let i = 0; i < pcm.length; i++) s += pcm[i] * pcm[i]; this.level = Math.sqrt(s / pcm.length); if (this.mode === 'open' && this.level > 0.012) this.hot = performance.now() + 450; // у тиші нічого не передаємо
    if (!this.live || m.enc.encodeQueueSize > 8) return; const d = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: pcm.length, numberOfChannels: 1, timestamp: m.ts, data: pcm }); m.ts += pcm.length / SR * 1e6; m.enc.encode(d); d.close();
  }
  sendChunk(c) { if (this.gone || !this.room.connection?.isOpen || c.byteLength > 600) return; const b = new Uint8Array(c.byteLength); c.copyTo(b); this.room.sendBytes('v', b); this.sent = (this.sent ?? 0) + 1; }

  receive(b) {
    if (this.gone || this.mode === 'off' || !canHear() || b.length < 4) return; const n = b[0], id = String.fromCharCode(...b.subarray(1, 1 + n)), data = b.slice(1 + n); if (this.muted.has(id)) return;
    let p = this.who.get(id); if (!p) this.who.set(id, (p = { next: 0, ts: 0, until: 0, got: 0, peak: 0 }));
    if (!p.dec || p.dec.state === 'closed') { p.dec = new AudioDecoder({ output: (d) => this.playData(p, d), error: (e) => console.warn('voice', e) }); p.dec.configure({ codec: 'opus', sampleRate: SR, numberOfChannels: 1 }); }
    p.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: (p.ts += 40000), data }));
  }
  playData(p, d) {
    const ctx = this.audio(), n = d.numberOfFrames, buf = ctx.createBuffer(1, n, d.sampleRate), pcm = buf.getChannelData(0); d.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' }); d.close(); if (this.gone) return;
    const t = ctx.currentTime; if (p.next < t + 0.01) p.next = t + LEAD; else if (p.next > t + MAXLAG) return; const s = ctx.createBufferSource(); s.buffer = buf; s.connect(this.out); s.start(p.next); p.next += buf.duration; p.until = performance.now() + (p.next - t) * 1000; p.got++; let k = 0; for (let i = 0; i < n; i += 8) k = Math.max(k, Math.abs(pcm[i])); p.peak = Math.max(p.peak, k);
  }
  drop(p) { if (p.dec && p.dec.state !== 'closed') p.dec.close(); }

  // щокадру: хто говорить (на екрані) і список гравців (у паузі)
  update() {
    const t = performance.now(), b = this.birds(), L = []; for (const [id, p] of this.who) { if (!b.has(id)) { this.drop(p); this.who.delete(id); this.muted.delete(id); } else if (t < p.until) L.push(b.get(id).name); }
    const me = this.live ? 'Ти в ефірі' : this.down && this.state === 'asking' ? 'Дозволь мікрофон у браузері' : this.down && this.state !== 'on' ? this.note() : this.mode === 'open' && this.mic ? 'Мікрофон увімкнено' : '', k = me + '|' + L.join('|');
    if (k !== this.key) { this.key = k; $('#talk').replaceChildren(...[[me, this.live ? 'me on' : 'me'], ...L.slice(0, 5).map((n) => [n, 'on'])].filter(([n]) => n).map(([n, c]) => { const e = document.createElement('div'); e.className = c; e.textContent = n; return e; })); }
    if (!$('#pause').hidden) { const H = [...b.entries()].filter(([id, s]) => !s.bot && id !== this.room.sessionId), q = H.map(([id, s]) => id + s.name + this.muted.has(id)).join(); if (q !== this.pk) { this.pk = q; $('#vWho').replaceChildren(...(H.length ? [] : ['Інших людей у кімнаті поки немає.']), ...H.map(([id, s]) => { const r = document.createElement('div'), n = document.createElement('span'), e = document.createElement('button'), off = this.muted.has(id); n.textContent = s.name; e.type = 'button'; e.ariaPressed = off; e.ariaLabel = `${off ? 'Увімкнути' : 'Заглушити'} ${s.name}`; e.textContent = off ? 'Увімкнути' : 'Заглушити'; r.append(n, e); e.onclick = () => { if (off) this.muted.delete(id); else this.muted.add(id); }; return r; })); } }
  }
  note() { return !canTalk() ? (globalThis.isSecureContext ? 'Цей браузер не підтримує голосовий чат, онови його' : 'Голос працює лише за https-посиланням або на localhost') : { idle: this.mode === 'off' ? 'Голосовий чат вимкнено' : `Мікрофон вимкнено. Натисни ${keys.name('talk')} у грі або кнопку тут`, asking: 'Дозволь мікрофон у вікні браузера', on: this.mode === 'open' ? 'Мікрофон увімкнено: тебе чує вся кімната' : `Мікрофон готовий: утримуй ${keys.name('talk')} і говори`, denied: 'Браузер заборонив мікрофон. Дозволь його біля адреси сторінки', nomic: 'Мікрофон не знайдено', none: 'Голос тут недоступний', fail: 'Мікрофон не запустився. Можливо, його зайняла інша програма' }[this.state]; }
  draw() { $('#vNote').textContent = this.note(); $('#vMic').textContent = this.mic ? 'Вимкнути мікрофон' : 'Увімкнути мікрофон'; $('#vMic').disabled = !canTalk() || this.state === 'asking'; for (const b of $('#vModes').children) { b.ariaPressed = b.dataset.k === this.mode; if (b.dataset.k === 'ptt') b.textContent = `Утримувати ${keys.name('talk')}`; } }
  dispose() { this.unwatch(); this.stopMic(); this.gone = true; for (const p of this.who.values()) this.drop(p); this.who.clear(); this.ctx?.close().catch(() => {}); $('#talk').replaceChildren(); $('#vWho').replaceChildren(); }
}

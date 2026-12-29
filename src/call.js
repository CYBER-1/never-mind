// The call to Sign-Speak (docs.sign-speak.com/guides/realtime): the camera and the microphone go
// out over WebRTC, signs and speech come back as text on a data channel. The key only opens the
// call. After that the page works with a secret that is good for one minute and one call.

import { Clock } from './clock.js';

const HOME = 'https://api.sign-speak.com/v1', BETA = 'slr-continuous, sign-activity-detection', QUICK = 'iris.5.glimpse', SURE = 'iris.5.glance';

const TROUBLE = {
  401: 'Sign-Speak does not know this key. Check it in the settings.', 402: 'The credit of this Sign-Speak account is used up.', 403: 'This key may not open a call.',
  429: 'Sign-Speak is busy. The page will try again in a moment.',
};

export class Call {
  // table: the model that gets the words. now: the page's clock in seconds.
  constructor({ key, home = HOME, table, now, clock = new Clock(), names = [], onState = () => {}, onTrouble = () => {} }) {
    Object.assign(this, { key, home, table, now, clock, names, onState, onTrouble });
    this.said = new Map();
    this.count = 0;
    this.tries = 0;
    this.story = [];
    this.many = {};
  }

  // What happened on the line, for finding out why a call failed. No key gets in, and no word of what was said.
  tell(what) {
    this.since ??= performance.now();
    this.story.push(`${((performance.now() - this.since) / 1000).toFixed(2).padStart(8)} s  ${what}`);
    if (this.story.length > 500) this.story.splice(60, 1);
  }

  get log() {
    return ['Never Mind, the line to Sign-Speak (no words, no key)', navigator.userAgent, '', ...this.story, '', 'Events:', ...Object.entries(this.many).map(([type, n]) => `${String(n).padStart(6)} × ${type}`)].join('\n');
  }

  async ask(path, { method = 'POST', body, type = 'application/json', key = this.key, more = {} } = {}) {
    const url = path.startsWith('http') ? path : this.home + path, what = `${method} ${new URL(url).pathname.replace(/(calls\/).+/, '$1…')}`;
    const r = await fetch(url, { method, body: type === 'application/json' && body ? JSON.stringify(body) : body, headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': type } : {}), ...more } })
      .catch((e) => { this.tell(`${what}: no answer (${e.message})`); throw new Error('Sign-Speak could not be reached. Is this device online?'); });
    this.tell(`${what}: ${r.status}`);
    if (!r.ok) {
      const says = await r.text().catch(() => '');
      this.tell(`  ${says.slice(0, 400)}`);
      throw Object.assign(new Error(TROUBLE[r.status] ?? `Sign-Speak answered with an error (${r.status}).`), { status: r.status, says });
    }
    return r;
  }

  session() {
    return {
      modalities: ['slr', 'asr'],
      slr: { model: SURE, fps: 30, interim: { model: QUICK, rate_hz: 3 }, continuous: true, eagerness: 'balanced', sign_activity_detection: { enabled: true, autotrigger: true } },
      asr: this.names.length ? { hint: `A family at dinner. Names: ${this.names.join(', ')}.` } : {},
    };
  }

  // stream: one camera, one microphone
  async open(stream) {
    this.stream = stream;
    this.onState('calling');
    const pass = await (await this.ask('/realtime/client_secrets', { body: { session: this.session(), expires_after_seconds: 60 }, more: { 'Sign-Speak-Beta': BETA } })).json();
    const secret = pass.client_secret.value, pc = this.pc = new RTCPeerConnection({ iceServers: pass.ice_servers ?? [] });
    this.secret = secret;
    this.line = pc.createDataChannel('sign-speak-events');
    this.line.onopen = () => this.tell('the channel for events is open');
    this.line.onmessage = ({ data }) => { try { this.hear(JSON.parse(data)); } catch (e) { console.warn('not understood:', e); } };
    const [sound] = stream.getAudioTracks(), [picture] = stream.getVideoTracks();
    if (sound) pc.addTransceiver(sound, { direction: 'sendonly', streams: [stream] }); else pc.addTransceiver('audio', { direction: 'recvonly' });
    if (picture) pc.addTransceiver(picture, { direction: 'sendonly', streams: [stream] });

    // Ways to reach this device are found one by one. The ones found before the call has an address wait.
    const found = [];
    let address = null;
    const tell = async (c) => {
      const kind = c?.sdpMid === '1' || c?.sdpMLineIndex === 1 ? 'video' : 'audio', ice = pc.localDescription.sdp.match(/a=ice-ufrag:\S+\r?\na=ice-pwd:\S+/)?.[0] ?? '';
      const lines = [ice, `m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${c?.sdpMid ?? '0'}`, c?.candidate ? `a=${c.candidate}` : 'a=end-of-candidates'].filter(Boolean);
      await this.ask(address, { method: 'PATCH', body: `${lines.join('\r\n')}\r\n`, type: 'application/trickle-ice-sdpfrag', key: secret }).catch((e) => console.warn('candidate:', e.message));
    };
    pc.onicecandidate = ({ candidate }) => { if (address) tell(candidate); else found.push(candidate); };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      this.tell(`connection ${pc.connectionState}`);
      if (pc.connectionState === 'connected') { this.tries = 0; this.onState('open'); }
      if (pc.connectionState === 'failed') this.again('The line to Sign-Speak broke.');
    };
    await pc.setLocalDescription(await pc.createOffer());
    const r = await this.ask('/realtime/calls', { body: pc.localDescription.sdp, type: 'application/sdp', key: secret });
    address = this.address = new URL(r.headers.get('Location') ?? '', `${this.home}/realtime/calls`).href;
    await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
    found.splice(0).forEach(tell);
  }

  async again(why) {
    this.close(false);
    if (++this.tries > 4) { this.onState('closed'); this.onTrouble(why); return; }
    this.onState('calling');
    await new Promise((go) => { setTimeout(go, 700 * 2 ** this.tries); });
    if (this.over) return;
    this.clock.said = []; this.clock.guess = undefined; this.clock.shift = null;
    this.round = (this.round ?? 0) + 1;                                       // the new call counts its sentences from the beginning
    await this.open(this.stream).catch((e) => (e.status && e.status !== 429 && e.status < 500 ? (this.onState('closed'), this.onTrouble(e.message)) : this.again(e.message)));
  }

  send(type, more = {}) { if (this.line?.readyState === 'open') this.line.send(JSON.stringify({ type, event_id: `e${++this.count}`, ...more })); }

  // ---------------------------------------------------------------- what comes back

  hear(e) {
    const { table } = this, now = this.now(), [what, , stage] = e.type.split('.');
    this.jot(e, stage);
    if (what === 'asr' && e.type.startsWith('asr.transcript')) return this.speech(e, stage === 'done', now);
    if (what === 'slr' && e.type.startsWith('slr.transcript')) return this.signs(e, stage === 'done', now);
    if (e.type === 'sign_activity_detection.activity') return table.signing(e.state === 'signing', now);
    if (e.type === 'session.waiting') return this.onState('waiting', e.queue_position);
    if (e.type === 'session.admitted') return this.onState('open');
    if (e.type === 'session.ended') {
      if (e.reason === 'hung_up') return this.onState('closed');
      if (e.reason === 'quota_exceeded') { this.close(false); this.onState('closed'); return this.onTrouble('The credit of this Sign-Speak key is used up.'); }
      return this.again(e.reason === 'expired' ? 'The call had reached its longest time.' : 'Sign-Speak ended the call.');
    }
    if (e.type === 'error') { console.warn('Sign-Speak:', e); if (e.fatal ?? e.error?.fatal) this.again(e.message ?? e.error?.message ?? 'Sign-Speak ended the call.'); }
    return undefined;
  }

  // Every kind of event once, every end of a sentence, and everything that isn't speech or signs
  jot(e, stage) {
    const n = this.many[e.type] = (this.many[e.type] ?? 0) + 1;
    if (n > 1 && stage === 'delta') return;
    if (!e.type.includes('.transcript.')) return this.tell(`${e.type} ${JSON.stringify({ ...e, type: undefined, text: undefined }).slice(0, 300)}`);
    const pieces = (e.segments ?? []).map((s) => `${s.start ?? '?'}–${s.end ?? '?'} ${s.status ?? ''}`.trim()).join(', ');
    return this.tell(`${e.type} ${e.model ?? ''} ${e.text?.length ?? 0} letters [${pieces}]`);
  }

  // Speech comes in pieces with times of their own. Each piece goes to the one whose voice it is.
  speech(e, done, now) {
    if (this.muted) return;
    const pieces = e.segments?.length ? e.segments : [{ id: 'all', text: e.text, status: done ? 'final' : 'tentative' }];
    for (const s of pieces) {
      if (!s.text?.trim()) continue;
      const id = `${this.round ?? 0}-${e.item_id}-${s.id}`, final = done || s.status === 'final', old = this.said.get(id) ?? { came: now };
      if (final && !old.final && s.end > s.start) this.clock.add(s.start, s.end, now);
      const from = s.end > s.start ? this.clock.ours(s.start) : old.came - 0.8, to = s.end > s.start ? this.clock.ours(s.end) : now - 0.3;
      const live = final ? null : this.table.voice(from, now);
      this.table.heard({ id, from: Math.min(from, now), to: Math.min(to, now), text: s.text, final, who: old.who ?? live }, now);
      if (final && !old.final) this.whose?.(id, from, to);
      this.said.set(id, { ...old, final: old.final || final, from, to });
    }
  }

  // Signs come twice: a quick reading first, then the careful one that replaces it.
  signs(e, done, now) {
    const text = e.text ?? e.segments?.map((s) => s.text).join(' ') ?? '', careful = e.model !== QUICK, s = (this.signed ??= {});
    if (s.item !== e.item_id) Object.assign(s, { item: e.item_id, text: '', careful: false });
    if (!careful && s.careful && text.length < s.text.length + 4) return;
    Object.assign(s, { text, careful: s.careful || careful, segments: careful ? e.segments : s.segments });
    this.table.signed(text, done && careful, now);
  }

  // ---------------------------------------------------------------- what goes out

  // Says the guest's words. The microphone must not take them for one more person at the table.
  async speak(text, play, voice = 'default-female') {
    const r = await this.ask('/audio/speech', { body: { model: 'tts.1', input: text.slice(0, 4096), voice } });
    const sound = await r.arrayBuffer();
    this.send('asr.mute'); this.muted = true;
    try { await play(sound); } finally { setTimeout(() => { this.send('asr.unmute'); this.muted = false; }, 350); }
  }

  // The guest corrected their own line. Sign-Speak learns from it, if the guest allows that.
  correct(correction) {
    for (const s of this.signed?.segments ?? []) this.ask('/feedback', { body: { segment_id: s.id, rating: 'bad', ...(this.signed.segments.length === 1 ? { correction } : {}) } }).catch(() => {});
  }

  close(forGood = true) {
    if (forGood) this.over = true;
    const { pc, address, secret } = this;
    this.pc = null;
    pc?.close();
    if (address) this.ask(address, { method: 'DELETE', key: secret }).catch(() => {});
    this.address = null;
  }
}

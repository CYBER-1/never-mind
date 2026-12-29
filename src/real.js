// A dinner with real people: the names, the camera and the microphone, one sentence from
// everybody, and then the call to Sign-Speak until somebody shakes out the cloth.

import { THREADS } from './cloth/field.js';
import { Listener } from './listen.js';
import { Call } from './call.js';
import { Clock } from './clock.js';
import { store } from './app.js';

const $ = (s) => document.querySelector(s);
const FIRST = ['Mom', 'Dad', 'Grandma', ''];
const PROMPTS = ['what you had for breakfast', 'how you got here today', 'what you hope is for dessert', 'who cooked', 'what the weather is like', 'which seat is the best one', 'what you did this morning'];

// ---------------------------------------------------------------- the form

export function form(app, sitDown) {
  const list = $('#names'), f = $('#setForm');
  const known = JSON.parse(store('names') ?? 'null') ?? FIRST;
  const row = (name = '') => {
    if (list.children.length >= 7) return;
    const li = document.createElement('li'), dot = document.createElement('i'), input = document.createElement('input'), out = document.createElement('button');
    input.maxLength = 18; input.autocomplete = 'off'; input.value = name; input.setAttribute('aria-label', 'Name');
    out.type = 'button'; out.textContent = '×'; out.setAttribute('aria-label', 'Remove this place');
    out.onclick = () => { if (list.children.length > 1) li.remove(); show(); };
    input.oninput = show;
    li.append(dot, input, out); list.append(li);
    show();
    if (!name) input.focus();
  };
  const names = () => [...list.children].map((li) => li.querySelector('input').value.trim()).filter(Boolean);
  function show() {
    [...list.children].forEach((li, i) => { li.querySelector('i').style.setProperty('--c', THREADS[i]); li.querySelector('input').placeholder = `Person ${i + 1}`; });
    $('#oneMore').hidden = list.children.length >= 7;
  }
  known.forEach(row);
  $('#oneMore').onclick = () => row();
  f.me.value = store('me') ?? ''; f.key.value = store('key') ?? ''; f.keep.checked = !!store('key'); f.learn.checked = store('learn') === '1';
  if (store('voice')) f.querySelector(`[value="${store('voice')}"]`).checked = true;
  if (app.config?.key) $('#keyBox').hidden = true;
  if (app.config?.look) f.before(Object.assign(document.createElement('p'), { className: 'trouble', textContent: app.config.look }));
  $('#lastCall').onclick = async (e) => { const b = e.currentTarget; b.textContent = await navigator.clipboard.writeText(app.lastCall.log).then(() => 'Copied', () => 'The browser didn’t allow it'); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const trouble = (text) => { $('#setTrouble').textContent = text; $('#setTrouble').hidden = !text; };
    trouble(app.config?.look ?? '');                                       // a copy that is only for looking at says why
    if (app.config?.look) return undefined;
    const key = app.config?.key || f.key.value.trim(), who = names();
    if (!who.length) return trouble('Write down at least one name.');
    if (!key) return trouble('Sign-Speak needs a key. You can also try the practice dinner, which needs none.');
    if (key.startsWith('s8k_sk_') || key.startsWith('s8k_admin_')) return trouble('This is a secret key. It belongs on a server. Please make a publishable one, it begins with s8k_pk_.');
    let stream;
    if (!navigator.mediaDevices) return trouble('The browser gives camera and microphone only to pages with an https address. Open the page there.');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
    } catch (err) { return trouble(err.name === 'NotAllowedError' ? 'The browser may not use the camera and the microphone. Allow both for this page, then try again.' : 'No camera or no microphone was found.'); }
    store('names', JSON.stringify(who)); store('me', f.me.value.trim()); store('voice', f.voice.value); store('learn', f.learn.checked ? '1' : '0');
    if (f.keep.checked) store('key', key); else store('key', '');
    $('#setup').close();
    return sitDown({ names: who, me: f.me.value.trim(), voice: f.voice.value, key, learn: f.learn.checked, stream });
  };
}

// ---------------------------------------------------------------- the microphone

// Brings 0.3 s at a time and keeps the page's clock on the clock of the sound.
async function microphone(app, stream, onHop) {
  const context = app.context;
  await context.audioWorklet.addModule(`${app.folder}mic.js`);
  const from = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())), node = new AudioWorkletNode(context, 'table-mic', { outputChannelCount: [1] });
  let n = 0;
  node.port.onmessage = ({ data }) => { n += data.length; onHop(data, n / 16000); };
  from.connect(node).connect(context.destination);                       // it gives out silence, but without a listener some browsers never run it
  return () => { from.disconnect(); node.disconnect(); node.port.onmessage = null; stream.getTracks().forEach((t) => t.stop()); };
}

// ---------------------------------------------------------------- the dinner

export async function dinner(app, set, { mood, note, look, evening }) {
  const t = app.table, now = () => app.now;
  app.context ??= new AudioContext({ latencyHint: 'interactive' });
  await app.context.resume();
  if (!app.out) { app.out = app.context.createGain(); app.out.connect(app.context.destination); }
  app.people = set.names.map((name, i) => ({ id: `p${i}`, name, colour: THREADS[i] }));
  t.clear(); t.calledBy = [set.me].filter(Boolean); app.set = set; app.real = true;
  app.laid = { talking: app.laid.talking }; app.resize();
  mood('dinner');
  note('The table is being laid.', [], false, true);

  const lay = (k) => { app.toLay = { ...app.toLay, [k]: 1 }; };
  lay('glass');
  for (const i of app.people.keys()) { lay(`seat${i}`); await app.after(0.16); }
  const get = async (n) => app.context.decodeAudioData(await (await fetch(`${app.folder}dinner/${n}.mp3`)).arrayBuffer());
  app.listener ??= new Listener(app.folder, { onLook: look, onFail: (e) => console.warn('listener:', e) });
  const [soft, loud, hum] = await Promise.all([get('glass'), get('glass-loud'), get('hum'), app.listener.ready]);
  app.sounds = { glass: soft, 'glass-loud': loud, hum };
  app.listener.forget(); app.ear = new Clock(); app.lately = null;

  // The clock starts with the first sound.
  const quiet = new Float32Array(4800);
  let heard = 0;
  const stop = await microphone(app, set.stream, (hop, time) => {
    const late = app.context.currentTime - time;
    app.began = app.began === undefined ? late : Math.min(app.began + 2e-4, late);
    heard = time;
    app.listener.hear(app.call?.muted ? quiet.slice() : hop);
  });
  while (!heard) await app.after(0.1);

  // One sentence from everybody
  for (const [i, p] of app.people.entries()) {
    app.asks = p.id;
    for (let learned = false, n = 0; !learned; n++) {
      const from = now(), skip = note(`${p.name}, ${n ? 'a little longer, please. Say' : 'say'} ${PROMPTS[(i + n * 3) % PROMPTS.length]}.`, ['Skip']);
      const spoke = await Promise.race([skip.then(() => null), sentence(app, from)]);
      if (!spoke) break;
      learned = await app.listener.teach(p.id, spoke.from, spoke.to);
      if (learned) { t.light(p.id, false); await app.after(0.7); }
    }
  }
  app.asks = null;

  // The call
  note('Calling Sign-Speak.', [], false, true);
  const call = app.call = new Call({
    key: set.key, table: t, now, clock: app.ear, names: [...set.names, set.me].filter(Boolean), ...(app.config?.home ? { home: app.config.home } : {}),
    onState: (s, place) => { app.line = s; if (s === 'open') note(set.greeted ? null : 'The table is ready. Talk, sign and eat.'); if (s === 'waiting') note(`Sign-Speak is full. Your place in line: ${place}.`, [], false, true); if (s === 'calling' && set.greeted) note('The line broke. Calling again.', [], false, true); if (s === 'open' && !set.greeted) { set.greeted = true; app.after(6).then(() => note(null)); } },
    onTrouble: async (text) => {
      const r = await note(text, ['Try again', 'Copy what happened', 'End the dinner']);
      if (r?.chose === 'Copy what happened') { await navigator.clipboard.writeText(call.log).catch(() => {}); call.onTrouble('Copied. It holds no words and no key.'); }
      else if (r?.chose === 'Try again') { call.over = false; call.tries = 0; call.open(set.stream).catch((e) => call.onTrouble(e.message)); }
      else if (r) $('#leave').click();
    },
  });
  app.lastCall = call;
  call.whose = async (id, from, to) => { const a = await app.listener.said(from, to); if (a) t.belongs(id, a.id ?? '?', now(), a.sure !== false); };
  app.speakReal = (text) => call.speak(text, (sound) => app.sound(sound), set.voice);
  await call.open(set.stream).catch((e) => call.onTrouble(e.message));

  await new Promise((done) => { app.onLeave = done; });
  app.onLeave = null;
  call.close(); stop();
  await evening(t);
  app.call = null; app.began = undefined; app.real = false;
  mood('door');
}

// Waits for a sentence: at least a second and a half of voice, and then a pause.
async function sentence(app, from) {
  for (;;) {
    await app.after(0.15);
    const now = Math.floor((app.lately?.time ?? 0) * 10), on = app.ear.voiced(from, now / 10);
    if (!on.length) continue;
    let start = 0;
    on.forEach((k, i) => { if (i && k - on[i - 1] > 25) start = i; });                    // what came before a long silence was not meant
    const said = on.slice(start), last = said.at(-1);
    if ((said.length >= 15 && now - last > 8) || said.length > 60) return { from: said[0] / 10, to: (last + 1) / 10 };
  }
}

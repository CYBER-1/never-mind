import test from 'node:test';
import assert from 'node:assert/strict';
import { To16k } from '../src/ears/rate.js';
import { Clock } from '../src/clock.js';
import { Call } from '../src/call.js';
import { Table } from '../src/table.js';

const tone = (hz, rate, seconds) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const loud = (x) => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);

test('the microphone comes out at 16,000 samples a second, whatever the device gives', () => {
  for (const rate of [16000, 44100, 48000, 96000]) {
    const rs = new To16k(rate), x = tone(440, rate, 1), got = [];
    for (let i = 0; i < x.length; i += 128) got.push(...rs.add(x.subarray(i, i + 128)));
    assert.ok(Math.abs(got.length - 16000) < 60, `${rate}: ${got.length}`);
    const want = tone(440, 16000, 1), off = Math.max(...got.slice(200, 15800).map((v, i) => Math.abs(v - want[i + 200])));
    assert.ok(off < 0.01, `${rate}: ${off}`);
  }
});

test('what is too high for 16,000 samples does not fold back into the voices', () => {
  const rs = new To16k(48000);
  assert.ok(loud(rs.add(tone(11000, 48000, 0.5)).slice(100)) < 0.003);
});

test('the page finds out how far its clock is from the one of Sign-Speak', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, truth = 2.35, c = new Clock(), said = [];
  let t = 3;
  while (t < 60) { const long = 0.8 + rnd() * 3; said.push([t, t + long]); t += long + 0.25 + rnd() * 1.4; }
  const talk = Array.from({ length: 640 }, (_, i) => (said.some(([a, b]) => (i + 0.5) / 10 > a && (i + 0.5) / 10 < b) ? 1 : 0));
  for (let i = 0; i + 3 <= talk.length; i += 3) c.heard((i + 3) / 10, talk.slice(i, i + 3));
  const off = [];
  for (const [a, b] of said) { c.add(a - truth + (rnd() - 0.5) * 0.12, b - truth + (rnd() - 0.5) * 0.12, b + 0.9 + rnd() * 0.8); off.push(Math.abs(c.shift - truth)); }
  assert.ok(Math.max(...off.slice(4)) < 0.16, off.map((x) => x.toFixed(2)).join(' '));
});

const seated = () => { const t = new Table(); t.seat('dana', 'Mom').seat('ray', 'Ray'); return t; };

test('speech that comes back lands on the table, piece by piece', () => {
  const table = seated(), asked = [];
  let now = 10;
  const call = new Call({ key: 'k', table, now: () => now });
  call.whose = (id, from, to) => asked.push([id, from, to]);
  table.light('ray', false);
  call.hear({ type: 'asr.transcript.delta', item_id: 'a', text: 'Pass the', segments: [{ id: 1, start: 7, end: 7.6, status: 'tentative', text: 'Pass the' }] });
  assert.equal(table.lines[0].who, 'ray');
  now = 11.4;
  call.hear({ type: 'asr.transcript.done', item_id: 'a', text: 'Pass the salt.', segments: [{ id: 1, start: 7, end: 8.2, status: 'final', text: 'Pass the salt.' }] });
  assert.equal(table.lines.length, 1);
  assert.equal(table.lines[0].text, 'Pass the salt.');
  assert.equal(asked.length, 1);
});

test('the quick reading of the signs gives way to the careful one', () => {
  const table = seated();
  let now = 10;
  const call = new Call({ key: 'k', table, now: () => now });
  call.hear({ type: 'sign_activity_detection.activity', state: 'signing' });
  assert.equal(table.floor.state, 'mine');
  call.hear({ type: 'slr.transcript.delta', item_id: 's', model: 'iris.5.glimpse', text: 'I take piano', segments: [] });
  assert.equal(table.floor.text, 'I take piano');
  call.hear({ type: 'slr.transcript.delta', item_id: 's', model: 'iris.5.glance', text: "I'll take the piano.", segments: [] });
  call.hear({ type: 'slr.transcript.delta', item_id: 's', model: 'iris.5.glimpse', text: 'I take piano', segments: [] });
  assert.equal(table.floor.text, "I'll take the piano.");
  call.hear({ type: 'slr.transcript.done', item_id: 's', model: 'iris.5.glance', text: "I'll take the piano.", segments: [] });
  call.hear({ type: 'sign_activity_detection.activity', state: 'idle' });
  now = 11; table.tick(now); now = 14.2; table.tick(now);
  assert.equal(table.floor.state, 'speaking');
  assert.ok(table.take().some((e) => e.kind === 'speak' && e.text === "I'll take the piano."));
});

test('while the page speaks for the guest it does not listen to itself', () => {
  const table = seated(), call = new Call({ key: 'k', table, now: () => 5 });
  call.muted = true;
  call.hear({ type: 'asr.transcript.done', item_id: 'b', text: "I'll take the piano.", segments: [] });
  assert.equal(table.lines.length, 0);
});

test('the log of the line tells what happened, but no words and no key', () => {
  const table = seated(), call = new Call({ key: 's8k_pk_secret', table, now: () => 9 });
  call.hear({ type: 'session.created', session: { id: 'c1' } });
  for (let i = 0; i < 5; i++) call.hear({ type: 'asr.transcript.delta', item_id: 'a', text: 'Pass the gravy', segments: [{ id: 's', start: 1, end: 2, status: 'tentative', text: 'Pass the gravy' }] });
  call.hear({ type: 'asr.transcript.done', item_id: 'a', text: 'Pass the gravy', segments: [{ id: 's', start: 1, end: 2.4, status: 'final', text: 'Pass the gravy' }] });
  call.hear({ type: 'sign_activity_detection.activity', state: 'signing' });
  assert.match(call.log, /session\.created .*c1/);
  assert.match(call.log, /asr\.transcript\.done .*14 letters \[1–2\.4 final\]/);
  assert.match(call.log, /activity .*signing/);
  assert.match(call.log, /5 × asr\.transcript\.delta/);
  assert.equal(call.log.match(/transcript\.delta /g).length, 1);
  assert.doesNotMatch(call.log, /gravy|secret/);
});

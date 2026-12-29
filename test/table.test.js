import test from 'node:test';
import assert from 'node:assert/strict';
import { Table } from '../src/table.js';

const lay = () => new Table({ me: 'Alex' }).seat('jo', 'Grandma').seat('ray', 'Ray').seat('dana', 'Mom').seat('theo', 'Theo').seat('nia', 'Nia');
let n = 0;
const say = (t, who, text, from, to = from + text.length * 0.06) => t.heard({ id: `p${++n}`, from, to, text, final: true, who }, to);

test('a line grows word by word and the words that stay keep their moment', () => {
  const t = lay();
  t.heard({ id: 'a', from: 1, to: 1.4, text: 'Who made', who: 'ray' }, 1.4);
  t.heard({ id: 'a', from: 1, to: 1.9, text: 'Who made these', who: 'ray' }, 1.9);
  t.heard({ id: 'a', from: 1, to: 2.4, text: 'Who made these potatoes?', who: 'ray', final: true }, 2.4);
  assert.equal(t.lines.length, 1);
  assert.deepEqual(t.lines[0].words.map((w) => w.at), [1.4, 1.4, 1.9, 2.4]);
  assert.equal(t.lines[0].final, true);
});

test('pieces of one sentence stay together, a new voice starts a new line', () => {
  const t = lay();
  say(t, 'ray', 'So, he looks in my mouth,', 1, 2.4);
  say(t, 'ray', 'and he says nothing.', 2.6, 3.8);
  say(t, 'ray', 'Then he goes and gets his assistant.', 4.2, 6);
  say(t, 'theo', 'Oh, no.', 6.1, 6.6);
  assert.deepEqual(t.lines.map((l) => [l.who, l.text]), [['ray', 'So, he looks in my mouth, and he says nothing.'], ['ray', 'Then he goes and gets his assistant.'], ['theo', 'Oh, no.']]);
});

test('a piece that turns out to be somebody else moves out of the line', () => {
  const t = lay();
  t.heard({ id: 'x1', from: 1, to: 2, text: 'This house', who: 'jo' }, 2);
  t.heard({ id: 'x2', from: 2.1, to: 2.6, text: 'You are what?', who: 'jo', final: true }, 2.6);
  assert.equal(t.lines.length, 1);
  t.belongs('x2', 'dana', 3);
  assert.deepEqual(t.lines.map((l) => [l.who, l.text]), [['jo', 'This house'], ['dana', 'You are what?']]);
});

test('a laugh brings the line that caused it, not the one spoken into the laugh', () => {
  const t = lay();
  say(t, 'ray', 'Then the two of them go and get the lady from the front desk.', 10, 13);
  t.heard({ id: 'late', from: 14.0, to: 14.9, text: 'Did she take a picture?', who: 'nia' }, 14.9);
  const line = t.laughed(13.1, 15);
  assert.match(line.text, /front desk/);
  assert.deepEqual(t.show(15), { kind: 'laugh', label: 'That was it', rows: [{ text: 'Then the two of them go and get the lady from the front desk.' }] });
  assert.equal(t.take().filter((e) => e.kind === 'served').length, 1);
  assert.equal(t.show(15 + 17) && (t.tick(32), t.show(32)), null);
});

test('a laugh about nothing that was said stays off the plate', () => {
  const t = lay();
  assert.equal(t.laughed(3, 3.5), null);
  say(t, 'jo', 'I made the potatoes.', 1, 2);
  assert.equal(t.laughed(9, 9.5), null);
  assert.equal(t.show(10), null);
});

test('"never mind" puts back what the talk was about', () => {
  const t = lay();
  say(t, 'jo', 'Eat your potatoes, Raymond.', 1, 2.4);
  t.laughed(2.6, 3);
  say(t, 'dana', 'And what about the piano?', 4.0, 5.2);
  say(t, 'jo', 'Somebody has to take the piano.', 5.5, 7.2);
  say(t, 'theo', 'Not me.', 7.4, 7.9);
  say(t, 'ray', 'I live on the third floor.', 7.8, 9.2);
  say(t, 'nia', 'I have a cat.', 8.6, 9.5);
  say(t, 'dana', "Hm? Oh, never mind, honey. I'll tell you later.", 10.6, 13);
  const plate = t.show(13);
  assert.equal(plate.label, 'Before that');
  assert.deepEqual(plate.rows.map((r) => r.who), ['dana', 'jo', 'theo', 'ray', 'nia']);
});

test('the many ways to say it, and sentences that only sound like it', () => {
  for (const yes of ["Never mind.", "It's nothing.", "I'll tell you later.", "It's no big deal, sweetie.", "Oh, you had to be there.", "It doesn't matter.", "Don't worry about it."]) {
    const t = lay();
    say(t, 'jo', 'She married the dentist.', 1, 2); say(t, 'dana', yes, 3, 4);
    assert.equal(t.show(4)?.label, 'Before that', yes);
  }
  for (const no of ['I changed my mind.', 'She never minds the dog.', 'Tell him later that I called.', 'Nothing is ready yet.']) {
    const t = lay();
    say(t, 'jo', 'She married the dentist.', 1, 2); say(t, 'dana', no, 3, 4);
    assert.equal(t.show(4), null, no);
  }
});

test('hands up: one tap, a second one only if they go on, then the ring, then the voice', () => {
  const t = lay();
  t.light('ray', false);
  say(t, 'ray', 'I had a green bean once.', 1, 3);
  t.take();
  t.signing(true, 3.2);
  assert.deepEqual(t.take(), [{ kind: 'tap', loud: false }]);
  t.tick(5); assert.deepEqual(t.take(), []);
  t.tick(6); assert.deepEqual(t.take(), [{ kind: 'tap', loud: true }]);
  t.tick(12); assert.deepEqual(t.take(), [], 'never a third time');
  t.light(null, false);
  t.signed("I'll take", false, 12);
  t.signed("I'll take the piano.", true, 13);
  t.signing(false, 13);
  assert.equal(t.ring(13.2), null);
  t.tick(14); assert.equal(t.floor.state, 'closing');
  assert.deepEqual(t.take(), [{ kind: 'closing' }], 'the glass hums while the ring closes');
  assert.ok(t.ring(15.5) > 0.4 && t.ring(15.5) < 0.6);
  t.tick(17.1);
  assert.deepEqual(t.take().map((e) => [e.kind, e.text]), [['speak', "I'll take the piano."]]);
  t.spoken(19);
  assert.equal(t.floor.state, 'open');
  assert.equal(t.lines.at(-1).who, 'me');
  t.laughed(19.3, 20);
  assert.equal(t.show(20).label, 'You did that');
});

test('nothing is said once the guest has stopped the ring', () => {
  const t = lay();
  t.signing(true, 1); t.signed('Pass the salt', true, 2); t.signing(false, 2); t.tick(3);
  assert.equal(t.floor.state, 'closing');
  t.hold(4); t.tick(30);
  assert.deepEqual(t.take().map((e) => e.kind), ['closing', 'stopped']);
  assert.equal(t.show(30).label, 'Not said yet');
  t.drop(); assert.equal(t.show(31), null);
});

test('more signing opens the ring again', () => {
  const t = lay();
  t.signing(true, 1); t.signed('I will take', true, 2); t.signing(false, 2); t.tick(3);
  t.signing(true, 4); t.tick(8);
  assert.equal(t.floor.state, 'mine');
  t.signed('I will take the piano', true, 8); t.signing(false, 8.1); t.tick(9.2); t.tick(12.4);
  assert.equal(t.take().find((e) => e.kind === 'speak').text, 'I will take the piano');
});

test('what was said while the guest signed is kept and served afterwards', () => {
  const t = lay();
  t.signing(true, 1);
  say(t, 'theo', 'Did it have a name?', 1.5, 2.5); say(t, 'ray', 'Gerald.', 2.8, 3.2);
  t.signed('Wait for me.', true, 3.4); t.signing(false, 3.5); t.tick(4.6); t.tick(7.8); t.spoken(9);
  assert.equal(t.show(9.1), null);
  assert.deepEqual(t.show(10.4).rows.map((r) => r.text), ['Did it have a name?', 'Gerald.']);
});

test('typed words need no ring', () => {
  const t = lay();
  t.typed('  No   gravy for me. ', 5);
  assert.equal(t.ring(5), null);
  t.tick(5.01);
  assert.equal(t.take().find((e) => e.kind === 'speak').text, 'No gravy for me.');
});

test('the guest hears their own name', () => {
  const t = lay();
  say(t, 'jo', 'Alex, would you pass the bread?', 1, 2.5);
  assert.equal(t.called, 2.5);
  assert.equal(t.take()[0].kind, 'called');
});

test('a guest corrects a line, and the listener is told what to learn', () => {
  const t = lay();
  const l = say(t, 'nia', 'He thought they were mine.', 1, 2.5);
  assert.deepEqual(t.correct(l.id, 'dana', 3), { who: 'dana', from: 1, to: 2.5, wrong: 'nia' });
  assert.equal(t.lines[0].who, 'dana');
  assert.equal(t.correct(l.id, 'dana', 3), null);
});

test('after the dinner nothing is left', () => {
  const t = lay();
  say(t, 'jo', 'Sold.', 1, 2); t.laughed(2.1, 2.5); t.clear();
  assert.equal(t.lines.length, 0); assert.equal(t.show(3), null); assert.equal(t.lamp, null);
});

test('the one who tells it laughs first: the line still counts, and it is served whole', () => {
  const t = lay();
  say(t, 'ray', 'Then he gets his assistant.', 1, 3);
  say(t, 'theo', 'Oh, no.', 3.1, 3.8);
  t.heard({ id: 'j', from: 4, to: 6, text: 'Then the two of them go and get', final: false, who: 'ray' }, 6);
  t.take();
  assert.equal(t.laughed(5.2, 6.1).who, 'ray');
  assert.equal(t.plate, null);
  t.heard({ id: 'j', from: 4, to: 7, text: 'Then the two of them go and get the lady from the front desk.', final: true, who: 'ray' }, 7.1);
  t.tick(7.2);
  assert.match(t.show(7.2).rows[0].text, /front desk\.$/);
});

test('a second laugh right after the first belongs to the next line', () => {
  const t = lay();
  say(t, 'nia', 'Did she take a picture?', 1, 2.4);
  say(t, 'ray', 'She took two.', 2.6, 3.5);
  t.laughed(0.8, 1);
  t.laughed(3.8, 4.3); t.tick(4.4);
  assert.equal(t.show(4.5).rows[0].text, 'She took two.');
});

test('the first words of somebody new wait until the light has moved', () => {
  const t = lay();
  t.light('ray', false, 2);
  assert.equal(t.voice(6, 6.3), null);
  t.light('nia', false, 5.9);
  assert.equal(t.voice(6, 6.6), 'nia');
  t.light('ray', false, 2);
  assert.equal(t.voice(6, 6.9), 'ray');
});

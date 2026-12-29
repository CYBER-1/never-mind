// What the film shows and when, in seconds. Everything after `dinner` counts on the dinner's own clock.

export const AT = {
  crosses: { from: 0.5, out: 6.2, to: 11.2 },
  table: 11.9,                                        // the table is laid
  blank: 13.2, pace: 1.75,                            // the talk without letters, faster than it was
  ask: 24.5, brush: 26.2, title: 28.3, untitled: 37.3,
  room: { out: 31.6, in: 36.6, share: 0.36 },         // back until the tablet is seen on the table, and in again
  dinner: 37.4,
};

// The dinner's clock: when a piece begins, and which part of the recording it is
export const FLOW = {
  hello: 0,
  potatoes: [17.4, 1.25, 13.85],
  house: [32.6, 32.4, 61.9],
  gravy: 66.4, hands: 70.6,
  signs: ['I’ll take the piano.', 'I’ve never heard a wrong note on it.'],
  after: 6.6,                                          // from the big laugh to the pattern
  pattern: 7.4, shake: 2.4,
};

const d = (s) => AT.dinner + s;
export const END = d(133);                             // set again when the dinner is over

const cream = [0.96, 0.92, 0.82], gold = [0.96, 0.8, 0.42], pale = [0.62, 0.7, 0.86];

export const TEXTS = [
  { text: '175 deaf adults who grew up with hearing parents', from: 0.9, to: 11.0, x: 960, y: 190, size: 52, colour: cream },
  { text: 'were asked how much of the talk at home they understood.', from: 3.0, to: 6.1, x: 960, y: 790, size: 52, colour: cream, slow: 0.1 },
  { text: '141 said “sometimes to never”.', from: 6.7, to: 11.0, x: 960, y: 782, size: 68, colour: gold, slow: 0.16 },
  { text: 'Hall and others, 2018, PLoS ONE', from: 7.9, to: 11.0, x: 960, y: 906, size: 28, colour: pale },
];

// After the cloth is shaken out: four things to know, two lines each. Seconds after the cloth is empty.
export const FACTS = [
  ['At a real dinner Sign-Speak reads the signs,', 'writes down the talk and speaks for the guest.'],
  ['Whose voice it is, and when everybody laughs,', 'the tablet finds out by itself.'],
  ['On recordings of five real meetings', '64 of 73 sentences went to the right person.'],
  ['This was a rehearsal: computer voices, words from a script.', 'No Deaf family has tried it yet. That is the next step.'],
];
export const FACT = { long: 4.5, size: 56 };

// on: seconds of the film. now: seconds of the dinner. The two that follow the guest's hands are placed when it happens.
export const CARDS = [
  { from: 13.4, to: 19.6, text: 'Dinner at home. One guest is Deaf. The big plate is theirs.' },
  { from: 32.9, to: 36.5, text: 'A tablecloth on a tablet, for the guest who is Deaf. All it needs is a browser.' },
  { from: d(1.6), to: d(7.4), text: 'Everybody says their name. That is how it learns the voices.' },
  { from: d(9.4), to: d(16.2), text: 'The light moves to whoever is speaking. Their words are woven in front of them.' },
  { from: d(28.9), to: d(32.1), text: 'Everybody laughs. The line that did it is on the plate.' },
  { from: d(33.4), to: d(38.8), text: 'Now the talk from before, with the words.' },
  { from: d(61.2), to: d(65.9), text: '“Never mind.” The plate shows what it was about.' },
  { at: 'hands 1', from: 0.5, to: 5.2, text: 'The guest signs. A spoon taps a glass, so that everybody knows who has the floor.' },
  { at: 'hands 2', from: 4.4, to: 8.0, text: 'Three seconds to stop it. Then it is said out loud.' },
  { at: 'pattern', from: 0.8, to: 6.9, text: 'The whole evening, one stitch for each word. Shake it out, and nothing is kept.' },
];

// at: the middle in cm. A key is reached at `t` after moving for `move` seconds.
export const CAMERA = [
  { t: 0, move: 0.001, at: [0, -1], zoom: 1.0 },
  { t: 11.4, move: 11, at: [0, -1], zoom: 1.07 },
  { t: 13.2, move: 1.8, at: [0, 0], zoom: 1.0 },
  { t: 23.4, move: 9, at: [0, 5], zoom: 1.07 },
  { t: 26.6, move: 2.8, at: [-9, 13], zoom: 1.27 },
  { t: 28.9, move: 1.3, at: [0, 0], zoom: 1.0 },
  { t: d(4.6), move: 2.6, at: [12, -3], zoom: 1.13 },
  { t: d(9.0), move: 2.6, at: [-12, -4], zoom: 1.15 },
  { t: d(14.6), move: 3.2, at: [5, -10], zoom: 1.15 },
  { t: d(18.0), move: 2.4, at: [0, 0], zoom: 1.0 },
  { t: d(29.6), move: 1.5, at: [-3, 24], zoom: 1.72 },
  { t: d(33.4), move: 1.6, at: [0, 0], zoom: 1.0 },
  { t: d(49.4), move: 14, at: [-3, 1], zoom: 1.08 },
  { t: d(56.0), move: 3, at: [0, 0], zoom: 1.0 },
  { t: d(62.0), move: 1.5, at: [-4.5, 24], zoom: 1.85 },
  { t: d(67.0), move: 1.6, at: [0, 0], zoom: 1.0 },
  { at0: 'hands 1', t: 1.9, move: 1.6, at: [1, 20], zoom: 1.55 },
  { at0: 'question', t: 0.6, move: 1.6, at: [6, 6], zoom: 1.12 },
  { at0: 'hands 2', t: 2.4, move: 1.9, at: [-1.5, 21], zoom: 1.62 },
  { at0: 'the big laugh', t: 0.9, move: 1.3, at: [0, 0], zoom: 1.0 },
  { at0: 'the big laugh', t: 4.0, move: 1.6, at: [0, 22], zoom: 1.5 },
  { at0: 'the pattern', t: 1.0, move: 1.7, at: [-19, -21], zoom: 1.95 },
  { at0: 'the pattern', t: 5.4, move: 3.6, at: [0, 0], zoom: 1.0 },
  { at0: 'empty', t: 18, move: 17, at: [0, -2], zoom: 1.06 },
  { at0: 'last', t: 2, move: 2, at: [0, 0], zoom: 1.0 },
];

// "Home! Sweet Home!" by Henry Bishop, 1823, as an old piano would play it: with three wrong notes. A row of stitches
// at the end of the film shows it: one for each note, higher ones higher, the wrong ones crooked. See tune.json.
export const MUSIC = { beat: 0.46, start: 0.7, x: 306, wide: 20.2, y: 1000, step: 4.6 };

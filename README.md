# Never Mind

A tablecloth for the one Deaf guest at a hearing family's table.

It is a web page on a tablet that stands in front of the guest. The light moves to whoever is speaking, and their words are woven into the cloth in front of their place. When everybody laughs, the line that did it is printed on the guest's plate. When somebody says "never mind", the plate shows what the talk was about. And when the guest signs, a spoon taps a glass, so that the table knows who has the floor.

Made for the IRIS 5 Hackathon of [Sign-Speak](https://www.sign-speak.com), December 2026.

## Try it

**https://cyber-1.github.io/never-mind/**

To run it yourself, open `docs/` on any web server that has `https`, or on your own computer:

    npx serve docs

**Sit at the practice dinner** needs no key and no camera. A family of five recorded voices sells a house, and you say something at the end that makes everybody laugh. Who is speaking and when they laugh is found live, in your browser, from the sound. The words of the five come from a script, because no call is open.

**Set your own table** opens a real call. You need a publishable key of Sign-Speak (`s8k_pk_…`), a camera and a microphone. Put the key into the form, or into `docs/config.json` if everybody who opens the page should use the same one. A publishable key is made for browsers. Give it a limit, because anybody can read it there. Never use a secret or admin key; the page refuses them.

## Who does what

Sign-Speak, over one WebRTC call:

| | |
|---|---|
| `POST /realtime/client_secrets`, `POST /realtime/calls` | opens the call. The key is used once, after that the page holds a short-lived secret |
| `slr.transcript.*` (IRIS 5, continuous) | the guest's signs as English |
| `sign_activity_detection.activity` | hands up, hands down: this taps the glass and closes the ring. A glass hums while it closes, so that the hearing people wait for the words |
| `asr.transcript.*` | what the hearing people say |
| `asr.mute`, `asr.unmute` | the page doesn't listen to its own voice |
| `POST /audio/speech` | speaks for the guest |
| `POST /feedback` | sends a correction, only if the guest has allowed it |

This device, with three small models that run in the page (19 MB, WebAssembly):

| | |
|---|---|
| Whose voice is it? | `src/ears/who.js`. pyannote segmentation 3.0 finds where one, two or no people speak; WeSpeaker ResNet34-LM compares voices. Everybody says one sentence at the beginning |
| Did everybody laugh? | `src/ears/noises.js`. CED-tiny with a small layer of its own, taught with laughs from FSD50K |
| Whose words are these? | `src/clock.js` lays the clock of the call over the clock of the microphone, so that a sentence that comes back a second later still finds the voice that said it |
| What was the joke? What was it about? | `src/table.js`. Plain rules that know nothing about sound, pictures or the network, with tests |

The cloth, the light and the dishes are one WebGL 2 picture (`src/cloth/`). The dishes were drawn in Blender and photographed under a lamp at five places and at dusk; the page mixes the photographs, so shadows turn when the lamp swings.

## How well it works

`node --test test/*.test.js` checks the rules of the table and the call.

`node test/dinner.e2e.mjs` plays a whole real dinner against a stand-in for Sign-Speak: a small server that answers as their guide describes, and a second page at the other end of the line.

`node test/meetings.mjs` asks the hardest question, whose voice it is, about real people. In five meetings of the AMI corpus it learned each voice from one sentence and then named the right person for 64 of 73 sentences that one person spoke alone. It was sure about 58 of them, and right about 55 of those. When it isn't sure, the page says so: the words are woven in a paler thread and get a question mark in the list.

Laughs: in 1,600 test recordings it caught 7 of 10. In 3 of 100 without one it heard a laugh that wasn't there.

What we don't know yet: how it does at a real dinner with a Deaf guest. **No Deaf family has tried it.** What it does follows what Deaf adults said in three studies:

- Meek 2020, *Dinner Table Syndrome*, The Qualitative Report 25(6), https://nsuworks.nova.edu/tqr/vol25/iss6/16
- Hall and others 2018, *Considering parental hearing status as a social determinant of deaf population health: Insights from experiences of the “dinner table syndrome”*, PLoS ONE 13(9), https://pmc.ncbi.nlm.nih.gov/articles/PMC6124705/
- McDonnell and others 2021, *Social, Environmental, and Technical*, CSCW, https://arxiv.org/abs/2109.10412

## Building it

    npm install
    node build.mjs

| Folder | |
|---|---|
| `docs/` | the finished page |
| `src/` | its source, plain JavaScript without a framework |
| `dinner/` | the practice family: script, voices, the room they sit in |
| `table/` | the dishes and the photograph of the table, in Blender |
| `film/` | the film. It is the page itself, moved on picture by picture |
| `test/`, `tools/` | tests, and a tool that steps through a dinner |

## Where things come from

See [SOURCES.md](SOURCES.md). The code is under the MIT license. It was designed and written with Claude Code.

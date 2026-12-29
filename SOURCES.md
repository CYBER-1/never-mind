# Where things come from

## Code that is not ours

| | | |
|---|---|---|
| onnxruntime-web 1.x | runs the three models in the page | MIT, Microsoft |
| esbuild | puts the source files together, only needed to build | MIT |

## Models, in `docs/models/`

| File | | |
|---|---|---|
| `voices.onnx` | [pyannote segmentation 3.0](https://huggingface.co/pyannote/segmentation-3.0): where one, two or no people speak | MIT |
| `voice.onnx` | [WeSpeaker](https://github.com/wenet-e2e/wespeaker) ResNet34-LM, trained on VoxCeleb: what a voice is like. Made smaller (8 bits) | CC BY 4.0 |
| `sounds.onnx` | [CED-tiny](https://huggingface.co/mispeech/ced-tiny) with a small layer of its own that knows laughs. We taught it with clips from [FSD50K](https://zenodo.org/records/4060432) (CC0 and CC BY). Made smaller (8 bits) | Apache 2.0 |

## Sounds

The practice family speaks with voices of [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). Nobody was recorded. `dinner/voices.py` makes the sentences, `dinner/mix.py` puts the five into a dining room, once as somebody at the table hears them and once as the tablet's microphone does.

Everything else in the room is from [Freesound](https://freesound.org), all of it CC0:

| | Numbers |
|---|---|
| Laughs | 319346, 319347 (monosfera); 235100, 235101, 235104 (Reitanna); 154507 to 154510 (ecfike); 148915 (Cavernstones); 203719 (bwav) |
| Dishes and cutlery | 79031, 79032 (labailey); 288930 (toefur); 275585 (hinzebeat); 370298 (Closetwalrus); 170726 (ZacharyMark920) |
| Spoon on a glass | 339017 (ROBAMOS) |

The humming glass and the old piano of the film are from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0): "Wine Glasses" and "Upright Piano, Knight".

The film's tune is "Home! Sweet Home!" by Henry Bishop, 1823 (public domain). It was checked against the score at [Mutopia](https://www.mutopiaproject.org/ftp/BishopHR/homeshome/homeshome.ly). Three wrong notes are ours. Drafts of the film’s sound were rated with [Audiobox Aesthetics](https://github.com/facebookresearch/audiobox-aesthetics) (Meta, CC BY 4.0), a model that listens; it helped to choose the loudness of the room.

## Pictures

The dishes, the food, the glass, the spoon and the photograph of the table are models of our own, drawn with Blender (`table/`). The linen and the weave of the bread basket start from "Rough Linen" and "Wicker Basket 01" by [Poly Haven](https://polyhaven.com) (CC0).

The talking plate is an old idea. In the 1800s French potteries printed riddles, proverbs and jokes on dessert plates and called them *assiettes parlantes*. The print on ours is new.

## Type

Atkinson Hyperlegible Next (Braille Institute, OFL), Libre Caslon Text (Impallari Type, OFL), Yellowtail (Astigmatic, Apache 2.0).

## Test recordings

`test/meetings.mjs` uses the [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) (CC BY 4.0) as packed in `diarizers-community/ami`. The recordings are not part of this repository.

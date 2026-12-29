// The two sheets of paper: how it works, and setting your own table.

const STUDIES = [
  ['Meek 2020, The Qualitative Report', 'https://nsuworks.nova.edu/tqr/vol25/iss6/16'],
  ['Hall and others 2018, PLoS ONE', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6124705/'],
  ['McDonnell and others 2021, CSCW', 'https://arxiv.org/abs/2109.10412'],
];

export const ABOUT = `
<div class="page">
<header><h2>How it works, and what it can’t do</h2><button type="button" data-close>Close</button></header>
<p class="big">Of 175 deaf adults who grew up with hearing parents, 141 said they understood their own family’s talk “sometimes to never”.</p>
<p>That is from a <a href="${STUDIES[1][1]}">study of 2018</a>. In <a href="${STUDIES[0][1]}">another one</a>, six Deaf adults told what happens when they ask what was just said at dinner. They hear “never mind”, “it’s no big deal” or “I will tell you later”. Later never comes, or the joke has lost its point.</p>
<p>This tablecloth is made for that dinner. A tablet stands in front of the Deaf guest, with its camera on them and its microphone open to the table.</p>
<h3>What it does</h3>
<dl>
<dt>Who is speaking</dt><dd>Everybody says one sentence when they sit down. After that the light moves to whoever speaks, and their words stand in front of their place, in their own color. If it isn’t sure who spoke, the line is woven in a paler thread, and the list has a question mark behind the name. Tap a wrong name to correct it. The page learns from that.</dd>
<dt>What the laugh was about</dt><dd>When everybody laughs, the line just before it is printed on the guest’s plate.</dd>
<dt>“Never mind”</dt><dd>When somebody says it, the plate shows what the talk was about.</dd>
<dt>The guest’s turn</dt><dd>In a signed conversation one person has the floor, and anybody can see who. At a hearing table nobody sees a hand go up. So when the guest starts to sign, a spoon taps a glass, and once more if the others go on. The words appear on the plate. A ring closes around it for three seconds, and a tap stops it. Meanwhile the glass hums, so that the table knows words are coming. Only then does the page speak them.</dd>
<dt>Afterwards</dt><dd>What the others said in the meantime is on the plate. And after dinner the cloth is shaken out: every word of the evening is gone.</dd>
</dl>
<h3>Who does what</h3>
<p><b>Sign-Speak</b> reads the guest’s signing (IRIS 5), notices when the hands go up and come down, writes down what the hearing people say, and speaks for the guest. <b>This device</b> finds out whose voice it is, who talks over whom, and when everybody laughs. Three small models do that right here in the page.</p>
<h3>How well</h3>
<table>
<tr><th>Whose voice is it?</th><td>In recordings of five real meetings it learned each voice from one sentence. After that it named the right person for 64 of 73 sentences spoken by one person at a time. It was sure about 58 of them, and right about 55 of those.</td></tr>
<tr><th>The practice dinner</th><td>In our last run 32 of 33 sentences went to the right person. The light needs about half a second to find a new voice.</td></tr>
<tr><th>Was that a laugh?</th><td>In 1,600 test recordings it caught 7 of 10 laughs. In 3 of 100 without one it heard a laugh that wasn’t there.</td></tr>
</table>
<h3>What it can’t do</h3>
<ul>
<li>Sign-Speak reads American Sign Language and English. It makes mistakes in both, more when several people talk at once.</li>
<li>A person who sounds much like another one at the table will be mixed up at times.</li>
<li>It hears laughs, not smiles, and it can’t know that the joke began an hour ago.</li>
<li>No Deaf family has eaten at this table yet. What it does follows what Deaf adults said in the three studies below. The next step is to ask some of them to dinner.</li>
<li>It doesn’t replace a family that learns to sign.</li>
</ul>
<h3>What happens to the words</h3>
<p>In a real dinner, camera and microphone go to Sign-Speak for as long as the call lasts. The voices are learned and compared on this device only. This page has no server, and nothing is written down when you close it. In the practice dinner nothing leaves the device at all. Its five voices are made by a computer, and its words come from a script. The light and the laughs are found live.</p>
<h3>Where it comes from</h3>
<p>The studies: ${STUDIES.map(([n, u]) => `<a href="${u}">${n}</a>`).join('; ')}. The plate with words on it is an old idea: in the 1800s French potteries printed proverbs, riddles and jokes on dessert plates, and people called them <i>assiettes parlantes</i>, talking plates.</p>
<p class="small">Voices: pyannote segmentation 3.0 (MIT) and WeSpeaker ResNet34-LM (CC BY 4.0). Laughs: CED-tiny (Apache 2.0) with a layer of its own, taught with clips from FSD50K (CC0 and CC BY). Test meetings: AMI corpus (CC BY 4.0). Practice voices: Kokoro (Apache 2.0). Laughs, dishes and glass in the practice: Freesound, all CC0. Linen and basket: Poly Haven (CC0). Type: Atkinson Hyperlegible Next, Libre Caslon Text, Yellowtail. The tableware was drawn and photographed in Blender. Designed and written with Claude Code.</p>
</div>`;

export const SETUP = `
<div class="page">
<header><h2>Set your own table</h2><button type="button" data-close>Close</button></header>
<p>Stand a tablet or a laptop in front of the Deaf guest, so that its camera sees them from the waist up and its microphone can hear everybody.</p>
<form id="setForm">
<fieldset><legend>Who is at the table?</legend><p class="hint">Start at the guest’s left and go round. Between one and seven people.</p><ol id="names"></ol><button type="button" id="oneMore" class="line">One more</button></fieldset>
<fieldset><legend>The guest</legend><label>Your name <input name="me" autocomplete="off" maxlength="24" placeholder="so that the plate can tell you when somebody calls you"></label>
<div class="pair"><span>Your voice</span><label><input type="radio" name="voice" value="default-female" checked> higher</label><label><input type="radio" name="voice" value="default-male"> lower</label></div></fieldset>
<fieldset id="keyBox"><legend>Sign-Speak</legend><label>Key <input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="s8k_pk_…"></label>
<p class="hint">Reading signs costs Sign-Speak money, so a real dinner needs a key. You get one at <a href="https://client.sign-speak.com" target="_blank" rel="noopener">client.sign-speak.com</a>. Use a publishable key with a limit. It goes to Sign-Speak and nowhere else.</p>
<label class="tick"><input type="checkbox" name="keep"> Remember it on this device</label></fieldset>
<label class="tick"><input type="checkbox" name="learn"> When I correct my own words, tell Sign-Speak, so that it learns</label>
<p id="setTrouble" class="trouble" role="alert" hidden></p>
<button type="submit" class="card first"><b>Sit down</b><span>The page asks for camera and microphone.</span></button>
<p id="afterCall" class="hint" hidden>Did something go wrong at the last dinner? <button type="button" id="lastCall" class="line">Copy what happened on the line</button> It holds no words and no key.</p>
</form>
</div>`;

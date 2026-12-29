// The three small models that run on this device. Each one is a plain function here:
// sound or picture in, numbers out. Where the files lie and which engine runs them
// (WebAssembly in the browser, the same in Node for the tests) is the caller's business.

const one = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: true };

export async function openModels(ort, file, progress = () => {}) {
  const [seg, spk, ced] = await Promise.all(['voices', 'voice', 'sounds'].map(async (name) => {
    const session = await ort.InferenceSession.create(await file(name), one);
    progress(name);
    return session;
  }));
  return {
    // ten seconds of sound → for each of 589 moments the odds of: nobody, 1, 2, 3, 1+2, 1+3, 2+3
    async segment(sound) {
      const { logits } = await seg.run({ input_values: new ort.Tensor('float32', sound, [1, 1, sound.length]) });
      return logits.data;
    },
    // the picture of one voice, 80 numbers every 10 ms → 256 numbers that stand for the person
    async print(picture, rows) {
      const out = await spk.run({ input_features: new ort.Tensor('float32', picture, [1, rows, 80]) });
      return Object.values(out)[0].data;
    },
    // the picture of any sound, 64 bands every 10 ms → 527 kinds of sound, and laughter every 160 ms
    async sounds(picture, columns) {
      const out = await ced.run({ feats: new ort.Tensor('float32', picture, [1, 64, columns]) });
      return { kinds: out.prob.data, tokens: out.tokens?.data, laughter: out.laughter?.data };
    },
  };
}

// The page's side of the listener: hands over sound, asks questions, passes on what was noticed.

export class Listener {
  constructor(folder, { onLook = () => {}, onLoaded = () => {}, onFail = () => {} } = {}) {
    this.worker = new Worker(`${folder}ears.js`, { type: 'module' });
    this.asked = new Map();
    this.count = 0;
    this.sent = 0;                    // samples handed over so far
    this.heard = 0;                   // samples it has answered for
    this.slow = 0;                    // seconds of work for a second of sound, smoothed
    this.ready = new Promise((yes, no) => {
      this.worker.onmessage = ({ data }) => {
        if (data.loaded) onLoaded(data.loaded);
        else if (data.open) yes();
        else if (data.key !== undefined && this.asked.has(data.key)) { this.asked.get(data.key)(data.failed ? null : data.answer); this.asked.delete(data.key); }
        else if (data.failed) { if (data.of === 'open') no(new Error(data.failed)); else onFail(data.failed); }
        else if (data.look) { this.heard += data.of * 16000; this.slow = this.slow * 0.8 + 0.2 * (data.took / 1000 / data.of); onLook(data); }
      };
      this.worker.onerror = (e) => no(new Error(e.message || 'the listener did not start'));
    });
    this.worker.postMessage({ do: 'open', folder: new URL(folder, location.href).href });
  }

  // samples: 16,000 a second, a whole number of hundredths of a second at a time
  hear(samples) { this.sent += samples.length; this.worker.postMessage({ do: 'hear', hop: samples }); }

  // How far it is behind, in seconds
  get late() { return (this.sent - this.heard) / 16000; }

  ask(what, more) { const key = ++this.count; return new Promise((done) => { this.asked.set(key, done); this.worker.postMessage({ do: what, key, ...more }); }); }

  said(from, to) { return this.ask('said', { from, to }); }

  teach(id, from, to, wrong = null) { return this.ask('teach', { id, from, to, wrong }); }

  forget() { this.worker.postMessage({ do: 'forget' }); this.sent = this.heard = 0; }

  close() { this.worker.terminate(); }
}

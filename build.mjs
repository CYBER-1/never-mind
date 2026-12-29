// Puts the page together: node build.mjs
import { build } from 'esbuild';
const all = { bundle: true, format: 'esm', target: ['es2022', 'safari16.4'], legalComments: 'none' };
await build({ ...all, entryPoints: ['src/main.js'], outfile: 'docs/app.js' });
await build({ ...all, entryPoints: ['src/ears/worker.js'], outfile: 'docs/ears.js' });
await build({ ...all, entryPoints: ['src/ears/mic.js'], outfile: 'docs/mic.js' });
await build({ ...all, entryPoints: ['film/main.js'], outfile: 'film/film.js' });

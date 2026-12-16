import * as esbuild from 'esbuild';
import {readFileSync, writeFileSync, readdirSync, rmSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {join, relative} from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');

const base = {
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
  logLevel: 'warning'
};

function measure(file) {
  const raw = readFileSync(file);
  return {
    bytes: raw.length,
    gzip: gzipSync(raw, {level: 9}).length
  };
}

function walk(dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function total(files) {
  return files.reduce(
    (sum, file) => ({bytes: sum.bytes + file.bytes, gzip: sum.gzip + file.gzip}),
    {bytes: 0, gzip: 0}
  );
}

const report = {};

// Eager spike build: what index.html loads today (plus the worker, which the
// page fetches on the first Run/Check rather than at startup).
await esbuild.build({
  ...base,
  entryPoints: [join(root, 'src/main.js')],
  outfile: join(dist, 'editor.js')
});

await esbuild.build({
  ...base,
  entryPoints: [join(root, 'src/worker.js')],
  outfile: join(dist, 'worker.js')
});

// Lazy build: a tiny loader plus a code-split CodeMirror chunk, measuring what
// the app would get if the editor were loaded on first code beat.
// Clean the output first so stale chunks from an earlier build cannot inflate
// the measured total.
rmSync(join(dist, 'lazy'), {recursive: true, force: true});
await esbuild.build({
  ...base,
  entryPoints: [join(root, 'src/lazy.js')],
  outdir: join(dist, 'lazy'),
  entryNames: 'lazy',
  chunkNames: 'chunks/[name]-[hash]',
  splitting: true
});

const eagerCore = ['editor.js', 'editor.css'].map((file) => join(dist, file));
const eagerWorker = join(dist, 'worker.js');
const lazyFiles = walk(join(dist, 'lazy')).map((file) => relative(join(dist, 'lazy'), file));

report.eagerCore = Object.fromEntries(
  eagerCore.map((file) => [relative(dist, file), measure(file)])
);
report.worker = {[relative(dist, eagerWorker)]: measure(eagerWorker)};
report.lazy = Object.fromEntries(lazyFiles.map((file) => [file, measure(join(dist, 'lazy', file))]));

report.eagerCoreTotal = total(Object.values(report.eagerCore));
report.workerTotal = total(Object.values(report.worker));
report.lazyTotal = total(Object.values(report.lazy));

writeFileSync(join(dist, 'bundle-report.json'), JSON.stringify(report, null, 2));

const line = (label, entry) =>
  `${label.padEnd(22)} raw ${String(entry.bytes).padStart(7)} B   gzip ${String(entry.gzip).padStart(6)} B`;

console.log('Eager (loaded by index.html):');
console.log(line('editor.js + editor.css', report.eagerCoreTotal));
for (const [file, size] of Object.entries(report.eagerCore)) {
  console.log(`  ${file.padEnd(30)} ${String(size.gzip).padStart(6)} B gzip`);
}
console.log(line('worker.js (on first run)', report.workerTotal));
console.log('');
console.log('Lazy build (app integration shape):');
console.log(line('lazy.js + chunks + css', report.lazyTotal));
for (const [file, size] of Object.entries(report.lazy)) {
  console.log(`  ${file.padEnd(40)} ${String(size.gzip).padStart(6)} B gzip`);
}

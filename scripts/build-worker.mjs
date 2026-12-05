import { build } from 'esbuild';
await build({
  entryPoints: ['src/worker.mjs'],
  outfile: 'dist/worker.mjs',
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'eof',
});

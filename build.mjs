// Build script: bundles the game into dist/ (ready to zip & upload to CrazyGames).
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const watch = process.argv.includes('--watch');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });

const opts = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'dist/game.js',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  console.log('watching...');
} else {
  await esbuild.build(opts);
  try {
    if (existsSync('banners-of-the-realm.zip')) rmSync('banners-of-the-realm.zip');
    execSync('cd dist && zip -qr ../banners-of-the-realm.zip .');
    console.log('Created banners-of-the-realm.zip (upload this to CrazyGames)');
  } catch (e) {
    console.log('zip not available - upload the dist/ folder contents instead');
  }
}

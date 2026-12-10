import { defineConfig } from 'vite';
export default defineConfig({ base: './', publicDir: false, build: { outDir: 'dist-cast', target: 'es2022', modulePreload: { polyfill: false }, rollupOptions: { input: 'cast.html' } } });

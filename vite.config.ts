import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { devRooms } from './scripts/dev-rooms.ts';

// BW_LOCAL_ROOMS=1 for both `vite build` and `vite preview` runs a production bundle against local rooms.
if (process.env.BW_LOCAL_ROOMS === '1') process.env.VITE_LOCAL_ROOMS = '1';

export default defineConfig({
  base: './',
  plugins: [react(), devRooms()],
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  server: { port: 5188 },
  test: { include: ['tests/**/*.test.ts'] },
});

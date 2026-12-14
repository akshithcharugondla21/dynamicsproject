import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          physics: ['cannon-es'],
          charts: ['chart.js'],
          motion: ['gsap'],
        },
      },
    },
  },
});

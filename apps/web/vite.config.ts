import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Plugin, defineConfig } from 'vite';

const server = process.env.HEXHOLD_SERVER ?? 'http://localhost:3001';

/** These pages have addresses of their own; the dev server needs telling, as the real server does. */
const pageAddresses = (): Plugin => ({
  name: 'page-addresses',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      const page = /^\/(guide|privacy|terms)\/?(\?.*)?$/.exec(request.url ?? '');
      if (page) request.url = `/${page[1]}/index.html${page[2] ?? ''}`;
      next();
    });
  },
});

// Who runs this copy of the site, as shown on the privacy and terms pages. Set when building.
process.env.VITE_OPERATOR_NAME ||= 'the person who runs this website';
process.env.VITE_CONTACT_LINE = process.env.VITE_CONTACT_EMAIL
  ? `You can also write to ${process.env.VITE_CONTACT_EMAIL}.`
  : '';

export default defineConfig({
  plugins: [svelte(), pageAddresses()],
  worker: { format: 'es' },
  // In development the library must be served as-is, or it cannot find its own worker.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  // The map library alone is large; it is split out so app updates stay small.
  build: {
    chunkSizeWarningLimit: 1100,
    // The map files are large and are served from their own folder or a CDN, so they are not copied.
    copyPublicDir: false,
    rollupOptions: {
      input: {
        main: 'index.html',
        guide: 'guide/index.html',
        privacy: 'privacy/index.html',
        terms: 'terms/index.html',
      },
      output: { manualChunks: { map: ['maplibre-gl'], geo: ['h3-js'] } },
    },
  },
  server: {
    proxy: {
      '/ws': { target: server, ws: true },
      '/api': { target: server },
      '/health': { target: server },
    },
  },
});

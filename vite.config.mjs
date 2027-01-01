import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { AUTH_PATHS, createAuthHandler } from './netlify/lib/auth.mjs';

// ── Login routes for local development ──────────────────────────────────────
// Serves the same handler Netlify runs in production, so `npm start` is enough.
function authRoutes(env) {
  return {
    name: 'personify-auth-routes',
    configureServer(server) {
      const handle = createAuthHandler({ env });
      server.middlewares.use(async (req, res, next) => {
        try {
          const url = new URL(req.originalUrl, `http://${req.headers.host}`);
          if (!AUTH_PATHS.includes(url.pathname)) return next();

          // Node request → web Request
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const response = await handle(
            new Request(url, {
              method: req.method,
              headers: { cookie: req.headers.cookie || '' },
              body: chunks.length ? Buffer.concat(chunks) : undefined,
            })
          );

          // Web Response → Node response (Set-Cookie must stay as separate headers)
          res.statusCode = response.status;
          response.headers.forEach((value, name) => {
            if (name !== 'set-cookie') res.setHeader(name, value);
          });
          const cookies = response.headers.getSetCookie();
          if (cookies.length) res.setHeader('Set-Cookie', cookies);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

// ── Vite and Vitest ─────────────────────────────────────────────────────────
export default defineConfig(({ mode }) => ({
  // The '' prefix loads every variable, for the server-side handler only.
  // Browser code can still only see variables that start with VITE_.
  plugins: [react(), authRoutes(loadEnv(mode, process.cwd(), ''))],
  // Must match the redirect URI registered with Spotify, so never fall back to
  // another port.
  server: { host: '127.0.0.1', port: 3000, strictPort: true },
  build: { outDir: 'build' },
  test: { environment: 'jsdom', include: ['src/**/*.test.js'] },
}));

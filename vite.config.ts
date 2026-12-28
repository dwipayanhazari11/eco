import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

const API_ROUTE_MODULES: Record<string, string> = {
  '/api/ai-assistant': '/api/ai-assistant.ts',
  '/api/zego-token': '/api/zego-token.ts',
  '/api/send-summary': '/api/send-summary.ts',
  '/api/cron-knocks': '/api/cron-knocks.ts',
};

function ecoApiDevPlugin(): Plugin {
  return {
    name: 'eco-api-dev-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        let pathname = '';
        let query: Record<string, string> = {};

        try {
          const parsed = new URL(rawUrl, 'http://localhost');
          pathname = parsed.pathname;
          parsed.searchParams.forEach((value, key) => {
            query[key] = value;
          });
        } catch {
          next();
          return;
        }

        const modulePath = API_ROUTE_MODULES[pathname];
        if (!modulePath) {
          next();
          return;
        }

        const env = loadEnv(server.config.mode, process.cwd(), '');
        Object.assign(process.env, env);

        const apiReq = req as IncomingMessage & { query?: Record<string, string> };
        apiReq.query = query;

        const apiRes = res as ServerResponse & {
          status: (code: number) => typeof apiRes;
          json: (payload: unknown) => void;
        };

        apiRes.status = (code: number) => {
          apiRes.statusCode = code;
          return apiRes;
        };

        apiRes.json = (payload: unknown) => {
          if (!apiRes.headersSent) {
            apiRes.setHeader('Content-Type', 'application/json');
          }
          apiRes.end(JSON.stringify(payload));
        };

        try {
          const mod = (await server.ssrLoadModule(modulePath)) as {
            default: (r: typeof apiReq, w: typeof apiRes) => Promise<void> | void;
          };
          await mod.default(apiReq, apiRes);
        } catch (err) {
          console.error(`[API Dev Middleware Error] ${pathname}:`, err);
          if (!apiRes.headersSent) {
            const statusCode =
              typeof err === 'object' &&
              err !== null &&
              'statusCode' in err &&
              typeof (err as { statusCode: unknown }).statusCode === 'number'
                ? (err as { statusCode: number }).statusCode
                : 500;
            apiRes.status(statusCode).json({
              error: err instanceof Error ? err.message : 'Local API middleware error',
            });
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  Object.assign(process.env, env);

  return {
    root: projectRoot,
    envDir: projectRoot,
    plugins: [react(), tailwindcss(), ecoApiDevPlugin()],
  };
});

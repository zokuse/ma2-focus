import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { handleTelnetApi } from "./server/telnet-api.mjs";

function telnetDevMiddleware(): Plugin {
  return {
    name: "ma2-telnet-api",
    configureServer(server) {
      server.middlewares.use(
        async (
          req: IncomingMessage,
          res: ServerResponse,
          next: (err?: unknown) => void,
        ) => {
          try {
            const handled = await handleTelnetApi(req, res);
            if (!handled) next();
          } catch (err) {
            next(err);
          }
        },
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), telnetDevMiddleware()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 3000,
    strictPort: true,
  },
});

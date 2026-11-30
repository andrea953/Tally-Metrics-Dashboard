import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import { safeRequestLogUrl } from "./lib/safe-request-url";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: safeRequestLogUrl(req.url),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors((req, callback) => {
  const origin = req.get("origin");
  if (!origin) {
    callback(null, { origin: false, credentials: true });
    return;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = getClerkProxyHost(req)?.toLowerCase();
    callback(null, {
      origin: !!requestHost && originHost === requestHost,
      credentials: true,
    });
  } catch {
    callback(null, { origin: false, credentials: true });
  }
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY) {
  app.use(
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );
} else {
  logger.warn("Clerk keys not configured — running without Clerk middleware");
}

app.use("/api", router);

const candidateDistDirs = [
  path.resolve(process.cwd(), "artifacts/data-app/dist/public"),
  path.resolve(process.cwd(), "../data-app/dist/public"),
];
const frontendDistDir = candidateDistDirs.find((dir) =>
  fs.existsSync(path.join(dir, "index.html")),
);

if (frontendDistDir) {
  app.use(express.static(frontendDistDir));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(frontendDistDir, "index.html"));
  });
}

export default app;

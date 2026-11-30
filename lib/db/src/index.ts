import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

function createMockQuery(result: unknown[]) {
  const promise = Promise.resolve(result);
  const chain: Record<string, unknown> = {
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    finally: promise.finally.bind(promise),
  };
  const proxy: unknown = new Proxy(chain, {
    get(target, prop) {
      if (prop in target) {
        return target[prop as string];
      }
      if (prop === "from") {
        return (table: unknown) => {
          if (table === schema.bookingReminderSettingsTable && result.length === 0) {
            return createMockQuery([
              {
                id: "default",
                scopeStart: new Date().toISOString().slice(0, 10),
                lastPreparedAt: null,
                preparationUnavailable: true,
              },
            ]);
          }
          return proxy;
        };
      }
      return () => proxy;
    },
  });
  return proxy;
}

function createMockDb(): NodePgDatabase<typeof schema> {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };

  const mock = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "query") {
          return new Proxy({}, { get: () => noOp });
        }
        if (prop === "select") {
          return (fields?: Record<string, unknown>) => {
            if (fields && "count" in fields) {
              return createMockQuery([{ count: 0 }]);
            }
            return createMockQuery([]);
          };
        }
        if (prop === "insert" || prop === "update" || prop === "delete") {
          return () => createMockQuery([]);
        }
        if (prop === "execute") {
          return async () => [];
        }
        if (prop === "transaction") {
          return async (fn: (tx: NodePgDatabase<typeof schema>) => Promise<unknown>) =>
            fn(mock as NodePgDatabase<typeof schema>);
        }
        return async () => [];
      },
    },
  );

  return mock as NodePgDatabase<typeof schema>;
}

let pool: pg.Pool;
let db: NodePgDatabase<typeof schema>;

if (process.env.DATABASE_URL) {
  try {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool, { schema });
  } catch {
    console.warn("[AI Studio] Database not connected — using in-memory mock");
    pool = {
      query: async () => ({ rows: [] }),
      connect: async () => ({ query: async () => ({ rows: [] }), release: () => {} }),
    } as unknown as pg.Pool;
    db = createMockDb();
  }
} else {
  console.warn("[AI Studio] DATABASE_URL not set — using in-memory mock database");
  pool = {
    query: async () => ({ rows: [] }),
    connect: async () => ({ query: async () => ({ rows: [] }), release: () => {} }),
  } as unknown as pg.Pool;
  db = createMockDb();
}

export { pool, db };
export * from "./schema";

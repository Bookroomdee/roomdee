import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { serverEnv } from "@/config/env.server";

// prepare: false required for Supabase PgBouncer in transaction mode
const client = postgres(serverEnv.DATABASE_URL, { prepare: false });

export const db = drizzle(client, { schema });

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

export type Database = ReturnType<typeof openDatabase>;

export function openDatabase(url: string) {
  return drizzle(postgres(url, { max: 10, connect_timeout: 10 }));
}

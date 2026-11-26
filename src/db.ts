import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export function openDatabase(url: string | undefined) {
  if (!url) throw new Error('Configure DATABASE_URL ou TEST_DATABASE_URL antes de executar.');
  const client = postgres(url, { max: 10, connect_timeout: 5 });
  return { db: drizzle(client), close: () => client.end() };
}

export type Database = ReturnType<typeof openDatabase>['db'];

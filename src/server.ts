import { createApp } from './app';
import { openDatabase } from './db';

const { db, close } = openDatabase(process.env.DATABASE_URL);
const server = Bun.serve({ hostname: '127.0.0.1', port: 3000, fetch: createApp(db).fetch });
console.log(`Reservas API: ${server.url}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await server.stop();
    await close();
  });
}

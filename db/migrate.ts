import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { openDatabase } from '../src/db';

const { db, close } = openDatabase(process.env.DATABASE_URL);
try {
  await migrate(db, { migrationsFolder: new URL('./migrations', import.meta.url).pathname });
  console.log('Migrações aplicadas.');
} finally {
  await close();
}

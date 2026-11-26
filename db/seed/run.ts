import { sql } from 'drizzle-orm';
import { openDatabase } from '../../src/db';

const { db, close } = openDatabase(process.env.DATABASE_URL);
try {
  const seed = await Bun.file(new URL('./demo.sql', import.meta.url)).text();
  await db.execute(sql.raw(seed));
  console.log('Salas e horários de demonstração cadastrados.');
} finally {
  await close();
}

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createApp } from '../src/app';
import { openDatabase } from '../src/db';
import { reservations, rooms, slots } from '../src/schema';

const testUrl = process.env.TEST_DATABASE_URL;
const target = testUrl ? URL.parse(testUrl) : null;
if (!target || !['postgres:', 'postgresql:'].includes(target.protocol) || !/^\/[a-z0-9_]+_test$/i.test(target.pathname) || target.search || target.hash) {
  throw new Error('TEST_DATABASE_URL deve apontar para um banco dedicado com nome terminado em _test, sem parâmetros na URL.');
}
const { db, close } = openDatabase(testUrl);
const roomId = crypto.randomUUID();
const firstSlot = crypto.randomUUID();
const contestedSlot = crypto.randomUUID();
const nextDaySlot = crypto.randomUUID();
const day = '2099-07-10';
let server: Bun.Server<undefined> | undefined;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: new URL('../db/migrations', import.meta.url).pathname });
  await db.transaction(async (tx) => {
    await tx.insert(rooms).values({ id: roomId, name: 'Sala de integração' });
    await tx.insert(slots).values([
      { id: firstSlot, roomId, startsAt: new Date('2099-07-10T03:00:00Z') },
      { id: contestedSlot, roomId, startsAt: new Date('2099-07-11T02:30:00Z') },
      { id: nextDaySlot, roomId, startsAt: new Date('2099-07-11T03:00:00Z') },
    ]);
  });
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: createApp(db).fetch });
});

afterAll(async () => {
  try {
    if (server) {
      await server.stop(true);
      await db.transaction(async (tx) => {
        await tx.delete(reservations).where(inArray(reservations.slotId, [firstSlot, contestedSlot, nextDaySlot]));
        await tx.delete(slots).where(eq(slots.roomId, roomId));
        await tx.delete(rooms).where(eq(rooms.id, roomId));
      });
    }
  } finally {
    await close();
  }
});

const request = (path: string, init?: RequestInit) => fetch(new URL(`/api/v1${path}`, server!.url), init);
const reserve = (slotId: string) => request('/reservations', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slotId }),
});
const cancel = (id: string) => request(`/reservations/${id}`, { method: 'DELETE' });

async function availability(date = day) {
  const response = await request(`/availability?date=${date}`);
  expect(response.status).toBe(200);
  const payload = await response.json() as { timeZone: string; slots: { id: string; startsAt: string; endsAt: string; room: { id: string } }[] };
  expect(payload.timeZone).toBe('America/Sao_Paulo');
  return payload.slots.filter((slot) => slot.room.id === roomId);
}

describe('reservas com HTTP e PostgreSQL reais', () => {
  test('lista horários do dia em São Paulo, ordenados, com duração de 30 min', async () => {
    const available = await availability();
    expect(available.map((slot) => slot.id)).toEqual([firstSlot, contestedSlot]);
    expect(available[1]?.endsAt).toBe('2099-07-11T03:00:00.000Z');
    expect((await availability('2099-07-11')).map((slot) => slot.id)).toEqual([nextDaySlot]);
  });

  test('reserva, rejeita duplicata, cancela e permite nova reserva', async () => {
    const created = await reserve(firstSlot);
    expect(created.status).toBe(201);
    const { id, slotId } = await created.json() as { id: string; slotId: string };
    expect(slotId).toBe(firstSlot);
    expect((await availability()).map((slot) => slot.id)).not.toContain(firstSlot);
    expect((await reserve(firstSlot)).status).toBe(409);
    const cancelled = await cancel(id);
    expect(cancelled.status).toBe(204);
    expect(await cancelled.text()).toBe('');
    expect((await availability()).map((slot) => slot.id)).toContain(firstSlot);
    const replacement = await reserve(firstSlot);
    expect(replacement.status).toBe(201);
    const next = await replacement.json() as { id: string };
    expect(next.id).not.toBe(id);
    expect((await cancel(id)).status).toBe(204);
    expect((await availability()).map((slot) => slot.id)).not.toContain(firstSlot);
    expect((await cancel(next.id)).status).toBe(204);
  });

  test('duas requisições paralelas: uma 201, outra 409, uma única reserva ativa', async () => {
    const results = await Promise.all([reserve(contestedSlot), reserve(contestedSlot)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const loser = results.find((r) => r.status === 409)!;
    expect(await loser.json()).toMatchObject({ error: { code: 'SLOT_ALREADY_RESERVED' } });
    const winner = await results.find((r) => r.status === 201)!.json() as { id: string };
    const active = await db.select({ id: reservations.id }).from(reservations)
      .where(and(eq(reservations.slotId, contestedSlot), isNull(reservations.cancelledAt)));
    expect(active).toEqual([{ id: winner.id }]);
    expect((await cancel(winner.id)).status).toBe(204);
  });

  test('responde 404 para horário ou reserva inexistente', async () => {
    expect((await reserve(crypto.randomUUID())).status).toBe(404);
    expect((await cancel(crypto.randomUUID())).status).toBe(404);
  });

  test('rejeita data inválida, UUID inválido, JSON malformado e mídia incorreta', async () => {
    expect((await request('/availability?date=2099-02-29')).status).toBe(400);
    expect((await cancel('abc')).status).toBe(400);
    expect((await reserve('abc')).status).toBe(400);
    expect((await request('/reservations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
    })).status).toBe(400);
    expect((await request('/reservations', { method: 'POST', body: '{}' })).status).toBe(415);
  });
});

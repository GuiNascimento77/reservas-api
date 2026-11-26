import { and, asc, eq, gte, isNull, lt, notExists, sql } from 'drizzle-orm';
import type { Database } from './db';
import { reservations, rooms, slots } from './schema';

export const BOOKING_TIME_ZONE = 'America/Sao_Paulo';
const SLOT_DURATION_MS = 30 * 60 * 1000;

export function reservationService(db: Database) {
  return {
    async listAvailability(date: string) {
      const start = sql`(${date}::date::timestamp AT TIME ZONE ${BOOKING_TIME_ZONE})`;
      const end = sql`((${date}::date + 1)::timestamp AT TIME ZONE ${BOOKING_TIME_ZONE})`;
      const activeReservation = db.select({ id: reservations.id }).from(reservations)
        .where(and(eq(reservations.slotId, slots.id), isNull(reservations.cancelledAt)));

      const available = await db.select({
        id: slots.id, roomId: rooms.id, roomName: rooms.name, startsAt: slots.startsAt,
      }).from(slots).innerJoin(rooms, eq(rooms.id, slots.roomId))
        .where(and(gte(slots.startsAt, start), lt(slots.startsAt, end), notExists(activeReservation)))
        .orderBy(asc(slots.startsAt), asc(rooms.name), asc(slots.id));

      return available.map(({ id, roomId, roomName, startsAt }) => ({
        id, room: { id: roomId, name: roomName },
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + SLOT_DURATION_MS).toISOString(),
      }));
    },

    async reserve(slotId: string) {
      const [slot] = await db.select({ id: slots.id }).from(slots).where(eq(slots.id, slotId));
      if (!slot) return { kind: 'not_found' } as const;

      // A disponibilidade lida antes do INSERT pode ter mudado: o índice decide quem ganha.
      const [reservation] = await db.insert(reservations).values({ slotId })
        .onConflictDoNothing({ target: reservations.slotId, where: sql`${reservations.cancelledAt} IS NULL` })
        .returning({ id: reservations.id, slotId: reservations.slotId, createdAt: reservations.createdAt });
      if (!reservation) return { kind: 'conflict' } as const;
      return { kind: 'created', reservation: { ...reservation, createdAt: reservation.createdAt.toISOString() } } as const;
    },

    async cancel(id: string) {
      const [updated] = await db.update(reservations).set({ cancelledAt: sql`now()` })
        .where(and(eq(reservations.id, id), isNull(reservations.cancelledAt)))
        .returning({ id: reservations.id });
      if (updated) return true;
      // Repetir o cancelamento não altera o horário original, nem afeta uma nova reserva.
      const [existing] = await db.select({ id: reservations.id }).from(reservations).where(eq(reservations.id, id));
      return Boolean(existing);
    },
  };
}

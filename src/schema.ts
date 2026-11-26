import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const rooms = pgTable('rooms', {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
});

export const slots = pgTable('slots', {
  id: uuid().defaultRandom().primaryKey(),
  roomId: uuid('room_id').notNull().references(() => rooms.id),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
}, (t) => [
  unique('slots_room_start_unique').on(t.roomId, t.startsAt),
  check('slots_half_hour_alignment', sql`extract(epoch from ${t.startsAt}) % 1800 = 0`),
]);

export const reservations = pgTable('reservations', {
  id: uuid().defaultRandom().primaryKey(),
  slotId: uuid('slot_id').notNull().references(() => slots.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('reservations_one_active_per_slot').on(t.slotId).where(sql`${t.cancelledAt} IS NULL`),
]);

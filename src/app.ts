import { Hono } from 'hono';
import { z } from 'zod';
import type { Database } from './db';
import { BOOKING_TIME_ZONE, reservationService } from './reservations';

const reserveBody = z.strictObject({ slotId: z.uuid() });
const dateSchema = z.iso.date().refine((date) => !date.startsWith('0000-'));
const failure = (code: string, message: string) => ({ error: { code, message } });

export function createApp(db: Database) {
  const app = new Hono();
  const service = reservationService(db);

  app.get('/api/v1/availability', async (c) => {
    const date = dateSchema.safeParse(c.req.query('date'));
    if (!date.success) return c.json(failure('INVALID_DATE', 'Informe uma data válida no formato AAAA-MM-DD.'), 400);
    return c.json({ date: date.data, timeZone: BOOKING_TIME_ZONE, slots: await service.listAvailability(date.data) });
  });

  app.post('/api/v1/reservations', async (c) => {
    if (c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return c.json(failure('UNSUPPORTED_MEDIA_TYPE', 'Use Content-Type: application/json.'), 415);
    }
    const payload = reserveBody.safeParse(await c.req.json().catch(() => undefined));
    if (!payload.success) return c.json(failure('INVALID_BODY', 'Envie um objeto JSON contendo apenas slotId (UUID).'), 400);
    const result = await service.reserve(payload.data.slotId);
    if (result.kind === 'not_found') return c.json(failure('SLOT_NOT_FOUND', 'Horário não encontrado.'), 404);
    if (result.kind === 'conflict') return c.json(failure('SLOT_ALREADY_RESERVED', 'Este horário já está reservado.'), 409);
    return c.json(result.reservation, 201);
  });

  app.delete('/api/v1/reservations/:id', async (c) => {
    const id = z.uuid().safeParse(c.req.param('id'));
    if (!id.success) return c.json(failure('INVALID_ID', 'Informe um ID de reserva válido.'), 400);
    if (!(await service.cancel(id.data))) return c.json(failure('RESERVATION_NOT_FOUND', 'Reserva não encontrada.'), 404);
    return c.body(null, 204);
  });

  app.notFound((c) => c.json(failure('ROUTE_NOT_FOUND', 'Rota não encontrada.'), 404));
  app.onError((error, c) => {
    // Não loga a mensagem do driver, que pode conter SQL, parâmetros ou configuração.
    console.error('Unhandled request error', c.req.method, error.name);
    return c.json(failure('INTERNAL_ERROR', 'Erro interno.'), 500);
  });
  return app;
}

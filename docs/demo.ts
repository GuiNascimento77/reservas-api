export {};

const baseUrl = process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:3000';
const day = Bun.argv[2] ?? Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' })
  .format(new Date(Date.now() + 86_400_000));
const url = (path: string) => new URL(`/api/v1/${path}`, baseUrl);
const pending = new Set<string>();

async function availability() {
  const response = await fetch(url(`availability?date=${encodeURIComponent(day)}`));
  if (!response.ok) throw new Error(`Disponibilidade: HTTP ${response.status}`);
  return (await response.json() as { slots: { id: string; startsAt: string; room: { name: string } }[] }).slots;
}

async function cancel(id: string) {
  const response = await fetch(url(`reservations/${id}`), { method: 'DELETE' });
  if (response.status !== 204) throw new Error(`Cancelamento: HTTP ${response.status}`);
  pending.delete(id);
}

try {
  const slot = (await availability())[0];
  if (!slot) throw new Error(`Nenhum horário livre em ${day}. Rode bun run db:seed ou informe outra data.`);
  console.log(`${slot.room.name} • ${slot.startsAt} (${slot.id})`);
  const attempt = async () => {
    const res = await fetch(url('reservations'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slotId: slot.id }),
    });
    if (res.status === 201) pending.add((await res.json() as { id: string }).id);
    return res.status;
  };
  const outcomes = await Promise.allSettled([attempt(), attempt()]);
  const statuses = outcomes.map((outcome) => {
    if (outcome.status === 'rejected') throw outcome.reason;
    return outcome.value;
  });
  console.log(`Duas tentativas em paralelo: HTTP ${statuses.join(' e HTTP ')}.`);
  if (!statuses.includes(201) || !statuses.includes(409)) throw new Error('Esperava exatamente um 201 e um 409.');
  if ((await availability()).some((item) => item.id === slot.id)) throw new Error('O horário ainda consta como disponível.');
  await cancel([...pending][0]!);
  console.log('Cancelamento: HTTP 204.');
  if (!(await availability()).some((item) => item.id === slot.id)) throw new Error('O horário não voltou à lista.');
  console.log('Horário novamente disponível.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  for (const id of pending) {
    try { await cancel(id); } catch (error) { console.error(error); process.exitCode = 1; }
  }
}

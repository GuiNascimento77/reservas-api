INSERT INTO rooms (id, name) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Sala Horizonte'),
  ('10000000-0000-4000-8000-000000000002', 'Sala Ipê')
ON CONFLICT (id) DO NOTHING;

INSERT INTO slots (room_id, starts_at)
SELECT r.id, ((now() AT TIME ZONE 'America/Sao_Paulo')::date + days.offset_days
    + time '09:00' + half_hours.offset_slots * interval '30 minutes') AT TIME ZONE 'America/Sao_Paulo'
FROM rooms r
CROSS JOIN generate_series(1, 7) AS days(offset_days)
CROSS JOIN generate_series(0, 7) AS half_hours(offset_slots)
WHERE r.id IN ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002')
ON CONFLICT (room_id, starts_at) DO NOTHING;

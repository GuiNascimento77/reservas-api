# Decisões técnicas

## O PostgreSQL impede a dupla reserva

Consultar se o horário está livre e só depois gravar não basta: duas requisições podem ler a mesma disponibilidade antes de qualquer uma gravar. Um índice único parcial em `reservations(slot_id) WHERE cancelled_at IS NULL` mantém, no máximo, uma reserva ativa por horário, inclusive com duas instâncias da API. A inserção usa `ON CONFLICT ... DO NOTHING` apontando para esse índice: se nenhuma linha for criada, a rota responde `409`. O `SELECT` inicial só distingue um horário inexistente (`404`); não decide se pode reservar.

O catálogo não expõe remoção de horários. Cancelar marca a reserva histórica com `cancelled_at`; não apaga a linha. Um cancelamento repetido responde `204` sem regravar o timestamp e sem afetar uma eventual nova reserva. O trade-off é acumular histórico; retenção e auditoria de usuários ficam fora do MVP.

## Horários discretos e um fuso de referência

Cada sala tem horários fixos de 30 minutos, com início alinhado à hora ou à meia hora e uma combinação única de `(room_id, starts_at)`. A duração é derivada; não há intervalos arbitrários. O PostgreSQL armazena instantes como `timestamptz`. `date` representa o dia em `America/Sao_Paulo`, consultado entre duas meias-noites locais, e os horários são retornados em UTC.

## Limites do projeto

API para demonstração local, sem autenticação ou autorização. Os slots vêm do catálogo provisionado pelo seed; o MVP não tem política de antecedência, reserva recorrente, pagamento nem gerenciamento de salas pela API. O calendário de uma sala ocupada pode mudar entre a listagem e o clique: o cliente deve tratar `409` e consultar a disponibilidade novamente.

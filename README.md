# Reservas de salas — API REST

Duas pessoas tentam reservar a mesma sala no mesmo horário. O PostgreSQL garante que só uma consiga: a primeira gravação aceita retorna `201 Created`, e a outra retorna `409 Conflict`. Ao cancelar, o horário volta para a lista sem apagar o registro da reserva anterior.

**Stack:** TypeScript · Bun · Hono · Drizzle ORM · PostgreSQL 17

**Escopo:** consultar disponibilidade, reservar e cancelar. Projeto de portfólio para rodar localmente; não publique esta API sem controle de acesso.

## Rodar localmente

Pré-requisitos: [Bun 1.4.4](https://bun.sh/) e Docker com Compose v2. Na raiz do repositório:

```sh
cp .env.example .env
bun install --frozen-lockfile
docker compose up -d --wait
bun run db:migrate
bun run db:seed
bun run dev
```

A API fica em `http://127.0.0.1:3000`. O seed cria horários fictícios para os próximos sete dias em São Paulo e pode ser executado novamente sem duplicá-los. Se você já tem PostgreSQL, crie os bancos `reservas` e `reservas_test`, ajuste as duas URLs no `.env` e pule o Compose. O serviço do Compose usa a porta `5432` e credenciais públicas de desenvolvimento, limitadas ao acesso local.

## Demo: duas pessoas, uma vaga

Em outro terminal, com a API rodando:

```sh
bun run demo
```

O script escolhe um horário livre para amanhã no fuso de São Paulo, dispara duas reservas em paralelo, confere que o horário saiu da listagem, cancela a reserva criada e verifica se o horário voltou. Você deve ver `201` e `409`, em qualquer ordem, seguidos de `204`. Para usar outra data: `bun run demo AAAA-MM-DD`.

## Rotas

| Método | Endpoint | Resultado |
| --- | --- | --- |
| `GET` | `/api/v1/availability?date=AAAA-MM-DD` | `200` com horários livres para aquele dia em `America/Sao_Paulo` |
| `POST` | `/api/v1/reservations` | `201` com a reserva ou `409` se o horário já estiver ocupado |
| `DELETE` | `/api/v1/reservations/{id}` | `204` se cancelada ou já cancelada, `404` se não existir |

Use `Content-Type: application/json` e `{"slotId":"<uuid do horário>"}` no `POST`. O `DELETE` usa o **ID da reserva**, não o ID do horário. Veja exemplos completos e respostas de erro no [contrato OpenAPI](docs/api.yaml).

## Testes e arquitetura

```sh
bun run typecheck
bun run build
bun test
```

A suíte usa a URL `TEST_DATABASE_URL`, aplica as migrações e sobe a API em uma porta efêmera. Os testes verificam o dia no fuso correto, entradas inválidas, reserva, cancelamento e uma disputa concorrente. Nesse último teste, além de conferir os status HTTP, a suíte verifica que só existe uma reserva ativa no PostgreSQL. O [workflow de CI](.github/workflows/ci.yml) roda as mesmas verificações em pushes e pull requests.

```text
HTTP → src/app.ts → src/reservations.ts → Drizzle → PostgreSQL
                          src/schema.ts → db/migrations/
```

Veja [por que a garantia fica no banco](docs/decisoes.md), como o cancelamento mantém o histórico e quais regras ficaram fora do MVP.

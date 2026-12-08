# Banco da suíte de integração

Use uma instância descartável de PostgreSQL. `TEST_DATABASE_URL` precisa apontar para um banco com nome terminado em `_test` e não aceita parâmetros na URL. O Compose e o CI já usam `reservas_test`. Não aponte a suíte para o banco da aplicação: os testes aplicam migrações e gravam dados fictícios. Rode `bun test` com o banco de testes iniciado.

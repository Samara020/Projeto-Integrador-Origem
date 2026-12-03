# Card #52: validação de integridade na revisão 888a76e

## Identificação e limites

- Referência: `Samara020/Projeto-Integrador-Origem`, `main` em
  `888a76eec58d4131f27eaa18c583c283b7c58c84`, verificada com `git ls-remote`.
- CI: [run 46986099551](https://github.com/Samara020/Projeto-Integrador-Origem/actions/runs/46986099551),
  evento push, mesmo SHA, conclusão success. O workflow usa PostgreSQL 17 e Node 24.
- Execução abaixo: Linux, PostgreSQL 16.16, Node 24.23.0, Prisma 5.22.0;
  instância local e bases descartáveis exclusivas.
- O [relatório de 30/11](relacionamentos-integridade.md), introduzido pelo
  commit `36722418949e36c9100758b27f8cbb0e193de4ad`, registra outra execução,
  em Windows/PostgreSQL 17: 243 testes. Não é resultado desta rodada.
- Evidências desta rodada: [`evidencias/card52-888a76e/`](evidencias/card52-888a76e/).
  Elas não contêm dados de produção. A massa local contém apenas dados de teste.

## Resultados e checklist

| Item | Comando ou teste | Resultado nesta revisão | Evidência / limite |
|---|---|---|---|
| Bootstrap limpo | `prepararBanco()` duas vezes em base vazia | Passou; 01, 02, 04, 07, 08, 11, 12, 13 e seed local; reaplicação 07–13 | `setup-card52_limpo.log`; seed apenas na base descartável |
| Atualização com dados anteriores | 01/02/04, inserir usuário sintético, `prepararBanco()` duas vezes | Passou; usuário anterior preservado, reaplicação sem erro | `setup-card52_legado.log`, `assertions-legado.log`; não cobre todas as variantes legadas |
| Inserção, JOIN, UPDATE, DELETE | `psql -X -v ON_ERROR_STOP=1 -f casos.sql` | Assertions passaram | `casos.sql`, `casos.log` |
| UNIQUE, FK, NOT NULL, CHECK | Mesmo comando; blocos com tratamento de exceção | `23505`, `23503`, `23502`, `23514` | `casos.log` |
| Ações referenciais | Mesmo comando; UPDATE/DELETE NO ACTION | Ambos rejeitados com `23503` | `casos.log`; CASCADE de ticket coberto na suíte `relacionamentos-integridade.test.ts` |
| Rollback | Mesmo comando, inserção e `ROLLBACK` | Assertion confirmou ausência posterior | `casos.log` |
| Catálogo e filas | Consultas a `pg_constraint`, `pg_indexes`, `pg_trigger`, `information_schema.columns` | 21 tabelas, 28 CHECK, 25 FK, 21 PK, 6 UNIQUE; zero constraints não validadas; fila e notificações presentes | `catalogo-legado.log`, `assertions-legado.log`; presença não prova migração de dados legados |
| Testes backend | `npm test -- --verbose --no-colors` | 24 suítes, 297 testes aprovados | `jest-resumo.log`; inclui integridade, fila e autenticação |
| Compilação | `npm run prisma:generate`, `npm run build`, `npx tsc --project tests/tsconfig.json --noEmit` | Sucesso | `build.log`, `tsc-tests.log` vazio; não substitui CI |
| Prisma separado | `npx prisma migrate deploy` em outra base vazia | Seis migrações aplicadas | `prisma-deploy.log`; não equivale ao bootstrap SQL |
| Contrato de autenticação | Suíte completa, `auth.test.ts` e `seguranca-regressao.test.ts` | Inclui logout/revogação e invalidação de sessões | Testes locais; `src/lib/revogacao-token.ts` cria tabelas sob demanda; não comprova permissões ou estado em produção |

## Comparação dos caminhos e risco de deploy

O bootstrap SQL aplica `01`, `02`, `04`, depois `07`, `08`, `11`, `12`, `13`.
O CI usa `01`, `02`, `04` na base de testes, e `backend/app/tests/setup.ts`
aplica `07`, `08`, `11`, `12`, `13`. O bootstrap da aplicação acrescenta o
seed `05` quando não há usuários: não usar esse seed de desenvolvimento em
produção.

Em base **separada**, `prisma migrate deploy` aplicou com sucesso as seis
migrações registradas, incluindo fila. A comparação das colunas, constraints
e índices com a base de bootstrap está em `objetos-card52_prisma.txt`,
`objetos-card52_legado.txt` e `diff-catalogos.txt`. A rota Prisma não contém,
por exemplo, a tabela `personalizacao`, campos de moderação de `avaliacao` e
diversos objetos de `08`/`11`/`12`. Há diferenças de nomes além de diferenças
de conteúdo: o diff é inventário para revisão, não equivalência semântica
automática. A existência das duas tabelas de fila não corrige essas diferenças.

O `schema.prisma`, as migrações Prisma e os scripts SQL não são uma única
baseline equivalente. Não executar indiscriminadamente os dois caminhos sobre
os mesmos objetos. A migração SQL `13` também altera notificações legadas e
pode manter `fk_usuario_id_usuario` anulável se não encontrar usuário: uma
instalação vazia não prova que esse backfill funcionará para dados existentes.
Os casos legados de notificações e a equivalência entre caminhos requerem
validação específica.

## Produção: baseline observada e encaminhamento ao #23

O inventário sanitizado recebido do SQL Editor do Supabase, projeto Origem
`ugtsnoayiambwjcibtsk`, schema `public`, é de 02/12/2026; não foi fornecido
horário preciso. Este agente não executou consultas em produção. O original
foi preservado em `supabase-catalogo.json`, SHA-256
`6716b09e2ae6068371efbe89bee4a0fbccd28254aff3e7a05b8dca59fbd9331c`.
Segundo o relato da coleta, `public._prisma_migrations` e
`supabase_migrations.schema_migrations` não existem nos esquemas esperados;
essa afirmação não está dentro do JSON e depende de evidência adicional.
A origem e o histórico do schema continuam desconhecidos: não há base para
declarar quais migrations foram aplicadas.

O inventário contém 20 tabelas e 57 constraints (PK/FK/UNIQUE/CHECK).
`personalizacao`, `tokens_revogados` e `sessoes_invalidadas_usuario` aparecem;
`fila_evento_pedido`, `notificacao_pedido` e `tentativa_login` não aparecem.
As tabelas de autenticação estão presentes em produção, mas não na base do
bootstrap local: `revogacao-token.ts` as cria sob demanda. Isso não comprova
permissões, comportamento do login, ou que a criação em runtime seja segura.

`python3 docs/testes/evidencias/card52-888a76e/comparar-catalogos.py` gera
`diff-supabase-bootstrap.txt` a partir do inventário e do catálogo local
`objetos-card52_legado.txt`, obtido após bootstrap `01/02/04/07/08/11/12/13`.
O resultado detalha cada objeto e identifica:

- 37 colunas somente na base local: 31 nas duas tabelas de fila/notificação,
  quatro em `tentativa_login` e `pagamento.chave_idempotencia` e
  `pagamento.motivo`.
- Cinco colunas somente em produção, pertencentes às tabelas de sessão/token.
- Nenhuma diferença de tipo básico ou nulidade entre as colunas de mesmo nome.
- 25 constraints somente na base local: 14 de fila/notificação, 10 CHECKs de
  `11` e a PK de `tentativa_login`. As duas PKs das tabelas de sessão/token
  aparecem somente em produção; nenhuma diferença de tipo entre nomes comuns.

Essa é uma **baseline observada, não aprovada**. O JSON informa nome e tipo
das constraints, mas não suas definições ou validação; também não informa
índices, triggers, funções, defaults, comprimentos, precisão, ações de FK,
grants ou RLS. Nomes e tipos coincidentes não provam equivalência. Atualizar
o inventário somente por metadados, incluindo esses atributos, e comparar por
objeto antes de definir o changeset. O inventário pode ter mudado desde a coleta.

### Sequência proposta para revisão, não autorização de execução

1. O responsável pelo #23 confirma ambiente e release a implantar, origem do
   schema, permissões e histórico; coleta o catálogo complementar e define
   uma baseline explícita aprovada. Não registrar migrations como aplicadas
   apenas porque objetos existem e não rodar `prisma migrate deploy` no
   schema existente sem estratégia de baseline revisada.
2. Preparar e ensaiar **uma migração incremental única**, derivada da diferença
   aprovada, em cópia isolada representativa. Começar pelos pré-requisitos de
   `08` pertinentes: campos de pagamento, índice de idempotência e
   `tentativa_login`, com validação de definições e permissões. Não assumir que
   executar `08` inteiro é inofensivo: ele atualiza `produto`, altera sua
   nulidade/default e pode remover e recriar um índice.
3. Tratar os dez CHECKs de `11` apenas após verificação aprovada da conformidade
   dos dados existentes, sem expor linhas pessoais; valores incompatíveis
   bloqueiam a validação. Avaliar locks, duração e transação. Depois verificar
   e criar os índices de `12` se necessários, com plano de impacto em escrita
   e janela de execução.
4. Em seguida tratar `13`: criar fila/notificação e suas constraints/índices,
   incluindo dependências de `pedido` e `usuario`; ensaiar também o cenário
   de tabelas/notificações legadas e backfill antes de decidir o DDL. Confirmar
   nulidade, FKs, CHECKs, unicidade e processamento funcional; a existência
   das tabelas isoladamente não comprova a migração.
5. Antes de qualquer execução, aprovar backup restaurável, janela, ordem,
   responsável, monitoramento, testes e estratégia de reversão. Rollback de
   DDL não é necessariamente seguro depois de a aplicação escrever: combinar
   pausa/compatibilidade da aplicação, recuperação testada e preservação dos
   novos dados. Não remover tabelas ou dados de produção como reversão padrão.
   Após execução autorizada, comparar novamente os catálogos e validar login,
   revogação, pagamento e fila com testes controlados.

Não aplicar sementes de desenvolvimento nem executar os dois caminhos de
migração sobre os mesmos objetos. A comparação complementar de produção e a
aprovação do plano seguem pendentes.

## Rodada independente e simulação de upgrade

O Agente de teste executou uma rodada independente no SHA
`888a76eec58d4131f27eaa18c583c283b7c58c84`: PostgreSQL 17.11 descartável,
`01/02/04` e setup Jest `07/08/11/12/13`. Foram aprovados build, **24/24
suítes e 297/297 testes**. O catálogo após os testes registrou 23 tabelas,
23 PK, 25 FK, 6 UNIQUE, 28 CHECK, 2 gatilhos e zero constraints não validadas.
As duas tabelas adicionais de autenticação são criadas sob demanda durante os
testes; o bootstrap local sem execução do fluxo de autenticação havia registrado
21 tabelas. O relatório do agente e os logs originais estão em
`/tmp/origem-23-52-AB3O77Uk/{relatorio.md,executar.sh,build.log,jest.log,postgres.log}`.
Itens 1–7 foram confirmados localmente; item 8 não teve nova falha local, mas
as divergências de produção exigem tratamento. A comparação por objeto dessa
rodada com a coleta de produção é a descrita na seção anterior, não uma
conclusão inferida apenas da contagem de tabelas.

Antigravity informou o candidato do #23
`c86b3c54dfaaae145cc3349fc59839a7e2379f26`, filho de `888a76e`. Conferimos
`git diff 888a76e c86b3c5 -- database/sql backend/app/prisma` vazio. As mudanças
de autenticação desse candidato precisam de validação própria no ambiente
correspondente; esta simulação não as executa. Antigravity informou que não
conseguiu coletar diretamente as definições complementares no portal.

### Simulação local em PostgreSQL 17.11

Em base local vazia distinta, foram aplicados `01`, `02`, `04`, `07` e as
primeiras 140 linhas do `08`, além de tabelas e fixtures sintéticas de sessão
e token. Antes do upgrade, `comparar-catalogos.py` encontrou **zero diferenças**
nos nomes de tabelas, colunas, tipos básicos, nulidade e nomes/tipos de
constraints em relação ao inventário sanitizado. Este é um modelo dos
atributos observados, não uma cópia do banco de produção.

Foi testada uma sequência SQL **exclusiva de simulação**, duas vezes:
`simulacao-incremento-08.sql`, `11`, `12`, `13`. Ela preservou usuário, loja,
pedido, sessão e token sintéticos; verificou dez CHECKs, ausência de constraints
não validadas e os três índices adicionados. Uma transação descartada testou
inserção/JOIN de evento e notificação, duplicidade `23505` e FK `23503`.
O catálogo após o upgrade contém 23 PK, 25 FK, 6 UNIQUE e 28 CHECK. Na
comparação de colunas, nomes/tipos/definições de constraints e índices com o
bootstrap local anterior, todos os objetos do bootstrap estavam presentes e
as únicas adições eram as tabelas de sessão/token.

Evidências: `ambiente.log`, `baseline.log`, `diff-baseline.txt`,
`upgrade-1.log`, `upgrade-2.log`, `verificar.log` e `catalogo-upgrade.log`
na pasta desta rodada. O catálogo detalhado é **do banco local**, inclusive
suas definições, triggers, grants e RLS; não deve ser apresentado como catálogo
de produção. A reprodução em outra base local vazia usa:

```bash
# Crie antes uma instância PostgreSQL descartável e a base card52_simulacao vazia.
export PGHOST=127.0.0.1 PGPORT=32777 PGUSER=postgres
export PGDATABASE=card52_simulacao PGPASSWORD='senha-local'
bash docs/testes/evidencias/card52-888a76e/simulacao-executar.sh \
  /tmp/opencode/card52-evidencias/nova-rodada
```

O script recusa host/nome diferentes, base não vazia e script `08` alterado.
As fixtures e o incremento usado no ensaio estão versionados na mesma pasta.
Não usar o incremento de ensaio diretamente em produção: a coleta ainda não
traz definições completas de constraints, índices, triggers, grants, RLS,
histórico ou conformidade dos dados reais. A simulação não cobre dados legados
de notificação, permissões do papel da API nem execução do worker. Antes de
uma aplicação pelos portais, #23 deve obter esses metadados em leitura, revisar
o changeset contra o catálogo atual, ensaiar as lacunas e aprovar backup,
janela, impacto e reversão. Nenhuma operação de produção foi executada aqui.

## Reprodução local

Use exclusivamente uma instância PostgreSQL descartável. Na rodada foi criado
um cluster próprio com `initdb -D /tmp/opencode/card52-evidencias/pg -A trust
--no-locale -E UTF8` e `pg_ctl` na porta 47652, vinculado a `127.0.0.1`.
Foram criadas bases distintas `card52_tests`, `card52_limpo`,
`card52_legado` e `card52_prisma`. Nenhum comando abaixo deve apontar para
produção.

```bash
# Na raiz, aplicar a base para testes e legado:
for db in card52_tests card52_legado; do
  for f in 01_create_tables.sql 02_integrity_rules.sql 04_create_indexes.sql; do
    psql "$db" -X -v ON_ERROR_STOP=1 -f "database/sql/$f"
  done
done
psql card52_legado -X -v ON_ERROR_STOP=1 -c \
  "INSERT INTO usuario(nome,email,senha,usuario_tipo) VALUES ('Teste legado','card52@example.invalid','hash-teste','COMPRADOR')"
# Em backend/app, DATABASE_URL deve apontar para card52_limpo e depois card52_legado.
AUTO_SETUP_DB=true node -e 'const {prepararBanco}=require("./dist/lib/setup-db"); const p=require("./dist/lib/prisma").default; (async()=>{await prepararBanco();await prepararBanco()})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>p.$disconnect())'
psql card52_legado -X -v ON_ERROR_STOP=1 -f ../../docs/testes/evidencias/card52-888a76e/casos.sql
# Em base card52_tests exclusiva, com DATABASE_URL_TEST e sem DATABASE_URL:
npm test -- --verbose --no-colors
# Em base card52_prisma separada:
npx prisma migrate deploy
```

Configure `PGHOST`, `PGPORT`, `PGUSER`, `DATABASE_URL`, `DATABASE_URL_TEST`,
`DIRECT_URL`, `JWT_SECRET` e `ADMIN_INVITE_CODE` para o ambiente descartável
antes dos comandos correspondentes. A validação independente e a comparação do
catálogo observado estão registradas nas seções anteriores. A comparação
complementar dos metadados e a validação do plano de atualização em produção
seguem pendentes.

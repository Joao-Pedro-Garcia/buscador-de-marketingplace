# PRICEHUNTER

**Encontre. Compare. Economize.** — comparador pessoal de preços que pesquisa **Mercado Livre, Shopee e
AliExpress** em paralelo usando somente APIs oficiais.

- Relatório técnico (APIs, provedores, custos, arquitetura): [`docs/RELATORIO-TECNICO.md`](docs/RELATORIO-TECNICO.md)

## Rodar

```bash
npm install
cp .env.example .env.local   # preencha as credenciais (só no servidor)
npm run build && npm start   # http://localhost:3000
# desenvolvimento: npm run dev
```

Requer **Node 22.5+** (usa o SQLite embutido `node:sqlite`; sem dependências nativas).
O banco fica em `data/pricehunter.db` (cache, consumo, histórico de preços, status das fontes).

Sem credenciais, cada marketplace aparece como **"Não configurado"** e nenhum resultado é inventado.
Para testar a interface antes das chaves: `PRICEHUNTER_DEMO=1` adiciona uma fonte **DEMONSTRAÇÃO** com dados
fictícios claramente rotulados (nunca gravados no histórico).

## Testes

```bash
npm test        # normalização, confiabilidade, deduplicação, filtros, ordenações, assinaturas e conectores
npm run lint    # checagem de tipos
```

## Estrutura

```
src/lib/core/       modelo normalizado, normalização, confiabilidade, deduplicação, filtros/ordenação (puro)
src/lib/adapters/   MercadoLivreAdapter, ShopeeAdapter, AliExpressAdapter, DemoAdapter, registro
src/lib/server/     SQLite, cache, limites/orçamento, HTTP, orquestrador de busca, validação
src/app/api/        /api/search (NDJSON progressivo), /api/status, /api/history
src/app/            páginas: início, resultados, comparador, meus itens, integrações
scripts/ml-oauth.mjs  gera o refresh token do Mercado Livre
```

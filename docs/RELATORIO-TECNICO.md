# PRICEHUNTER — Relatório técnico de arquitetura

**Data:** 07/12/2026 · **Escopo:** metabuscador de preços para Shopee, Mercado Livre e AliExpress

---

## 1. Resumo

| | Mercado Livre | Shopee | AliExpress |
|---|---|---|---|
| **Acesso oficial de busca** | API pública oficial (`api.mercadolibre.com`) | Affiliate Open API (GraphQL) | Open Platform: Affiliate API |
| **Cobertura** | Todo o marketplace via `/sites/MLB/search` *quando liberado*; senão, catálogo (subconjunto) | Produtos do programa de afiliados | Produtos do programa de afiliados |
| **Custo** | Gratuito | Gratuito | Gratuito |
| **Credenciais** | App + OAuth (refresh token) | AppId + Secret (afiliado aprovado) | App Key + Secret + Tracking ID |
| **Frete na busca** | Só "frete grátis: sim/não" | Não | Não |
| **Avaliação na busca** | Não | Nota (estrelas) | % de avaliações positivas |
| **Reputação do vendedor** | Sim (`/users/{id}`) | Tipo de loja (Mall/Indicado) | Não |
| **Status do conector** | Implementado (com fallback automático) | Implementado | Implementado |

**Decisão:** usar **somente as APIs oficiais** das três plataformas como fontes primárias. Nenhuma das três
oferece hoje, para terceiros, uma API de busca **irrestrita** e autorizada; ainda assim, as APIs de afiliados são
as únicas vias autorizadas para Shopee e AliExpress e cobrem a grande maioria dos anúncios ativos (vendedores
precisam aderir ao programa, o que é a regra nessas plataformas). Provedores de *scraping* foram avaliados e
**descartados** por violarem os termos de uso (ver §3).

---

## 2. APIs oficiais investigadas

### 2.1 Mercado Livre

- **Base:** `https://api.mercadolibre.com`
- **Busca geral:** `GET /sites/MLB/search?q=…&offset=…&limit=50&sort=price_asc|price_desc`
  - Paginação limitada a ~1.000 resultados por consulta.
  - **Situação atual:** desde 2025 há relatos públicos e recorrentes de **HTTP 403** neste endpoint mesmo com
    token válido (Reclame Aqui e fóruns de desenvolvedores); não há comunicado oficial explicando a mudança.
    O conector trata isso automaticamente (ver abaixo).
- **Catálogo (fallback):** `GET /products/search?status=active&site_id=MLB&q=…` + `GET /products/{id}/items`
  (anúncios que competem por cada produto de catálogo, com preço, frete grátis, vendedor e loja oficial).
- **Reputação:** `GET /users/{seller_id}` → `seller_reputation.level_id` (1_red…5_green),
  `power_seller_status` (MercadoLíder), `transactions` (totais e % positivo).
- **Autenticação:** OAuth 2.0. `POST /oauth/token` com `grant_type=refresh_token` (token de acesso de 6 h,
  refresh token **de uso único** — o servidor persiste o novo a cada renovação). Também é tentado
  `client_credentials` quando não há refresh token.
- **Dados ausentes na busca:** nota e nº de avaliações do produto, prazo de entrega, valor do frete pago
  (exige CEP via `/items/{id}/shipping_options`), marcação de patrocinado.
- **Limites:** não há valor fixo publicado; o conector usa 8 req/s (rajada 30) + orçamento diário.

**Comportamento do `MercadoLivreAdapter`:**
1. Tenta `/sites/MLB/search`.
2. Se receber 403, grava em cache por 6 h que o app está em "modo catálogo" (evita gastar requisições) e usa
   `/products/search` + `/products/{id}/items`.
3. A interface mostra a limitação: *"Busca geral negada pelo Mercado Livre para este app… usando o catálogo"*.
4. Reputação de vendedores com cache de 24 h, máx. 20 consultas por página.

### 2.2 Shopee

- **Shopee Open Platform** (`partner.shopeemobile.com`): destinada a vendedores/ERPs gerenciarem a
  **própria** loja. **Não oferece busca no marketplace** → não serve para comparação.
- **Shopee Affiliate Open API** (única via oficial de busca):
  - Endpoint: `POST https://open-api.affiliate.shopee.com.br/graphql`
  - Cabeçalho: `Authorization: SHA256 Credential={AppId}, Timestamp={ts}, Signature={sha256(AppId+ts+payload+Secret)}`
  - Consulta: `productOfferV2(keyword, sortType, page, limit)`; `sortType` 1 relevância · 2 mais vendidos ·
    3 maior preço · 4 menor preço · 5 comissão.
  - Campos: `itemId, shopId, productName, imageUrl, productLink, offerLink, priceMin, priceMax,
    priceDiscountRate, ratingStar, sales, shopName, shopType` (1 = Mall/oficial, 2 = Indicado, 4 = Indicado+).
  - Erro de limite: código `10030`.
- **Requisito:** conta aprovada no programa de afiliados (affiliate.shopee.com.br) + acesso à Open API.
- **Dados ausentes:** frete, prazo, nº de avaliações, preço anterior (só o % de desconto), condição, origem.
- **Verificação:** formato de assinatura e campos conferidos no código-fonte de SDKs públicos
  (pacote npm `n8n-nodes-shopee-affiliate`). O site oficial de documentação não estava acessível a partir
  do ambiente de desenvolvimento — a primeira chamada real confirmará (a tela **Integrações** mostra o resultado).

### 2.3 AliExpress

- **AliExpress Open Platform** (openservice.aliexpress.com) — **Affiliate API**:
  - Gateway: `POST https://api-sg.aliexpress.com/sync` (form-urlencoded)
  - Método: `aliexpress.affiliate.product.query` (alternativa: `aliexpress.affiliate.hotproduct.query`)
  - Parâmetros: `keywords, page_no, page_size (≤50), sort (SALE_PRICE_ASC|SALE_PRICE_DESC|LAST_VOLUME_DESC),
    target_currency=BRL, target_language=PT, ship_to_country=BR, tracking_id`
  - Assinatura: MD5(`secret + chaves ordenadas (chave+valor) + secret`) em maiúsculas (padrão do SDK oficial
    em Python); HMAC-SHA256 disponível via `ALIEXPRESS_SIGN_METHOD=sha256`.
  - Campos: `product_id, product_title, product_main_image_url, product_detail_url, promotion_link,
    target_sale_price, target_original_price, discount, evaluate_rate, lastest_volume, shop_id, …`
- **Requisito:** app do tipo *Affiliate* aprovado + Tracking ID (portals.aliexpress.com).
- **Dados ausentes:** frete, nota em estrelas (só % positivo), nº de avaliações, reputação da loja, condição,
  **impostos de importação** (Remessa Conforme/ICMS) — o sistema avisa que o total pode não incluí-los.
- **Fase 2 possível:** *Dropshipping API* (`aliexpress.ds.text.search`) — exige app DS aprovado e sessão
  OAuth de um usuário; não implementado para não usar especificação não verificada.

---

## 3. Provedores externos avaliados (antes de qualquer contratação)

> Valores são **referências públicas aproximadas** e devem ser confirmados no site do provedor antes de contratar.
> **Nada foi contratado.**

| Provedor | O que entrega | Custo aproximado | Cobertura ML/Shopee/Ali | Conformidade | Veredito |
|---|---|---|---|---|---|
| **APIs oficiais (este projeto)** | Dados direto da plataforma | **Gratuito** | Alta (afiliados) / variável (ML) | ✅ Autorizado | **Adotado** |
| SerpApi — Google Shopping BR | Resultados do Google Shopping (inclui anúncios das 3 lojas quando indexados) | ~US$ 75/mês por 5.000 buscas; plano gratuito pequeno | Parcial e indireta; sem reputação/vendas | ⚠️ Coleta do Google por terceiro | Opcional, complementar — só com sua aprovação |
| Apify (atores Shopee/ML/AliExpress) | Raspagem das páginas | ~US$ 1–5 por 1.000 resultados + plano | Alta | ❌ Raspagem/antibot — viola termos | **Descartado** |
| Bright Data / Zyte / ScraperAPI | Proxies e datasets raspados | US$ 0,5–3 por 1.000 req. ou datasets sob contrato | Alta | ❌ Mesmo problema | **Descartado** |
| RapidAPI "unofficial" APIs | Wrappers de raspagem | US$ 10–100/mês | Variável e instável | ❌ | **Descartado** |
| Admitad / Awin / Lomadee | Feeds de ofertas de lojas afiliadas | Gratuito (afiliado) | AliExpress via Admitad; ML/Shopee não | ✅ | Possível fonte futura para AliExpress (feed) |
| Google Content API for Shopping | Gestão do **próprio** catálogo de lojista | Gratuito | Não oferece busca | — | Não aplicável |

**Conclusão:** não há provedor legítimo que entregue mais cobertura que as APIs oficiais **sem** depender de
raspagem. A única ampliação legítima de cobertura recomendada, caso você queira pagar, é o **Google Shopping
via SerpApi** como fonte complementar (com o rótulo "via Google Shopping" e sem dados de reputação). A
arquitetura já suporta incluí-la como um novo adapter.

---

## 4. Arquitetura implementada

```
Navegador (Next.js / React, Tailwind)
 ├─ Busca, filtros, ordenação, deduplicação e comparador → executados no cliente sobre dados normalizados
 ├─ Favoritos, lista de desejos, alertas, comparações, histórico → localStorage (sem cadastro)
 │
 └─ GET /api/search  (NDJSON em streaming: um evento por marketplace à medida que responde)
      │
      Servidor Next.js (rotas Node) — credenciais SOMENTE aqui (.env.local)
      ├─ Validação (zod) + limite por IP (40 buscas/min)
      ├─ Orquestrador: consultas em paralelo, Promise.race por fonte
      ├─ Cache SQLite (TTL 15 min) + coalescência de requisições idênticas
      ├─ Token bucket por fonte + orçamento diário + pausa automática após 429
      ├─ Histórico de preços (SQLite: novo ponto quando muda ou a cada 6 h)
      └─ Adapters independentes  ── MercadoLivreAdapter ── ShopeeAdapter ── AliExpressAdapter ── (DemoAdapter, opcional)
```

### 4.1 Modelo normalizado (`src/lib/core/types.ts`)
Todos os campos que a fonte não fornece ficam `null` — **nunca** estimados. Cada oferta guarda:
`source`, `listingId`, `url` (link canônico) e `affiliateUrl` (separado), preço/preço máx./preço anterior,
`discount` + `discountSource` (`computed` = comprovado pelo preço anterior; `platform` = % informado pela
plataforma), frete (`cost`, `free`, prazo, origem), `totalPrice` (só quando o frete é conhecido),
avaliações, vendas, vendedor (oficial, reputação, % positivo), condição, patrocinado, identificadores, e a
lista `missing` com os campos indisponíveis (exibida ao usuário).

### 4.2 Deduplicação (`src/lib/core/dedupe.ts`)
1. **Anúncios idênticos** (`source:listingId`) → mantém a coleta mais recente.
2. **Produtos equivalentes** entre anúncios e plataformas → mesmo `groupId`, sem descartar nenhum anúncio:
   GTIN/MPN iguais; ou códigos de modelo iguais (ex.: LEGO `42206`) + similaridade de título; códigos de
   modelo **diferentes** impedem o agrupamento. Modo "Agrupar equivalentes" na interface.

### 4.3 Confiabilidade (`src/lib/core/trust.ts`)
Sinais ponderados apenas quando existem: loja oficial, reputação, % positivo do vendedor, vendas do vendedor,
nota × volume de avaliações, % positivo do produto, vendas do anúncio.
- < 2 sinais → **Poucos dados disponíveis** (nunca "confiável" por padrão)
- ≥ 3 sinais, ≥ 1 do vendedor e nota ≥ 75 → **Alta confiabilidade**
- nota ≥ 50 → **Intermediária**; nota < 35 com ≥ 3 sinais → **Sinais negativos**
- A interface lista as evidências usadas.

### 4.4 Ordenações (`sortOffers`) — reais, sobre todos os resultados
Menor/maior preço (usa o total quando o frete é conhecido), melhor avaliação (média bayesiana — evita 5,0 com
1 avaliação no topo), mais vendidos, custo-benefício, confiabilidade, frete mais barato, entrega mais rápida,
maior desconto real. Valores ausentes **sempre vão para o fim**, em qualquer direção.

### 4.5 Custo-benefício
Índice 0–100 = preço relativo à mediana (50%) + confiabilidade (30%) + avaliação (20%); penalidade de 10%
quando o frete é desconhecido; **não é calculado** sem nenhum dado de qualidade. O comparador destaca
separadamente "Mais barata" e "Melhor custo-benefício".

### 4.6 Filtros combináveis
Todas as ofertas · vendedores confiáveis · lojas oficiais · boa reputação · avaliação mínima · nota mínima do
vendedor · vendas mínimas · frete grátis · faixa de preço (produto ou total) · prazo máximo · país de origem ·
produtos novos · excluir patrocinados · marketplaces · texto. Filtros que exigem um dado **excluem** ofertas
em que o dado não foi informado (comportamento explicado na interface).

### 4.7 Controle de custos e limites
| Mecanismo | Onde | Padrão |
|---|---|---|
| Cache de buscas | SQLite `cache` | 15 min (`CACHE_TTL_SECONDS`) |
| Cache de vendedores ML | SQLite | 24 h |
| Coalescência | memória | buscas idênticas simultâneas = 1 chamada |
| Token bucket | memória | ML 8/s · Shopee 2/s · AliExpress 3/s |
| Orçamento diário | SQLite `usage` | `DAILY_BUDGET_*` |
| Pausa após 429 / 10030 | memória | `Retry-After` ou 60 s |
| Limite por IP | memória | 40 buscas/min |
| Retry | `httpJson` | 2 tentativas com backoff exponencial apenas para rede/5xx |

### 4.8 Transparência por pesquisa
Cada marketplace devolve: estado (conectado / não configurado / indisponível / limite / orçamento), **nº de
resultados reais recebidos**, total declarado pela plataforma (quando informa), página, cache, duração, modo
(`sites_search`, `catalog`, `affiliate_graphql`…) e a **lista de limitações** que afetaram a pesquisa. A tela
**Integrações** mostra consumo diário, erros e campos que cada API não fornece.

### 4.9 Adicionar uma nova fonte
1. Criar `src/lib/adapters/<fonte>.ts` implementando `MarketplaceAdapter`.
2. Registrar em `src/lib/adapters/registry.ts` e incluir o ID em `SourceId`.

---

## 5. O que falta para ativar cada integração

| Plataforma | O que você precisa me enviar / configurar | Onde obter |
|---|---|---|
| **Mercado Livre** | `ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REDIRECT_URI` e o `ML_REFRESH_TOKEN` (gerado com `node scripts/ml-oauth.mjs url` → autorizar → `exchange <code>`) | developers.mercadolivre.com.br → Devcenter → Criar aplicação |
| **Shopee** | `SHOPEE_AFFILIATE_APP_ID`, `SHOPEE_AFFILIATE_SECRET` | affiliate.shopee.com.br → cadastro aprovado → menu Open API |
| **AliExpress** | `ALIEXPRESS_APP_KEY`, `ALIEXPRESS_APP_SECRET`, `ALIEXPRESS_TRACKING_ID` | openservice.aliexpress.com (app Affiliate) + portals.aliexpress.com (Tracking ID) |

Coloque os valores em `.env.local` (nunca com prefixo `NEXT_PUBLIC_`). Credenciais **não** devem ser coladas
no código nem enviadas ao navegador.

---

## 6. Riscos e limitações conhecidas

1. **ML `/sites/search` pode estar bloqueado para apps novos** → modo catálogo reduz a cobertura
   (só anúncios vinculados a produtos de catálogo; até 5 por produto). Mitigação: solicitar liberação ao
   suporte de desenvolvedores do ML; o sistema volta automaticamente à busca geral 6 h após o 403.
2. **Shopee/AliExpress via afiliados** → anúncios fora do programa não aparecem.
3. **Frete:** nenhuma das buscas informa o frete pago; o "total estimado" só existe com frete grátis
   comprovado. Evolução: cálculo por CEP no ML (`/items/{id}/shipping_options?zip_code=`) sob demanda.
4. **Impostos de importação** no AliExpress podem não estar no preço.
5. **Validação ao vivo pendente:** o ambiente de desenvolvimento não tinha saída de rede para os domínios das
   plataformas; os conectores foram testados com respostas no formato oficial (testes automatizados) e serão
   validados na primeira execução com suas credenciais.
6. Deduplicação entre plataformas é heurística e conservadora (prefere não agrupar a agrupar errado).

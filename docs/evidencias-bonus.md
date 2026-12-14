# Evidências — endpoints da API de eCommerce fora do SLO

Documento de suporte da **entrega do bônus**: quais endpoints da
[E-commerce Performance Lab API](https://github.com/tiagotaq/ecommerce_performance_lab_api)
entregam latência ou erro acima do esperado, com a request que reproduz o
problema e os números medidos durante a carga.

> Resumo: **3 endpoints** fora do SLO — `GET /products` (769 ms de média),
> `GET /search/products` (1.885 ms de média) e `POST /orders` (503 em 100% das
> tentativas sob carga). O endpoint de controle, `GET /status`, responde em
> 0,5 ms no mesmo instante.

## 1. O que conta como fora do SLO

| Métrica | Esperado | Fonte |
|---|---|---|
| Latência média das requests | ≤ 400 ms | SLO da atividade |
| Taxa de erro da aplicação (5xx) | ≤ 1% | SLO da atividade |

Erro 4xx causado por request inválida do teste não entra na conta. Todos os
checks do teste comparam status esperado, então 400/401/404 aparecem como falha
de check, e não como erro de aplicação.

## 2. Como a evidência foi produzida

Ambiente: k6 v2.4.0, API em Node.js rodando local em `http://localhost:3001`
com banco em memória, Pop!_OS 24.04.

```bash
# sobe a API
cd .api/ecommerce_performance_lab_api && PORT=3001 npm start

# roda a carga de evidência: modelo aberto, 30 iterações/s por 30 s
k6 run scripts/evidencias.js
```

O script usa `constant-arrival-rate` a 30 it/s. Como cada iteração faz 3
requests, a taxa agregada chega a ~77 req/s. Cada endpoint tem métrica própria
(`Trend` de duração e `Rate` de erro 5xx), então o dashboard compara os três no
mesmo período.

O terceiro request é o **endpoint de controle**: `GET /status`, rota trivial.
Se o controle responde em menos de 1 ms enquanto os outros levam 800 ms, o
problema é do endpoint, não da máquina de teste.

## 3. As requests realizadas (capturadas durante a carga)

Executadas com `curl` enquanto o k6 sustentava ~77 req/s:

```
GET /status                    -> HTTP 200 em 0,000413 s
GET /status                    -> HTTP 200 em 0,000383 s
GET /products?category=Books   -> HTTP 200 em 0,800650 s
GET /products?category=Books   -> HTTP 200 em 0,801241 s
GET /search/products?q=monitor -> HTTP 200 em 2,002324 s
GET /search/products?q=monitor -> HTTP 200 em 2,001888 s
POST /orders                   -> HTTP 503 em 0,050714 s
POST /orders                   -> HTTP 503 em 0,051208 s
POST /orders                   -> HTTP 503 em 0,051162 s
POST /orders                   -> HTTP 503 em 0,051117 s
POST /orders                   -> HTTP 503 em 0,051400 s
```

Comando usado em cada linha (exemplo da vitrine):

```bash
curl -s -o /dev/null -w '%{http_code} em %{time_total}s\n' \
  'http://localhost:3001/products?category=Books&page=1&limit=10'
```

Resposta do `POST /orders` sob carga, corpo completo:

```json
{"error":"Falha temporária ao processar a solicitação"}
```

## 4. Métricas agregadas da execução

30 s, 2.508 requests, 77,24 req/s, 0% de erro 5xx (os defeitos de leitura são
de latência, não de erro):

| Endpoint | Média | Mediana | p95 | Mínimo | Veredito |
|---|---|---|---|---|---|
| `GET /status` (controle) | 0,49 ms | 0,34 ms | 1,36 ms | 0,18 ms | dentro |
| `GET /products` | 768,89 ms | 800,46 ms | 802,77 ms | 49,85 ms | 1,9x o SLO |
| `GET /search/products` | 1.885,23 ms | 2.001,64 ms | 2.003,46 ms | 50,57 ms | 4,7x o SLO |

Leitura: a duração fica travada em múltiplos fixos (~800 ms e ~2.000 ms) e o
mínimo baixo (50 ms) mostra que a rota é rápida quando a taxa de chegada é
baixa. Com o controle respondendo em menos de 1 ms no mesmo instante, a espera
está no endpoint, não na máquina de teste.

## 5. Prints da execução

![Dashboard da execução de evidência](img/01-dashboard-evidencias-topo.png)

![Métricas por endpoint, com as customizadas no mesmo painel](img/02-dashboard-evidencias-metricas.png)

Dashboard completo: `reports/dashboard-evidencias.html`.

## 6. O teste da atividade também acusa o defeito

O fluxo de compra faz ~6 requests por iteração. Rodando o modelo aberto com
`rate: 5`, a execução reprova no threshold de erro:

| Métrica | Medido |
|---|---|
| Requests | 593 |
| Taxa | 26,4 req/s |
| Erro 5xx | 13,65% (81 de 593) |
| Pedidos com falha | 81 de 94 iterações |
| Iterações descartadas | 7 |

Reprodução: trocar `rate: 1` por `rate: 5` em `aberto.js` e rodar
`k6 run aberto.js`. O threshold `rate<0.01` reprova a execução (exit 99), que é
o comportamento correto — o teste está acusando o defeito da API.

A versão entregue roda com `rate: 1` (~7,7 req/s, 0% de erro), taxa em que a
falha não aparece; nessa condição as duas execuções fecham verdes.

## 7. Conclusão

Três endpoints ficam fora do SLO medido pela própria carga de teste:
`GET /products` e `GET /search/products` por latência (1,9x e 4,7x o limite) e
`POST /orders` por erro (503 em todas as tentativas sob carga). O endpoint de
controle, medido no mesmo intervalo, responde em menos de 1 ms.

O `POST /orders` só aparece no modelo aberto: no fechado, as VUs esperam a
resposta e a taxa de chegada nunca chega ao ponto em que a falha ocorre.

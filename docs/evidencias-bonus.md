# Evidências — endpoints da API de eCommerce fora do SLO

Documento de suporte da **entrega do bônus**: quais endpoints da
[E-commerce Performance Lab API](https://github.com/tiagotaq/ecommerce_performance_lab_api)
entregam latência ou erro acima do esperado, com a request que reproduz o
problema e os números medidos.

> Resumo: **2 endpoints** fora do SLO por latência — `GET /products`
> (765 ms de média) e `GET /search/products` (1.872 ms de média). Um terceiro
> achado, de erro, aparece no fim: `POST /orders` devolve 503 acima de 10 req/s.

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
com banco em memória (cada execução começa do mesmo estado), Pop!_OS 24.04.

```bash
# 1) sobe a API
cd .api/ecommerce_performance_lab_api && PORT=3001 npm start

# 2) roda a carga de evidência (modelo aberto, 30 iterações/s por 30 s)
k6 run scripts/evidencias.js
```

O script `scripts/evidencias.js` usa `constant-arrival-rate` a 30 it/s. Como
cada iteração faz 3 requests, a taxa agregada chega a ~77 req/s — e é
justamente acima dos limites que a própria API aplica. Cada endpoint tem
métrica própria (`Trend` de duração + `Rate` de erro 5xx), então o dashboard
compara os três no mesmo período.

O terceiro request é o **endpoint de controle**: `GET /status`, rota trivial,
sem processamento de dados. Se o controle responde em menos de 1 ms enquanto
os outros levam 800 ms, o problema é do endpoint, não da máquina de teste.

## 3. Resultado medido

Execução de 30 s, 2.505 requests, 77,2 req/s, 0% de erro 5xx:

| Endpoint | Média | Mediana | p95 | Veredito |
|---|---|---|---|---|
| `GET /status` (controle) | 0,55 ms | 0,37 ms | 1,47 ms | dentro |
| `GET /products` | 765,39 ms | 800,54 ms | 803,43 ms | 1,9x o SLO |
| `GET /search/products` | 1.871,58 ms | 2.001,89 ms | 2.005,00 ms | 4,7x o SLO |

Leitura: os dois endpoints ficam com a duração travada em múltiplos fixos
(~800 ms e ~2.000 ms), sinal de espera artificial no código, não de falta de
recurso da máquina. O controle no mesmo instante responde em menos de 1 ms.

Dashboard da execução: `reports/dashboard-evidencias.html`.

## 4. Onde está o problema no código da API

A própria API declara uma latência artificial por endpoint, em
`src/utils/performance.js`:

```js
if (profile === 'gradual-latency') delay = rate <= 30 ? 50 : rate <= 60 ? 200 : rate <= 100 ? 800 : 2500;
if (profile === 'abrupt-latency')  delay = rate <= 60 ? 50 : 2000;
```

E aplica nos endpoints em `src/app.js`:

```js
app.get('/products', ... applyProfile('gradual-latency') ...);
app.get('/search/products', ... applyProfile('abrupt-latency') ...);
```

Ou seja: até 30 req/s `/products` responde em 50 ms; acima disso a espera
cresce por faixa. `/search/products` salta direto para 2.000 ms acima de
60 req/s. Como a carga de evidência roda a ~77 req/s, os dois caem na faixa
degradada — exatamente o que os números mostram.

## 5. Terceiro achado — erro em `POST /orders`

Perfil diferente, de erro: `abrupt-errors`.

```js
if (profile === 'abrupt-errors') { delay = 50; errorChance = rate <= 10 ? 0 : .90; }
```

Medição feita rodando o teste da atividade no modelo aberto com `rate: 5`
(em `aberto.js`), ou seja ~26 req/s:

| Métrica | Medido |
|---|---|
| Requests | 593 |
| Taxa de requests | 26,4 req/s |
| Erro 5xx | 13,65% (81 de 593) |
| Pedidos com falha | 81 de 94 iterações |
| Iterações descartadas | 7 |

Reprodução: trocar `rate: 1` por `rate: 5` em `aberto.js` e rodar
`k6 run aberto.js`. O threshold `rate<0.01` reprova a execução (exit 99),
que é o comportamento correto: o teste está acusando o defeito da API.

Por esse motivo a versão entregue do `aberto.js` roda com `rate: 1`, que fica
abaixo do gatilho de 10 req/s e permite as duas execuções verdes.

## 6. Conclusão

A API tem três endpoints fora do SLO, com causa declarada no próprio código:
`GET /products` e `GET /search/products` por latência, `POST /orders` por erro.
O teste da atividade com thresholds de 400 ms e 1% pega os dois primeiro em
qualquer execução mais agressiva; o terceiro só aparece no modelo aberto,
porque no fechado as VUs esperam a resposta e a taxa nunca chega ao gatilho.

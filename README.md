# Teste de performance — API de eCommerce (k6)

Teste de carga em k6 sobre a **E-commerce Performance Lab API**
([tiagotaq/ecommerce_performance_lab_api](https://github.com/tiagotaq/ecommerce_performance_lab_api)):
cadastro → login → vitrine → detalhe → carrinho → pedido → pagamento.

Repositório: https://github.com/ThalesBonel/k6-ecommerce-performance-pgats

## Como rodar

```bash
# 1) sobe a API (uma vez, em outro terminal)
cd .api/ecommerce_performance_lab_api && PORT=3001 npm start

# 2) modelo fechado: carga por quantidade de usuários virtuais
k6 run fechado.js

# 3) modelo aberto: carga por throughput (1 iteração por segundo)
k6 run aberto.js

# outra URL / outra máquina
k6 run -e BASE_URL=http://192.168.0.10:3001 fechado.js
```

Se a pasta `.api/` não existir:

```bash
mkdir -p .api && git clone --depth 1 \
  https://github.com/tiagotaq/ecommerce_performance_lab_api.git \
  .api/ecommerce_performance_lab_api
cd .api/ecommerce_performance_lab_api && npm install
```

## Estrutura

Dois pontos de entrada, cada um com o seu modelo de carga, e um fluxo só.

| Arquivo | O que é |
|---|---|
| `fechado.js` | modelo fechado: `stages` com o número de VUs |
| `aberto.js` | modelo aberto: `constant-arrival-rate`, 1 it/s |
| `fluxos/compra.js` | o fluxo de compra, com massa, checks e métricas |
| `lib/comum.js` | `BASE_URL`, `thresholds`, `setup` e relatórios |
| `lib/vendor/k6-reporter.js` | gera o dashboard HTML (biblioteca vendorizada) |
| `massa.json` | categorias sorteadas na vitrine (SharedArray) |
| `scripts/evidencias.js` | carga de evidência do bônus (latência por endpoint) |
| `docs/evidencias-bonus.md` | prova dos endpoints fora do SLO |
| `reports/` | dashboards HTML gerados por execução |

## Onde cada conceito foi aplicado

| # | Conceito | Onde | Como |
|---|---|---|---|
| 1 | Ramp-up e ramp-down (stages) | `fechado.js:16` | `stages` 0→2→0 VUs em 35 s |
| 2 | Think time (sleep) | `fluxos/compra.js:80` | `sleep(0.5)` e `sleep(1)` entre ações |
| 3 | Checks | `fluxos/compra.js:51` | 14 checks de status e de corpo |
| 4 | Thresholds | `lib/comum.js:16` | média < 400 ms e erro < 1% |
| 5 | Dado único p/ cadastro | `fluxos/compra.js:35` | e-mail com VU + iteração + `Date.now()` |
| 6 | Reaproveitar dado de outra request | `fluxos/compra.js:58` | token do login, `produtoId` do setup, `pedido.id` |
| 7 | Variáveis de ambiente | `lib/comum.js:12` | `__ENV.BASE_URL` |
| 8 | Massa externa via SharedArray | `fluxos/compra.js:22` | `massa.json` lido uma vez por todas as VUs |
| 9 | Função `setup` | `lib/comum.js:23` | login do admin e criação do produto do teste |
| 10 | Métricas customizadas | `fluxos/compra.js:30` | `produtos_duracao`, `pedidos_criados`, `pedidos_falha` |
| 11 | Modelo fechado (VUs) | `fechado.js:16` | `stages` roda no executor `ramping-vus` |
| 12 | Modelo aberto (throughput) | `aberto.js:18` | `constant-arrival-rate`, 1 it/s |
| 13 | Modularização | `fechado.js:11` | entradas + `fluxos/` + `lib/` compartilhados |
| 14 | Relatório HTML da execução | `fechado.js:33` | `handleSummary` grava o dashboard em `reports/` |
| 15 | Check como controle de fluxo | `fluxos/compra.js:92` | se o pedido não volta 201, a iteração para ali |

## O que cada conceito significa

1. **Ramp-up e ramp-down (stages)**: a carga entra aos poucos, segura num
   patamar e desce, em vez de começar cheia. Mostra o ponto em que degrada.
2. **Think time (sleep)**: pausa entre uma ação e outra, imitando o tempo de
   leitura do usuário. Sem ela você mede a sua máquina, não a API.
3. **Checks**: asserção por request. Check que falha não derruba o teste, mas
   entra no relatório e diz qual comportamento quebrou.
4. **Thresholds**: nota de corte do teste. Se `avg<400` (ms) ou `rate<0.01`
   (1% de erro) estourar, o k6 sai com código 99 em vez de "sucesso".
5. **Dado único**: cadastro com e-mail repetido falha por culpa do teste, não
   da aplicação. O e-mail usa id da VU + iteração + `Date.now()`.
6. **Reaproveitamento**: token do login, `produtoId` do setup e `pedido.id`
   saem de uma resposta e entram na próxima request, como uma sessão real.
7. **Variáveis de ambiente**: `-e BASE_URL=...` troca o alvo sem editar código,
   que é como se roda o mesmo teste em dev, homolog e produção.
8. **SharedArray (massa externa)**: o JSON é lido uma vez e compartilhado entre
   as VUs. Sem isso, cada VU pagaria o parse do próprio arquivo.
9. **setup**: roda uma vez, antes das VUs, e devolve dado pronto (o produto do
   teste). Assim a carga não gasta tempo preparando terreno.
10. **Métricas customizadas**: `Trend` guarda distribuição de duração,
    `Counter` soma volume e `Rate` mede proporção de falha por endpoint.
11. **Modelo fechado**: você define quantos usuários virtuais existem. Se a API
    fica lenta, eles esperam e o throughput cai junto.
12. **Modelo aberto**: você define a taxa de chegada (`rate` + `timeUnit`) e o
    k6 abre VUs para cumpri-la. Tráfego real se comporta assim.
13. **Modularização**: entrada, fluxo e apoio em arquivos separados, de modo
    que os dois modelos usem o mesmo fluxo sem copiar código.
14. **Relatório HTML**: `handleSummary` roda no fim e grava o dashboard em
    `reports/`, que é o entregável visual da atividade.
15. **Check como controle de fluxo**: quando o pedido não volta 201, a iteração
    encerra ali em vez de seguir e gerar três erros em cascata.

## Resultados de referência

As duas execuções passam nos thresholds e cada uma grava o seu dashboard em
`reports/` (`dashboard-fechado.html` e `dashboard-aberto.html`).

Modelo fechado (`k6 run fechado.js`): 227 requests, 6,2 req/s, 0% de erro,
338/338 checks OK, média de 20 ms.

Modelo aberto (`k6 run aberto.js`): 163 requests, 7,7 req/s, 0% de erro,
242/242 checks OK, média de 20 ms.

Por que o modelo aberto roda a 1 iteração por segundo: a API tem um perfil de
falha proposital em `POST /orders` (`abrupt-errors`, em `src/utils/performance.js`
da API). Acima de 10 req/s ela devolve 503 em 90% das tentativas; o fluxo faz
~6 requests por iteração, então 1 it/s mantém a taxa agregada abaixo do gatilho.
Rodando com `rate: 5` a execução reprova no threshold de erro — e isso é a
evidência do bônus, mostrada no doc guardado na tag `completo-v1`.

## Evidências do bônus

`scripts/evidencias.js` roda 30 iterações/s em três endpoints e mede cada um
separadamente, com `GET /status` como controle:

```bash
k6 run scripts/evidencias.js
```

Resultado medido (2.505 requests, 77,2 req/s, 0% de erro 5xx):

| Endpoint | Média | Mediana | Veredito |
|---|---|---|---|
| `GET /status` (controle) | 0,55 ms | 0,37 ms | dentro |
| `GET /products` | 765,39 ms | 800,54 ms | 1,9x o SLO |
| `GET /search/products` | 1.871,58 ms | 2.001,89 ms | 4,7x o SLO |

A explicação completa, o trecho do código da API que causa a lentidão e o
terceiro achado (`POST /orders` com 503 acima de 10 req/s) estão em
`docs/evidencias-bonus.md`. O dashboard da execução fica em
`reports/dashboard-evidencias.html`.

## Versão completa (guardada, não apagada)

A versão com 4 cenários, dashboards adicionais e o documento de evidências do
bônus continua na tag `completo-v1`:

```bash
git checkout completo-v1 -- docs/   # o doc de evidências
```

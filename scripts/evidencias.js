// ---------------------------------------------------------------------------
// SCRIPT DE EVIDÊNCIA (entrega do bônus)
//
// Não é o teste da atividade, é o instrumento que prova o defeito: carga alta
// e constante em dois endpoints de leitura, com um endpoint de controle na
// mesma medição. Sem thresholds, porque aqui o objetivo é medir, não aprovar.
//
//   k6 run scripts/evidencias.js
//
// Cada endpoint tem métrica própria (Trend de duração + Rate de erro 5xx),
// então o dashboard HTML mostra a comparação lado a lado no mesmo período.
// ---------------------------------------------------------------------------
import http from 'k6/http';
import { check } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { urlBase } from '../lib/comum.js';
import { relatorios } from '../lib/comum.js';

const controleDuracao = new Trend('ep_status_duracao');
const produtosDuracao = new Trend('ep_products_duracao');
const produtosErro = new Rate('ep_products_erro');
const buscaDuracao = new Trend('ep_search_duracao');
const buscaErro = new Rate('ep_search_erro');

export const options = {
  scenarios: {
    evidencias: {
      // modelo aberto: a taxa de chegada é imposta, não depende da API responder
      executor: 'constant-arrival-rate',
      rate: 30, // 30 iterações por segundo
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 20, // cada iteração faz 3 requests => ~90 req/s
      maxVUs: 100,
      tags: { cenario: 'evidencias' },
    },
  },
};

export default function () {
  // 1) controle: rota trivial, sem processamento pesado
  const controle = http.get(`${urlBase()}/status`);
  controleDuracao.add(controle.timings.duration);

  // 2) vitrine: primeiro endpoint de leitura
  const produtos = http.get(`${urlBase()}/products?category=Books&page=1&limit=10`);
  produtosDuracao.add(produtos.timings.duration);
  produtosErro.add(produtos.status >= 500);
  check(produtos, { 'products: sem 5xx': (r) => r.status < 500 });

  // 3) busca: segundo endpoint de leitura, com comportamento próprio
  const busca = http.get(`${urlBase()}/search/products?q=monitor`);
  buscaDuracao.add(busca.timings.duration);
  buscaErro.add(busca.status >= 500);
  check(busca, { 'search: sem 5xx': (r) => r.status < 500 });
}

export function handleSummary(data) {
  return relatorios(data, 'evidencias');
}

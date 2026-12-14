// ---------------------------------------------------------------------------
// O que os dois modelos de carga compartilham: endereço da API, limites de
// aprovação e o preparo do ambiente (setup).
// ---------------------------------------------------------------------------
import http from 'k6/http';
import { check } from 'k6';
import { htmlReport } from './vendor/k6-reporter.js';

// VARIÁVEIS DE AMBIENTE: troca o alvo sem editar código.
//   k6 run -e BASE_URL=http://192.168.0.10:3001 fechado.js
export function urlBase() {
  return __ENV.BASE_URL || 'http://localhost:3001';
}

// THRESHOLDS: SLO do teste. Se estourar, o k6 termina com falha (exit 99).
export const thresholds = {
  http_req_duration: ['avg<400'], // latência média até 400ms
  http_req_failed: ['rate<0.01'], // até 1% de erro
};

// SETUP: roda uma vez, antes das VUs. Deixa o terreno pronto e devolve só o
// que as iterações precisam (o id do produto criado aqui).
export function preparar() {
  const json = { 'Content-Type': 'application/json' };

  const resLogin = http.post(`${urlBase()}/auth/login`, JSON.stringify({
    email: 'admin@ecommerce.local',
    password: '123456',
  }), { headers: json });
  check(resLogin, { 'setup login: 200': (r) => r.status === 200 });
  const tokenAdmin = resLogin.json('token');

  // produto exclusivo do teste, com estoque alto para aguentar a carga
  const resCategoria = http.get(`${urlBase()}/categories`);
  const categoriaId = resCategoria.json('items')[0].id;

  const resProduto = http.post(`${urlBase()}/products`, JSON.stringify({
    name: `Produto QA ${Date.now()}`,
    description: 'produto criado no setup',
    categoryId: categoriaId,
    price: 99.9,
    stock: 5000,
  }), { headers: { ...json, Authorization: `Bearer ${tokenAdmin}` } });
  check(resProduto, { 'setup produto: 201': (r) => r.status === 201 });

  return { produtoId: resProduto.json('id') };
}

// RELATÓRIOS: gera o web dashboard HTML (entregável da atividade) e um
// resumo curto no terminal, com o resultado de cada threshold.
export function relatorios(data, modelo) {
  const m = data.metrics;
  const erros = m.http_req_failed ? (m.http_req_failed.values.rate * 100).toFixed(2) : '-';
  const reqs = m.http_reqs ? m.http_reqs.values.count : 0;
  const media = m.http_req_duration ? m.http_req_duration.values.avg.toFixed(0) : '-';

  const linhas = ['', `modelo: ${modelo}`];
  linhas.push(`requests: ${reqs} | erros: ${erros}% | duracao media: ${media}ms`);

  Object.keys(m).sort().forEach((nome) => {
    const th = m[nome].thresholds;
    if (!th) return;
    Object.keys(th).forEach((expr) => {
      linhas.push(`  ${th[expr].ok === false ? 'FALHOU' : 'OK    '} ${nome}: ${expr}`);
    });
  });

  return {
    stdout: `${linhas.join('\n')}\n`,
    [`reports/dashboard-${modelo}.html`]: htmlReport(data),
  };
}

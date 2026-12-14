// ---------------------------------------------------------------------------
// FLUXO DE COMPRA — uma iteração de usuário:
// cadastro -> login -> vitrine -> detalhe -> carrinho -> pedido -> consulta
// -> pagamento.
//
// Conceitos cobertos aqui: think time (sleep), checks, dado único,
// reaproveitamento (token, id do produto, id do pedido), massa externa
// (SharedArray) e métricas customizadas.
// ---------------------------------------------------------------------------
import http from 'k6/http';
import { sleep, check } from 'k6';
import exec from 'k6/execution';
import { SharedArray } from 'k6/data';
import { Trend, Counter, Rate } from 'k6/metrics';
import { urlBase } from '../lib/comum.js';

const json = { 'Content-Type': 'application/json' };

// MASSA EXTERNA (Data Driven Test): o JSON é lido uma única vez e compartilhado
// entre todas as VUs. Sem SharedArray cada VU faria o próprio parse.
// O caminho é relativo a este arquivo, por isso o "../".
const categorias = new SharedArray('categorias', function () {
  return JSON.parse(open('../massa.json')).categorias;
});

// MÉTRICAS CUSTOMIZADAS
//   Trend   -> distribuição de durações (min, méd, p95, max)
//   Counter -> soma acumulada (quantos pedidos saíram)
//   Rate    -> proporção de verdadeiro/falso (quanto % falhou)
const produtosDuracao = new Trend('produtos_duracao');
const pedidosCriados = new Counter('pedidos_criados');
const pedidosFalha = new Rate('pedidos_falha');

// DADO ÚNICO: cadastro não pode repetir, então entra id da VU + iteração + tempo.
function emailUnico() {
  const vu = exec.vu.idInTest;
  const iteracao = exec.vu.iterationInInstance;
  return `qa-${vu}-${iteracao}-${Date.now()}@teste.com`;
}

export function compra(setupData) {
  // 1) cadastro com e-mail único, depois login com as mesmas credenciais
  const email = emailUnico();
  const senha = '123456';

  const resCadastro = http.post(`${urlBase()}/auth/register`, JSON.stringify({
    name: 'Usuário QA',
    email: email,
    password: senha,
  }), { headers: json });
  check(resCadastro, { 'cadastro: 201': (r) => r.status === 201 });

  // REAPROVEITAMENTO: o token do login alimenta todas as requests seguintes
  const resLogin = http.post(`${urlBase()}/auth/login`, JSON.stringify({
    email: email,
    password: senha,
  }), { headers: json });
  const token = resLogin.json('token');
  check(resLogin, { 'login: 200': (r) => r.status === 200 && Boolean(token) });
  if (!token) return; // sem token não faz sentido seguir e poluir o resultado

  const auth = { headers: { ...json, Authorization: `Bearer ${token}` } };

  // 2) vitrine: categoria sorteada da massa externa (SharedArray)
  const categoria = categorias[Math.floor(Math.random() * categorias.length)];
  const resProdutos = http.get(`${urlBase()}/products?category=${categoria}&page=1&limit=10`);
  produtosDuracao.add(resProdutos.timings.duration);
  check(resProdutos, {
    'produtos: 200': (r) => r.status === 200,
    'produtos: retorna itens': (r) => r.json('items').length > 0,
  });

  // 3) detalhe de um produto listado (id reaproveitado da resposta anterior)
  const produto = resProdutos.json('items')[0];
  const resDetalhe = http.get(`${urlBase()}/products/${produto.id}`);
  check(resDetalhe, {
    'detalhe: 200': (r) => r.status === 200,
    'detalhe: mesmo id': (r) => r.json('id') === produto.id,
  });
  sleep(0.5); // think time

  // 4) carrinho do usuário logado, usando o produto criado no setup
  const resCarrinho = http.post(`${urlBase()}/cart/items`, JSON.stringify({
    productId: setupData.produtoId,
    quantity: 1,
  }), auth);
  check(resCarrinho, { 'carrinho: item adicionado (201)': (r) => r.status === 201 });
  sleep(0.5); // think time

  // 5) fecha o pedido; o id devolvido é usado nas duas requests seguintes
  const resPedido = http.post(`${urlBase()}/orders`, null, auth);
  const pedidoOk = check(resPedido, { 'pedido: 201': (r) => r.status === 201 });
  pedidosCriados.add(pedidoOk ? 1 : 0);
  pedidosFalha.add(!pedidoOk);

  if (!pedidoOk) {
    sleep(1);
    return;
  }
  const pedido = resPedido.json();

  const resConsulta = http.get(`${urlBase()}/orders/${pedido.id}`, auth);
  check(resConsulta, {
    'pedido consulta: 200': (r) => r.status === 200,
    'pedido consulta: total > 0': (r) => r.json('total') > 0,
  });

  const resPago = http.patch(`${urlBase()}/orders/${pedido.id}/status`, JSON.stringify({
    status: 'PAID',
  }), auth);
  check(resPago, {
    'pedido pago: 200': (r) => r.status === 200,
    'pedido pago: status PAID': (r) => r.json('status') === 'PAID',
  });

  sleep(1); // think time maior entre uma compra e outra
}

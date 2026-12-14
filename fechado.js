// ---------------------------------------------------------------------------
// MODELO FECHADO — a carga é a QUANTIDADE de usuários virtuais.
//
//   k6 run fechado.js
//   k6 run -e BASE_URL=http://192.168.0.10:3001 fechado.js
//
// Se a API engasga, as VUs esperam e o requests/s cai junto com ela: o teste
// mostra a verdade de quem manda N usuários simultâneos, e só isso.
// ---------------------------------------------------------------------------
import { thresholds, preparar, relatorios } from './lib/comum.js';
import { compra } from './fluxos/compra.js';

// RAMP-UP e RAMP-DOWN (stages): sobe, sustenta e desce o número de VUs.
// `stages` roda no executor ramping-vus, que é um modelo fechado.
export const options = {
  stages: [
    { duration: '10s', target: 2 }, // ramp-up
    { duration: '20s', target: 2 }, // patamar
    { duration: '5s', target: 0 }, // ramp-down
  ],
  thresholds,
};

// SETUP: roda uma vez, antes das VUs.
export const setup = preparar;

// Uma iteração = uma compra.
export default function (data) {
  compra(data);
}

// RELATÓRIO: grava reports/dashboard-fechado.html ao fim da execução.
export function handleSummary(data) {
  return relatorios(data, 'fechado');
}

// ---------------------------------------------------------------------------
// MODELO ABERTO — a carga é THROUGHPUT (iterações por segundo).
//
//   k6 run aberto.js
//   k6 run -e BASE_URL=http://192.168.0.10:3001 aberto.js
//
// Aqui o usuário não espera: 5 iterações chegam por segundo, sempre. O k6 abre
// VUs sozinho para cumprir a taxa (até maxVUs). Se não conseguir, aparece a
// métrica dropped_iterations em vez de o problema ficar escondido.
// ---------------------------------------------------------------------------
import { thresholds, preparar, relatorios } from './lib/comum.js';
import { compra } from './fluxos/compra.js';

export const options = {
  scenarios: {
    carga_aberta: {
      // constant-arrival-rate é o executor que define carga por taxa de chegada
      executor: 'constant-arrival-rate',
      rate: 1, // 1 iteração...
      timeUnit: '1s', // ...por segundo
      duration: '20s',
      preAllocatedVUs: 5, // VUs já criadas no início
      maxVUs: 20, // teto que o k6 pode abrir
    },
  },
  thresholds,
};

// SETUP: roda uma vez, antes das VUs.
export const setup = preparar;

// Uma iteração = uma compra. O mesmo fluxo do fechado.js.
export default function (data) {
  compra(data);
}

// RELATÓRIO: grava reports/dashboard-aberto.html ao fim da execução.
export function handleSummary(data) {
  return relatorios(data, 'aberto');
}

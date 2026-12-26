import assert from "node:assert/strict";
import test from "node:test";

import { calcularMetaPorLojaDia, calcularRitmoPorLojaDia } from "../src/lib/metaPorLojaDia.mjs";

const jornadaAtiva = (nome, valor) => ({
  alvo: { nome, valor },
  completa: false,
  semMeta: false,
});

test("antes de bater a Meta, divide o saldo da Meta por dias e lojas restantes", () => {
  const valor = calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Meta", 120400),
    vendido: 110864.92,
    diasRestantes: 9,
    quantidadeLojas: 3,
  });
  assert.equal(valor.toFixed(2), "353.15");
});

test("após bater a Meta, passa a calcular a Supermeta por loja/dia", () => {
  const valor = calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Supermeta", 132440),
    vendido: 120680.96,
    diasRestantes: 6,
    quantidadeLojas: 3,
  });
  assert.equal(valor.toFixed(2), "653.28");
});

test("após bater a Supermeta, calcula o saldo da Megameta", () => {
  const valor = calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Megameta", 144480),
    vendido: 132440,
    diasRestantes: 4,
    quantidadeLojas: 3,
  });
  assert.equal(valor.toFixed(2), "1003.33");
});

test("após conquistar a Megameta, não exibe valor para uma próxima etapa inexistente", () => {
  assert.equal(calcularMetaPorLojaDia({
    jornada: { alvo: { nome: "Megameta", valor: 144480 }, completa: true, semMeta: false },
    vendido: 150000,
    diasRestantes: 3,
    quantidadeLojas: 3,
  }), null);
});

test("sem meta, dias ou lojas disponíveis evita divisão inválida", () => {
  assert.equal(calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Meta", 1000), vendido: 200, diasRestantes: 0, quantidadeLojas: 3,
  }), null);
  assert.equal(calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Meta", 1000), vendido: 200, diasRestantes: 8, quantidadeLojas: 0,
  }), null);
  assert.equal(calcularMetaPorLojaDia({
    jornada: { alvo: { nome: "Meta", valor: 0 }, completa: false, semMeta: true },
    vendido: 0, diasRestantes: 8, quantidadeLojas: 3,
  }), null);
});

test("indicador compara a meta ajustada à fixa do mesmo nível da jornada", async () => {
  const { calcularVariacaoMetaPorLojaDia } = await import("../src/lib/metaPorLojaDia.mjs");
  assert.equal(calcularVariacaoMetaPorLojaDia({
    metaAtual: 1532.56, jornada: jornadaAtiva("Meta", 125000), totalDias: 30, quantidadeLojas: 3,
  }), 10.3);
  assert.equal(calcularVariacaoMetaPorLojaDia({
    metaAtual: 1300, jornada: jornadaAtiva("Meta", 125000), totalDias: 30, quantidadeLojas: 3,
  }), -6.4);
  assert.equal(calcularVariacaoMetaPorLojaDia({
    metaAtual: 137500 / 90, jornada: jornadaAtiva("Supermeta", 137500), totalDias: 30, quantidadeLojas: 3,
  }), 0);
});

test("indicador não inventa percentual sem referência válida ou após a Megameta", async () => {
  const { calcularVariacaoMetaPorLojaDia } = await import("../src/lib/metaPorLojaDia.mjs");
  const parametros = { jornada: jornadaAtiva("Meta", 125000), totalDias: 30, quantidadeLojas: 3 };
  assert.equal(calcularVariacaoMetaPorLojaDia({ ...parametros, metaAtual: null }), null);
  assert.equal(calcularVariacaoMetaPorLojaDia({ ...parametros, metaAtual: 1500, quantidadeLojas: 0 }), null);
  assert.equal(calcularVariacaoMetaPorLojaDia({ ...parametros, metaAtual: 1500, totalDias: 0 }), null);
  assert.equal(calcularVariacaoMetaPorLojaDia({
    ...parametros, metaAtual: null,
    jornada: { ...jornadaAtiva("Megameta", 150000), completa: true },
  }), null);
});

test("ritmo médio por loja usa a mesma unidade da meta ajustada", () => {
  const metaPorLojaDia = calcularMetaPorLojaDia({
    jornada: jornadaAtiva("Meta", 224500), vendido: 144485.15,
    diasRestantes: 6, quantidadeLojas: 3,
  });
  const ritmo = calcularRitmoPorLojaDia({ mediaGeral: 5693.60, quantidadeLojas: 3, metaPorLojaDia });
  assert.equal(metaPorLojaDia.toFixed(2), "4445.27");
  assert.equal(ritmo.valor.toFixed(2), "1897.87");
  assert.equal(ritmo.variacao, -57.3);
});

test("ritmo médio respeita o número de lojas, supera ou iguala a meta", () => {
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 6000, quantidadeLojas: 2, metaPorLojaDia: 2000 }), { valor: 3000, variacao: 50 });
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 4000, quantidadeLojas: 2, metaPorLojaDia: 2000 }), { valor: 2000, variacao: 0 });
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 0, quantidadeLojas: 2, metaPorLojaDia: 2000 }), { valor: 0, variacao: -100 });
});

test("sem base, lojas ou meta ajustada não inventa média ou comparação", () => {
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: null, quantidadeLojas: 3, metaPorLojaDia: 1000 }), { valor: null, variacao: null });
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 3000, quantidadeLojas: 0, metaPorLojaDia: 1000 }), { valor: null, variacao: null });
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 3000, quantidadeLojas: 3, metaPorLojaDia: null }), { valor: 1000, variacao: null });
  assert.deepEqual(calcularRitmoPorLojaDia({ mediaGeral: 3000, quantidadeLojas: 3, metaPorLojaDia: 0 }), { valor: 1000, variacao: null });
});

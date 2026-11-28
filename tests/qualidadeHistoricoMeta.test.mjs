import test from "node:test";
import assert from "node:assert/strict";
import {
  auditarHistoricoMetaLojaDia,
  gerarHistoricoMetaLojaDia,
} from "../src/lib/historicoMetaLojaDia.mjs";

const mes = "2026-11";
const lojas = [{ id: 1 }, { id: 2 }];
const metas = [
  { loja_id: 1, periodo: "manha", valor_meta: 2500 },
  { loja_id: 1, periodo: "noite", valor_meta: 2500 },
  { loja_id: 2, periodo: "manha", valor_meta: 2500 },
  { loja_id: 2, periodo: "noite", valor_meta: 2500 },
];

function registros(dia, omitir = null) {
  return metas
    .filter(({ loja_id, periodo }) => `${loja_id}|${periodo}` !== omitir)
    .map(({ loja_id, periodo }) => ({
      data: `${mes}-${String(dia).padStart(2, "0")}`,
      loja_id,
      periodo,
      valor_vendido: dia === 1 && loja_id === 1 && periodo === "manha" ? 0 : 100,
    }));
}

function calcular(vendas, metasMes = metas, diaCorte = 3) {
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas: metasMes, vendas, diaCorte,
  });
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: metasMes.reduce((soma, meta) => soma + meta.valor_meta, 0),
    quantidadeLojas: lojas.length, totalDias: 30, diaCorte, auditoria,
  });
  return { auditoria, historico };
}

test("registro explícito de zero conta como lançado e não como pendente", () => {
  const { auditoria, historico } = calcular(registros(1), metas, 1);
  assert.equal(auditoria.totalPendencias, 0);
  assert.equal(auditoria.primeiroDiaIncompleto, null);
  assert.equal(historico[0].dadosCompletos, true);
  assert.equal(historico[0].vendidoDia, 300);
  assert.ok(Number.isFinite(historico[0].desvioPercentual));
});

test("lacuna em um turno interrompe o gráfico no dia e nos seguintes", () => {
  const vendas = [...registros(1), ...registros(2, "2|noite"), ...registros(3)];
  const { auditoria, historico } = calcular(vendas);
  assert.equal(auditoria.primeiroDiaIncompleto, 2);
  assert.equal(auditoria.totalPendencias, 1);
  assert.equal(auditoria.diasComPendencias, 1);
  assert.equal(auditoria.pendenciasPorDia[2], 1);
  assert.equal(historico[0].dadosCompletos, true);
  assert.ok(Number.isFinite(historico[0].desvioPercentual));
  assert.equal(historico[1].dadosCompletos, false);
  assert.equal(historico[1].desvioPercentual, null);
  assert.equal(historico[2].dadosCompletos, false);
  assert.equal(historico[2].desvioPercentual, null);
  assert.equal(historico[2].variacaoPp, null);
  assert.equal(historico[2].concluida, false);
});

test("ao preencher a lacuna, histórico volta a calcular normalmente", () => {
  const vendas = [...registros(1), ...registros(2), ...registros(3)];
  const { auditoria, historico } = calcular(vendas);
  assert.equal(auditoria.totalPendencias, 0);
  assert.equal(historico[2].dadosCompletos, true);
  assert.ok(Number.isFinite(historico[2].desvioPercentual));
  assert.ok(Number.isFinite(historico[2].variacaoPp));
});

test("meta ausente ou zerada marca cadastro incompleto", () => {
  for (const cadastradas of [metas.slice(0, -1), [...metas.slice(0, -1), { ...metas[3], valor_meta: 0 }]]) {
    const { auditoria, historico } = calcular(registros(1), cadastradas, 1);
    assert.equal(auditoria.metasPendentes.length, 1);
    assert.equal(historico[0].dadosCompletos, false);
    assert.equal(historico[0].desvioPercentual, null);
  }
});

test("sem nenhuma meta não gera ponto confiável", () => {
  const { auditoria, historico } = calcular(registros(1), [], 1);
  assert.equal(auditoria.metasPendentes.length, 4);
  assert.deepEqual(historico, []);
});

test("dia corrente incompleto não é confundido com venda zero", () => {
  const vendas = [...registros(1), ...registros(2, "1|manha")];
  const { auditoria, historico } = calcular(vendas, metas, 2);
  assert.equal(auditoria.primeiroDiaIncompleto, 2);
  assert.equal(historico[1].desvioPercentual, null);
});

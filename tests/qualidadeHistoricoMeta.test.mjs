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


test("às 18h27 três turnos da noite ainda estão em andamento, não pendentes", () => {
  const lojas3 = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const metas3 = lojas3.flatMap((loja) => ["manha", "noite"].map((periodo) => ({
    loja_id: loja.id, periodo, valor_meta: 2500,
  })));
  const vendas = [1, 2, 3].flatMap((dia) => metas3
    .filter((meta) => dia !== 3 || meta.periodo !== "noite")
    .map((meta) => ({
      data: `${mes}-${String(dia).padStart(2, "0")}`,
      loja_id: meta.loja_id, periodo: meta.periodo, valor_vendido: 100,
    })));
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas: lojas3, metas: metas3, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 18, 27),
  });
  assert.equal(auditoria.totalPendencias, 0);
  assert.equal(auditoria.totalAguardando, 3);
  assert.equal(auditoria.turnosEmAndamento, 3);
  assert.equal(auditoria.primeiroDiaIncompleto, 3);
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: 15000, quantidadeLojas: 3,
    totalDias: 30, diaCorte: 3, auditoria, mesAtual: true,
    diasRestantesAtual: 28,
  });
  assert.equal(historico[2].situacao, "parcial");
  assert.equal(historico[2].parcial, true);
  assert.ok(Number.isFinite(historico[2].desvioPercentual));
  assert.equal(historico[2].variacaoPp, null);
  assert.equal(historico[2].dadosCompletos, false);
  assert.ok(Number.isFinite(historico[1].desvioPercentual));
});

test("a noite fechada às 22h continua dentro do prazo até o fim da manhã seguinte", () => {
  const vendas = [...registros(1), ...registros(2), ...registros(3).filter(
    (venda) => venda.periodo !== "noite",
  )];
  const antesDeRegistrar = new Date(2026, 10, 3, 23, 0);
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3, agora: antesDeRegistrar,
  });
  assert.equal(auditoria.totalPendencias, 0);
  assert.equal(auditoria.totalAguardando, 2);
  assert.equal(auditoria.turnosEmAndamento, 0);

  const manhaSeguinte = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 4, 15, 59),
  });
  assert.equal(manhaSeguinte.totalPendencias, 0);
  assert.equal(manhaSeguinte.totalAguardando, 2);

  const passouPrazo = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 4, 16, 0),
  });
  assert.equal(passouPrazo.totalPendencias, 2);
  assert.equal(passouPrazo.totalAguardando, 0);
  assert.equal(passouPrazo.diasComPendencias, 1);
});

test("manhã sem registro aguarda o turno da noite e só fica pendente depois das 22h", () => {
  const vendas = [...registros(1), ...registros(2), ...registros(3).filter(
    (venda) => venda.periodo !== "manha",
  )];
  const antes = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 18, 27),
  });
  assert.equal(antes.totalPendencias, 0);
  assert.equal(antes.totalAguardando, 2);
  assert.equal(antes.turnosEmAndamento, 0);

  const depois = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 22, 0),
  });
  assert.equal(depois.totalPendencias, 2);
});

test("prazo de lançamento da noite respeita a virada para o próximo mês", () => {
  const fimNovembro = "2026-11";
  const auditoria = auditarHistoricoMetaLojaDia({
    mes: fimNovembro, lojas, metas,
    vendas: [{ data: "2026-11-30", loja_id: 1, periodo: "manha", valor_vendido: 100 }],
    diaCorte: 30, agora: new Date(2026, 11, 1, 15, 59),
  });
  assert.equal(auditoria.pendenciasPorDia[30], 1);
  assert.equal(auditoria.aguardandoPorDia[30], 2);
  const vencido = auditarHistoricoMetaLojaDia({
    mes: fimNovembro, lojas, metas, vendas: [],
    diaCorte: 30, agora: new Date(2026, 11, 1, 16, 0),
  });
  assert.equal(vencido.aguardandoPorDia[30], 0);
  assert.equal(vencido.pendenciasPorDia[30], 4);
});

test("prazos seguem os horários de turno configurados", () => {
  const vendas = [...registros(1), ...registros(2), ...registros(3).filter(
    (venda) => venda.periodo !== "noite",
  )];
  const base = {
    mes, lojas, metas, vendas, diaCorte: 3, fimManha: 15 * 60 + 30, fimNoite: 23 * 60,
  };
  assert.equal(auditarHistoricoMetaLojaDia({
    ...base, agora: new Date(2026, 10, 4, 15, 29),
  }).totalPendencias, 0);
  assert.equal(auditarHistoricoMetaLojaDia({
    ...base, agora: new Date(2026, 10, 4, 15, 30),
  }).totalPendencias, 2);
});


test("a prévia da manhã lançada à noite mantém o gráfico atualizado", () => {
  const vendas = [...registros(1), ...registros(2),
    ...registros(3).filter((venda) => venda.periodo === "manha")];
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 18, 27),
  });
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: 10000, quantidadeLojas: 2, totalDias: 30,
    diaCorte: 3, mesAtual: true, diasRestantesAtual: 28, auditoria,
  });
  assert.equal(auditoria.totalPendencias, 0);
  assert.equal(auditoria.totalAguardando, 2);
  assert.equal(historico[2].situacao, "parcial");
  assert.ok(Number.isFinite(historico[2].desvioPercentual));
  assert.equal(historico[2].variacaoPp, null);
  assert.equal(historico[2].concluida, false);
  assert.equal(historico[1].dadosCompletos, true);
});

test("registro explícito de R$ 0 no dia permite prévia, mas não supõe venda do turno ausente", () => {
  const vendas = [...registros(1), ...registros(2), {
    data: "2026-11-03", loja_id: 1, periodo: "manha", valor_vendido: 0,
  }];
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 18, 27),
  });
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: 10000, quantidadeLojas: 2, totalDias: 30,
    diaCorte: 3, mesAtual: true, diasRestantesAtual: 28, auditoria,
  });
  assert.equal(historico[2].parcial, true);
  assert.equal(historico[2].vendidoDia, 0);
  assert.ok(Number.isFinite(historico[2].desvioPercentual));
  assert.equal(historico[2].variacaoPp, null);
});

test("dia sem nenhum lançamento não gera ponto artificial", () => {
  const vendas = [...registros(1), ...registros(2)];
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 3, 18, 27),
  });
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: 10000, quantidadeLojas: 2, totalDias: 30,
    diaCorte: 3, mesAtual: true, diasRestantesAtual: 28, auditoria,
  });
  assert.equal(historico[2].parcial, false);
  assert.equal(historico[2].desvioPercentual, null);
  assert.equal(historico[2].situacao, "aguardando");
});

test("lançamentos realmente vencidos não geram continuação enganosa", () => {
  const vendas = [...registros(1), ...registros(2, "2|noite"), ...registros(3)];
  const auditoria = auditarHistoricoMetaLojaDia({
    mes, lojas, metas, vendas, diaCorte: 3,
    agora: new Date(2026, 10, 5, 18, 27),
  });
  const historico = gerarHistoricoMetaLojaDia({
    vendas, metaMensal: 10000, quantidadeLojas: 2, totalDias: 30,
    diaCorte: 3, auditoria,
  });
  assert.equal(auditoria.totalPendencias, 1);
  assert.equal(historico[1].parcial, false);
  assert.equal(historico[1].desvioPercentual, null);
  assert.equal(historico[2].parcial, false);
  assert.equal(historico[2].desvioPercentual, null);
});

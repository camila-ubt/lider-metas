import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calcularComparativoRitmoLoja } from "../src/lib/comparativoRitmoLoja.mjs";
import { calcularProjecaoTurno } from "../src/lib/projecaoTurnos.mjs";

const jornada = (valor, nome = "Meta") => ({ alvo: { valor, nome }, semMeta: false, completa: false });
const turno = (media, valor, outros = {}) => ({ media, valor, pendentes: 0, sazonal: false, ...outros });
const base = {
  jornada: jornada(10000), vendido: 6000, diasRestantes: 5, mesAtual: true,
  previsaoManha: turno(100, 3000), previsaoNoite: turno(200, 6500),
};

test("compara cada loja com o próprio alvo e o saldo previsto do mês", () => {
  const resultado = calcularComparativoRitmoLoja(base);
  assert.deepEqual(resultado, { necessario: 800, realizado: 300, variacao: -62.5,
    previsto: 700, variacaoPrevista: -12.5, pendentes: 0, turnosSazonais: 0 });
  const outra = calcularComparativoRitmoLoja({ ...base, jornada: jornada(9000, "Supermeta") });
  assert.equal(outra.necessario, 600);
  assert.equal(outra.variacaoPrevista, 16.7);
  assert.equal(outra.realizado, resultado.realizado);
});

test("mantém a média realizada e identifica sazonalidade parcial e completa", () => {
  const parcial = calcularComparativoRitmoLoja({ ...base, previsaoManha: turno(100, 3500, { sazonal: true }) });
  assert.equal(parcial.realizado, 300);
  assert.equal(parcial.previsto, 800);
  assert.equal(parcial.variacaoPrevista, 0);
  assert.equal(parcial.turnosSazonais, 1);
  const completa = calcularComparativoRitmoLoja({ ...base, previsaoManha: turno(100, 3500, { sazonal: true }),
    previsaoNoite: turno(200, 7000, { sazonal: true }) });
  assert.equal(completa.turnosSazonais, 2);
  assert.equal(completa.previsto, 900);
});

test("não divide estimativas de lançamentos pendentes pelos dias futuros", () => {
  const resultado = calcularComparativoRitmoLoja({ ...base, previsaoNoite: turno(200, 6500, { pendentes: 1 }) });
  assert.equal(resultado.pendentes, 1);
  assert.equal(resultado.realizado, 300);
  assert.equal(resultado.previsto, null);
  assert.equal(resultado.variacaoPrevista, null);
});

test("sem base, mês encerrado e megameta concluída não inventam comparações", () => {
  const semBase = calcularComparativoRitmoLoja({ ...base, previsaoManha: turno(null, null) });
  assert.equal(semBase.realizado, null);
  assert.equal(semBase.previsto, null);
  const encerrado = calcularComparativoRitmoLoja({ ...base, mesAtual: false, diasRestantes: 0 });
  assert.equal(encerrado.necessario, null);
  assert.equal(encerrado.previsto, null);
  const completo = calcularComparativoRitmoLoja({ ...base, jornada: { ...base.jornada, completa: true } });
  assert.equal(completo.necessario, null);
  assert.equal(completo.variacaoPrevista, null);
});

test("integra previsão sazonal real: aumento de fim de dezembro não altera média realizada", () => {
  const lojas = [{ id: 1 }, { id: 2 }];
  const periodos = ["manha", "noite"];
  const serie = (ano, dias, valor) => lojas.flatMap(({ id }) => periodos.flatMap((periodo) =>
    Array.from({ length: dias }, (_, i) => ({ loja_id: id, periodo, data: `${ano}-12-${String(i + 1).padStart(2, "0")}`, valor_vendido: valor(id, i + 1) }))));
  const vendas = serie(2026, 26, () => 100);
  const historicos = [2024, 2025].flatMap((ano) => serie(ano, 31, (id, dia) => dia > 26 && id === 1 ? 500 : 100));
  const contexto = { tipo: "andamento", ano: 2026, numeroMes: 12, diaCorte: 27, ultimoDia: 31 };
  function comparar(id, hist) {
    const [previsaoManha, previsaoNoite] = periodos.map((periodo) => calcularProjecaoTurno({
      vendas, historicos: hist, lojas, lojaId: id, periodo, contexto, minutosAgora: 600, fimTurno: 960,
    }));
    return calcularComparativoRitmoLoja({ jornada: jornada(6500), vendido: 5200, diasRestantes: 5,
      mesAtual: true, previsaoManha, previsaoNoite });
  }
  const ritmo = comparar(1, []);
  const sazonal = comparar(1, historicos);
  const outra = comparar(2, historicos);
  assert.equal(ritmo.realizado, 200);
  assert.equal(sazonal.realizado, ritmo.realizado);
  assert.equal(sazonal.turnosSazonais, 2);
  assert.ok(sazonal.previsto > ritmo.previsto);
  assert.equal(outra.previsto, ritmo.previsto);
  assert.equal(outra.realizado, ritmo.realizado);
});

test("o comparativo fica recolhido, usa os dados de cada loja e mantém o indicador geral", async () => {
  const fonte = await readFile(new URL("../src/components/DashboardEstavelV2.js", import.meta.url), "utf8");
  assert.match(fonte, /const ritmoLojasAberto = cardAberto === "ritmo"/);
  assert.match(fonte, /setCardAberto\(null\); \}, \[mes\]\)/);
  assert.match(fonte, /aria-expanded=\{ritmoLojasAberto\}/);
  assert.match(fonte, /<SinalExpandir aberto=\{ritmoLojasAberto\}/);
  assert.match(fonte, /calcularComparativoRitmoLoja\(\{\s*jornada: jornadaLoja, vendido: loja.vendido/);
  assert.match(fonte, /\{ritmoLojasAberto && \(/);
  assert.match(fonte, /dados\.lojasDetalhadas\.map/);
  assert.match(fonte, /Previsão sazonal de vendas ·/);
  assert.doesNotMatch(fonte, /Tendência de Réveillon|Tendência para o restante do mês/);
  assert.match(fonte, /dinheiro\.format\(dados\.ritmoPorLojaDia\.valor\)/);
});

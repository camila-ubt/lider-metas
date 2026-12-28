import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calcularComparativoRitmoLoja, calcularComparativoRitmoTurno } from "../src/lib/comparativoRitmoLoja.mjs";
import { calcularProjecaoTurno, calcularTurnosRestantes } from "../src/lib/projecaoTurnos.mjs";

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

test("ritmo geral de um turno divide realizado, necessário e previsto pelo mesmo número de lojas", () => {
  const resultado = calcularComparativoRitmoTurno({
    jornada: jornada(18000), vendido: 12000, turnosRestantes: 4, mesAtual: true,
    previsao: turno(900, 17000, { sazonal: true }), quantidadeLojas: 3,
  });
  assert.equal(resultado.realizado, 300);
  assert.equal(resultado.necessario, 500);
  assert.equal(resultado.previsto.toFixed(2), "416.67");
  assert.equal(resultado.variacao, -40);
  assert.equal(resultado.variacaoPrevista, -16.7);
  assert.equal(resultado.turnosSazonais, 1);
});

test("a meta de cada turno usa seu próprio saldo e os turnos restantes após o fechamento", () => {
  const contexto = { tipo: "andamento", ano: 2026, numeroMes: 12, diaCorte: 27, ultimoDia: 31 };
  const minutosAgora = 17 * 60;
  const lojas = [{ id: 1 }, { id: 2 }];
  const vendas = lojas.flatMap(({ id }) => ["manha", "noite"].flatMap((periodo) =>
    Array.from({ length: periodo === "manha" ? 27 : 26 }, (_, i) => ({
      data: `2026-12-${String(i + 1).padStart(2, "0")}`, loja_id: id, periodo,
      valor_vendido: periodo === "manha" ? 100 * id : 200 * id,
    }))));
  function calcular(periodo, lojaId, alvo, vendido) {
    const fimTurno = periodo === "manha" ? 16 * 60 : 22 * 60;
    return calcularComparativoRitmoTurno({
      jornada: jornada(alvo), vendido, mesAtual: true,
      turnosRestantes: calcularTurnosRestantes({ contexto, minutosAgora, fimTurno }),
      previsao: calcularProjecaoTurno({ vendas, lojas, periodo, lojaId, contexto, minutosAgora, fimTurno }),
      quantidadeLojas: lojaId === null ? lojas.length : 1,
    });
  }
  const manha = calcular("manha", 1, 3500, 2700);
  const noite = calcular("noite", 1, 6500, 5200);
  const geralManha = calcular("manha", null, 10500, 8100);
  const geralNoite = calcular("noite", null, 19500, 15600);
  assert.equal(manha.realizado, 100);
  assert.equal(manha.necessario, 200); // quatro manhãs restantes
  assert.equal(manha.previsto, 100);
  assert.equal(noite.realizado, 200);
  assert.equal(noite.necessario, 260); // cinco noites restantes
  assert.equal(noite.previsto, 200);
  assert.equal(geralManha.realizado, 150);
  assert.equal(geralManha.necessario, 300);
  assert.equal(geralNoite.realizado, 300);
  assert.equal(geralNoite.necessario, 390);
});

test("pendências da manhã não escondem a previsão da noite", () => {
  const manha = calcularComparativoRitmoTurno({ jornada: jornada(3000), vendido: 2000,
    turnosRestantes: 4, mesAtual: true, previsao: turno(100, 2800, { pendentes: 1 }) });
  const noite = calcularComparativoRitmoTurno({ jornada: jornada(5000), vendido: 3000,
    turnosRestantes: 5, mesAtual: true, previsao: turno(200, 5000, { sazonal: true }) });
  assert.equal(manha.previsto, null);
  assert.equal(manha.necessario, 250);
  assert.equal(noite.previsto, 400);
  assert.equal(noite.variacaoPrevista, 0);
  assert.equal(noite.turnosSazonais, 1);
});

test("turnos gerais e por loja usam acordeão independente e período correspondente", async () => {
  const fonte = await readFile(new URL("../src/components/DashboardEstavelV2.js", import.meta.url), "utf8");
  assert.match(fonte, /const \[detalheRitmoAberto, setDetalheRitmoAberto\] = useState\(null\)/);
  assert.match(fonte, /setDetalheRitmoAberto\(\(atual\) => alternarCardPainel\(atual, detalhe\)\)/);
  assert.match(fonte, /setDetalheRitmoAberto\(null\);\s*setCardAberto\(/);
  assert.match(fonte, /aria-expanded=\{detalheRitmoAberto === "geral"\}/);
  assert.match(fonte, /periodos=\{dados.periodosGeraisRitmo\}/);
  assert.match(fonte, /periodos=\{loja.periodos\}/);
  assert.match(fonte, /const aberto = detalheRitmoAberto === detalhe/);
  assert.match(fonte, /criarPeriodo\("Manhã", loja.manha, loja.metaManha, diasRestantesManha, previsaoLojaManha\)/);
  assert.match(fonte, /criarPeriodo\("Noite", loja.noite, loja.metaNoite, diasRestantesNoite, previsaoLojaNoite\)/);
});

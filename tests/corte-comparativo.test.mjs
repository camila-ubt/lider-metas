import test from "node:test";
import assert from "node:assert/strict";
import { corteComparativo, dentroDoCorte } from "../src/lib/corteComparativo.mjs";

const lojas = [{ id: 1 }, { id: 2 }];
const contexto = { ano: 2026, numeroMes: 12, diaCorte: 12, tipo: "andamento" };
const vendas = Array.from({ length: 12 }, (_, i) => i + 1).flatMap(dia =>
  lojas.flatMap(({ id }) => (dia === 12 ? ["manha"] : ["manha", "noite"]).map(periodo =>
    ({ data: "2026-12-" + String(dia).padStart(2, "0"), loja_id: id, periodo, valor_vendido: 0 }))));
const args = { contexto, vendas, lojas, minutosAgora: 1050, fimManha: 960, fimNoite: 1320 };
test("noite em andamento: inclui a manhã confirmada no mesmo dia de todos os anos", () => {
  const corte = corteComparativo(args);
  assert.deepEqual(corte, { dia: 12, periodo: "manha" });
  assert.equal(dentroDoCorte({ data: "2025-12-12", periodo: "manha" }, corte), true);
  assert.equal(dentroDoCorte({ data: "2025-12-12", periodo: "noite" }, corte), false);
});
test("manhã sem registro de uma loja: mantém corte anterior", () => {
  assert.deepEqual(corteComparativo({ ...args, vendas: vendas.slice(0, -1) }), { dia: 11, periodo: "noite" });
});
test("filtros de loja e turno respeitam os registros selecionados", () => {
  assert.deepEqual(corteComparativo({ ...args, filtroLoja: "1", vendas: vendas.slice(0, -1) }), { dia: 12, periodo: "manha" });
  assert.deepEqual(corteComparativo({ ...args, filtroPeriodo: "noite" }), { dia: 11, periodo: "noite" });
});
test("noite encerrada com registros inclui os dois turnos", () => {
  const noite = lojas.map(({ id }) => ({ data: "2026-12-12", loja_id: id, periodo: "noite", valor_vendido: 100 }));
  assert.deepEqual(corteComparativo({ ...args, minutosAgora: 1320, vendas: [...vendas, ...noite] }), { dia: 12, periodo: "noite" });
});
test("mês encerrado mantém corte integral; mês futuro não tem corte", () => {
  assert.deepEqual(corteComparativo({ ...args, contexto: { ...contexto, tipo: "encerrado", diaCorte: 31 } }), { dia: 31, periodo: "noite" });
  assert.deepEqual(corteComparativo({ ...args, contexto: { ...contexto, tipo: "futuro", diaCorte: 0 } }), { dia: 0, periodo: null });
});

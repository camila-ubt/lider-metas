import test from "node:test";
import assert from "node:assert/strict";
import { resumoComparativo } from "../src/lib/resumoComparativo.mjs";

const lojas = [{ id: 1, codigo: "CB" }, { id: 2, codigo: "AA" }, { id: 3, codigo: "AB" }];
const venda = (ano, id, valor, periodo = "manha") => ({ data: ano + "-12-01", loja_id: id, periodo, valor_vendido: valor });
const params = {
  contexto: { ano: 2026, numeroMes: 12 },
  corte: { dia: 1, periodo: "manha" },
  lojas, filtroPeriodo: "todos",
  vendas: [venda(2026, 1, 110), venda(2026, 2, 0), venda(2026, 3, 220), venda(2026, 1, 999, "noite")],
  historicos: [venda(2025, 1, 100), venda(2025, 2, 20), venda(2025, 3, 200), venda(2024, 1, 50)],
};

test("consolidado e lojas usam o mesmo corte; zero lançado é válido", () => {
  const r = resumoComparativo(params);
  assert.deepEqual(r.anos, [2024, 2025, 2026]);
  assert.equal(r.linhas.length, 4);
  assert.equal(r.linhas[0].valores[2].total, 330);
  assert.equal(r.linhas[0].valores[1].total, 320);
  assert.equal(r.linhas[2].valores[2].total, 0);
  assert.equal(r.linhas[2].variacoes[2], -100);
  assert.ok(Math.abs(r.linhas[1].variacoes[2] - 10) < 1e-8);
});

test("histórico parcial não produz percentual e ausência não vira zero", () => {
  const r = resumoComparativo(params);
  assert.equal(r.linhas[0].valores[0].parcial, true);
  assert.equal(r.linhas[0].variacoes[0], null);
  assert.equal(r.linhas[0].variacoes[1], null);
  assert.ok(Math.abs(r.linhas[0].variacoes[2] - 3.125) < 1e-8);
  assert.ok(Math.abs(r.linhas[1].variacoes[1] - 100) < 1e-8);
  assert.equal(r.linhas[2].valores[0].total, null);
  assert.equal(r.linhas[1].valores[0].parcial, false);
});

test("filtro manhã exclui noite mesmo com corte noturno", () => {
  const r = resumoComparativo({ ...params, filtroPeriodo: "manha", corte: { dia: 1, periodo: "noite" } });
  assert.equal(r.linhas[0].valores[2].total, 330);
  assert.equal(r.linhas[0].valores[2].parcial, false);
});

test("Arte: queda em 2025 e recuperação em 2026 na própria coluna", () => {
  const r = resumoComparativo({ ...params, lojas: [lojas[1]],
    vendas: [venda(2026, 2, 16744.35)],
    historicos: [venda(2024, 2, 18179.60), venda(2025, 2, 15750.60)] });
  assert.equal(r.linhas[0].variacoes[0], null);
  assert.equal(r.linhas[0].variacoes[1].toFixed(1), "-13.4");
  assert.equal(r.linhas[0].variacoes[2].toFixed(1), "6.3");
});

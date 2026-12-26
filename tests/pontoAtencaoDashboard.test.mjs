import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const raiz = new URL("../", import.meta.url);
const ler = (nome) => readFile(new URL(nome, raiz), "utf8");
const dashboard = "src/components/DashboardEstavelV2.js";

test("ponto de atenção fica junto à média diária, recolhido inicialmente e ao mudar o mês", async () => {
  const fonte = await ler(dashboard);
  assert.match(fonte, /const \[pontoAtencaoAberto, setPontoAtencaoAberto\] = useState\(false\)/);
  assert.match(fonte, /setPontoAtencaoAberto\(false\); \}, \[mes\]\)/);
  const media = fonte.indexOf("<span>Média diária por loja</span>");
  const resumo = fonte.indexOf("<span>Ponto de atenção</span>", media);
  const fimGrid = fonte.indexOf("{metaHistoricoAberto &&", media);
  const detalhes = fonte.indexOf("{(modoRelatorio || pontoAtencaoAberto) &&");
  const acompanhar = fonte.indexOf("data-acompanhamento-botao", detalhes);
  assert.ok(media >= 0 && resumo > media && fimGrid > resumo && detalhes > fimGrid && acompanhar > detalhes);
  assert.match(fonte, /aria-expanded=\{pontoAtencaoAberto\}/);
  assert.match(fonte, /aria-controls=\{pontoAtencaoAberto \? idPontoAtencao : undefined\}/);
  assert.match(fonte, /<SinalExpandir aberto=\{pontoAtencaoAberto\} \/>/);
  assert.match(fonte, /onClick=\{\(\) => setPontoAtencaoAberto\(\(aberto\) => !aberto\)\}/);
});

test("resumo usa o mesmo alerta calculado e preserva os detalhes no relatório", async () => {
  const fonte = await ler(dashboard);
  assert.match(fonte, /const pontoAtencao = dados\.periodoMaisAtrasado/);
  assert.match(fonte, /pontoAtencao\.atrasoPercentual/);
  assert.match(fonte, /pontoAtencao\.loja\.codigo \|\| pontoAtencao\.loja\.nome/);
  assert.match(fonte, /pontoAtencao\.periodo === "manha" \? "Manhã" : "Noite"/);
  assert.match(fonte, /\{!modoRelatorio && \(\s*<button[\s\S]*?<span>Ponto de atenção<\/span>/);
  assert.match(fonte, /\{\(modoRelatorio \|\| pontoAtencaoAberto\) && \(\s*<article id=\{idPontoAtencao\}/);
  assert.match(fonte, /Meta acumulada/);
  assert.match(fonte, /Atenção nos períodos/);
});

test("os quatro indicadores ficam em duas colunas em telas menores", async () => {
  const css = await ler("src/components/DashboardEstavelV2.module.css");
  assert.match(css, /\.kpiGrid\s*\{[^}]*repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.kpiGridRelatorio\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 900px\)\s*\{\s*\.kpiGrid,\s*\.twoColumns\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.kpi \.atencaoKpiAtraso\s*\{[^}]*color: #a3324c/);
});

test("card compara a média por loja com a meta ajustada, não com a meta fixa", async () => {
  const fonte = await ler(dashboard);
  assert.match(fonte, /calcularRitmoPorLojaDia\(\{\s*mediaGeral: media, quantidadeLojas: lojas\.length, metaPorLojaDia,/);
  const inicio = fonte.indexOf("<span>Média diária por loja</span>");
  const fim = fonte.indexOf("</article>", inicio);
  const card = fonte.slice(inicio, fim);
  assert.match(card, /dinheiro\.format\(dados\.ritmoPorLojaDia\.valor\)/);
  assert.match(card, /dados\.ritmoPorLojaDia\.variacao !== null/);
  assert.match(card, /do necessário/);
  assert.match(card, /No ritmo necessário/);
  assert.doesNotMatch(card, /dados\.media\b/);
});

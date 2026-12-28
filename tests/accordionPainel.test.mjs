import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { alternarCardPainel } from "../src/lib/accordionPainel.mjs";

const cards = ["jornada", "meta", "ritmo", "atencao"];

test("abrir um card fecha o anterior e clicar novamente recolhe o atual", () => {
  for (const anterior of cards) {
    for (const proximo of cards) {
      const aberto = alternarCardPainel(null, anterior);
      assert.equal(aberto, anterior);
      const resultado = alternarCardPainel(aberto, proximo);
      assert.equal(resultado, anterior === proximo ? null : proximo);
      assert.equal(cards.filter((id) => id === resultado).length, anterior === proximo ? 0 : 1);
      if (anterior !== proximo) assert.equal(alternarCardPainel(resultado, proximo), null);
    }
  }
});

test("as quatro setas do topo usam o mesmo estado e os detalhes acompanham a seleção", async () => {
  const codigo = await readFile(new URL("../src/components/DashboardEstavelV2.js", import.meta.url), "utf8");
  assert.match(codigo, /const \[cardAberto, setCardAberto\] = useState\(null\)/);
  assert.match(codigo, /setCardAberto\(\(atual\) => alternarCardPainel\(atual, card\)\)/);
  assert.match(codigo, /setCardAberto\(null\); \}, \[mes\]\)/);
  const estados = ["jornadaDetalhesAbertos", "metaHistoricoAberto", "ritmoLojasAberto", "pontoAtencaoAberto"];
  for (let i = 0; i < cards.length; i++) {
    assert.ok(codigo.includes(`const ${estados[i]} = cardAberto === "${cards[i]}"`));
    assert.ok(codigo.includes(`aria-expanded={${estados[i]}}`));
    assert.ok(codigo.includes(`onClick={() => alternarCard("${cards[i]}")}`));
    assert.ok(codigo.includes(`<SinalExpandir aberto={${estados[i]}}`));
    assert.ok(codigo.includes(`${estados[i]}${i === 3 ? ")" : ""} && (`));
  }
  // O ranking tem seu próprio acordeão; o relatório mantém os detalhes obrigatórios.
  assert.match(codigo, /setLojaAberta\(aberta \? null : loja.id\)/);
  assert.match(codigo, /\(modoRelatorio \|\| pontoAtencaoAberto\) &&/);
});

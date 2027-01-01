import test from "node:test";
import assert from "node:assert/strict";
import {lerCsvDemonstrativo} from "../src/lib/athos/importar-csv.mjs";
const convertido="loja;numero_athos;inicio;fim;dias;data;vendas;pecas;faturamento_centavos\nAA;5;2026-11-01;2026-11-30;2;2026-11-05;1;1;6200\nAA;5;2026-11-01;2026-11-30;2;2026-11-09;1;2;28100\nAA;5;2026-11-01;2026-11-30;2;TOTAL;2;3;34300";
const nativo="Usuário: 5\nPeríodo: 01/11/2026 até 30/11/2026\nDia;Data;Qtd. Ven.;Valor Venda;Cst. Real;Lucro Real;Margem%\nQUINTA;05/11/2026;1;R$ 62,00;R$ 1,00;R$ 61,00;6100%\nSEGUNDA;09/11/2026;1;R$ 281,00;R$ 2,00;R$ 279,00;13950%\n2 Dias;TOTAL:;2;R$ 343,00;R$ 3,00;R$ 340,00;11333%";
test("CSV convertido identifica loja e titular e valida totais",()=>{
 const d=lerCsvDemonstrativo(convertido);
 assert.equal(d.loja,"AA");assert.equal(d.numero_athos,5);
 assert.deepEqual(d.total,{vendas:2,pecas:3,faturamento_centavos:34300});
});
test("exportação nativa converte custo em peças e descarta margem e lucro",()=>{
 const d=lerCsvDemonstrativo(nativo);
 assert.deepEqual(d.linhas,lerCsvDemonstrativo(convertido).linhas);
 assert.equal(d.numero_athos,5);
});
test("bloqueia divergência de total e custo fracionário",()=>{
 assert.throws(()=>lerCsvDemonstrativo(nativo.replace("R$ 343,00","R$ 344,00")),/diverge/);
 assert.throws(()=>lerCsvDemonstrativo(nativo.replace("R$ 2,00","R$ 2,50")),/fracionário/);
});
test("não inventa total ausente",()=>{
 const d=lerCsvDemonstrativo(nativo.replace(/2 Dias;TOTAL:[^\n]*/,""));
 assert.equal(d.total,null);
});

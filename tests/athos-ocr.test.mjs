import test from "node:test";
import assert from "node:assert/strict";
import {interpretarAthos,recomporLinhasOCR,qualidadeAthos} from "../src/lib/athos/interpretar.mjs";

test("interpreta datas, peças pelo custo e totais sem usar lucro",()=>{
 const d=interpretarAthos("Relatório Venda Bruta Diária\nUsuario: 8\nPeríodo: 01/12/2026 até 06/12/2026\nDia Data Qtd. Ven. Valor Venda Cst. Real Lucro Real\nTERÇA 01/12/2026 8 R$ 490,80 R$ 14,00 R$ 476,80\nQUARTA 02/12/2026 13 R$ 716,00 R$ 21,00 R$ 695,00\nQUINTA 03/12/2026 11 R$ 825,00 R$ 24,00 R$ 801,00\nSEXTA 04/12/2026 5 R$ 239,00 R$ 6,00 R$ 233,00\nDOMINGO 06/12/2026 11 R$ 900,80 R$ 19,00 R$ 881,80\n5 Dias TOTAL: 48 R$ 3.171,60 R$ 84,00 R$ 3.087,60");
 assert.equal(d.numero_athos,8);assert.equal(d.inicio,"2026-12-01");assert.equal(d.fim,"2026-12-06");assert.equal(d.linhas.length,5);assert.deepEqual(d.linhas[4],{data:"2026-12-06",vendas:11,pecas:19,faturamento_centavos:90080});assert.deepEqual(d.total,{vendas:48,pecas:84,faturamento_centavos:317160});assert.equal(d.aviso,"");
});
test("não converte custo fracionário em peças nem completa campos ilegíveis",()=>{
 const d=interpretarAthos("Relatório Venda Bruta Diária\nUsuario: 5\nPeríodo: 01/11/2026 até 30/11/2026\nQtd. Ven. Valor Venda Cst. Real\n05/11/2026 1 R$ 62,00 R$ 1,50\n09/11/2026 x R$ 261,00 R$ 2,00");
 assert.equal(d.linhas[0].pecas,null);assert.equal(d.linhas[1].vendas,null);assert.match(d.aviso,/ilegíveis/);
});
test("mantém ausência de identificação e alerta sobre datas repetidas",()=>{
 const d=interpretarAthos("Qtd. Ven. Valor Venda Cst. Real\n05/11/2026 1 62,00 1,00\n05/11/2026 1 62,00 1,00");
 assert.equal(d.numero_athos,null);assert.equal(d.inicio,null);assert.equal(d.total,null);assert.match(d.aviso,/Datas repetidas/);
});
test("aceita relatório com espaços nas datas, símbolos de moeda OCR e título ausente",()=>{
 const d=interpretarAthos("QUINTA 05 / 11 / 2026 1 RS 62,00 R$ 1,00\nSEGUNDA 09/11/2026 1 R$ 281,00 R$ 2,00\nSEXTA 27/11/2026 1 R$ 49,60 R$ 1,00\nSABADO 28/11/2026 1 R$ 39,00 R$ 3,00\nDOMINGO 29/11/2026 1 R$ 66,00 R$ 1,00\nTOTAL: 5 R$ 497,60 R$ 8,00");
 assert.equal(d.linhas.length,5);assert.deepEqual(d.total,{vendas:5,pecas:8,faturamento_centavos:49760});assert.equal(qualidadeAthos(d).confere,true);
});
test("recompõe linhas de palavras OCR separadas em blocos",()=>{
 const blocos=[["05/11/2026",100,100],["1",200,101],["62,00",300,101],["1,00",400,100],["09/11/2026",100,140],["1",200,141],["281,00",300,140],["2,00",400,141]].map(([text,x,y])=>({paragraphs:[{lines:[{words:[{text,bbox:{x0:x,x1:x+30,y0:y,y1:y+14}}]}]}]}));
 const d=interpretarAthos(recomporLinhasOCR(blocos.reverse()));
 assert.equal(d.linhas.length,2);assert.deepEqual(d.linhas[1],{data:"2026-11-09",vendas:1,pecas:2,faturamento_centavos:28100});
});

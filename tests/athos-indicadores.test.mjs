import test from "node:test";
import assert from "node:assert/strict";
import {indicadoresAtos,compararVendedoras,evolucaoAtos} from "../src/lib/athos/indicadores.mjs";
const registros=[{usuario_id:"a",data:"2026-11-02",loja_id:1,vendas:2,pecas:3,faturamento_centavos:10000},{usuario_id:"a",data:"2026-11-02",loja_id:2,vendas:3,pecas:9,faturamento_centavos:20000},{usuario_id:"a",data:"2026-11-04",loja_id:1,vendas:5,pecas:10,faturamento_centavos:40000}];
test("PA e ticket usam totais ponderados; dias em duas lojas não duplicam",()=>{
 const d=indicadoresAtos(registros);
 assert.equal(d.dias,2);assert.equal(d.vendas,10);assert.equal(d.pecas,22);
 assert.equal(d.pa,2.2);assert.equal(d.ticket,70);assert.equal(d.porDia,350);
});
test("vendedora sem importação não recebe ranking de desempenho zero",()=>{
 const d=compararVendedoras([{id:"a"},{id:"b"}],registros);
 assert.equal(d[0].temDados,true);assert.equal(d[1].temDados,false);assert.equal(d[1].pa,null);
});
test("evolução agrega lojas no dia e mantém dias ausentes em branco",()=>{
 const d=evolucaoAtos(registros,"2026-11");
 assert.equal(d.length,30);assert.equal(d[0].faturamento,null);
 assert.equal(d[1].faturamento,300);assert.equal(d[1].pa,2.4);
 assert.equal(d[3].ticket,80);
});

import test from "node:test";
import assert from "node:assert/strict";
import {diagnosticarEquipe} from "../src/lib/athos/diagnostico.mjs";
const pessoa=id=>({id,nome:id});
const linhas=(id,pecas=8,valor=40000,dias=5,vendas=4,offset=0)=>Array.from({length:dias},(_,i)=>({usuario_id:id,loja_id:1,data:"2026-11-"+String(i+1+offset).padStart(2,"0"),vendas,pecas,faturamento_centavos:valor}));
const rodar=(a,p=a,loja="1",vs=[pessoa("a")])=>diagnosticarEquipe(vs,a,p,loja)[0];
test("PA baixo com cobertura e amostra gera prioridade",()=>{
 const a=linhas("a");
 assert.equal(rodar(a).nivel,"prioridade");
 assert.equal(rodar(a).pa,2);
});
test("sem dados ou base pequena não gera prioridade",()=>{
 assert.equal(rodar([]).nivel,"sem_dados");
 assert.equal(rodar(linhas("a",8,40000,4)).nivel,"amostra");
});
test("PA ausente, divergente ou vendas não importadas bloqueiam orientação",()=>{
 const a=linhas("a");
 assert.equal(rodar(a,null).nivel,"conferir");
 assert.equal(rodar(a,a.slice(1)).nivel,"conferir");
 assert.equal(rodar(a,[...a,...linhas("a",8,40000,1,4,5)]).faltantes,1);
 assert.equal(rodar(a,[{...a[0],pecas:9},...a.slice(1)]).nivel,"conferir");
});
test("dia trabalhado com zero vendas é contado mas não é ausência de importação",()=>{
 const a=linhas("a");
 const d=rodar(a,[...a,...linhas("a",0,0,1,0,5)]);
 assert.equal(d.diasTrabalhados,6);assert.equal(d.diasComVenda,5);assert.equal(d.faltantes,0);
});
test("ticket abaixo da mediana local exige três pares elegíveis",()=>{
 const a=[...linhas("a",10,20000),...linhas("b",10,40000),...linhas("c",10,40000),...linhas("d",10,40000)];
 const vs=["a","b","c","d"].map(pessoa);
 assert.equal(rodar(a,a,"1",vs).titulo,"Valor por atendimento");
 assert.equal(rodar(a,a,"",vs).nivel,"referencia");
 assert.equal(rodar(a,a,"1",vs.slice(0,3)).referenciaTicket,null);
});
test("tendência ponderada usa duas janelas e não preenche dias sem vendas",()=>{
 const a=[...linhas("a",12,40000,5),...linhas("a",10,40000,5,4,10)];
 const d=rodar(a);assert.equal(d.tendencia.estado,"caiu");
 assert.equal(d.tendencia.antes,3);assert.equal(d.tendencia.depois,2.5);
 assert.equal(d.nivel,"acompanhar");
});

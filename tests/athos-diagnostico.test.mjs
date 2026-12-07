import test from "node:test";
import assert from "node:assert/strict";
import {diagnosticarEquipe,resumirDiagnostico} from "../src/lib/athos/diagnostico.mjs";
const pessoa=id=>({id,nome:id});
const linhas=(id,pecas=8,valor=40000,dias=5,vendas=4,offset=0)=>Array.from({length:dias},(_,i)=>({usuario_id:id,loja_id:1,data:"2026-11-"+String(i+1+offset).padStart(2,"0"),vendas,pecas,faturamento_centavos:valor}));
const rodar=(a,p=a,loja="1",vs=[pessoa("a")])=>diagnosticarEquipe(vs,a,p,loja)[0];
const vs=["a","b","c"].map(pessoa);
const pares=[...linhas("b",12,40000),...linhas("c",12,40000)];
test("PA baixo isolado não determina prioridade",()=>{
 const a=linhas("a");const d=rodar(a);
 assert.equal(d.nivel,"acompanhar");assert.equal(d.pa,2);
});
test("alto faturamento com PA baixo reconhece resultado comercial",()=>{
 const a=[...linhas("a",16,80000,5,8),...pares];const d=rodar(a,a,"1",vs);
 assert.equal(d.nivel,"referencia");assert.equal(d.pa,2);assert.equal(d.faturamentoDia,800);
 assert.equal(d.vendasDia,8);assert.equal(d.ticket,100);assert.equal(d.valorPeca,50);
 assert.equal(d.oportunidades.some(x=>x.includes("PA abaixo")),true);
});
test("PA alto não esconde ticket e faturamento diário baixos",()=>{
 const a=[...linhas("a",12,20000),...pares];const d=rodar(a,a,"1",vs);
 assert.equal(d.nivel,"prioridade");assert.equal(d.titulo,"Valor por atendimento");assert.equal(d.pa,3);
});
test("ticket baixo compensado por volume não gera prioridade",()=>{
 const a=[...linhas("a",24,60000,5,12),...pares];assert.equal(rodar(a,a,"1",vs).nivel,"referencia");
});
test("volume baixo e faturamento baixo orientam investigar fluxo",()=>{
 const a=[...linhas("a",4,20000,10,2),...pares];assert.equal(rodar(a,a,"1",vs).titulo,"Volume de vendas");
});
test("sem dados ou amostra pequena não gera prioridade",()=>{
 assert.equal(rodar([]).nivel,"sem_dados");assert.equal(rodar(linhas("a",8,40000,4)).nivel,"amostra");
});
test("PA ausente, divergente ou vendas não importadas bloqueiam orientação",()=>{
 const a=linhas("a");assert.equal(rodar(a,null).nivel,"conferir");assert.equal(rodar(a,a.slice(1)).nivel,"conferir");
 assert.equal(rodar(a,[...a,...linhas("a",8,40000,1,4,5)]).faltantes,1);
 assert.equal(rodar(a,[{...a[0],pecas:9},...a.slice(1)]).nivel,"conferir");
});
test("dia trabalhado zerado entra na média, folga ou ausência não é inventada",()=>{
 const a=linhas("a");const d=rodar(a,[...a,...linhas("a",0,0,1,0,5)]);
 assert.equal(d.diasTrabalhados,6);assert.equal(d.diasComVenda,5);assert.equal(d.faltantes,0);
 assert.equal(d.faturamentoDia,2000/6);assert.equal(d.vendasDia,20/6);
});
test("sem loja ou dois pares suficientes não compara desempenho global",()=>{
 const a=[...linhas("a",10,20000),...pares];
 assert.equal(rodar(a,a,"",vs).comparavel,false);
 assert.equal(rodar(a,a,"1",vs.slice(0,2)).comparavel,false);
});
test("evolução compara PA, volume e ticket, sem reduzir avaliação à queda do PA",()=>{
 const a=[...linhas("a",12,40000,5),...linhas("a",10,40000,5,4,10)];
 const d=rodar(a);const t=d.tendencia.indicadores;
 assert.equal(t.find(x=>x.chave==="pa").estado,"caiu");assert.equal(t.find(x=>x.chave==="faturamentoDia").estado,"estável");
 assert.equal(d.nivel,"acompanhar");
});
test("queda de faturamento e volume é identificada mesmo com PA crescente",()=>{
 const a=[...linhas("a",12,60000,5,6),...linhas("a",10,30000,5,4,10)];
 const d=rodar(a);assert.equal(d.titulo,"Faturamento diário em queda");assert.equal(d.tendencia.indicadores.find(x=>x.chave==="pa").estado,"subiu");
});

test("resumo explica melhora do faturamento apesar de queda do ticket",()=>{
 const a=[...linhas("a",6,32616,5,3),...linhas("a",9,43342,5,5,10)];
 const d=rodar(a);const s=resumirDiagnostico(d);
 assert.equal(s.titulo,"Faturamento por dia aumentou");
 assert.equal(s.leitura.includes("Fez mais vendas"),true);
 assert.equal(s.leitura.includes("diminuiu"),true);
 assert.equal(s.acao.includes("maior valor"),true);
});
test("prioridade de baixo ticket é explicada sem fórmulas",()=>{
 const a=[...linhas("a",12,20000),...pares];const s=resumirDiagnostico(rodar(a,a,"1",vs));
 assert.equal(s.titulo,"O valor de cada venda está baixo");
 assert.equal(s.acao.includes("maior valor"),true);
});
test("não confundir falta de referência com resultado ruim",()=>{
 const s=resumirDiagnostico(rodar(linhas("a")));
 assert.equal(s.leitura.includes("Não há dados comparáveis suficientes"),true);
});
test("sem dados não inventa tendência",()=>{
 const s=resumirDiagnostico(rodar([]));assert.equal(s.titulo,"Sem demonstrativo");assert.equal(s.evolucao,"");
});

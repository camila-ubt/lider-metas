import {indicadoresAtos} from "./indicadores.mjs";

export const CRITERIOS={paMinimo:2.2,minDias:5,minVendas:20,minPares:2,deltaRelativo:0.15,deltaPA:0.15};
const chave=l=>l.usuario_id+"|"+l.data+"|"+l.loja_id;
const agrupar=linhas=>{const m=new Map();for(const l of linhas){if(!m.has(l.usuario_id))m.set(l.usuario_id,[]);m.get(l.usuario_id).push(l);}return m;};
const mediana=xs=>{const a=xs.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
const moeda=n=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const num=n=>n.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const medidas={faturamentoDia:"Faturamento/dia",vendasDia:"Vendas/dia",ticket:"Ticket médio",pa:"PA",valorPeca:"Valor/peça"};
const monetarias=new Set(["faturamentoDia","ticket","valorPeca"]);
const fmt=(k,n)=>monetarias.has(k)?moeda(n):num(n);
const relativo=(v,r)=>Number.isFinite(v)&&Number.isFinite(r)&&r>0?v/r-1:null;
const faixa=d=>d==null?"indisponivel":d < -CRITERIOS.deltaRelativo?"baixo":d > CRITERIOS.deltaRelativo?"alto":"proximo";
function metricas(linhas,dias){
 const m=indicadoresAtos(linhas);
 return {...m,faturamentoDia:dias?m.faturamento/dias:null,vendasDia:dias?m.vendas/dias:null,valorPeca:m.pecas?m.faturamento/m.pecas:null};
}
function tendencia(linhas,pa){
 const datas=[...new Set(pa.map(l=>l.data))].sort();
 if(datas.length<10)return null;
 const calcular=ds=>metricas(linhas.filter(l=>ds.includes(l.data)),ds.length);
 const antes=calcular(datas.slice(-10,-5)),depois=calcular(datas.slice(-5));
 if(antes.vendas<10||depois.vendas<10)return null;
 const indicadores=Object.keys(medidas).map(k=>{
   const delta=k==="pa"?depois[k]-antes[k]:relativo(depois[k],antes[k]);
   const limiar=k==="pa"?CRITERIOS.deltaPA:CRITERIOS.deltaRelativo;
   return {chave:k,nome:medidas[k],antes:antes[k],depois:depois[k],delta,estado:delta==null?"indisponivel":delta>=limiar?"subiu":delta<=-limiar?"caiu":"estável"};
 });
 return {indicadores};
}
export function diagnosticarEquipe(vendedoras,atos,pa,lojaId){
 const aPor=agrupar(atos),pPor=agrupar(pa||[]);
 const base=vendedoras.map(v=>{
   const a=aPor.get(v.id)||[],p=pPor.get(v.id)||[];
   const am=new Map(a.map(l=>[chave(l),l])),pm=new Map(p.map(l=>[chave(l),l]));
   const faltantes=p.filter(l=>(Number(l.vendas)>0||Number(l.pecas)>0)&&!am.has(chave(l))).length;
   const divergentes=a.filter(l=>{const x=pm.get(chave(l));return !x||Number(l.vendas)!==Number(x.vendas)||Number(l.pecas)!==Number(x.pecas);}).length;
   const diasTrabalhados=pa==null?null:new Set(p.map(l=>l.data)).size;
   const diasComVenda=new Set(a.filter(l=>Number(l.vendas)>0).map(l=>l.data)).size;
   const confere=pa!=null&&a.length>0&&faltantes===0&&divergentes===0;
   const m=metricas(a,confere?diasTrabalhados:null);
   const suficiente=confere&&diasComVenda>=CRITERIOS.minDias&&m.vendas>=CRITERIOS.minVendas;
   return {...v,...m,temDados:a.length>0,confere,faltantes,divergentes,diasTrabalhados,diasComVenda,suficiente,tendencia:suficiente?tendencia(a,p):null};
 });
 return base.map(v=>{
   const pares=base.filter(x=>x.id!==v.id&&x.suficiente);
   const comparavel=!!lojaId&&v.suficiente&&pares.length>=CRITERIOS.minPares;
   const comparacoes=Object.keys(medidas).map(k=>{
     const ref=comparavel?mediana(pares.map(x=>x[k])):null;
     const delta=relativo(v[k],ref);
     return {chave:k,nome:medidas[k],valor:v[k],referencia:ref,delta,faixa:faixa(delta)};
   });
   const c=k=>comparacoes.find(x=>x.chave===k);
   const baixo=k=>c(k).faixa==="baixo",alto=k=>c(k).faixa==="alto";
   const paBaixo=v.pa!=null&&v.pa<CRITERIOS.paMinimo;
   const pontosFortes=[],oportunidades=[];
   if(v.suficiente){
     if(v.pa>=CRITERIOS.paMinimo)pontosFortes.push("PA atende ao mínimo de 2,20.");
     else oportunidades.push("PA abaixo de 2,20: observar venda complementar.");
     for(const k of ["faturamentoDia","vendasDia","ticket","valorPeca"]){
       if(alto(k))pontosFortes.push(medidas[k]+" acima da referência local ("+fmt(k,v[k])+" vs "+fmt(k,c(k).referencia)+").");
       if(baixo(k))oportunidades.push(medidas[k]+" abaixo da referência local ("+fmt(k,v[k])+" vs "+fmt(k,c(k).referencia)+").");
     }
   }
   let nivel="acompanhar",titulo="",motivo="",acao="",verificar="";
   const resumo=v.temDados?"Faturamento "+moeda(v.faturamento)+"; "+v.vendas+" vendas; ticket "+(v.ticket==null?"—":moeda(v.ticket))+"; PA "+(v.pa==null?"—":num(v.pa))+".":"";
   const queda=v.tendencia?.indicadores.find(x=>x.chave==="faturamentoDia")?.estado==="caiu";
   const quedaVolume=v.tendencia?.indicadores.find(x=>x.chave==="vendasDia")?.estado==="caiu";
   const quedaTicket=v.tendencia?.indicadores.find(x=>x.chave==="ticket")?.estado==="caiu";
   if(!v.temDados){nivel="sem_dados";titulo="Sem demonstrativo";motivo="Não há dados importados nesta seleção.";acao="Importe o demonstrativo se precisar avaliar esta vendedora.";}
   else if(!v.confere){nivel="conferir";titulo="Conferir dados";motivo=pa==null?"A conferência com o PA está indisponível.":v.faltantes+" registro(s) positivo(s) do PA sem Atos; "+v.divergentes+" registro(s) Atos sem correspondência exata no PA.";acao="Confira os demonstrativos antes de interpretar o desempenho.";}
   else if(!v.suficiente){nivel="amostra";titulo="Amostra pequena";motivo=v.diasComVenda+" dias com vendas e "+v.vendas+" vendas. "+resumo;acao="Observe os atendimentos e reavalie após ampliar a amostra.";}
   else if(baixo("faturamentoDia")&&(baixo("vendasDia")||baixo("ticket"))){
     nivel="prioridade";
     titulo=baixo("vendasDia")&&baixo("ticket")?"Volume e valor por venda":baixo("vendasDia")?"Volume de vendas":"Valor por atendimento";
     motivo=resumo+" Faturamento/dia "+moeda(v.faturamentoDia)+" abaixo da referência local de "+moeda(c("faturamentoDia").referencia)+".";
     acao=baixo("vendasDia")&&baixo("ticket")?"Verifique fluxo e distribuição de atendimentos; observe abordagem, sondagem e composição da venda.":baixo("vendasDia")?"Verifique fluxo, jornada e distribuição de atendimentos; observe abordagem e fechamento.":"Observe composição da venda, apresentação de alternativas"+(paBaixo?" e oferta complementar":baixo("valorPeca")?" e mix de produtos de maior valor":"")+", respeitando o orçamento da cliente.";
     verificar="Nos próximos 5 dias trabalhados registrados, acompanhar faturamento/dia, vendas/dia, ticket e PA.";
   }else if(queda&&(quedaVolume||quedaTicket)){
     titulo="Faturamento diário em queda";motivo=resumo+" Na comparação recente, houve redução no faturamento/dia e "+(quedaVolume&&quedaTicket?"no volume e ticket":quedaVolume?"no volume de vendas":"no ticket")+".";
     acao="Investigue movimento, jornada, mix e atendimento; compare os próximos cinco dias trabalhados registrados.";verificar="Reavaliar os indicadores em conjunto.";
   }else if(alto("faturamentoDia")){
     nivel="referencia";titulo="Faturamento diário acima da referência";motivo=resumo+" A geração de receita por dia registrado está acima da mediana local, mesmo que outros indicadores estejam abaixo.";
     acao=paBaixo?"Preserve o resultado comercial e observe oportunidades de venda complementar, sem reduzir volume ou ticket.":"Reconheça o resultado e observe práticas que possam ser compartilhadas.";verificar="Manter o faturamento/dia e acompanhar ticket, volume e PA.";
   }else if(paBaixo||baixo("ticket")||baixo("vendasDia")||baixo("faturamentoDia")){
     titulo="Oportunidade de ajuste";motivo=resumo+(comparavel?" Avalie os pontos fortes e as oportunidades em conjunto.":" Não há referência local suficiente para classificar o resultado comercial.");
     acao=paBaixo?"Observe a oferta complementar sem prejudicar o ticket ou o volume de vendas.":baixo("vendasDia")?"Observe a distribuição de atendimentos e a abordagem.":"Observe a composição da venda e o valor dos produtos.";
     verificar="Reavaliar faturamento/dia, volume, ticket e PA nos próximos 5 dias trabalhados registrados.";
   }else if(comparavel){
     nivel="referencia";titulo="Indicadores equilibrados";motivo=resumo+" Sem sinal de resultado diário ou componentes abaixo dos limites locais.";acao="Mantenha o acompanhamento e observe boas práticas.";verificar="Acompanhar os indicadores em conjunto.";
   }else {
     titulo="Acompanhar resultado comercial";motivo=resumo+" Sem referência local suficiente para classificar o desempenho global.";acao="Compare a evolução própria ou selecione uma loja com demonstrativos suficientes.";verificar="Acompanhar faturamento/dia, volume, ticket e PA.";
   }
   return {...v,comparavel,quantidadePares:pares.length,comparacoes,pontosFortes,oportunidades,nivel,titulo,motivo,acao,verificar};
 });
}

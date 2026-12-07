import {indicadoresAtos} from "./indicadores.mjs";

export const CRITERIOS={paMinimo:2.2,minDias:5,minVendas:20,minPares:3,deltaTicket:0.15,deltaPA:0.15};
const chave=l=>l.usuario_id+"|"+l.data+"|"+l.loja_id;
const agrupar=(linhas)=>{const m=new Map();for(const l of linhas){if(!m.has(l.usuario_id))m.set(l.usuario_id,[]);m.get(l.usuario_id).push(l);}return m;};
const mediana=xs=>{const a=[...xs].sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
const moeda=n=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const num=n=>n.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
function tendencia(linhas){
 const datas=[...new Set(linhas.filter(l=>l.vendas>0).map(l=>l.data))].sort();
 if(datas.length<10)return null;
 const calcular=ds=>indicadoresAtos(linhas.filter(l=>ds.includes(l.data)));
 const antesDatas=datas.slice(-10,-5),depoisDatas=datas.slice(-5);
 const antes=calcular(antesDatas),depois=calcular(depoisDatas);
 if(antes.vendas<10||depois.vendas<10)return null;
 const delta=depois.pa-antes.pa;
 return {antes:antes.pa,depois:depois.pa,delta,estado:delta>=CRITERIOS.deltaPA?"subiu":delta<=-CRITERIOS.deltaPA?"caiu":"estável",antesDatas,depoisDatas};
}
export function diagnosticarEquipe(vendedoras,atos,pa,lojaId){
 const aPor=agrupar(atos),pPor=agrupar(pa||[]);
 const base=vendedoras.map(v=>{
   const a=aPor.get(v.id)||[],p=pPor.get(v.id)||[],m=indicadoresAtos(a);
   const am=new Map(a.map(l=>[chave(l),l])),pm=new Map(p.map(l=>[chave(l),l]));
   const faltantes=p.filter(l=>(Number(l.vendas)>0||Number(l.pecas)>0)&&!am.has(chave(l))).length;
   const divergentes=a.filter(l=>{const x=pm.get(chave(l));return !x||Number(l.vendas)!==Number(x.vendas)||Number(l.pecas)!==Number(x.pecas);}).length;
   const diasTrabalhados=pa==null?null:new Set(p.map(l=>l.data)).size;
   const diasComVenda=new Set(a.filter(l=>Number(l.vendas)>0).map(l=>l.data)).size;
   const confere=pa!=null&&a.length>0&&faltantes===0&&divergentes===0;
   const suficiente=confere&&diasComVenda>=CRITERIOS.minDias&&m.vendas>=CRITERIOS.minVendas;
   return {...v,...m,temDados:a.length>0,confere,faltantes,divergentes,diasTrabalhados,diasComVenda,suficiente,tendencia:suficiente?tendencia(a):null};
 });
 return base.map(v=>{
   const pares=base.filter(x=>x.id!==v.id&&x.suficiente&&x.ticket!=null);
   const referencia=lojaId&&v.suficiente&&pares.length>=CRITERIOS.minPares?mediana(pares.map(x=>x.ticket)):null;
   const ticketBaixo=referencia!=null&&v.ticket<referencia*(1-CRITERIOS.deltaTicket);
   const paBaixo=v.pa!=null&&v.pa<CRITERIOS.paMinimo;
   let nivel="acompanhar",titulo="",motivo="",acao="",verificar="";
   if(!v.temDados){nivel="sem_dados";titulo="Sem demonstrativo";motivo="Não há dados importados nesta seleção.";acao="Importe o demonstrativo se precisar avaliar esta vendedora.";}
   else if(!v.confere){nivel="conferir";titulo="Conferir dados";motivo=pa==null?"A conferência com o PA está indisponível.":v.faltantes+" registro(s) de venda do PA sem Atos; "+v.divergentes+" registro(s) Atos sem correspondência exata no PA.";acao="Confira os demonstrativos e os lançamentos antes de interpretar o desempenho.";}
   else if(!v.suficiente){nivel="amostra";titulo="Amostra pequena";motivo=v.diasComVenda+" dias com vendas e "+v.vendas+" vendas; ainda não há volume mínimo para uma prioridade.";acao="Observe os atendimentos e reavalie após ampliar a amostra.";}
   else if(paBaixo){nivel="prioridade";titulo="Venda complementar";motivo="PA "+num(v.pa)+" abaixo do mínimo 2,20"+(ticketBaixo?"; ticket também abaixo da referência local.":".");acao="Observe a sondagem e treine combinações de acessórios e oferta de uma peça complementar pertinente.";verificar="Nos próximos 5 dias trabalhados, acompanhar PA ponderado e buscar 2,20, sem pressionar a cliente.";}
   else if(ticketBaixo){nivel="prioridade";titulo="Valor por atendimento";motivo="Ticket "+moeda(v.ticket)+"; pelo menos 15% abaixo da mediana das demais vendedoras elegíveis desta loja ("+moeda(referencia)+").";acao="Observe a apresentação de alternativas e combinações de maior valor, respeitando o orçamento da cliente.";verificar="Reavaliar ticket médio e PA nos próximos 5 dias trabalhados.";}
   else if(v.tendencia?.estado==="caiu"){nivel="acompanhar";titulo="PA em queda recente";motivo="PA dos últimos 5 dias com venda caiu de "+num(v.tendencia.antes)+" para "+num(v.tendencia.depois)+", embora o acumulado esteja acima do mínimo.";acao="Investigue mudanças no movimento, mix de produtos e atendimento antes de definir treinamento.";verificar="Comparar os próximos 5 dias com venda com a janela recente.";}
   else {nivel="referencia";titulo="PA dentro da referência";motivo="PA "+num(v.pa)+" atende ao mínimo de 2,20.";acao="Reconheça o resultado e observe práticas que possam ser compartilhadas com a equipe.";verificar="Manter o PA mínimo e acompanhar o ticket nos próximos 5 dias trabalhados.";}
   return {...v,referenciaTicket:referencia,nivel,titulo,motivo,acao,verificar};
 });
}

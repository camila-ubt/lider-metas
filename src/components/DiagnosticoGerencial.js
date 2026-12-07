"use client";
import {CRITERIOS} from "@/lib/athos/diagnostico.mjs";
const num=n=>n==null?"—":n.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const moeda=n=>n==null?"—":n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const nome=v=>String(v.numero_athos??"").padStart(2,"0")+" — "+v.nome;
const rotulos={prioridade:"Prioridade de treinamento",acompanhar:"Acompanhar evolução",referencia:"Dentro da referência",conferir:"Conferir dados",amostra:"Amostra pequena",sem_dados:"Sem demonstrativo"};
function Cartao({v,onSelecionar,id}){
 return <article className={"dg-cartao dg-"+v.nivel}>
   <button type="button" className="dg-selecionar" aria-pressed={id===v.id} onClick={()=>onSelecionar(v.id)}>
     <strong>{nome(v)}</strong><small>{v.titulo}</small>
   </button>
   <p>{v.motivo}</p><p><strong>O que fazer:</strong> {v.acao}</p>
 </article>;
}
export default function DiagnosticoGerencial({diagnosticos,id,onSelecionar,lojaId,paDisponivel}){
 const prioridades=diagnosticos.filter(v=>v.nivel==="prioridade").sort((a,b)=>(a.pa<CRITERIOS.paMinimo?0:1)-(b.pa<CRITERIOS.paMinimo?0:1)||a.pa-b.pa);
 const acompanhar=diagnosticos.filter(v=>v.nivel==="acompanhar");
 const referencias=diagnosticos.filter(v=>v.nivel==="referencia");
 const pendentes=diagnosticos.filter(v=>["conferir","amostra","sem_dados"].includes(v.nivel));
 const selecionada=diagnosticos.find(v=>v.id===id);
 const avaliar=prioridades.length+acompanhar.length+referencias.length;
 return <section className="dg-painel" aria-label="Diagnóstico gerencial">
   <h2>Atenção gerencial</h2>
   <p className="muted">Quem acompanhar e o que trabalhar, com base nos dados disponíveis.</p>
   <div className="dg-resumo">
     <div><strong>{prioridades.length}</strong><small>Prioridade</small></div>
     <div><strong>{acompanhar.length}</strong><small>Acompanhar</small></div>
     <div><strong>{referencias.length}</strong><small>Dentro da referência</small></div>
   </div>
   <small className="muted">{avaliar} de {diagnosticos.length} vendedoras com base suficiente nesta seleção.</small>
   {!paDisponivel&&<p role="alert">Não foi possível conferir os dados com o PA. As prioridades ficam suspensas.</p>}
   {avaliar>0&&!prioridades.length&&<p>Não há prioridade de treinamento pelos critérios atuais.</p>}
   {!avaliar&&<p>Importe e confira os demonstrativos para gerar orientações.</p>}
   {prioridades.slice(0,3).map(v=><Cartao key={v.id} v={v} id={id} onSelecionar={onSelecionar}/>)}
   {prioridades.length>3&&<details className="di-detalhes"><summary>Outras prioridades ({prioridades.length-3})</summary>{prioridades.slice(3).map(v=><Cartao key={v.id} v={v} id={id} onSelecionar={onSelecionar}/>)}</details>}
   {acompanhar.length>0&&<details className="di-detalhes"><summary>Acompanhar evolução ({acompanhar.length})</summary>{acompanhar.map(v=><Cartao key={v.id} v={v} id={id} onSelecionar={onSelecionar}/>)}</details>}
   {referencias.length>0&&<details className="di-detalhes"><summary>Dentro da referência ({referencias.length})</summary>{referencias.map(v=><Cartao key={v.id} v={v} id={id} onSelecionar={onSelecionar}/>)}</details>}
   {pendentes.length>0&&<details className="di-detalhes"><summary>Base insuficiente ou não avaliada ({pendentes.length})</summary>{pendentes.map(v=><Cartao key={v.id} v={v} id={id} onSelecionar={onSelecionar}/>)}</details>}
   <h3>Diagnóstico individual</h3>
   {!selecionada?<p>Selecione uma vendedora no filtro ou toque no nome acima.</p>:<article className={"dg-cartao dg-"+selecionada.nivel}>
     <strong>{nome(selecionada)}</strong>
     <small>{rotulos[selecionada.nivel]} · {selecionada.titulo}</small>
     <p>{selecionada.motivo}</p>
     {selecionada.temDados&&<div className="dg-resumo">
       <div><strong>{num(selecionada.pa)}</strong><small>PA</small></div>
       <div><strong>{moeda(selecionada.ticket)}</strong><small>Ticket médio</small></div>
       <div><strong>{selecionada.diasTrabalhados??"—"}</strong><small>Dias lançados no PA</small></div>
     </div>}
     {selecionada.temDados&&<small>{selecionada.diasComVenda} dias com vendas no Atos · {selecionada.vendas} vendas. Dias do PA incluem registros zerados; folgas não entram.</small>}
     {selecionada.suficiente&&<p><strong>Ponto forte:</strong> {selecionada.pa>=CRITERIOS.paMinimo?"PA atende ao mínimo.":selecionada.referenciaTicket!=null&&selecionada.ticket>=selecionada.referenciaTicket?"Ticket igual ou acima da mediana local.":"Nenhum ponto forte conclusivo pelos critérios atuais; observe o atendimento."}</p>}
     <h3>Plano de ação sugerido</h3><p>{selecionada.acao}</p>
     {selecionada.verificar&&<p><strong>Como acompanhar:</strong> {selecionada.verificar}</p>}
     <h3>Evolução recente</h3>
     {selecionada.tendencia?<><p>PA {selecionada.tendencia.estado}: <strong>{num(selecionada.tendencia.antes)} → {num(selecionada.tendencia.depois)}</strong> ({selecionada.tendencia.delta>=0?"+":""}{num(selecionada.tendencia.delta)} ponto(s)).</p><small>Comparação dos cinco últimos dias com vendas com os cinco anteriores, dentro do mês selecionado. Não comprova efeito do treinamento.</small></>:<p className="muted">Sem base suficiente para comparar duas janelas de cinco dias com vendas.</p>}
   </article>}
   <details className="di-detalhes">
     <summary>Critérios e limites da análise</summary>
     <p>PA mínimo de 2,20. Para orientar prioridades: pelo menos 5 dias com vendas, 20 vendas e correspondência dos registros positivos com o PA na seleção. São critérios operacionais iniciais, não testes estatísticos.</p>
     <p>{lojaId?"Ticket: alerta quando mais de 15% abaixo da mediana de pelo menos três outras vendedoras com base suficiente na mesma loja.":"Selecione uma loja para ativar a comparação de ticket entre vendedoras."} O movimento, a jornada e o mix de produtos podem diferir. Não há dados de horas trabalhadas, fluxo por turno ou conversão individual.</p>
     <p>Variação recente de PA de pelo menos 0,15 ponto indica subida ou queda; exige 10 vendas em cada janela. Os dados podem ser parciais, mesmo quando conferem com o PA. As sugestões não são avaliações disciplinares nem comprovam causas.</p>
   </details>
   <style jsx global>{`
     .dg-painel h2{font-weight:700}
     .dg-painel p{margin:8px 0;font-size:.9rem;line-height:1.45}
     .dg-resumo{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:12px 0}
     .dg-resumo>div{border:1px solid #8884;border-radius:9px;padding:8px;min-width:0}
     .dg-resumo strong{display:block;font-size:1rem;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
     .dg-resumo small,.dg-cartao>small{display:block;line-height:1.3}
     .dg-cartao{padding:12px;border:1px solid #8884;border-left:3px solid #888;border-radius:10px;margin:10px 0}
     .dg-prioridade{border-left-color:#b45309}
     .dg-referencia{border-left-color:#25834e}
     .dg-acompanhar{border-left-color:#7951b4}
     .dg-selecionar{display:grid;gap:4px;text-align:left;background:transparent;border:0;color:inherit;padding:0;width:100%;cursor:pointer}
     .dg-selecionar strong{text-decoration:underline;text-underline-offset:3px}
     .dg-cartao h3{font-size:.95rem;margin:12px 0 4px}
   `}</style>
 </section>;
}

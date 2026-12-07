"use client";
const num=n=>n==null?"—":n.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const moeda=n=>n==null?"—":n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const pct=n=>n==null?"—":(n>=0?"+":"")+(n*100).toLocaleString("pt-BR",{maximumFractionDigits:0})+"%";
const fmt=(k,n)=>["faturamentoDia","ticket","valorPeca"].includes(k)?moeda(n):num(n);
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
 const prioridades=diagnosticos.filter(v=>v.nivel==="prioridade").sort((a,b)=>a.comparacoes.find(c=>c.chave==="faturamentoDia").delta-b.comparacoes.find(c=>c.chave==="faturamentoDia").delta);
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
       <div><strong>{moeda(selecionada.faturamento)}</strong><small>Faturamento</small></div>
       <div><strong>{moeda(selecionada.faturamentoDia)}</strong><small>Faturamento/dia</small></div>
       <div><strong>{num(selecionada.vendasDia)}</strong><small>Vendas/dia</small></div>
       <div><strong>{moeda(selecionada.valorPeca)}</strong><small>Valor médio/peça</small></div>
       <div><strong>{num(selecionada.pa)}</strong><small>PA</small></div>
       <div><strong>{moeda(selecionada.ticket)}</strong><small>Ticket médio</small></div>
       <div><strong>{selecionada.diasTrabalhados??"—"}</strong><small>Dias lançados no PA</small></div>
     </div>}
     {selecionada.temDados&&<small>{selecionada.diasComVenda} dias com vendas no Atos · {selecionada.vendas} vendas. Dias do PA incluem registros zerados; folgas não entram.</small>}
     {selecionada.suficiente&&<>
       <h3>Leitura combinada</h3>
       <p>{num(selecionada.pa)} peças por venda × {moeda(selecionada.valorPeca)} por peça = {moeda(selecionada.ticket)} por venda (valores arredondados). {num(selecionada.vendasDia)} vendas por dia × {moeda(selecionada.ticket)} = {moeda(selecionada.faturamentoDia)} por dia registrado.</p>
       {selecionada.comparavel?<div className="dg-comparacao">
         <div className="dg-cabecalho"><span>Indicador</span><span>Individual</span><span>Referência local</span></div>
         {selecionada.comparacoes.map(c=><div className="dg-linha" key={c.chave}><span>{c.nome}</span><strong>{fmt(c.chave,c.valor)}</strong><span>{fmt(c.chave,c.referencia)}<small>{pct(c.delta)} vs. referência</small></span></div>)}
         <small>Mediana de {selecionada.quantidadePares} outras vendedoras elegíveis da loja. Não é uma meta individual.</small>
       </div>:<p className="muted">Sem comparação local suficiente. Selecione uma loja; os resultados de lojas e jornadas diferentes não são diretamente equivalentes.</p>}
       <h3>Pontos fortes</h3>
       {selecionada.pontosFortes.length?selecionada.pontosFortes.map(t=><p key={t}>✓ {t}</p>):<p className="muted">Sem destaque conclusivo pelos critérios atuais.</p>}
       <h3>Oportunidades de melhoria</h3>
       {selecionada.oportunidades.length?selecionada.oportunidades.map(t=><p key={t}>{t}</p>):<p>Nenhuma sinalizada pelos critérios disponíveis.</p>}
     </>}
     <h3>Plano de ação sugerido</h3><p>{selecionada.acao}</p>
     {selecionada.verificar&&<p><strong>Como acompanhar:</strong> {selecionada.verificar}</p>}
     <h3>Evolução recente</h3>
     {selecionada.tendencia?<><div className="dg-comparacao">
       {selecionada.tendencia.indicadores.map(t=><div className="dg-linha" key={t.chave}><span>{t.nome}</span><span>{fmt(t.chave,t.antes)} → {fmt(t.chave,t.depois)}</span><strong>{t.estado==="indisponivel"?"—":t.chave==="pa"?(t.delta>=0?"+":"")+num(t.delta):pct(t.delta)}</strong></div>)}
     </div><small>Últimos cinco dias trabalhados com lançamento no PA versus cinco anteriores. Inclui dias zerados, não folgas. Não comprova efeito de treinamento.</small></>:<p className="muted">Sem base suficiente para comparar duas janelas de cinco dias trabalhados registrados.</p>}
   </article>}
   <details className="di-detalhes">
     <summary>Critérios e limites da análise</summary>
     <p>PA mínimo de 2,20. Para orientar prioridades: pelo menos 5 dias com vendas, 20 vendas e correspondência dos registros positivos com o PA na seleção. São critérios operacionais iniciais, não testes estatísticos.</p>
     <p>{lojaId?"Referência local: mediana de pelo menos duas outras vendedoras elegíveis. Diferenças superiores a 15% são sinais descritivos. A prioridade requer faturamento/dia abaixo da referência junto de volume/dia ou ticket abaixo. PA baixo isoladamente não determina prioridade.":"Selecione uma loja para comparar volume, ticket, PA e faturamento/dia com pares locais."} O movimento, a jornada e o mix de produtos podem diferir. Não há dados de horas trabalhadas, fluxo por turno ou conversão individual.</p>
     <p>Evolução: variação de pelo menos 15% nos indicadores financeiros e de volume ou 0,15 ponto no PA; exige 10 vendas em cada janela. Os dados podem ser parciais, mesmo quando conferem com o PA. As sugestões não são avaliações disciplinares nem comprovam causas.</p>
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
     .dg-comparacao{display:grid;gap:4px;margin:10px 0}
     .dg-linha,.dg-cabecalho{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;padding:8px 0;border-bottom:1px solid #8883;font-size:.78rem;align-items:center;overflow-wrap:anywhere}
     .dg-linha small{display:block}
     .dg-cartao h3{font-size:.95rem;margin:12px 0 4px}
   `}</style>
 </section>;
}

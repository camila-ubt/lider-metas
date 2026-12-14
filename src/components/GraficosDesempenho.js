"use client";
import {useEffect,useMemo,useState} from "react";
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,ReferenceLine} from "recharts";
import {compararVendedoras,evolucaoAtos} from "@/lib/athos/indicadores.mjs";
import {diagnosticarEquipe} from "@/lib/athos/diagnostico.mjs";
import DiagnosticoGerencial from "@/components/DiagnosticoGerencial";

const metricas={
  faturamento:{nome:"Faturamento",moeda:true},
  pa:{nome:"PA",moeda:false},
  ticket:{nome:"Ticket médio",moeda:true},
  vendas:{nome:"Vendas",inteiro:true},
  pecas:{nome:"Peças",inteiro:true},
  porDia:{nome:"Faturamento/dia com venda registrada",moeda:true}
};
function formatar(valor,metrica){
  if(valor==null)return "—";
  const m=metricas[metrica];
  return Number(valor).toLocaleString("pt-BR",m.moeda?{style:"currency",currency:"BRL"}:{maximumFractionDigits:m.inteiro?0:2,minimumFractionDigits:m.inteiro?0:2});
}
function nome(v){return (v.numero_athos!=null?String(v.numero_athos).padStart(2,"0")+" — ":"")+v.nome;}

export default function GraficosDesempenho({supabase,vendedoras,mes,lojaId,id,revisao,situacoes,onSelecionar}){
  const [metrica,setMetrica]=useState("faturamento");
  const [metricaDiaria,setMetricaDiaria]=useState("pa");
  const [consulta,setConsulta]=useState(null);
  const [erro,setErro]=useState("");
  useEffect(()=>{
    if(!mes)return;
    let cancelado=false;
    async function carregar(){
      setConsulta(null);setErro("");
      try{
        const [ano,m]=mes.split("-").map(Number);
        const fim=new Date(Date.UTC(ano,m,1)).toISOString().slice(0,10);
        const registros=[];
        const tamanho=500;
        for(let pagina=0;;pagina++){
          let q=supabase.from("vendas_individuais_athos").select("usuario_id,loja_id,data,vendas,pecas,faturamento_centavos")
            .gte("data",mes+"-01").lt("data",fim)
            .order("data").order("usuario_id").order("loja_id").range(pagina*tamanho,(pagina+1)*tamanho-1);
          if(lojaId)q=q.eq("loja_id",lojaId);
          const {data,error}=await q;
          if(cancelado)return;
          if(error)throw error;
          registros.push(...(data||[]));
          if((data||[]).length<tamanho)break;
        }
        let pa=[];
        try {
          for(let pagina=0;;pagina++){
            let q=supabase.from("lancamentos_pa").select("dia_id,loja_id,vendas,pecas,dias_pa!inner(usuario_id,data,situacao)")
              .gte("dias_pa.data",mes+"-01").lt("dias_pa.data",fim).eq("dias_pa.situacao","trabalhado")
              .order("dia_id").order("loja_id").range(pagina*tamanho,(pagina+1)*tamanho-1);
            if(lojaId)q=q.eq("loja_id",lojaId);
            const {data,error}=await q;
            if(cancelado)return;
            if(error)throw error;
            pa.push(...(data||[]).map(l=>({usuario_id:l.dias_pa.usuario_id,data:l.dias_pa.data,loja_id:l.loja_id,vendas:l.vendas,pecas:l.pecas})));
            if((data||[]).length<tamanho)break;
          }
        }catch{pa=null;}
        if(!cancelado)setConsulta({mes,lojaId,revisao,registros,pa});
      }catch(e){if(!cancelado)setErro(e.message||"Não foi possível carregar os gráficos.");}
    }
    carregar();
    return()=>{cancelado=true;};
  },[supabase,mes,lojaId,revisao]);
  const atual=consulta?.mes===mes&&consulta?.lojaId===lojaId&&consulta?.revisao===revisao?consulta.registros:null;
  const equipe=useMemo(()=>compararVendedoras(vendedoras,atual||[]),[vendedoras,atual]);
  const diagnosticos=useMemo(()=>diagnosticarEquipe(vendedoras,atual||[],atual?consulta?.pa??null:null,lojaId),[vendedoras,atual,consulta,lojaId]);
  const ranking=equipe.filter(v=>v.temDados&&v[metrica]!=null).sort((a,b)=>b[metrica]-a[metrica]||a.nome.localeCompare(b.nome,"pt-BR"));
  const comDados=equipe.filter(v=>v.temDados).length;
  const max=Math.max(metrica==="pa"?2.2:0,...ranking.map(v=>v[metrica]),1);
  const selecionada=equipe.find(v=>v.id===id);
  const evolucao=useMemo(()=>evolucaoAtos((atual||[]).filter(l=>l.usuario_id===id),mes),[atual,id,mes]);
  const situacoesPorData=useMemo(()=>new Map((situacoes||[]).map(d=>[d.data,d.situacao])),[situacoes]);
  const rotulosSituacao={trabalhado:"Trabalhado",nao_trabalhou:"Não trabalhou",folga:"Folga",falta:"Falta",atestado:"Atestado",ferias:"Férias"};
  const diasNaoTrabalhados=(situacoes||[]).filter(d=>["nao_trabalhou","folga","falta","atestado","ferias"].includes(d.situacao)).length;
  function detalheDia({active,label}){
    if(!active||label==null)return null;
    const dia=evolucao.find(d=>d.dia===String(label));
    if(!dia)return null;
    const situacao=situacoesPorData.get(dia.data);
    const valor=dia[metricaDiaria];
    return <div className="di-tooltip"><strong>{dia.dia}/{mes.slice(5)}</strong>
      {valor!=null?<span>{metricas[metricaDiaria].nome}: {formatar(valor,metricaDiaria)}</span>:<span>{dia.vendas===0&&(metricaDiaria==="pa"||metricaDiaria==="ticket")?"Sem vendas · indicador indefinido":"Sem valor importado do Atos"}</span>}
      <small>PA: {situacao?(rotulosSituacao[situacao]||situacao):situacoes===null?"Situação indisponível":"Sem registro"}</small>
    </div>;
  }
  return <section className="panel di-graficos" style={{marginTop:16,minWidth:0}}>
    {erro?<p role="alert">{erro}</p>:!atual?<p>Carregando diagnóstico e gráficos...</p>:<>
      <DiagnosticoGerencial diagnosticos={diagnosticos} id={id} onSelecionar={onSelecionar} lojaId={lojaId} paDisponivel={consulta?.pa!=null}/>
      <details className="di-detalhes" key={"graficos-"+mes+"-"+lojaId}>
      <summary>Gráficos e comparativo de vendedoras</summary>
      <p className="muted">Dados importados do Atos · mês, loja e status selecionados.</p>
      <label>Indicador<select value={metrica} onChange={e=>setMetrica(e.target.value)}>{Object.entries(metricas).map(([k,m])=><option key={k} value={k}>{m.nome}</option>)}</select></label>
      <p className="muted">{comDados} de {equipe.length} vendedoras com dados importados. Resultados podem ser parciais; ausência de dados não significa desempenho zero.</p>
      {!ranking.length?<p>Nenhum valor disponível para este indicador.</p>:<div className="di-barras" aria-label={"Comparativo de "+metricas[metrica].nome}>
        {ranking.map(v=><button type="button" key={v.id} className={"di-barra "+(v.id===id?"di-barra-ativa":"")} aria-pressed={v.id===id} onClick={()=>onSelecionar(v.id)}>
          <span className="di-barra-titulo"><strong>{nome(v)}</strong><strong>{formatar(v[metrica],metrica)}</strong></span>
          <span className="di-trilho"><span className="di-preenchimento" style={{width:(v[metrica]/max*100)+"%",background:metrica==="pa"?(v.pa>=2.2?"#25834e":"#b45309"):"#7951b4"}}/>{metrica==="pa"&&<span className="di-referencia" style={{left:(2.2/max*100)+"%"}}/>}</span>
          <small>{v.dias} {v.dias===1?"dia registrado":"dias registrados"}</small>
        </button>)}
      </div>}
      {metrica==="pa"&&ranking.length>0&&<small className="muted">Linha de referência: PA mínimo 2,20.</small>}
      {comDados<equipe.length&&<details className="di-detalhes"><summary>Sem demonstrativo importado ({equipe.length-comDados})</summary><p>{equipe.filter(v=>!v.temDados).map(nome).join(" · ")}</p></details>}
      <h3>Evolução individual</h3>
      {!selecionada?<p>Selecione uma vendedora no gráfico ou no filtro acima.</p>:!selecionada.temDados?<p>Nenhum demonstrativo importado de {selecionada.nome} nesta seleção.</p>:<>
        <p><strong>{nome(selecionada)}</strong></p>
        <label>Indicador diário<select value={metricaDiaria} onChange={e=>setMetricaDiaria(e.target.value)}>{Object.entries(metricas).filter(([k])=>k!=="porDia").map(([k,m])=><option key={k} value={k}>{m.nome}</option>)}</select></label>
        <div style={{height:260,width:"100%",minWidth:0,marginTop:12}}>
          <ResponsiveContainer width="100%" height="100%"><LineChart data={evolucao} margin={{top:12,right:12,bottom:4,left:0}}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3}/>
            <XAxis dataKey="dia" tick={{fontSize:11}} interval="preserveStartEnd" minTickGap={16}/>
            <YAxis width={metricaDiaria==="faturamento"||metricaDiaria==="ticket"?68:38} tick={{fontSize:10}} tickFormatter={v=>Number(v).toLocaleString("pt-BR",{maximumFractionDigits:1})} domain={metricaDiaria==="pa"?[0,max=>Math.max(max,2.4)]:[0,"auto"]}/>
            <Tooltip filterNull={false} content={detalheDia}/>
            {metricaDiaria==="pa"&&<ReferenceLine y={2.2} stroke="#25834e" strokeDasharray="5 4" label={{value:"2,20",position:"insideTopRight",fontSize:11}}/>}
            <Line type="linear" dataKey={metricaDiaria} stroke="#7951b4" strokeWidth={2.5} dot={{r:2.5}} connectNulls={true} isAnimationActive={false}/>
          </LineChart></ResponsiveContainer>
        </div>
        <small className="muted">A linha conecta apenas valores registrados. Não representa vendas nos dias intermediários. Toque no gráfico para conferir o valor e a situação registrada no PA.</small>
        {situacoes!==null&&<p className="muted" style={{fontSize:".8rem",marginTop:8}}>{diasNaoTrabalhados} {diasNaoTrabalhados===1?"dia não trabalhado registrado":"dias não trabalhados registrados"} no PA, no mês (todas as lojas).</p>}
      </>}
      </details>
    </>}
    <style jsx global>{`
      .di-graficos h2{font-weight:700}
      .di-graficos .di-barras{display:grid;gap:8px;margin:12px 0}
      .di-graficos .di-barra{display:grid;gap:5px;width:100%;padding:10px;border:1px solid transparent;border-radius:9px;background:transparent;color:inherit;text-align:left}
      .di-graficos .di-barra-ativa{border-color:#7951b4;background:rgba(121,81,180,.08)}
      .di-graficos .di-barra-titulo{display:flex;justify-content:space-between;gap:10px;align-items:baseline;font-size:.85rem}
      .di-graficos .di-barra-titulo strong:last-child{white-space:nowrap;font-variant-numeric:tabular-nums}
      .di-graficos .di-trilho{display:block;position:relative;height:12px;background:rgba(128,128,128,.16);border-radius:5px}
      .di-graficos .di-preenchimento{display:block;height:100%;border-radius:5px}
      .di-graficos .di-referencia{position:absolute;top:-3px;bottom:-3px;border-left:2px dashed #25834e}
      .di-graficos .di-tooltip{display:grid;gap:4px;padding:9px 12px;border-radius:8px;background:var(--surface,#fff);color:var(--text,#24212b);border:1px solid rgba(128,128,128,.4);font-size:.85rem;box-shadow:0 2px 8px #0001}
      .di-graficos small{font-size:.75rem}
    `}</style>
  </section>;
}

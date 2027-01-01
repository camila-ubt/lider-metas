"use client";

import {useRef,useState} from "react";
import {lerCsvDemonstrativo} from "@/lib/athos/importar-csv.mjs";

const vazio=()=>({data:"",vendas:"",pecas:"",faturamento_centavos:""});
const money=c=>(Number(c)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const rotulo=v=>String(v.numero_athos).padStart(2,"0")+" — "+v.nome+(!v.ativo?" (inativa)":"");
const inteiro=v=>v!==""&&v!=null&&Number.isSafeInteger(Number(v))&&Number(v)>=0;
const dataValida=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00Z"))&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v;

export default function ImportarAthos({supabase,vendedoras,lojas,mesInicial,onSalvo}){
  const [aberto,setAberto]=useState(false);
  const [loja,setLoja]=useState("");
  const [mes,setMes]=useState(mesInicial);
  const [numero,setNumero]=useState("");
  const [id,setId]=useState("");
  const [linhas,setLinhas]=useState([]);
  const [totais,setTotais]=useState(null);
  const [diasEsperados,setDiasEsperados]=useState("");
  const [csvCarregado,setCsvCarregado]=useState(false);
  const [editarReferencia,setEditarReferencia]=useState(false);
  const [periodo,setPeriodo]=useState("");
  const [aviso,setAviso]=useState("");
  const [erro,setErro]=useState("");
  const [sucesso,setSucesso]=useState("");
  const [ocupado,setOcupado]=useState(false);
  const [statusCsv,setStatusCsv]=useState("");
  const csvRef=useRef(null);
  const [textoCsv,setTextoCsv]=useState("");
  const [mostrarCsv,setMostrarCsv]=useState(false);
  const bloqueioCsv=useRef(false);
  const [conferido,setConferido]=useState(false);
  const [vinculo,setVinculo]=useState(null);
  const [consultado,setConsultado]=useState("");
  const candidatas=vendedoras.filter(v=>Number(v.numero_athos)===Number(numero)&&numero!=="");
  const soma=linhas.reduce((a,l)=>({vendas:a.vendas+Number(l.vendas||0),pecas:a.pecas+Number(l.pecas||0),faturamento_centavos:a.faturamento_centavos+Number(l.faturamento_centavos||0)}),{vendas:0,pecas:0,faturamento_centavos:0});
  const confereTotal=totais&&["vendas","pecas","faturamento_centavos"].every(k=>inteiro(totais[k])&&soma[k]===Number(totais[k]));
  const diasConferem=diasEsperados===""||Number(diasEsperados)===linhas.length;
  const integridadeCsv=csvCarregado&&!!confereTotal&&diasConferem;
  const validas=linhas.length>0&&linhas.length<=31&&new Set(linhas.map(l=>l.data)).size===linhas.length&&linhas.every(l=>dataValida(l.data)&&l.data.startsWith(mes+"-")&&inteiro(l.vendas)&&inteiro(l.pecas)&&inteiro(l.faturamento_centavos)&&Number(l.pecas)>=Number(l.vendas)&&(Number(l.vendas)>0||(Number(l.pecas)===0&&Number(l.faturamento_centavos)===0)));
  function invalidar(){setConferido(false);setSucesso("");}
  function mudarIdentidade(m,n){setMes(m);setNumero(n);setId("");setVinculo(null);setConsultado("");invalidar();}
  async function buscar(m,n){
    if(!/^\d{4}-\d{2}$/.test(m)||!Number.isInteger(Number(n))||Number(n)<1||Number(n)>18)throw Error("Confira mês e número Atos (1–18).");
    const {data,error}=await supabase.from("vinculos_athos_consulta").select("usuario_id,status").eq("numero_athos",Number(n)).eq("competencia",m+"-01").maybeSingle();
    if(error)throw error;
    setVinculo(data||{status:"sem_vinculo"});
    setConsultado(m+"-"+Number(n));
    setId(data?.usuario_id||"");
    invalidar();
  }
  async function consultar(){
    setOcupado(true);setErro("");
    try{await buscar(mes,numero);}catch(e){setErro(e.message);}finally{setOcupado(false);}
  }
  async function carregarCsv(texto){
    if(bloqueioCsv.current)return;
    bloqueioCsv.current=true;
    setOcupado(true);setErro("");setSucesso("");setAviso("");setLinhas([]);setTotais(null);setDiasEsperados("");setPeriodo("");setId("");setConsultado("");setVinculo(null);setNumero("");setCsvCarregado(false);setEditarReferencia(false);setStatusCsv("");invalidar();
    try{
      const d=lerCsvDemonstrativo(texto);
      const encontrada=d.loja?lojas.find(l=>String(l.codigo).toUpperCase()===d.loja):null;
      if(d.loja&&!encontrada)throw Error("Loja "+d.loja+" não encontrada. Confira o código cadastrado.");
      if(encontrada)setLoja(String(encontrada.id));
      const m=d.inicio.slice(0,7),n=d.numero_athos?String(d.numero_athos):"";
      setCsvCarregado(true);setMes(m);setNumero(n);setLinhas(d.linhas);setTotais(d.total);setDiasEsperados(d.diasEsperados);
      setPeriodo(d.inicio+" a "+d.fim);
      setAviso([d.formato==="atos"?"CSV original do Atos: lucro e margem descartados. Confira a loja e o número da vendedora.":"CSV convertido: confira a loja e a vendedora.",!d.total?"O arquivo não possui TOTAL. Informe os totais do demonstrativo na conferência para liberar o salvamento.":"",d.formato==="atos"&&!d.periodoOriginal?"Período inferido pelas datas presentes no arquivo. Confirme a competência.":""].filter(Boolean).join(" "));
      setStatusCsv("CSV carregado: "+d.linhas.length+" dias. "+(d.total?"Totais conferidos.":"Falta conferir o total original."));
      setTextoCsv("");setMostrarCsv(false);
      if(n)await buscar(m,n);
    }catch(e){setErro(e.message||"Falha ao importar CSV.");}
    finally{bloqueioCsv.current=false;setOcupado(false);}
  }
  async function escolherCsv(e){
    const f=e.currentTarget.files?.[0];e.currentTarget.value="";
    if(!f)return;
    if(f.size>300000){setErro("Arquivo CSV muito grande.");return;}
    try{
      const bytes=await f.arrayBuffer();
      let texto;
      try{texto=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
      catch{texto=new TextDecoder("windows-1252").decode(bytes);}
      await carregarCsv(texto);
    }catch{setErro("Não foi possível abrir o CSV.");}
  }
  async function salvar(){
    if(!conferido||!validas||!integridadeCsv||!id||!loja||consultado!==mes+"-"+Number(numero)||vinculo?.status==="conflito")return;
    setOcupado(true);setErro("");setSucesso("");
    try{
      const {data,error}=await supabase.rpc("salvar_demonstrativo_athos",{p_numero:Number(numero),p_mes:mes+"-01",p_usuario:id,p_loja:Number(loja),p_linhas:linhas.map(l=>({data:l.data,vendas:Number(l.vendas),pecas:Number(l.pecas),faturamento_centavos:Number(l.faturamento_centavos)}))});
      if(error)throw error;
      setSucesso(data+" dias salvos. Registros repetidos foram atualizados, não somados.");setConferido(false);setCsvCarregado(false);setStatusCsv("");onSalvo?.(id,mes,loja);
    }catch(e){setErro(e.message||"Não foi possível salvar.");}finally{setOcupado(false);}
  }
  function editar(i,k,v){setLinhas(prev=>prev.map((l,j)=>i===j?{...l,[k]:v}:l));invalidar();}
  return <section className="panel" style={{marginBottom:16}}>
    <button type="button" className="primary-button" disabled={ocupado} onClick={()=>{if(aberto){setTextoCsv("");setMostrarCsv(false);setStatusCsv("");setSucesso("");setLinhas([]);setTotais(null);setDiasEsperados("");setCsvCarregado(false);setEditarReferencia(false);setConferido(false);setId("");setConsultado("");setVinculo(null);setAviso("");setErro("");setPeriodo("");}setAberto(v=>!v);}} aria-expanded={aberto}> {aberto?"Fechar importação":"Importar demonstrativo Atos"}</button>
    {aberto&&<div style={{display:"grid",gap:12,marginTop:12}}>
      <p>Importe o CSV do relatório Venda Bruta Diária, de uma vendedora e um único mês, ou cole o CSV preparado pelo ChatGPT. O custo real equivale à quantidade de peças; lucro e margem são descartados.</p>
      <label>Loja<select disabled={ocupado} value={loja} onChange={e=>{setLoja(e.target.value);invalidar();}}><option value="">Selecione a loja</option>{lojas.map(l=><option key={l.id} value={String(l.id)}>{l.nome}</option>)}</select></label>
      <div style={{display:"grid",gap:8,border:"1px solid #aaa5",borderRadius:12,padding:12}}>
        <strong>Importar CSV</strong>
        <small>Use o arquivo convertido pelo ChatGPT ou a exportação original do Atos (Venda Bruta Diária, uma vendedora e um mês).</small>
        <input ref={csvRef} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={escolherCsv}/>
        <button type="button" className="primary-button" disabled={ocupado} onClick={()=>csvRef.current?.click()}>Escolher arquivo CSV</button>
        <button type="button" className="secondary-button" disabled={ocupado} onClick={()=>setMostrarCsv(v=>!v)}>{mostrarCsv?"Fechar":"Colar CSV do ChatGPT"}</button>
        {mostrarCsv&&<>
          <textarea value={textoCsv} onChange={e=>setTextoCsv(e.target.value)} rows={5} placeholder="Cole aqui o conteúdo do CSV" disabled={ocupado}/>
          <button type="button" className="primary-button" disabled={ocupado||!textoCsv.trim()} onClick={()=>carregarCsv(textoCsv)}>Importar texto</button>
        </>}
      </div>
      {statusCsv&&<p role="status" aria-live="polite">{statusCsv}</p>}
      {erro&&<p role="alert">{erro}</p>}
      {csvCarregado&&<>
      <small>Confira a loja, o código, as datas e os valores com o demonstrativo original.</small>
      <label>Competência<input type="month" value={mes} disabled={ocupado} onChange={e=>mudarIdentidade(e.target.value,numero)}/></label>
      <label>Nº Atos<input type="number" min="1" max="18" value={numero} disabled={ocupado} onChange={e=>mudarIdentidade(mes,e.target.value)}/></label>
      <button type="button" className="secondary-button" onClick={consultar} disabled={ocupado||!numero||!mes}>Identificar vendedora</button>
      {vinculo?.status==="conflito"?<p role="alert">Conflito de vínculo mensal. Não é possível importar até resolver o histórico.</p>:consultado&&<label>Vendedora do mês<select value={id} disabled={ocupado||!!vinculo?.usuario_id} onChange={e=>{setId(e.target.value);invalidar();}}><option value="">Confirme a titular do código</option>{candidatas.map(v=><option key={v.id} value={v.id}>{rotulo(v)}</option>)}</select></label>}
      {vinculo?.status==="sem_vinculo"&&<p>Sem vínculo no mês. Confirme a pessoa correta pelo nome; a associação mensal será registrada junto com os dados.</p>}
      {periodo&&<p>Período do CSV: {periodo}</p>}{aviso&&<p role="alert">{aviso}</p>}
      <div style={{overflowX:"auto"}}><table style={{borderCollapse:"separate",borderSpacing:"8px 6px"}}><thead><tr><th>Data</th><th>Vendas</th><th>Peças</th><th>Valor (R$)</th><th></th></tr></thead><tbody>
      {linhas.map((l,i)=><tr key={i}><td><input aria-label={"Data "+(i+1)} type="date" value={l.data} disabled={ocupado} onChange={e=>editar(i,"data",e.target.value)}/></td><td><input aria-label={"Vendas "+(i+1)} type="number" min="0" step="1" value={l.vendas} disabled={ocupado} onChange={e=>editar(i,"vendas",e.target.value)} style={{width:70}}/></td><td><input aria-label={"Peças "+(i+1)} type="number" min="0" step="1" value={l.pecas} disabled={ocupado} onChange={e=>editar(i,"pecas",e.target.value)} style={{width:70}}/></td><td><input aria-label={"Valor "+(i+1)} type="number" min="0" step="0.01" value={l.faturamento_centavos===""?"":Number(l.faturamento_centavos)/100} disabled={ocupado} onChange={e=>editar(i,"faturamento_centavos",e.target.value===""?"":Math.round(Number(e.target.value)*100))} style={{width:100}}/></td><td><button type="button" disabled={ocupado} aria-label={"Remover linha "+(i+1)} onClick={()=>{setLinhas(prev=>prev.filter((_,j)=>j!==i));invalidar();}}>×</button></td></tr>)}
      </tbody></table></div>
      <button type="button" className="secondary-button" disabled={ocupado||linhas.length>=31} onClick={()=>{setLinhas(prev=>[...prev,vazio()]);invalidar();}}>Adicionar dia</button>
      <p><strong>Total calculado:</strong> {soma.vendas} vendas · {soma.pecas} peças · {money(soma.faturamento_centavos)}</p>
      {<div style={{border:"1px solid #aaa5",borderRadius:12,padding:12,display:"grid",gap:8}}>
        <strong>Integridade do demonstrativo</strong>
        <p>{linhas.length}{diasEsperados!==""?" de "+diasEsperados:""} dias identificados.</p>
        {!integridadeCsv&&<p role="alert">Importação incompleta: os totais ou a quantidade de dias não conferem. O salvamento fica bloqueado até a conferência.</p>}
        <button type="button" className="secondary-button" disabled={ocupado} onClick={()=>setEditarReferencia(v=>!v)}>{editarReferencia?"Fechar conferência":"Conferir totais do relatório"}</button>
        {editarReferencia&&<>
          <small>Informe ou corrija somente os valores de referência que aparecem na linha TOTAL do demonstrativo.</small>
          <label>Dias no relatório<input type="number" min="1" max="31" step="1" value={diasEsperados} disabled={ocupado} onChange={e=>{setDiasEsperados(e.target.value);invalidar();}}/></label>
          <label>Total de vendas<input type="number" min="0" step="1" value={totais?.vendas??""} disabled={ocupado} onChange={e=>{setTotais(t=>({...t,vendas:e.target.value}));invalidar();}}/></label>
          <label>Total de peças<input type="number" min="0" step="1" value={totais?.pecas??""} disabled={ocupado} onChange={e=>{setTotais(t=>({...t,pecas:e.target.value}));invalidar();}}/></label>
          <label>Faturamento total (R$)<input type="number" min="0" step="0.01" value={totais?.faturamento_centavos==null||totais.faturamento_centavos===""?"":Number(totais.faturamento_centavos)/100} disabled={ocupado} onChange={e=>{setTotais(t=>({...t,faturamento_centavos:e.target.value===""?"":Math.round(Number(e.target.value)*100)}));invalidar();}}/></label>
        </>}
      </div>}
      {totais&&<p role="status">{confereTotal?"Total confere com o demonstrativo.":"Atenção: total incompleto ou divergente. Revise o demonstrativo original."} Total de referência: {totais.vendas??"?"} vendas · {totais.pecas??"?"} peças · {totais.faturamento_centavos==null?"?":money(totais.faturamento_centavos)}</p>}
      {linhas.length>0&&!validas&&<p role="alert">Confira datas, campos vazios, inteiros e valores. Não pode haver dias repetidos ou fora do mês, nem menos peças que vendas.</p>}
      <label><input type="checkbox" checked={conferido} disabled={ocupado||!validas||!integridadeCsv||!id||!loja} onChange={e=>setConferido(e.target.checked)}/> Conferi loja, período, titular, linhas e totais com o relatório original. Estou ciente de que dias já importados serão substituídos pelos valores conferidos.</label>
      <button type="button" className="primary-button" disabled={ocupado||!validas||!integridadeCsv||!conferido||!id||!loja||consultado!==mes+"-"+Number(numero)||vinculo?.status==="conflito"} onClick={salvar}>Confirmar dados</button>
      </>}
      {ocupado&&<p role="status">Processando...</p>}{sucesso&&<p role="status">{sucesso}</p>}
    </div>}
  </section>;
}
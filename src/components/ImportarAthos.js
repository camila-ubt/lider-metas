"use client";

import {useEffect,useRef,useState} from "react";

const vazio=()=>({data:"",vendas:"",pecas:"",faturamento_centavos:""});
const money=c=>(Number(c)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const rotulo=v=>String(v.numero_athos).padStart(2,"0")+" — "+v.nome+(!v.ativo?" (inativa)":"");
const inteiro=v=>v!==""&&v!=null&&Number.isSafeInteger(Number(v))&&Number(v)>=0;
const dataValida=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00Z"))&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v;

async function reduzirFoto(file) {
  if((file.type&&!file.type.startsWith("image/"))||file.size>25_000_000||!file.size)throw Error("Selecione uma foto válida de até 25 MB.");
  let imagem;
  let url;
  try {
    if(typeof createImageBitmap==="function") imagem=await createImageBitmap(file);
  } catch { /* alguns navegadores Android não decodificam a câmera por ImageBitmap */ }
  if(!imagem){
    url=URL.createObjectURL(file);
    try{
      imagem=await new Promise((resolve,reject)=>{
        const img=new Image();
        img.onload=()=>resolve(img);
        img.onerror=()=>reject(Error("Não foi possível abrir a foto. Tente selecionar a imagem pela galeria."));
        img.src=url;
      });
    }catch(e){URL.revokeObjectURL(url);throw e;}
  }
  try {
    const canvas=document.createElement("canvas");
    const escala=Math.min(1,2400/Math.max(imagem.width,imagem.height));
    canvas.width=Math.max(1,Math.round(imagem.width*escala));
    canvas.height=Math.max(1,Math.round(imagem.height*escala));
    canvas.getContext("2d").drawImage(imagem,0,0,canvas.width,canvas.height);
    let blob;
    for(const qualidade of [0.9,0.75,0.6]){
      blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",qualidade));
      if(blob&&blob.size<=3_000_000) return blob;
    }
    throw Error("Foto muito grande; aproxime o relatório e tente novamente.");
  }finally{imagem.close?.();if(url)URL.revokeObjectURL(url);}
}

export default function ImportarAthos({supabase,vendedoras,lojas,mesInicial,onSalvo}){
  const [aberto,setAberto]=useState(false);
  const [loja,setLoja]=useState("");
  const [mes,setMes]=useState(mesInicial);
  const [numero,setNumero]=useState("");
  const [id,setId]=useState("");
  const [linhas,setLinhas]=useState([]);
  const [totais,setTotais]=useState(null);
  const [periodo,setPeriodo]=useState("");
  const [aviso,setAviso]=useState("");
  const [erro,setErro]=useState("");
  const [sucesso,setSucesso]=useState("");
  const [ocupado,setOcupado]=useState(false);
  const [arquivo,setArquivo]=useState(null);
  const [previa,setPrevia]=useState("");
  const [etapaFoto,setEtapaFoto]=useState("");
  const cameraRef=useRef(null);
  const galeriaRef=useRef(null);
  const bloqueioFoto=useRef(false);
  useEffect(()=>{
    if(!arquivo){setPrevia("");return;}
    const url=URL.createObjectURL(arquivo);
    setPrevia(url);
    return ()=>URL.revokeObjectURL(url);
  },[arquivo]);
  const [conferido,setConferido]=useState(false);
  const [vinculo,setVinculo]=useState(null);
  const [consultado,setConsultado]=useState("");
  const candidatas=vendedoras.filter(v=>Number(v.numero_athos)===Number(numero)&&numero!=="");
  const soma=linhas.reduce((a,l)=>({vendas:a.vendas+Number(l.vendas||0),pecas:a.pecas+Number(l.pecas||0),faturamento_centavos:a.faturamento_centavos+Number(l.faturamento_centavos||0)}),{vendas:0,pecas:0,faturamento_centavos:0});
  const confereTotal=totais&&["vendas","pecas","faturamento_centavos"].every(k=>inteiro(totais[k])&&soma[k]===Number(totais[k]));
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
  function foto(evento){
    const file=evento.currentTarget.files?.[0];
    if(!file)return;
    setArquivo(file);setEtapaFoto("Foto selecionada. Toque em Ler demonstrativo.");
    setErro("");setAviso("");setLinhas([]);setTotais(null);setPeriodo("");setId("");setConsultado("");setVinculo(null);invalidar();
  }
  function limparFoto(){
    setArquivo(null);setEtapaFoto("");
    if(cameraRef.current)cameraRef.current.value="";
    if(galeriaRef.current)galeriaRef.current.value="";
  }
  async function lerFoto(){
    if(!arquivo||bloqueioFoto.current)return;
    bloqueioFoto.current=true;
    const file=arquivo;
    setEtapaFoto("Preparando fotografia...");
    setOcupado(true);setErro("");setAviso("");setLinhas([]);setTotais(null);setPeriodo("");setId("");setConsultado("");setVinculo(null);invalidar();
    try{
      const blob=await reduzirFoto(file);
      setEtapaFoto("Lendo demonstrativo...");
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error("Sessão expirada.");
      const resp=await fetch("/api/athos/reconhecer",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"image/jpeg"},body:blob,cache:"no-store"});
      const d=await resp.json();
      if(!resp.ok)throw Error(d.erro||"Falha na leitura.");
      const m=d.inicio?.slice(0,7)||mes;
      const n=d.numero_athos!=null?String(d.numero_athos):"";
      setMes(m);setNumero(n);
      setLinhas(d.linhas.map(l=>({data:l.data||"",vendas:l.vendas??"",pecas:l.pecas??"",faturamento_centavos:l.faturamento_centavos??""})));
      setTotais(d.total);setPeriodo([d.inicio,d.fim].filter(Boolean).join(" a "));
      setAviso([d.aviso,d.fim&&d.fim.slice(0,7)!==m?"O relatório precisa abranger somente um mês.":""].filter(Boolean).join(" "));
      if(n)await buscar(m,n);
      limparFoto();
      setEtapaFoto(d.linhas.length?"Leitura concluída. Confira os dados abaixo.":"Nenhuma linha identificada. Confira o relatório.");
    }catch(e){setErro(e.message||"Falha ao ler a foto.");setEtapaFoto("Leitura não concluída. Tente novamente ou selecione outra foto.");}finally{bloqueioFoto.current=false;setOcupado(false);}
  }
  async function salvar(){
    if(!conferido||!validas||!id||!loja||consultado!==mes+"-"+Number(numero)||vinculo?.status==="conflito")return;
    setOcupado(true);setErro("");setSucesso("");
    try{
      const {data,error}=await supabase.rpc("salvar_demonstrativo_athos",{p_numero:Number(numero),p_mes:mes+"-01",p_usuario:id,p_loja:Number(loja),p_linhas:linhas.map(l=>({data:l.data,vendas:Number(l.vendas),pecas:Number(l.pecas),faturamento_centavos:Number(l.faturamento_centavos)}))});
      if(error)throw error;
      setSucesso(data+" dias salvos. Registros repetidos foram atualizados, não somados.");setConferido(false);onSalvo?.(id,mes,loja);
    }catch(e){setErro(e.message||"Não foi possível salvar.");}finally{setOcupado(false);}
  }
  function editar(i,k,v){setLinhas(prev=>prev.map((l,j)=>i===j?{...l,[k]:v}:l));invalidar();}
  return <section className="panel" style={{marginBottom:16}}>
    <button type="button" className="primary-button" disabled={ocupado} onClick={()=>{if(aberto)limparFoto();setAberto(v=>!v);}} aria-expanded={aberto}> {aberto?"Fechar importação":"Importar demonstrativo Atos"}</button>
    {aberto&&<div style={{display:"grid",gap:12,marginTop:12}}>
      <p>Fotografe o relatório Venda Bruta Diária, de uma vendedora e de um único mês. O custo real equivale a peças. A foto é processada temporariamente, sem armazenamento pelo aplicativo. A leitura usa serviço de IA com solicitação de retenção zero e pode consumir créditos.</p>
      <label>Loja<select disabled={ocupado} value={loja} onChange={e=>{setLoja(e.target.value);invalidar();}}><option value="">Selecione a loja</option>{lojas.map(l=><option key={l.id} value={String(l.id)}>{l.nome}</option>)}</select></label>
      <div style={{display:"grid",gap:8}}>
        <strong>Fotografia</strong>
        <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
          <button type="button" className="secondary-button" disabled={ocupado||!loja} onClick={()=>{if(cameraRef.current){cameraRef.current.value="";cameraRef.current.click();}}}>Tirar foto</button>
          <button type="button" className="secondary-button" disabled={ocupado||!loja} onClick={()=>{if(galeriaRef.current){galeriaRef.current.value="";galeriaRef.current.click();}}}>Escolher da galeria</button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={foto}/>
        <input ref={galeriaRef} type="file" accept="image/*" hidden onChange={foto}/>
        {!loja&&<small>Selecione a loja antes de fotografar.</small>}
        {arquivo&&<>
          <small>Foto recebida · {(arquivo.size/1024/1024).toFixed(1)} MB</small>
          {previa&&/* eslint-disable-next-line @next/next/no-img-element */ <img src={previa} alt="Prévia temporária do demonstrativo" style={{maxWidth:"100%",maxHeight:280,objectFit:"contain",borderRadius:8}}/>}
          <button type="button" className="primary-button" disabled={ocupado} onClick={lerFoto}>Ler demonstrativo</button>
          <button type="button" className="secondary-button" disabled={ocupado} onClick={limparFoto}>Descartar foto</button>
        </>}
        {etapaFoto&&<p role="status" aria-live="polite">{etapaFoto}</p>}
        {erro&&<p role="alert">{erro}</p>}
      </div>
      <small>Se a leitura falhar, preencha manualmente. Não é necessário enviar novamente a mesma foto para corrigir um número.</small>
      <label>Competência<input type="month" value={mes} disabled={ocupado} onChange={e=>mudarIdentidade(e.target.value,numero)}/></label>
      <label>Nº Atos<input type="number" min="1" max="18" value={numero} disabled={ocupado} onChange={e=>mudarIdentidade(mes,e.target.value)}/></label>
      <button type="button" className="secondary-button" onClick={consultar} disabled={ocupado||!numero||!mes}>Identificar vendedora</button>
      {vinculo?.status==="conflito"?<p role="alert">Conflito de vínculo mensal. Não é possível importar até resolver o histórico.</p>:consultado&&<label>Vendedora do mês<select value={id} disabled={ocupado||!!vinculo?.usuario_id} onChange={e=>{setId(e.target.value);invalidar();}}><option value="">Confirme a titular do código</option>{candidatas.map(v=><option key={v.id} value={v.id}>{rotulo(v)}</option>)}</select></label>}
      {vinculo?.status==="sem_vinculo"&&<p>Sem vínculo no mês. Confirme a pessoa correta pelo nome; a associação mensal será registrada junto com os dados.</p>}
      {periodo&&<p>Período lido: {periodo}</p>}{aviso&&<p role="alert">{aviso}</p>}
      <div style={{overflowX:"auto"}}><table><thead><tr><th>Data</th><th>Vendas</th><th>Peças</th><th>Valor (R$)</th><th></th></tr></thead><tbody>
      {linhas.map((l,i)=><tr key={i}><td><input aria-label={"Data "+(i+1)} type="date" value={l.data} disabled={ocupado} onChange={e=>editar(i,"data",e.target.value)}/></td><td><input aria-label={"Vendas "+(i+1)} type="number" min="0" step="1" value={l.vendas} disabled={ocupado} onChange={e=>editar(i,"vendas",e.target.value)} style={{width:70}}/></td><td><input aria-label={"Peças "+(i+1)} type="number" min="0" step="1" value={l.pecas} disabled={ocupado} onChange={e=>editar(i,"pecas",e.target.value)} style={{width:70}}/></td><td><input aria-label={"Valor "+(i+1)} type="number" min="0" step="0.01" value={l.faturamento_centavos===""?"":Number(l.faturamento_centavos)/100} disabled={ocupado} onChange={e=>editar(i,"faturamento_centavos",e.target.value===""?"":Math.round(Number(e.target.value)*100))} style={{width:100}}/></td><td><button type="button" disabled={ocupado} aria-label={"Remover linha "+(i+1)} onClick={()=>{setLinhas(prev=>prev.filter((_,j)=>j!==i));invalidar();}}>×</button></td></tr>)}
      </tbody></table></div>
      <button type="button" className="secondary-button" disabled={ocupado||linhas.length>=31} onClick={()=>{setLinhas(prev=>[...prev,vazio()]);invalidar();}}>Adicionar dia</button>
      <p><strong>Total calculado:</strong> {soma.vendas} vendas · {soma.pecas} peças · {money(soma.faturamento_centavos)}</p>
      {totais&&<p role="status">{confereTotal?"Total confere com a leitura.":"Atenção: total lido incompleto ou divergente. Revise a foto e todos os valores."} Total lido: {totais.vendas??"?"} vendas · {totais.pecas??"?"} peças · {totais.faturamento_centavos==null?"?":money(totais.faturamento_centavos)}</p>}
      {linhas.length>0&&!validas&&<p role="alert">Confira datas, campos vazios, inteiros e valores. Não pode haver dias repetidos ou fora do mês, nem menos peças que vendas.</p>}
      <label><input type="checkbox" checked={conferido} disabled={ocupado||!validas||!id||!loja} onChange={e=>setConferido(e.target.checked)}/> Conferi loja, período, titular, linhas e totais com o relatório original. Estou ciente de que dias já importados serão substituídos pelos valores conferidos.</label>
      <button type="button" className="primary-button" disabled={ocupado||!validas||!conferido||!id||!loja||consultado!==mes+"-"+Number(numero)||vinculo?.status==="conflito"} onClick={salvar}>Confirmar dados</button>
      {ocupado&&<p role="status">Processando...</p>}{sucesso&&<p role="status">{sucesso}</p>}
    </div>}
  </section>;
}
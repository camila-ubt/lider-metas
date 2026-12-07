// Interpretador conservador: tolera separadores do OCR, sem inventar algarismos.
const pad=n=>String(n).padStart(2,"0");
const dataPattern=String.raw`\b\d{1,2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*\d{4}\b`;
const dataRegex=()=>new RegExp(dataPattern,"g");
function dataISO(texto){
  const m=String(texto).replace(/\s/g,"").match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if(!m)return null;
  const d=m[3]+"-"+pad(m[2])+"-"+pad(m[1]);
  const t=new Date(d+"T12:00:00Z");
  return !Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===d?d:null;
}
function dinheiro(texto){
  const s=String(texto||"").replace(/\s/g,"").replace(/^R[$S]/i,"");
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)[,.]\d{2}$/.test(s))return null;
  const n=Number(s.slice(0,-3).replace(/\./g,"")+s.slice(-2));
  return Number.isSafeInteger(n)?n:null;
}
function inteiro(texto){
  const s=String(texto||"").trim();
  return /^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
}
function colunas(texto){
  const s=texto.replace(/[|:;]+/g," ").trim();
  const m=s.match(/^(\d+)\s+(?:R\s*[$S]?\s*)?(\d[\d.]*\s*[,.]\s*\d{2})\s+(?:R\s*[$S]?\s*)?(\d[\d.]*\s*[,.]\s*\d{2})(?=\s|$)/i);
  if(!m)return {vendas:null,pecas:null,faturamento_centavos:null};
  const custo=dinheiro(m[3]);
  return {vendas:inteiro(m[1]),pecas:custo!=null&&custo%100===0?custo/100:null,faturamento_centavos:dinheiro(m[2])};
}
const normalizar=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const semana=/\b(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/i;
export function interpretarAthos(texto){
  const linhas=[];const avisos=[];let total=null,inicio=null,fim=null;
  const limpo=normalizar(texto);
  const numero=limpo.match(/\busu[aá]rio\s*[:;]?\s*(\d{1,2})\b/i);
  const codigo=numero?Number(numero[1]):null;
  const relatorio=/venda\s+bruta\s+diaria/i.test(limpo);
  const diasMatch=limpo.match(/\b(\d{1,2})\s*dias\b/i);
  const diasEsperados=diasMatch&&Number(diasMatch[1])>=1&&Number(diasMatch[1])<=31?Number(diasMatch[1]):null;
  let emTabela=false;
  for(const original of limpo.split(/\r?\n/)){
    const linha=original.replace(/[|]/g," ").trim();
    if(!linha)continue;
    const ds=linha.match(dataRegex())||[];
    if(/\bperiodo\b/i.test(linha)|| (ds.length===2 && /\bate\b/i.test(linha))){
      inicio=ds[0]?dataISO(ds[0]):null;fim=ds[1]?dataISO(ds[1]):null;
      continue;
    }
    if(/qtd\s*\.?\s*ven|valor\s+venda|cst\s*\.?\s*real/i.test(linha))emTabela=true;
    if(/\btotal\b/i.test(linha)){
      const t=colunas(linha.slice(linha.search(/\btotal\b/i)+5));
      if(t.vendas!=null)total=t;
      continue;
    }
    // Não confundir período do cabeçalho com venda diária.
    if(ds.length!==1||/\b(?:usuario|periodo|cliente|terminal|pagamento)\b/i.test(linha))continue;
    const d=ds[0],data=dataISO(d);
    const valores=colunas(linha.slice(linha.indexOf(d)+d.length));
    // Uma linha com data e as três colunas é válida mesmo se o título não foi lido.
    if(!emTabela&&!relatorio&&!semana.test(linha)&&valores.vendas==null)continue;
    if(!data){avisos.push("Data ilegível.");continue;}
    const diaLido=linha.match(semana)?.[0]?.toLowerCase();
    if(diaLido&&["domingo","segunda","terca","quarta","quinta","sexta","sabado"][new Date(data+"T12:00:00Z").getUTCDay()]!==diaLido){
      avisos.push("Data incompatível com o dia da semana; confira a leitura.");
      continue;
    }
    linhas.push({data,...valores});
  }
  if(!relatorio)avisos.push("Título do relatório não reconhecido; confira se é Venda Bruta Diária.");
  if(!inicio||!fim)avisos.push("Período não identificado por completo.");
  if(!codigo||codigo>18)avisos.push("Confirme o número Atos.");
  if(!linhas.length)avisos.push("Nenhuma linha diária reconhecida.");
  if(linhas.some(l=>Object.values(l).some(v=>v==null)))avisos.push("Há campos ilegíveis; preencha-os conferindo a foto.");
  if(!total||Object.values(total).some(v=>v==null))avisos.push("Total não reconhecido por completo; confira o original.");
  if(new Set(linhas.map(l=>l.data)).size!==linhas.length)avisos.push("Datas repetidas; confira a leitura.");
  return {numero_athos:codigo>=1&&codigo<=18?codigo:null,inicio,fim,linhas,total,diasEsperados,aviso:avisos.join(" ")};
}

// A leitura de texto pode separar as colunas em blocos distintos.
// Recompõe as linhas pela altura das palavras na imagem, não pela ordem textual.
export function recomporLinhasOCR(blocks){
  const words=(blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>(p.lines||[]).flatMap(l=>l.words||[])))
    .filter(w=>w.text?.trim()&&w.bbox&&w.bbox.y1>w.bbox.y0&&w.bbox.x1>w.bbox.x0)
    .map(w=>({text:w.text.trim(),x:w.bbox.x0,y:(w.bbox.y0+w.bbox.y1)/2,h:w.bbox.y1-w.bbox.y0}));
  if(!words.length)return "";
  const alturas=words.map(w=>w.h).sort((a,b)=>a-b);
  const tolerancia=Math.max(3,alturas[Math.floor(alturas.length/2)]*0.52);
  const rows=[];
  for(const w of words.sort((a,b)=>a.y-b.y)){
    let row=rows[rows.length-1];
    if(!row||Math.abs(w.y-row.y)>tolerancia){row={y:w.y,words:[]};rows.push(row);}
    row.words.push(w);
    row.y=row.words.reduce((s,t)=>s+t.y,0)/row.words.length;
  }
  return rows.map(r=>r.words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ")).join("\n");
}

export function qualidadeAthos(d){
  const completas=d.linhas.filter(l=>l.vendas!=null&&l.pecas!=null&&l.faturamento_centavos!=null&&l.pecas>=l.vendas);
  const unicas=new Set(completas.map(l=>l.data)).size;
  const soma=completas.reduce((s,l)=>({vendas:s.vendas+l.vendas,pecas:s.pecas+l.pecas,faturamento_centavos:s.faturamento_centavos+l.faturamento_centavos}),{vendas:0,pecas:0,faturamento_centavos:0});
  const confere=unicas>0&&(!d.diasEsperados||unicas===d.diasEsperados)&&completas.length===d.linhas.length&&unicas===completas.length&&d.total&&Object.keys(soma).every(k=>d.total[k]===soma[k]);
  return {pontuacao:(confere?100000:0)+unicas*100+(d.linhas.length-completas.length)*2+(d.numero_athos?1:0)+(d.inicio&&d.fim?2:0),confere:!!confere,completas:unicas};
}

/** Combina leituras de regiões sobrepostas. Nunca soma duplicatas nem inventa campos.
 * Divergência entre leituras completas é deixada em branco para conferência.
 */
export function combinarLeituras(leituras){
  const ordenadas=[...leituras].sort((a,b)=>qualidadeAthos(b).pontuacao-qualidadeAthos(a).pontuacao);
  const base=ordenadas[0]||interpretarAthos("");
  const unico=vs=>{const s=[...new Set(vs.filter(v=>v!=null))];return s.length===1?s[0]:null;};
  const inicio=unico(leituras.map(d=>d.inicio)),fim=unico(leituras.map(d=>d.fim));
  const numero_athos=unico(leituras.map(d=>d.numero_athos));
  const diasEsperados=unico(leituras.map(d=>d.diasEsperados));
  const campos=["vendas","pecas","faturamento_centavos"];
  const totais=leituras.map(d=>d.total).filter(Boolean);
  const total=totais.length?Object.fromEntries(campos.map(k=>[k,unico(totais.map(t=>t[k]))])):null;
  const mapa=new Map();
  for(const d of leituras)for(const l of d.linhas){
    if((inicio&&l.data<inicio)||(fim&&l.data>fim))continue;
    if(!mapa.has(l.data))mapa.set(l.data,[]);
    mapa.get(l.data).push(l);
  }
  const linhas=[...mapa].sort(([a],[b])=>a.localeCompare(b)).map(([data,ls])=>({data,...Object.fromEntries(campos.map(k=>[k,unico(ls.map(l=>l[k]))]))}));
  const d={...base,numero_athos,inicio,fim,diasEsperados,linhas,total};
  const avisos=[];
  if(!numero_athos)avisos.push("Confira o número Atos.");
  if(!inicio||!fim)avisos.push("Confira o período.");
  if(linhas.some(l=>campos.some(k=>l[k]==null)))avisos.push("Campos ilegíveis ou conflitantes entre as leituras.");
  if(diasEsperados&&linhas.length!==diasEsperados)avisos.push("A foto informa "+diasEsperados+" dias, mas foram identificados "+linhas.length+".");
  if(!qualidadeAthos(d).confere)avisos.push("A leitura ainda não confere com o total do relatório.");
  return {...d,aviso:avisos.join(" ")};
}

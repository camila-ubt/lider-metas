// Interpretador conservador do relatório Venda Bruta Diária.
const pad=n=>String(n).padStart(2,"0");
function dataISO(texto){
  const m=texto.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
  if(!m)return null;
  const d=m[3]+"-"+pad(m[2])+"-"+pad(m[1]);
  const t=new Date(d+"T12:00:00Z");
  return !Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===d?d:null;
}
function dinheiro(texto){
  const s=texto.replace(/\s/g,"").replace(/^R\$/i,"");
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(s))return null;
  const n=Number(s.replace(/\./g,"").replace(",",""));
  return Number.isSafeInteger(n)?n:null;
}
function inteiro(texto){
  const s=texto.trim();
  return /^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
}
function colunas(texto){
  // Os dois primeiros campos monetários após a data são valor e custo.
  // Não deduzimos valores a partir de lucro/margem nem corrigimos dígitos.
  const match=texto.match(/^\s*[:|]?\s*(\d+)\s+(?:R\s*\$\s*)?(\d[\d.]*\s*,\s*\d{2})\s+(?:R\s*\$\s*)?(\d[\d.]*\s*,\s*\d{2})(?=\s|$)/i);
  if(!match)return {vendas:null,pecas:null,faturamento_centavos:null};
  const custo=dinheiro(match[3]);
  return {vendas:inteiro(match[1]),pecas:custo!=null&&custo%100===0?custo/100:null,faturamento_centavos:dinheiro(match[2])};
}
export function interpretarAthos(texto){
  const linhas=[];const avisos=[];let total=null,inicio=null,fim=null;
  const limpo=String(texto||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const numero=limpo.match(/\busu[aá]rio\s*[:;]?\s*(\d{1,2})\b/i);
  const codigo=numero?Number(numero[1]):null;
  const datas=/\b\d{1,2}[/. -]\d{1,2}[/. -]\d{4}\b/g;
  let emTabela=false;
  const relatorio=/venda\s+bruta\s+diaria/i.test(limpo);
  for(const original of limpo.split(/\r?\n/)){
    const linha=original.replace(/[|]/g," ").trim();
    if(!linha)continue;
    if(/\bperiodo\b/i.test(linha)){
      const ds=linha.match(datas)||[];
      inicio=ds[0]?dataISO(ds[0]):null;fim=ds[1]?dataISO(ds[1]):null;
      continue;
    }
    if(/qtd\s*\.?\s*ven|valor\s+venda|cst\s*\.?\s*real/i.test(linha))emTabela=true;
    if(/\btotal\s*[:;]?\s*\d/i.test(linha)){
      total=colunas(linha.slice(linha.search(/\btotal\b/i)+5));continue;
    }
    if(!emTabela&&!relatorio)continue;
    const d=linha.match(datas)?.[0];
    if(!d)continue;
    const data=dataISO(d);
    const valores=colunas(linha.slice(linha.indexOf(d)+d.length));
    if(!data){avisos.push("Data ilegível.");continue;}
    linhas.push({data,...valores});
  }
  if(!relatorio)avisos.push("Título do relatório não reconhecido; confira se é Venda Bruta Diária.");
  if(!inicio||!fim)avisos.push("Período não identificado por completo.");
  if(!codigo||codigo>18)avisos.push("Confirme o número Atos.");
  if(!linhas.length)avisos.push("Nenhuma linha diária reconhecida. Fotografe apenas a tabela, de frente.");
  if(linhas.some(l=>Object.values(l).some(v=>v==null)))avisos.push("Há campos ilegíveis; preencha-os conferindo a foto.");
  if(!total||Object.values(total).some(v=>v==null))avisos.push("Total não reconhecido por completo; confira o original.");
  if(new Set(linhas.map(l=>l.data)).size!==linhas.length)avisos.push("Datas repetidas; confira a leitura.");
  return {numero_athos:codigo>=1&&codigo<=18?codigo:null,inicio,fim,linhas,total,aviso:avisos.join(" ")};
}

// Formato de intercâmbio Atos CSV v1: uma loja, uma vendedora e um período.
export const CABECALHO_ATHOS="loja;numero_athos;inicio;fim;dias;data;vendas;pecas;faturamento_centavos";
const campos=["vendas","pecas","faturamento_centavos"];
const dataValida=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+"T12:00:00Z"))&&new Date(s+"T12:00:00Z").toISOString().slice(0,10)===s;
function inteiro(s,nome){
  if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s)))throw Error("Valor inválido: "+nome+".");
  return Number(s);
}
export function importarCsvAthos(texto){
  if(typeof texto!=="string"||texto.length>100000)throw Error("Arquivo CSV inválido ou muito grande.");
  const rows=texto.replace(/^\uFEFF/,"").trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(";").map(c=>c.trim().replace(/^"([^"]*)"$/,"$1")));
  if(rows[0]?.join(";")!==CABECALHO_ATHOS)throw Error("Formato inválido. Envie o CSV de demonstrativo Atos gerado no ChatGPT.");
  const dados=rows.slice(1);
  if(dados.length<2||dados.length>32||dados.some(r=>r.length!==9))throw Error("O arquivo deve conter de 1 a 31 dias e a linha TOTAL.");
  const [loja,numero,inicio,fim,dias]=dados[0];
  if(!/^[A-Z0-9_-]{1,15}$/i.test(loja))throw Error("Código da loja inválido.");
  const numero_athos=inteiro(numero,"número Atos"),diasEsperados=inteiro(dias,"dias");
  if(numero_athos<1||numero_athos>18||diasEsperados<1||diasEsperados>31)throw Error("Número Atos ou quantidade de dias inválida.");
  if(!dataValida(inicio)||!dataValida(fim)||inicio>fim||inicio.slice(0,7)!==fim.slice(0,7))throw Error("O período deve estar dentro de um único mês.");
  const linhas=[];let total=null;
  for(const r of dados){
    if(r.slice(0,5).some((c,i)=>c!==dados[0][i]))throw Error("O arquivo mistura lojas, vendedoras ou períodos.");
    const [,,,,,data,...valores]=r;
    const linha=Object.fromEntries(campos.map((k,i)=>[k,inteiro(valores[i],k)]));
    if(data==="TOTAL"){
      if(total)throw Error("Linha TOTAL duplicada.");
      total=linha;continue;
    }
    if(!dataValida(data)||data<inicio||data>fim)throw Error("Data fora do período: "+data);
    if(linha.pecas<linha.vendas||(!linha.vendas&&(linha.pecas||linha.faturamento_centavos)))throw Error("Vendas e peças incompatíveis em "+data);
    linhas.push({data,...linha});
  }
  if(!total||linhas.length!==diasEsperados||new Set(linhas.map(l=>l.data)).size!==linhas.length)throw Error("Quantidade de dias não confere, datas duplicadas ou total ausente.");
  if(campos.some(k=>linhas.reduce((s,l)=>s+l[k],0)!==total[k]))throw Error("Os valores diários não conferem com o TOTAL do demonstrativo.");
  return {loja:loja.toUpperCase(),numero_athos,inicio,fim,diasEsperados,linhas:linhas.sort((a,b)=>a.data.localeCompare(b.data)),total};
}

// Exportação nativa: identifica as colunas pelo cabeçalho, não pela posição.
const normalizar=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
function dividir(texto,sep){
  const rows=[];let row=[],cell="",quoted=false;
  for(let i=0;i<texto.length;i++){
    const c=texto[i];
    if(c==='"'){
      if(quoted&&texto[i+1]==='"'){cell+='"';i++;}
      else if(quoted||!cell.trim())quoted=!quoted;else cell+=c;
    }else if(!quoted&&c===sep){row.push(cell.trim());cell="";}
    else if(!quoted&&(c==="\n"||c==="\r")){
      if(c==="\r"&&texto[i+1]==="\n")i++;
      row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell="";
    }else cell+=c;
  }
  if(quoted)throw Error("CSV com aspas não fechadas.");
  row.push(cell.trim());if(row.some(Boolean))rows.push(row);
  return rows;
}
function dataBR(s){
  if(dataValida(s))return s;
  const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if(!m)return null;
  const d=m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");
  return dataValida(d)?d:null;
}
function moedaBR(s){
  const v=String(s||"").replace(/R\$/gi,"").replace(/\s/g,"");
  if(/^\d+$/.test(v))return inteiro(v,"valor")*100;
  if(/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(v))return inteiro(v.replace(/\./g,"").replace(",",""),"valor");
  if(/^\d+\.\d{2}$/.test(v))return inteiro(v.replace(".",""),"valor");
  throw Error("Valor monetário inválido: "+s);
}
const aliases={
  data:["data","datavenda","diavenda","datamovimento"],
  vendas:["qtdven","qtdvendas","quantidadevendas","quantidadedevendas","vendas","qtdevendas","qtdeven","qtdvenda","qtdevenda"],
  valor:["valorvenda","valorvendas","valordavenda","totalvendas","totvendas","valorvendido","vendabruta","valor"],
  custo:["cstreal","custoreal","custovenda","custodevenda","custovendas","custodevendas","custo"],
};
function colunasNativas(row){
  const ns=row.map(normalizar);
  return Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,ns.findIndex(n=>a.includes(n))]));
}
export function importarCsvNativo(texto){
  if(typeof texto!=="string"||texto.length>300000)throw Error("CSV inválido ou muito grande.");
  const limpo=texto.replace(/^\uFEFF/,"");
  for(const sep of [";","\t",","]){
    let rows;try{rows=dividir(limpo,sep);}catch{continue;}
    const pos=rows.findIndex(r=>Object.values(colunasNativas(r)).every(i=>i>=0));
    if(pos<0)continue;
    const c=colunasNativas(rows[pos]);
    const metadados=rows.slice(0,pos).map(r=>r.join(" ")).join("\n");
    const usuario=metadados.match(/usu[aá]rio\s*[:;]?\s*(\d{1,2})\b/i);
    const periodo=metadados.match(/per[ií]odo\s*[:;]?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*(?:at[eé]|a|-)\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
    const linhas=[];let total=null,diasEsperados=null;
    for(const row of rows.slice(pos+1)){
      const isTotal=row.slice(0,c.vendas).some(v=>/\btotal\b/i.test(v));
      const dias=row.join(" ").match(/\b(\d{1,2})\s*dias\b/i);
      if(dias)diasEsperados=inteiro(dias[1],"dias");
      const data=dataBR(row[c.data]||"");
      if(!data&&!isTotal){
        if(row.every(v=>!v)||/^\s*(?:p[aá]gina|relat[oó]rio|impresso|emitido|\d+\s*dias)\b/i.test(row.join(" ")))continue;
        throw Error("Linha não reconhecida na exportação: "+row.join(" ").slice(0,100));
      }
      const custo=moedaBR(row[c.custo]);
      if(custo%100!==0)throw Error("Custo real fracionário: não corresponde a peças inteiras.");
      const l={vendas:inteiro(row[c.vendas]||"","vendas"),pecas:custo/100,faturamento_centavos:moedaBR(row[c.valor])};
      if(l.pecas<l.vendas||(!l.vendas&&(l.pecas||l.faturamento_centavos)))throw Error("Vendas e peças incompatíveis.");
      if(isTotal){if(total)throw Error("Mais de uma linha TOTAL.");total=l;}else linhas.push({data,...l});
    }
    if(!linhas.length||linhas.length>31||new Set(linhas.map(l=>l.data)).size!==linhas.length)throw Error("Dias ausentes, duplicados ou mais de um mês.");
    linhas.sort((a,b)=>a.data.localeCompare(b.data));
    const inicio=periodo?dataBR(periodo[1]):linhas[0].data;
    const fim=periodo?dataBR(periodo[2]):linhas.at(-1).data;
    if(!inicio||!fim||inicio>fim||inicio.slice(0,7)!==fim.slice(0,7)||linhas.some(l=>l.data<inicio||l.data>fim))throw Error("Exporte apenas um mês e uma vendedora.");
    if(diasEsperados!=null&&diasEsperados!==linhas.length)throw Error("Quantidade de dias do relatório não confere.");
    if(total&&campos.some(k=>linhas.reduce((s,l)=>s+l[k],0)!==total[k]))throw Error("Total da exportação diverge das linhas.");
    const numero=usuario?Number(usuario[1]):null;
    return {loja:null,numero_athos:numero>=1&&numero<=18?numero:null,inicio,fim,diasEsperados:diasEsperados??linhas.length,linhas,total,periodoOriginal:!!periodo};
  }
  throw Error("Cabeçalho do Atos não identificado. Esperado: Data, Qtd. Ven., Valor Venda e Cst. Real. Envie uma amostra para ajustar o leitor.");
}
export function lerCsvDemonstrativo(texto){
  if(texto.replace(/^\uFEFF/,"").trimStart().split(/\r?\n/)[0].trim()===CABECALHO_ATHOS)return {...importarCsvAthos(texto),formato:"chatgpt"};
  return {...importarCsvNativo(texto),formato:"atos"};
}

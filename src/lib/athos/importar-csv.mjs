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

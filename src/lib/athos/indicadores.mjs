// Todos os indicadores da comparação usam apenas os registros importados do Atos.
export function indicadoresAtos(linhas){
  const dias=new Set(linhas.map(l=>l.data)).size;
  const vendas=linhas.reduce((s,l)=>s+Number(l.vendas),0);
  const pecas=linhas.reduce((s,l)=>s+Number(l.pecas),0);
  const faturamento=linhas.reduce((s,l)=>s+Number(l.faturamento_centavos),0)/100;
  return {dias,vendas,pecas,faturamento,pa:vendas?pecas/vendas:null,ticket:vendas?faturamento/vendas:null,porDia:dias?faturamento/dias:null};
}
export function compararVendedoras(vendedoras,linhas){
  const porPessoa=new Map();
  for(const l of linhas){
    if(!porPessoa.has(l.usuario_id))porPessoa.set(l.usuario_id,[]);
    porPessoa.get(l.usuario_id).push(l);
  }
  return vendedoras.map(v=>{
    const registros=porPessoa.get(v.id)||[];
    return {...v,temDados:registros.length>0,...indicadoresAtos(registros)};
  });
}
export function evolucaoAtos(linhas,mes){
  const porData=new Map();
  for(const l of linhas){
    if(!porData.has(l.data))porData.set(l.data,[]);
    porData.get(l.data).push(l);
  }
  const [ano,m]=mes.split("-").map(Number);
  const dias=new Date(Date.UTC(ano,m,0)).getUTCDate();
  const resultado=[];
  for(let d=1;d<=dias;d++){
    const data=mes+"-"+String(d).padStart(2,"0");
    const registros=porData.get(data);
    resultado.push({data,dia:String(d).padStart(2,"0"),...(registros?indicadoresAtos(registros):{faturamento:null,pa:null,ticket:null,vendas:null,pecas:null,porDia:null})});
  }
  return resultado;
}

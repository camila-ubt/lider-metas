const PERIODOS = ["manha", "noite"];

// O corte é único para todos os anos e respeita os filtros e os horários.
// Uma venda zerada explicitamente registrada também confirma o turno.
export function corteComparativo({ contexto, vendas, lojas, filtroLoja = "geral",
  filtroPeriodo = "todos", minutosAgora, fimManha, fimNoite }) {
  const periodos = filtroPeriodo === "todos" ? PERIODOS : [filtroPeriodo];
  const ids = lojas.filter(l => filtroLoja === "geral" || String(l.id) === String(filtroLoja))
    .map(l => String(l.id));
  const vazio = { dia: 0, periodo: null };
  if (!contexto.diaCorte || contexto.tipo === "futuro" || !ids.length) return vazio;
  if (contexto.tipo === "encerrado") {
    return { dia: contexto.diaCorte, periodo: periodos.at(-1) };
  }
  const prefixo = contexto.ano + "-" + String(contexto.numeroMes).padStart(2, "0") + "-";
  const slots = new Set(vendas.filter(v => v.valor_vendido != null).map(v =>
    v.data + "|" + v.periodo + "|" + String(v.loja_id)));
  let corte = vazio;
  for (let dia = 1; dia <= contexto.diaCorte; dia++) {
    const data = prefixo + String(dia).padStart(2, "0");
    for (const periodo of periodos) {
      const fim = periodo === "manha" ? fimManha : fimNoite;
      if (dia === contexto.diaCorte && minutosAgora < fim) return corte;
      if (!ids.every(id => slots.has(data + "|" + periodo + "|" + id))) return corte;
      corte = { dia, periodo };
    }
  }
  return corte;
}

export function dentroDoCorte(venda, corte) {
  const dia = Number(String(venda.data).slice(8, 10));
  return dia > 0 && (dia < corte.dia ||
    (dia === corte.dia && PERIODOS.indexOf(venda.periodo) >= 0 &&
      PERIODOS.indexOf(venda.periodo) <= PERIODOS.indexOf(corte.periodo)));
}

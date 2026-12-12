import { dentroDoCorte } from "./corteComparativo.mjs";

export function resumoComparativo({ contexto, corte, lojas, vendas, historicos, filtroPeriodo }) {
  const anos = [contexto.ano - 2, contexto.ano - 1, contexto.ano];
  const periodos = filtroPeriodo === "todos" ? ["manha", "noite"] : [filtroPeriodo];
  const grupos = [
    { nome: "Geral · todas as lojas", ids: lojas.map(l => String(l.id)) },
    ...lojas.map(l => ({ nome: l.codigo || l.nome || String(l.id), ids: [String(l.id)] })),
  ];
  const linhas = grupos.map(grupo => {
    const valores = anos.map(ano => {
      const prefixo = ano + "-" + String(contexto.numeroMes).padStart(2, "0") + "-";
      const lista = (ano === contexto.ano ? vendas : historicos).filter(v =>
        String(v.data).startsWith(prefixo) && grupo.ids.includes(String(v.loja_id)) &&
        periodos.includes(v.periodo) && dentroDoCorte(v, corte) &&
        v.valor_vendido != null && Number.isFinite(Number(v.valor_vendido))
      );
      const slots = new Set(lista.map(v => [v.data, v.periodo, String(v.loja_id)].join("|")));
      let esperados = 0;
      for (let dia = 1; dia <= corte.dia; dia++) {
        const data = prefixo + String(dia).padStart(2, "0");
        for (const periodo of periodos) {
          if (dentroDoCorte({ data, periodo }, corte)) esperados += grupo.ids.length;
        }
      }
      return {
        total: lista.length ? lista.reduce((s, v) => s + Number(v.valor_vendido), 0) : null,
        parcial: esperados > 0 && slots.size < esperados,
      };
    });
    // A variação pertence à coluna do ano comparado, não à do ano-base.
    const variacoes = valores.map((atual, i) => {
      const base = valores[i - 1];
      return base && atual.total != null && !atual.parcial && !base.parcial && base.total > 0
        ? (atual.total / base.total - 1) * 100 : null;
    });
    return { nome: grupo.nome, valores, variacoes };
  });
  return { anos, linhas };
}

const PERIODOS_HISTORICO = ["manha", "noite"];

// Um dia só está completo quando cada loja possui um registro para cada turno.
// Lançamento explícito de R$ 0 é válido; ausência de registro não é venda zero.
export function auditarHistoricoMetaLojaDia({
  mes, lojas = [], metas = [], vendas = [], diaCorte = 0,
}) {
  const esperados = lojas.flatMap((loja) =>
    PERIODOS_HISTORICO.map((periodo) => `${loja.id}|${periodo}`));
  const chavesEsperadas = new Set(esperados);
  const metasPreenchidas = new Set(metas
    .filter((meta) => Number.isFinite(Number(meta.valor_meta)) && Number(meta.valor_meta) > 0)
    .map((meta) => `${meta.loja_id}|${meta.periodo}`));
  const metasPendentes = esperados.filter((chave) => !metasPreenchidas.has(chave));
  const registrosPorDia = new Map();

  for (const venda of vendas) {
    const data = String(venda.data || "");
    const chave = `${venda.loja_id}|${venda.periodo}`;
    if (!data.startsWith(`${mes}-`) || !chavesEsperadas.has(chave) ||
        venda.valor_vendido === null || venda.valor_vendido === undefined ||
        !Number.isFinite(Number(venda.valor_vendido)) || Number(venda.valor_vendido) < 0) continue;
    const dia = Number(data.slice(8, 10));
    if (!Number.isInteger(dia) || dia < 1 || dia > diaCorte ||
        data !== `${mes}-${String(dia).padStart(2, "0")}`) continue;
    if (!registrosPorDia.has(dia)) registrosPorDia.set(dia, new Set());
    registrosPorDia.get(dia).add(chave);
  }

  const pendenciasPorDia = {};
  let totalPendencias = 0;
  let diasComPendencias = 0;
  let primeiroDiaIncompleto = null;
  for (let dia = 1; dia <= diaCorte; dia += 1) {
    const presentes = registrosPorDia.get(dia) || new Set();
    const faltantes = esperados.filter((chave) => !presentes.has(chave)).length;
    pendenciasPorDia[dia] = faltantes;
    totalPendencias += faltantes;
    if (faltantes > 0) {
      diasComPendencias += 1;
      if (primeiroDiaIncompleto === null) primeiroDiaIncompleto = dia;
    }
  }

  return {
    metasEsperadas: esperados.length,
    metasPendentes,
    pendenciasPorDia,
    totalPendencias,
    diasComPendencias,
    primeiroDiaIncompleto,
  };
}

// Reconstrói a meta ajustada por loja/dia a partir das vendas já lançadas.
// Dias encerrados usam o saldo após as vendas do dia e apenas os dias seguintes.
// O dia atual usa os mesmos dias restantes do card, que pode incluir hoje.
export function gerarHistoricoMetaLojaDia({
  vendas = [],
  metaMensal,
  quantidadeLojas,
  totalDias,
  diaCorte,
  mesAtual = false,
  diasRestantesAtual = 0,
  auditoria = null,
}) {
  const meta = Number(metaMensal);
  const lojas = Number(quantidadeLojas);
  const dias = Number(totalDias);
  const corte = Math.min(dias, Math.max(0, Number(diaCorte) || 0));

  if (!(meta > 0) || !(lojas > 0) || !Number.isInteger(dias) || dias < 1) {
    return [];
  }

  const vendasPorDia = Array(dias + 1).fill(0);
  for (const venda of vendas) {
    const dia = Number(String(venda.data || "").slice(8, 10));
    const valor = Number(venda.valor_vendido || 0);
    if (Number.isInteger(dia) && dia >= 1 && dia <= dias && Number.isFinite(valor)) {
      vendasPorDia[dia] += valor;
    }
  }

  const niveis = [
    { nome: "Meta", valor: meta },
    { nome: "Supermeta", valor: meta * 1.1 },
    { nome: "Megameta", valor: meta * 1.2 },
  ];

  let acumulado = 0;
  const historico = [];

  for (let dia = 1; dia <= corte; dia += 1) {
    acumulado += vendasPorDia[dia];
    // Após a primeira lacuna, o acumulado fica subestimado; não traçar pontos falsos.
    const dadosCompletos = !auditoria || (
      auditoria.metasPendentes.length === 0 &&
      (auditoria.primeiroDiaIncompleto === null || dia < auditoria.primeiroDiaIncompleto)
    );
    const alvo = dadosCompletos
      ? niveis.find((nivel) => acumulado < nivel.valor) || null
      : null;
    const diasRestantes = mesAtual && dia === corte
      ? Math.max(0, Number(diasRestantesAtual) || 0)
      : dias - dia;

    const necessario = dadosCompletos && alvo && diasRestantes > 0
      ? (alvo.valor - acumulado) / (diasRestantes * lojas)
      : null;
    const fixa = dadosCompletos && alvo ? alvo.valor / (dias * lojas) : null;
    // A linha do gráfico representa o desvio percentual em relação à meta
    // fixa da mesma etapa. A mudança entre dias é medida em pontos percentuais.
    const desvioPercentual = necessario !== null && fixa > 0
      ? Number(((necessario / fixa - 1) * 100).toFixed(1))
      : null;
    const anterior = historico.at(-1);
    const nivel = !dadosCompletos ? "Dados pendentes" : (alvo?.nome || "Megameta conquistada");
    const mudouNivel = Boolean(anterior && dadosCompletos && anterior.dadosCompletos && anterior.nivel !== nivel);
    const variacaoPp = anterior && dadosCompletos && anterior.dadosCompletos && !mudouNivel
      && anterior.desvioPercentual !== null && desvioPercentual !== null
      ? Number((desvioPercentual - anterior.desvioPercentual).toFixed(1))
      : null;

    historico.push({
      dia,
      vendidoDia: vendasPorDia[dia],
      acumulado,
      diasRestantes,
      nivel,
      dadosCompletos,
      pendenciasNoDia: auditoria?.pendenciasPorDia[dia] || 0,
      concluida: dadosCompletos && !alvo,
      necessario,
      fixa,
      desvioPercentual,
      variacaoPp,
      mudouNivel,
    });
  }

  return historico;
}

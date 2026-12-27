import { calcularMetaPorLojaDia, calcularRitmoPorLojaDia } from "./metaPorLojaDia.mjs";
import { somarProjecoes } from "./projecaoTurnos.mjs";

// Usa a mesma base de ritmo e de saldo do painel. Os valores gerais são
// normalizados pela quantidade de lojas; o detalhe individual usa uma loja.
function calcularComparativoRitmo({
  jornada, vendido, diasRestantes, mesAtual, previsoes, quantidadeLojas,
}) {
  const necessario = calcularMetaPorLojaDia({
    jornada, vendido, diasRestantes, quantidadeLojas,
  });
  const ritmo = calcularRitmoPorLojaDia({
    mediaGeral: somarProjecoes(...previsoes.map((p) => p.media)),
    quantidadeLojas, metaPorLojaDia: necessario,
  });

  const pendentes = previsoes.reduce((total, p) => total + p.pendentes, 0);
  const fechamento = somarProjecoes(...previsoes.map((p) => p.valor));
  const turnosSazonais = previsoes.filter((p) => p.sazonal).length;
  // A projeção existente também estima lançamentos atrasados. Não atribuir
  // essas estimativas aos dias futuros nem mostrar um falso ritmo futuro.
  const restante = mesAtual && diasRestantes > 0 && pendentes === 0 &&
    Number.isFinite(fechamento) && Number.isFinite(vendido)
    ? Math.max(0, fechamento - vendido) / diasRestantes
    : null;
  const previsto = calcularRitmoPorLojaDia({
    mediaGeral: restante, quantidadeLojas, metaPorLojaDia: necessario,
  });

  return { necessario, realizado: ritmo.valor, variacao: ritmo.variacao,
    previsto: previsto.valor, variacaoPrevista: previsto.variacao,
    pendentes, turnosSazonais };
}

export function calcularComparativoRitmoLoja({
  jornada, vendido, diasRestantes, mesAtual, previsaoManha, previsaoNoite,
}) {
  return calcularComparativoRitmo({
    jornada, vendido, diasRestantes, mesAtual,
    previsoes: [previsaoManha, previsaoNoite], quantidadeLojas: 1,
  });
}

// Cada período tem seu próprio alvo, realizado e quantidade de turnos
// restantes. No geral, divide pelos mesmos estabelecimentos em ambos os lados.
export function calcularComparativoRitmoTurno({
  jornada, vendido, turnosRestantes, mesAtual, previsao, quantidadeLojas = 1,
}) {
  return calcularComparativoRitmo({
    jornada, vendido, diasRestantes: turnosRestantes, mesAtual,
    previsoes: [previsao], quantidadeLojas,
  });
}

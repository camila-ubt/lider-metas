import { calcularMetaPorLojaDia, calcularRitmoPorLojaDia } from "./metaPorLojaDia.mjs";
import { somarProjecoes } from "./projecaoTurnos.mjs";

// Usa a mesma base de ritmo e o mesmo saldo/dia do painel, mas sem
// distribuir artificialmente a meta de uma loja entre as demais.
export function calcularComparativoRitmoLoja({
  jornada, vendido, diasRestantes, mesAtual, previsaoManha, previsaoNoite,
}) {
  const necessario = calcularMetaPorLojaDia({
    jornada, vendido, diasRestantes, quantidadeLojas: 1,
  });
  const ritmo = calcularRitmoPorLojaDia({
    mediaGeral: somarProjecoes(previsaoManha.media, previsaoNoite.media),
    quantidadeLojas: 1, metaPorLojaDia: necessario,
  });

  const pendentes = previsaoManha.pendentes + previsaoNoite.pendentes;
  const fechamento = somarProjecoes(previsaoManha.valor, previsaoNoite.valor);
  const turnosSazonais = [previsaoManha, previsaoNoite].filter((p) => p.sazonal).length;
  // A projeção existente também estima lançamentos atrasados. Não atribuir
  // essas estimativas aos dias futuros nem mostrar um falso ritmo futuro.
  const restante = mesAtual && diasRestantes > 0 && pendentes === 0 &&
    Number.isFinite(fechamento) && Number.isFinite(vendido)
    ? Math.max(0, fechamento - vendido) / diasRestantes
    : null;
  const previsto = calcularRitmoPorLojaDia({
    mediaGeral: restante, quantidadeLojas: 1, metaPorLojaDia: necessario,
  });

  return { necessario, realizado: ritmo.valor, variacao: ritmo.variacao,
    previsto: previsto.valor, variacaoPrevista: previsto.variacao,
    pendentes, turnosSazonais };
}

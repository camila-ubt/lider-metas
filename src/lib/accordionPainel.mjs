// Um único painel aberto. Clicar no mesmo painel recolhe seus detalhes.
export function alternarCardPainel(atual, selecionado) {
  return atual === selecionado ? null : selecionado;
}

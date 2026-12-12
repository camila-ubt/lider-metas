"use client";

import { useEffect, useMemo, useState } from "react";
import { acumuladoPorDia, anoDaData, caminhoGrafico, intervaloMes, somar } from "@/lib/analiseGerencial";
import { contextoDoMes } from "@/lib/contextoMes";
import { corteComparativo, dentroDoCorte } from "@/lib/corteComparativo.mjs";
import { minutosDoHorario, useHorariosPeriodos, useMinutosAtuais } from "@/lib/horariosPeriodos";
import { resumoComparativo } from "@/lib/resumoComparativo.mjs";
import CompartilharComparativo from "./CompartilharComparativo";
import styles from "./AnaliseGerencial.module.css";

const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const percentual = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function GraficoHistorico({ series, diaCorte }) {
  const maximo = Math.max(
    ...series.flatMap((item) => item.valores.map((valor) => Number(valor || 0))),
    1,
  );
  const marcas = [1, 8, 15, 22, diaCorte].filter(
    (dia, indice, lista) =>
      dia > 0 && dia <= diaCorte && lista.indexOf(dia) === indice,
  );
  const classes = [
    styles.historyLineOne,
    styles.historyLineTwo,
    styles.historyLineThree,
  ];

  return (
    <div className={styles.historyChartBox}>
      <svg
        viewBox="0 0 700 250"
        role="img"
        aria-label="Comparação histórica acumulada"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((proporcao) => {
          const y = 216 - proporcao * 182;
          return (
            <g key={proporcao}>
              <line
                x1="34"
                x2="666"
                y1={y}
                y2={y}
                className={styles.gridLine}
              />
              <text x="3" y={y + 4} className={styles.axisLabel}>
                {compacto.format(maximo * proporcao)}
              </text>
            </g>
          );
        })}

        {marcas.map((dia) => {
          const x = 34 + ((dia - 1) / Math.max(diaCorte - 1, 1)) * 632;
          return (
            <text
              x={x}
              y="240"
              textAnchor="middle"
              className={styles.axisLabel}
              key={dia}
            >
              {dia}
            </text>
          );
        })}

        {series.map((item, indice) => (
          <path
            className={classes[indice]}
            d={caminhoGrafico(item.valores, maximo)}
            key={item.ano}
          />
        ))}
      </svg>

      <div className={styles.historyLegend}>
        {series.map((item, indice) => (
          <span key={item.ano}>
            <i className={classes[indice]} /> {item.ano}: {dinheiro.format(item.total)}
          </span>
        ))}
      </div>
    </div>
  );
}


export default function ComparativoLancamentos({ mes, vendas, lojas, supabase, carregando }) {
  const [aberto, setAberto] = useState(false);
  const [filtroLoja, setFiltroLoja] = useState("geral");
  const [filtroPeriodo, setFiltroPeriodo] = useState("todos");
  const [consulta, setConsulta] = useState(null);
  const [tentativa, setTentativa] = useState(0);
  const horarios = useHorariosPeriodos();
  const minutosAgora = useMinutosAtuais();
  const contexto = useMemo(() => contextoDoMes(mes), [mes, minutosAgora]);
  const lojaSelecionada = lojas.some(l => String(l.id) === String(filtroLoja)) ? filtroLoja : "geral";
  const historicos = consulta?.mes === mes ? consulta.dados : null;

  useEffect(() => {
    if (!aberto || !contexto.ano || contexto.tipo === "futuro") return;
    let ativo = true;
    async function carregar() {
      try {
        const respostas = await Promise.all([contexto.ano - 2, contexto.ano - 1].map(ano => {
          const intervalo = intervaloMes(ano, contexto.numeroMes);
          return supabase.from("vendas_diarias").select("data,loja_id,periodo,valor_vendido")
            .gte("data", intervalo.inicio).lte("data", intervalo.fim).order("data");
        }));
        if (!ativo) return;
        const erro = respostas.find(r => r.error)?.error;
        setConsulta({ mes, dados: erro ? null : respostas.flatMap(r => r.data || []), erro: Boolean(erro) });
      } catch {
        if (ativo) setConsulta({ mes, dados: null, erro: true });
      }
    }
    carregar();
    return () => { ativo = false; };
  }, [aberto, mes, contexto.ano, contexto.numeroMes, contexto.tipo, supabase, tentativa]);

  const vendasMes = useMemo(() => vendas.filter(v => String(v.data).startsWith(mes + "-")), [vendas, mes]);
  const corte = useMemo(() => corteComparativo({
    contexto, vendas: vendasMes, lojas, filtroLoja: lojaSelecionada, filtroPeriodo,
    minutosAgora, fimManha: minutosDoHorario(horarios.manhaFim), fimNoite: minutosDoHorario(horarios.noiteFim),
  }), [contexto, vendasMes, lojas, lojaSelecionada, filtroPeriodo, minutosAgora, horarios]);
  const series = useMemo(() => {
    if (!historicos || !corte.dia) return [];
    const ids = new Set(lojas.filter(l => lojaSelecionada === "geral" || String(l.id) === String(lojaSelecionada)).map(l => String(l.id)));
    return [contexto.ano - 2, contexto.ano - 1, contexto.ano].map(ano => {
      const lista = (ano === contexto.ano ? vendasMes : historicos).filter(v =>
        anoDaData(v.data) === ano && ids.has(String(v.loja_id)) &&
        (filtroPeriodo === "todos" || v.periodo === filtroPeriodo) && dentroDoCorte(v, corte));
      return { ano, total: somar(lista), valores: acumuladoPorDia(lista, corte.dia, corte.dia) };
    });
  }, [historicos, corte, lojas, lojaSelecionada, filtroPeriodo, contexto.ano, vendasMes]);
  const resumo = useMemo(() => {
    if (!historicos || !corte.dia) return null;
    const selecionadas = lojas.filter(l => lojaSelecionada === "geral" || String(l.id) === String(lojaSelecionada));
    return resumoComparativo({ contexto, corte, lojas: selecionadas, vendas: vendasMes, historicos, filtroPeriodo });
  }, [historicos, corte, lojas, lojaSelecionada, contexto, vendasMes, filtroPeriodo]);

  const deltaAnterior = resumo?.linhas[0]?.variacoes.at(-1);
  const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(
    new Date(2000, Math.max(0, contexto.numeroMes - 1), 1)
  );
  const tituloMes = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1) + " de " + contexto.ano;
  const periodoComparado = contexto.tipo === "encerrado" ? "mês" : "período";
  const fraseComparativo = deltaAnterior == null
    ? "Não há dados completos do ano anterior para uma comparação válida."
    : deltaAnterior === 0
      ? tituloMes + " está com o mesmo faturamento do mesmo " + periodoComparado + " de " + (contexto.ano - 1) + "."
      : tituloMes + " está " + percentual.format(Math.abs(deltaAnterior)) + "% " +
        (deltaAnterior > 0 ? "acima" : "abaixo") + " do mesmo " + periodoComparado + " de " + (contexto.ano - 1) + ".";

  return (
    <section className="panel turn-access-panel" aria-labelledby="comparativo-lancamentos-titulo">
      <div className="turn-access-copy">
        <p className="eyebrow" id="comparativo-lancamentos-titulo">Comparativo histórico</p>
        <p>Confira as vendas do mês em relação aos dois anos anteriores.</p>
      </div>
      <button type="button" className="turn-access-button" aria-expanded={aberto}
        aria-controls={aberto ? "comparativo-lancamentos-conteudo" : undefined}
        onClick={() => { if (!aberto) setConsulta(null); setAberto(v => !v); }}>
        {aberto ? "Recolher comparativo" : "Ver comparativo histórico"} <span aria-hidden="true">{aberto ? "⌃" : "›"}</span>
      </button>
      {aberto && (
        <div id="comparativo-lancamentos-conteudo" style={{ flex: "1 1 100%", minWidth: 0, display: "grid", gap: 12, borderTop: "1px solid var(--border)", paddingTop: 12 }}>
          {contexto.tipo === "futuro" || !contexto.ano ? <p className={styles.explanation}>O comparativo ficará disponível quando o mês começar.</p> :
            carregando ? <p className={styles.loading}>Atualizando vendas...</p> :
            consulta?.mes === mes && consulta.erro ? <div className={styles.error} role="alert">Não foi possível carregar o histórico. <button type="button" className="secondary-button" onClick={() => { setConsulta(null); setTentativa(n => n + 1); }}>Tentar novamente</button></div> :
            !historicos ? <p className={styles.loading}>Carregando histórico...</p> : (
              <>
                <div className={styles.filters}>
                  <select value={lojaSelecionada} onChange={e => setFiltroLoja(e.target.value)} aria-label="Filtrar loja no comparativo histórico">
                    <option value="geral">Todas as lojas</option>
                    {lojas.map(l => <option key={l.id} value={l.id}>{l.codigo}</option>)}
                  </select>
                  <select value={filtroPeriodo} onChange={e => setFiltroPeriodo(e.target.value)} aria-label="Filtrar período no comparativo histórico">
                    <option value="todos">Todos os períodos</option>
                    <option value="manha">Manhã</option>
                    <option value="noite">Noite</option>
                  </select>
                </div>
                {corte.dia > 0 ? (
                  <>
                    <p className={styles.explanation}>Dados considerados até {String(corte.dia).padStart(2, "0")}/{String(contexto.numeroMes).padStart(2, "0")} — {corte.periodo === "manha" ? "manhã" : "noite"}.</p>
                    <GraficoHistorico series={series} diaCorte={corte.dia} />
                    <p className={styles.explanation}>{fraseComparativo}</p>
                  </>
                ) : <p className={styles.explanation}>Ainda não há períodos completos e lançados para comparar neste filtro.</p>}
                <CompartilharComparativo contexto={contexto} vendas={vendasMes} historicos={historicos}
                  lojas={lojas} filtroPeriodo={filtroPeriodo} minutosAgora={minutosAgora} horarios={horarios} />
              </>
            )}
        </div>
      )}
    </section>
  );
}

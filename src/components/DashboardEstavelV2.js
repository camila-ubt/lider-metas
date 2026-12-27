"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  minutosDoHorario,
  useHorariosPeriodos,
  useMinutosAtuais,
} from "@/lib/horariosPeriodos";
import { contextoDoMes } from "@/lib/contextoMes";
import { classificarProjecao } from "@/lib/classificarProjecao.mjs";
import { calcularProjecaoTurno, somarProjecoes } from "@/lib/projecaoTurnos.mjs";
import { calcularMetaPorLojaDia, calcularVariacaoMetaPorLojaDia, calcularRitmoPorLojaDia } from "@/lib/metaPorLojaDia.mjs";
import { calcularComparativoRitmoLoja, calcularComparativoRitmoTurno } from "@/lib/comparativoRitmoLoja.mjs";
import { alternarCardPainel } from "@/lib/accordionPainel.mjs";
import { auditarHistoricoMetaLojaDia, gerarHistoricoMetaLojaDia } from "@/lib/historicoMetaLojaDia.mjs";
import { encontrarPeriodoMaisAtrasado } from "@/lib/periodoMaisAtrasado.mjs";
import ResumoPADashboard from "./ResumoPADashboard";
import HistoricoMetaLojaDia from "./HistoricoMetaLojaDia";
import SinalExpandir from "./SinalExpandir";
import { descreverSituacaoNivel } from "@/lib/situacaoNiveis.mjs";
import styles from "./DashboardEstavelV2.module.css";

const dinheiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const compacto = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const nomesMeses = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function somar(lista, campo = "valor_vendido") {
  return lista.reduce((total, item) => total + Number(item?.[campo] || 0), 0);
}

function porcentagem(valor, base) {
  return base > 0 ? (valor / base) * 100 : 0;
}

function textoPercentual(valor) {
  return `${Number(valor || 0).toFixed(1).replace(".", ",")}%`;
}

function diaDaData(data) {
  return Number(String(data).slice(8, 10));
}

function intervaloMes(ano, mes) {
  const mesTexto = String(mes).padStart(2, "0");
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return {
    inicio: `${ano}-${mesTexto}-01`,
    fim: `${ano}-${mesTexto}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

function nivelFechado(vendido, metaBase) {
  if (!(metaBase > 0)) return "Sem meta cadastrada";
  if (vendido >= metaBase * 1.2) return "Megameta";
  if (vendido >= metaBase * 1.1) return "Supermeta";
  if (vendido >= metaBase) return "Meta";
  return "abaixo da Meta";
}

function textoNivelProjetado(percentualProjetado) {
  if (percentualProjetado === null) return "Previsão em formação";
  const nivel = nivelFechado(percentualProjetado, 100);
  return nivel === "abaixo da Meta" ? "No ritmo atual, fecharia abaixo da Meta" : `No ritmo atual, fecharia em ${nivel}`;
}

function calcularJornada(vendido, metaBase) {
  const niveis = [
    { nome: "Meta", valor: metaBase, simbolo: "★" },
    { nome: "Supermeta", valor: metaBase * 1.1, simbolo: "◆" },
    { nome: "Megameta", valor: metaBase * 1.2, simbolo: "♛" },
  ];

  if (!(metaBase > 0)) {
    return { niveis, alvo: niveis[0], progresso: 0, falta: 0, completa: false, semMeta: true };
  }

  const pendente = niveis.findIndex((nivel) => vendido < nivel.valor);
  if (pendente === -1) {
    return { niveis, alvo: niveis[2], progresso: 100, falta: 0, completa: true, semMeta: false };
  }

  const alvo = niveis[pendente];
  const anterior = pendente > 0 ? niveis[pendente - 1].valor : 0;
  const faixa = Math.max(alvo.valor - anterior, 1);

  return {
    niveis,
    alvo,
    progresso: Math.max(0, Math.min(((vendido - anterior) / faixa) * 100, 100)),
    falta: Math.max(alvo.valor - vendido, 0),
    completa: false,
    semMeta: false,
  };
}

function larguraBarra(valor, maximo) {
  if (!maximo || valor <= 0) return "0%";
  return `${Math.min((valor / maximo) * 100, 100)}%`;
}

function caminho(valores, maximo, largura = 700, altura = 250, margem = 34) {
  const pontos = [];
  const divisorX = Math.max(valores.length - 1, 1);
  const areaLargura = largura - margem * 2;
  const areaAltura = altura - margem * 2;

  valores.forEach((valor, indice) => {
    if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return;
    const x = margem + (indice / divisorX) * areaLargura;
    const y = altura - margem - (Number(valor) / Math.max(maximo, 1)) * areaAltura;
    pontos.push(`${pontos.length ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  });

  return pontos.join(" ");
}

function GraficoAcumulado({ dados, maximo }) {
  const marcasX = [1, 8, 15, 22, dados.length].filter(
    (valor, indice, lista) => valor <= dados.length && lista.indexOf(valor) === indice,
  );

  return (
    <div className={styles.chartArea}>
      <svg className={styles.lineChart} viewBox="0 0 700 250" role="img" aria-label="Evolução acumulada das vendas e metas">
        {[0, 0.25, 0.5, 0.75, 1].map((proporcao) => {
          const y = 216 - proporcao * 182;
          return (
            <g key={proporcao}>
              <line className={styles.gridLine} x1="34" x2="666" y1={y} y2={y} />
              <text className={styles.axisLabel} x="3" y={y + 4}>{compacto.format(maximo * proporcao)}</text>
            </g>
          );
        })}
        {marcasX.map((dia) => {
          const x = 34 + ((dia - 1) / Math.max(dados.length - 1, 1)) * 632;
          return <text className={styles.axisLabel} x={x} y="240" textAnchor="middle" key={dia}>{dia}</text>;
        })}
        <path className={styles.lineMega} d={caminho(dados.map((item) => item.megameta), maximo)} />
        <path className={styles.lineSuper} d={caminho(dados.map((item) => item.supermeta), maximo)} />
        <path className={styles.lineMeta} d={caminho(dados.map((item) => item.meta), maximo)} />
        <path className={styles.lineProjection} d={caminho(dados.map((item) => item.projecao), maximo)} />
        <path className={styles.lineReal} d={caminho(dados.map((item) => item.realizado), maximo)} />
      </svg>
      <div className={styles.legend}>
        <span><i /> Realizado</span><span><i className={styles.projection} /> Projeção</span>
        <span><i className={styles.meta} /> Meta</span><span><i className={styles.super} /> Supermeta</span>
        <span><i className={styles.mega} /> Megameta</span>
      </div>
    </div>
  );
}

function Niveis({ vendido, jornada, encerrado = false, diasRestantes = 0, quantidadeLojas = 0, compacto: compactoVisual = false }) {
  return (
    <div className={compactoVisual ? styles.levelsCompact : styles.levels}>
      {jornada.niveis.map((nivel) => {
        const situacao = descreverSituacaoNivel({
          alvo: nivel.valor,
          vendido,
          encerrado,
          diasRestantes,
          quantidadeLojas,
        });
        const atual = !encerrado && !jornada.completa && nivel.nome === jornada.alvo.nome;
        return (
          <div className={`${styles.level} ${situacao.atingida ? styles.levelDone : ""} ${atual ? styles.levelCurrent : ""}`} key={nivel.nome}>
            <span>{nivel.simbolo}</span>
            <div><strong>{nivel.nome}</strong><small>{dinheiro.format(nivel.valor)}</small></div>
            <em>{situacao.texto}</em>
            {situacao.porLojaDia && (
              <small className={styles.perStoreDay}>{situacao.porLojaDia}</small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ProjecaoDestaque({ valor, meta, encerrado = false }) {
  const { rotulo, tom } = classificarProjecao(valor, meta);
  const cores = {
    abaixo: styles.forecastAbaixo,
    meta: styles.forecastMeta,
    super: styles.forecastSuper,
    mega: styles.forecastMega,
    neutro: styles.forecastNeutro,
  };

  return (
    <div className={styles.forecast}>
      <div className={styles.forecastHeadline}>
        <span className={styles.forecastCaption}>{encerrado ? "Resultado final" : "Projeção"}</span>
        <strong className={`${styles.forecastLevel} ${cores[tom]}`}>{rotulo}</strong>
      </div>
      {!encerrado && valor !== null && valor !== undefined && Number.isFinite(Number(valor)) && (
        <small className={styles.forecastAmount}>{dinheiro.format(valor)}</small>
      )}
    </div>
  );
}

function PeriodoDetalhe({ periodo, encerrado }) {
  return (
    <article className={styles.periodCard}>
      <div className={styles.periodNameLine}>
        <span>{periodo.nome}</span>
        <b>{textoPercentual(periodo.percentual)} da Meta</b>
      </div>
      <div className={styles.periodTop}>
        <div className={styles.periodSales}>
          <span className={styles.periodMetricCaption}>Vendido</span>
          <strong>{dinheiro.format(periodo.vendido)}</strong>
        </div>
        <div className={styles.periodSummary}>
          <ProjecaoDestaque
            valor={encerrado ? periodo.vendido : periodo.projecao}
            meta={periodo.meta}
            encerrado={encerrado}
          />
        </div>
      </div>
      <Niveis vendido={periodo.vendido} jornada={periodo.jornada} encerrado={encerrado} diasRestantes={periodo.diasRestantes} compacto />
    </article>
  );
}

const corRitmo = (variacao) => variacao === null ? "" : variacao < 0 ? styles.ritmoAbaixo : styles.ritmoAcima;
const textoVariacaoRitmo = (variacao) => variacao === 0 ? "No ritmo necessário" :
  `${textoPercentual(Math.abs(variacao))} ${variacao < 0 ? "abaixo" : "acima"} do necessário`;
const valorRitmo = (numero) => numero === null ? "—" : dinheiro.format(numero);

function StatusRitmo({ ritmo, jornada }) {
  if (ritmo.variacao !== null) return <small className={corRitmo(ritmo.variacao)}>{textoVariacaoRitmo(ritmo.variacao)}</small>;
  return jornada.completa ? <small className={styles.ritmoAcima}>Megameta batida</small> : null;
}

function IndicadoresRitmo({ ritmo, jornada, mesAtual, restantes, carregandoHistorico, turno = false, geral = false }) {
  const unidade = turno ? "turno" : "dia";
  return (
    <>
      {ritmo.realizado !== null && ritmo.necessario > 0 && (
        <div className={styles.ritmoLojaTrilho} aria-hidden="true">
          <span className={ritmo.variacao < 0 ? styles.ritmoBarraAbaixo : styles.ritmoBarraAcima}
            style={{ width: `${Math.min(100, Math.max(0, ritmo.realizado / ritmo.necessario * 100))}%` }} />
        </div>
      )}
      <div className={styles.ritmoLojaValores}>
        <div><span>Média vendida/{unidade}</span><b>{valorRitmo(ritmo.realizado)}</b></div>
        <div><span>{jornada.semMeta ? "Meta não cadastrada" : jornada.completa ? "Meta alcançada" : `${jornada.alvo.nome} necessária/${unidade}`}</span><b>{valorRitmo(ritmo.necessario)}</b></div>
        {mesAtual && restantes > 0 && (
          <div><span>Prevista/{unidade} restante</span><b>{valorRitmo(ritmo.previsto)}</b></div>
        )}
      </div>
      {mesAtual && restantes > 0 && (
        <div className={styles.ritmoLojaPrevisao}>
          {ritmo.pendentes > 0 ? (
            <small>{ritmo.pendentes} {ritmo.pendentes === 1 ? "lançamento pendente" : "lançamentos pendentes"} · previsão indisponível</small>
          ) : ritmo.previsto === null ? (
            <small>Aguardando base de vendas</small>
          ) : (
            <>
              <small>{carregandoHistorico ? "Histórico em carregamento" : turno
                ? ritmo.turnosSazonais > 0 ? geral ? "Ajuste sazonal nas lojas com base" : "Ajuste sazonal aplicado" : "Somente ritmo atual (sem ajuste sazonal)"
                : ritmo.turnosSazonais === 2 ? "Ajuste sazonal nos dois turnos" : ritmo.turnosSazonais === 1 ? "Ajuste sazonal em um turno" : "Somente ritmo atual (sem ajuste sazonal)"}</small>
              {ritmo.variacaoPrevista !== null && (
                <small className={corRitmo(ritmo.variacaoPrevista)}>
                  {ritmo.variacaoPrevista >= 0 ? "Previsão cobre a meta necessária" : `Previsão ${textoVariacaoRitmo(ritmo.variacaoPrevista)}`}
                </small>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

function DetalhesRitmoTurnos({ periodos, mesAtual, carregandoHistorico, geral = false, id }) {
  return (
    <div id={id} className={`${styles.ritmoTurnosGrid} ${geral ? styles.ritmoTurnosGeral : ""}`}>
      {periodos.map((periodo) => (
        <section className={styles.ritmoTurno} key={periodo.nome}>
          <div className={styles.ritmoLojaTopo}>
            <strong>{periodo.nome}</strong>
            <StatusRitmo ritmo={periodo.comparativoRitmo} jornada={periodo.jornada} />
          </div>
          {mesAtual && <small className={styles.ritmoLojasNota}>{periodo.diasRestantes} {periodo.diasRestantes === 1 ? "turno restante" : "turnos restantes"}</small>}
          <IndicadoresRitmo ritmo={periodo.comparativoRitmo} jornada={periodo.jornada}
            mesAtual={mesAtual} restantes={periodo.diasRestantes} carregandoHistorico={carregandoHistorico}
            turno geral={geral} />
        </section>
      ))}
    </div>
  );
}

export default function DashboardEstavelV2({ mes, vendas, metas, lojas, modoRelatorio = false, onAcompanharTurno }) {
  const supabase = useMemo(() => createClient(), []);
  const horarios = useHorariosPeriodos();
  const minutosAtuais = useMinutosAtuais();
  const [historicoAnterior, setHistoricoAnterior] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);
  const [filtroLoja, setFiltroLoja] = useState("geral");
  const [filtroPeriodo, setFiltroPeriodo] = useState("todos");
  const [lojaAberta, setLojaAberta] = useState(null);
  const [cardAberto, setCardAberto] = useState(null);
  const jornadaDetalhesAbertos = cardAberto === "jornada";
  const metaHistoricoAberto = cardAberto === "meta";
  const pontoAtencaoAberto = cardAberto === "atencao";
  const ritmoLojasAberto = cardAberto === "ritmo";
  const [detalheRitmoAberto, setDetalheRitmoAberto] = useState(null);
  const alternarCard = (card) => {
    setDetalheRitmoAberto(null);
    setCardAberto((atual) => alternarCardPainel(atual, card));
  };
  const alternarDetalheRitmo = (detalhe) => setDetalheRitmoAberto((atual) => alternarCardPainel(atual, detalhe));
  const idJornadaDetalhes = useId();
  const idMetaHistorico = useId();
  const idPontoAtencao = useId();
  const idRitmoLojas = useId();

  useEffect(() => {
    let cancelado = false;
    async function carregarHistorico() {
      const [ano, numeroMes] = mes.split("-").map(Number);
      setCarregandoHistorico(true);
      const respostas = await Promise.all([ano - 2, ano - 1].map((anoHistorico) => {
        const intervalo = intervaloMes(anoHistorico, numeroMes);
        return supabase.from("vendas_diarias").select("data,loja_id,periodo,valor_vendido")
          .gte("data", intervalo.inicio).lte("data", intervalo.fim).order("data", { ascending: true });
      }));
      if (cancelado) return;
      setHistoricoAnterior(respostas.flatMap((resposta) => resposta.data || []));
      setCarregandoHistorico(false);
    }
    carregarHistorico();
    return () => { cancelado = true; };
  }, [mes, supabase]);

  const dados = useMemo(() => {
    const [ano, numeroMes] = mes.split("-").map(Number);
    const agora = new Date();
    const minutosAgora = minutosAtuais;
    const fimManha = minutosDoHorario(horarios.manhaFim);
    const fimNoite = Math.max(
      minutosDoHorario(horarios.manhaFim),
      minutosDoHorario(horarios.noiteFim),
    );
    const totalDias = new Date(ano, numeroMes, 0).getDate();
    const mesAtual = ano === agora.getFullYear() && numeroMes === agora.getMonth() + 1;
    const mesPassado = ano < agora.getFullYear() || (ano === agora.getFullYear() && numeroMes < agora.getMonth() + 1);
    const mesFuturo = !mesAtual && !mesPassado;
    const diaCorte = mesAtual ? Math.min(agora.getDate(), totalDias) : mesPassado ? totalDias : 0;
    const contexto = contextoDoMes(mes, agora);
    const periodoMaisAtrasado = encontrarPeriodoMaisAtrasado({
      lojas, metas, vendas, historicos: historicoAnterior, contexto, minutosAgora, fimManha, fimNoite,
    });
    const projetarTurno = (periodo, lojaId = null) => calcularProjecaoTurno({
      vendas, historicos: historicoAnterior, lojas, periodo, lojaId, contexto, minutosAgora,
      fimTurno: periodo === "manha" ? fimManha : fimNoite,
    });
    const diasDepoisHoje = mesAtual ? Math.max(totalDias - diaCorte, 0) : mesFuturo ? totalDias : 0;
    const diasRestantesGeral = mesPassado ? 0 : mesFuturo ? totalDias : diasDepoisHoje + (minutosAgora < fimNoite ? 1 : 0);
    const diasRestantesManha = mesPassado ? 0 : mesFuturo ? totalDias : diasDepoisHoje + (minutosAgora < fimManha ? 1 : 0);
    const diasRestantesNoite = mesPassado ? 0 : mesFuturo ? totalDias : diasDepoisHoje + (minutosAgora < fimNoite ? 1 : 0);

    const dias = Array.from({ length: totalDias }, () => 0);
    const porLoja = new Map();
    const diasLancados = new Set();
    let totalVendido = 0;
    let totalManha = 0;
    let totalNoite = 0;

    lojas.forEach((loja) => porLoja.set(Number(loja.id), { ...loja, vendido: 0, meta: 0, manha: 0, noite: 0, metaManha: 0, metaNoite: 0 }));

    vendas.forEach((venda) => {
      const valor = Number(venda.valor_vendido || 0);
      const dia = diaDaData(venda.data);
      const loja = porLoja.get(Number(venda.loja_id));
      totalVendido += valor;
      diasLancados.add(venda.data);
      if (dia >= 1 && dia <= totalDias) dias[dia - 1] += valor;
      if (venda.periodo === "manha") totalManha += valor;
      if (venda.periodo === "noite") totalNoite += valor;
      if (loja) {
        loja.vendido += valor;
        if (venda.periodo === "manha") loja.manha += valor;
        if (venda.periodo === "noite") loja.noite += valor;
      }
    });

    metas.forEach((metaItem) => {
      const valor = Number(metaItem.valor_meta || 0);
      const loja = porLoja.get(Number(metaItem.loja_id));
      if (!loja) return;
      loja.meta += valor;
      if (metaItem.periodo === "manha") loja.metaManha += valor;
      if (metaItem.periodo === "noite") loja.metaNoite += valor;
    });

    const meta = somar(metas, "valor_meta");
    const supermeta = meta * 1.1;
    const megameta = meta * 1.2;
    const jornada = calcularJornada(totalVendido, meta);
    const previsaoManha = projetarTurno("manha");
    const previsaoNoite = projetarTurno("noite");
    const projecao = somarProjecoes(previsaoManha.valor, previsaoNoite.valor);
    const media = somarProjecoes(previsaoManha.media, previsaoNoite.media);
    const pendentesProjecao = previsaoManha.pendentes + previsaoNoite.pendentes;
    const passoProjecao = projecao !== null && diasDepoisHoje > 0
      ? (projecao - totalVendido) / diasDepoisHoje : 0;
    const necessarioDia = diasRestantesGeral > 0 ? jornada.falta / diasRestantesGeral : 0;
    const metaPorLojaDia = calcularMetaPorLojaDia({
      jornada, vendido: totalVendido, diasRestantes: diasRestantesGeral,
      quantidadeLojas: lojas.length,
    });
    const ritmoPorLojaDia = calcularRitmoPorLojaDia({
      mediaGeral: media, quantidadeLojas: lojas.length, metaPorLojaDia,
    });
    const variacaoMetaPorLojaDia = calcularVariacaoMetaPorLojaDia({
      metaAtual: metaPorLojaDia, jornada, totalDias, quantidadeLojas: lojas.length,
    });
    const auditoriaMetaLojaDia = auditarHistoricoMetaLojaDia({
      mes, lojas, metas, vendas, diaCorte,
      agora, fimManha, fimNoite,
    });
    const historicoMetaLojaDia = gerarHistoricoMetaLojaDia({
      vendas, metaMensal: meta, quantidadeLojas: lojas.length,
      totalDias, diaCorte, mesAtual, diasRestantesAtual: diasRestantesGeral,
      auditoria: auditoriaMetaLojaDia,
    });

    let acumulado = 0;
    const acumuladoGeral = dias.map((valor, indice) => {
      acumulado += valor;
      const dia = indice + 1;
      return {
        realizado: dia <= diaCorte ? acumulado : null,
        projecao: mesAtual && projecao !== null && dia >= diaCorte
          ? dia === diaCorte
            ? totalVendido
            : totalVendido + passoProjecao * (dia - diaCorte)
          : null,
        meta: meta ? (meta / totalDias) * dia : 0,
        supermeta: supermeta ? (supermeta / totalDias) * dia : 0,
        megameta: megameta ? (megameta / totalDias) * dia : 0,
      };
    });

    const criarPeriodo = (nome, vendido, metaPeriodo, diasRestantes, previsao, quantidadeLojas = 1) => {
      const jornadaPeriodo = calcularJornada(vendido, metaPeriodo);
      return {
        nome, vendido, meta: metaPeriodo,
        percentual: porcentagem(vendido, metaPeriodo),
        projecao: previsao.valor,
        jornada: jornadaPeriodo,
        diasRestantes,
        comparativoRitmo: calcularComparativoRitmoTurno({
          jornada: jornadaPeriodo, vendido, turnosRestantes: diasRestantes,
          mesAtual, previsao, quantidadeLojas,
        }),
      };
    };

    const lojasDetalhadas = [...porLoja.values()].map((loja) => {
      const previsaoLojaManha = projetarTurno("manha", loja.id);
      const previsaoLojaNoite = projetarTurno("noite", loja.id);
      const projecaoManha = previsaoLojaManha.valor;
      const projecaoNoite = previsaoLojaNoite.valor;
      const jornadaLoja = calcularJornada(loja.vendido, loja.meta);
      const comparativoRitmo = calcularComparativoRitmoLoja({
        jornada: jornadaLoja, vendido: loja.vendido,
        diasRestantes: diasRestantesGeral, mesAtual,
        previsaoManha: previsaoLojaManha, previsaoNoite: previsaoLojaNoite,
      });
      return {
        ...loja,
        percentual: porcentagem(loja.vendido, loja.meta),
        projecao: somarProjecoes(projecaoManha, projecaoNoite),
        jornada: jornadaLoja,
        comparativoRitmo,
        diasRestantes: diasRestantesGeral,
        periodos: [
          criarPeriodo("Manhã", loja.manha, loja.metaManha, diasRestantesManha, previsaoLojaManha),
          criarPeriodo("Noite", loja.noite, loja.metaNoite, diasRestantesNoite, previsaoLojaNoite),
        ],
      };
    });

    const periodosGeraisRitmo = [
      criarPeriodo("Manhã", somar(lojasDetalhadas, "manha"), somar(lojasDetalhadas, "metaManha"), diasRestantesManha, previsaoManha, lojas.length),
      criarPeriodo("Noite", somar(lojasDetalhadas, "noite"), somar(lojasDetalhadas, "metaNoite"), diasRestantesNoite, previsaoNoite, lojas.length),
    ];

    const ranking = [...lojasDetalhadas].sort((a, b) => b.percentual - a.percentual);
    const nivelProjetado = projecao === null ? "Em formação" : nivelFechado(projecao, meta);
    const maiorGrafico = Math.max(megameta, projecao ?? 0, totalVendido, ...acumuladoGeral.flatMap((item) => [item.realizado || 0, item.projecao || 0, item.megameta || 0]), 1);

    return {
      ano, numeroMes, totalDias, diaCorte, mesAtual, mesPassado, mesFuturo,
      diasRestantes: diasRestantesGeral, diasRestantesManha, diasRestantesNoite,
      diasLancados: diasLancados.size, totalVendido, totalManha, totalNoite,
      meta, supermeta, megameta, jornada, ritmoPorLojaDia, projecao, pendentesProjecao, necessarioDia, metaPorLojaDia, variacaoMetaPorLojaDia,
      historicoMetaLojaDia, auditoriaMetaLojaDia,
      acumuladoGeral, lojasDetalhadas, periodosGeraisRitmo, ranking, nivelProjetado, maiorGrafico,
      periodoMaisAtrasado,
      nivelFechado: nivelFechado(totalVendido, meta),
    };
  }, [mes, vendas, metas, lojas, historicoAnterior, horarios, minutosAtuais]);

  useEffect(() => { setLojaAberta(null); setDetalheRitmoAberto(null); setCardAberto(null); }, [mes]);

  const comparativoHistorico = useMemo(() => {
    const anos = [dados.ano - 2, dados.ano - 1, dados.ano];
    const filtrar = (lista) => lista.filter((venda) => {
      if (diaDaData(venda.data) > dados.diaCorte) return false;
      if (filtroLoja !== "geral" && Number(venda.loja_id) !== Number(filtroLoja)) return false;
      if (filtroPeriodo !== "todos" && venda.periodo !== filtroPeriodo) return false;
      return true;
    });
    return anos.map((anoItem) => {
      const lista = anoItem === dados.ano ? filtrar(vendas) : filtrar(historicoAnterior.filter((venda) => Number(String(venda.data).slice(0, 4)) === anoItem));
      return { ano: anoItem, total: somar(lista) };
    });
  }, [dados.ano, dados.diaCorte, vendas, historicoAnterior, filtroLoja, filtroPeriodo]);

  const insights = useMemo(() => {
    const lista = [];
    const lider = dados.ranking[0];
    const atual = comparativoHistorico.find((item) => item.ano === dados.ano)?.total || 0;
    const anterior = comparativoHistorico.find((item) => item.ano === dados.ano - 1)?.total || 0;
    const variacao = anterior > 0 ? ((atual - anterior) / anterior) * 100 : null;
    const turno = dados.totalManha >= dados.totalNoite ? "manhã" : "noite";
    const turnoValor = Math.max(dados.totalManha, dados.totalNoite);

    if (dados.mesPassado) lista.push(`O mês fechou em ${dados.nivelFechado}.`);
    else if (dados.jornada.completa) lista.push("Meta, Supermeta e Megameta já foram conquistadas no total do mês.");
    else if (dados.meta > 0) lista.push(`Faltam ${dinheiro.format(dados.jornada.falta)} para a ${dados.jornada.alvo.nome}; são ${dinheiro.format(dados.necessarioDia)} por dia restante.`);
    if (lider) lista.push(`${lider.codigo} lidera o ranking com ${textoPercentual(lider.percentual)} da Meta.`);
    if (dados.totalVendido > 0) lista.push(`O turno da ${turno} representa ${textoPercentual((turnoValor / dados.totalVendido) * 100)} das vendas.`);
    if (variacao !== null) lista.push(`${nomesMeses[dados.numeroMes - 1]} está ${textoPercentual(Math.abs(variacao))} ${variacao >= 0 ? "acima" : "abaixo"} do mesmo período de ${dados.ano - 1}.`);
    return lista;
  }, [dados, comparativoHistorico]);

  const maximoLojas = Math.max(...dados.lojasDetalhadas.flatMap((loja) => [loja.vendido, loja.jornada.alvo.valor, loja.projecao ?? 0]), 1);
  const maximoPeriodos = Math.max(...dados.lojasDetalhadas.flatMap((loja) => [loja.manha, loja.noite]), 1);
  const maximoHistorico = Math.max(...comparativoHistorico.map((item) => item.total), 1);

  const tituloJornada = dados.mesPassado
    ? `Fechou em ${dados.nivelFechado}`
    : dados.jornada.completa
      ? "Megameta conquistada"
      : `Rumo à ${dados.jornada.alvo.nome}`;

  const pontoAtencao = dados.periodoMaisAtrasado;
  const temAtraso = pontoAtencao.status === "atrasado";
  const resumoPontoAtencao = temAtraso
    ? `${pontoAtencao.loja.codigo || pontoAtencao.loja.nome} · ${pontoAtencao.periodo === "manha" ? "Manhã" : "Noite"}`
    : pontoAtencao.status === "em-dia"
      ? "Sem atrasos"
      : pontoAtencao.status === "sem-metas"
        ? "Sem metas"
        : pontoAtencao.status === "sem-dados"
          ? "Sem dados"
          : "Aguardando registros";
  const detalhePontoAtencao = temAtraso
    ? `↓ ${textoPercentual(pontoAtencao.atrasoPercentual)} abaixo do esperado`
    : pontoAtencao.status === "em-dia"
      ? "Nenhum atraso identificado"
      : "Consulte os detalhes";

  return (
    <section className={styles.dashboard}>
      <article className={styles.hero}>
        <div className={styles.heroTop}>
          <div>
            <p className={styles.eyebrow}>Jornada do mês</p>
            <h2>{tituloJornada}</h2>
          </div>
          <button
            type="button"
            className={styles.jornadaToggle}
            aria-label={jornadaDetalhesAbertos ? "Recolher detalhes das metas" : "Mostrar detalhes das metas"}
            title={jornadaDetalhesAbertos ? "Recolher detalhes das metas" : "Mostrar detalhes das metas"}
            aria-expanded={jornadaDetalhesAbertos}
            aria-controls={idJornadaDetalhes}
            onClick={() => alternarCard("jornada")}
          >
            <SinalExpandir aberto={jornadaDetalhesAbertos} />
          </button>
        </div>
        <div className={styles.activeGoal}>
          <div className={styles.activeGoalHeader}>
            <strong>{dados.mesPassado ? "Resultado final" : dados.jornada.alvo.nome}</strong>
            <b>Total vendido {dinheiro.format(dados.totalVendido)}<span className={styles.activeGoalStatusDesktop}> · {dados.mesPassado ? dados.nivelFechado : dados.jornada.completa ? "Conquistada" : `Faltam ${dinheiro.format(dados.jornada.falta)}`}</span></b>
          </div>
          <div className={styles.activeTrack}><span style={{ width: `${dados.jornada.progresso}%` }} /></div>
          <small>{dados.mesPassado ? `${textoPercentual(porcentagem(dados.totalVendido, dados.meta))} da Meta` : `${textoPercentual(dados.jornada.progresso)} desta etapa`}<span className={styles.activeGoalStatusMobile}>{dados.mesPassado ? dados.nivelFechado : dados.jornada.completa ? "Conquistada" : `Faltam ${dinheiro.format(dados.jornada.falta)}`}</span></small>
        </div>
        {jornadaDetalhesAbertos && (
          <div id={idJornadaDetalhes}>
            <Niveis vendido={dados.totalVendido} jornada={dados.jornada} encerrado={dados.mesPassado} diasRestantes={dados.diasRestantes} quantidadeLojas={Math.max(lojas.length, 1)} />
          </div>
        )}
      </article>

      <div className={`${styles.kpiGrid} ${modoRelatorio ? styles.kpiGridRelatorio : ""}`}>
        <article className={styles.kpi}>
          <span>{dados.mesPassado ? "Resultado final" : "Projeção"}</span>
          <strong>{dados.mesPassado ? dados.nivelFechado : dados.projecao === null ? "—" : dinheiro.format(dados.projecao)}</strong>
          <small className={!dados.mesPassado && dados.projecao !== null ? styles.projecaoLegenda : undefined}>
            {dados.mesPassado
              ? dinheiro.format(dados.totalVendido)
              : dados.projecao === null
                ? "Aguardando vendas lançadas"
                : (
                  <>
                    Fechamento projetado:{" "}
                    <b className={dados.nivelProjetado === "abaixo da Meta" ? styles.projecaoAbaixo : styles.projecaoAcima}>
                      {dados.nivelProjetado}
                    </b>
                  </>
                )}
          </small>
          {!dados.mesPassado && dados.pendentesProjecao > 0 && (
            <small>
              {dados.pendentesProjecao} lançamentos encerrados ainda pendentes.
            </small>
          )}
        </article>
        {dados.mesPassado ? (
          <button type="button" className={`${styles.kpi} ${styles.metaKpiBotao}`} onClick={() => alternarCard("meta")} aria-expanded={metaHistoricoAberto} aria-controls={metaHistoricoAberto ? idMetaHistorico : undefined} title={metaHistoricoAberto ? "Recolher histórico da meta diária" : "Abrir histórico da meta diária"}>
            <div className={styles.metaKpiCabecalho}><span>Fechamento</span><SinalExpandir aberto={metaHistoricoAberto} /></div>
            <strong>{dados.nivelFechado}</strong>
            <small>Mês encerrado</small>
          </button>
        ) : (
          <button type="button" className={`${styles.kpi} ${styles.metaKpiBotao}`} onClick={() => alternarCard("meta")} aria-expanded={metaHistoricoAberto} aria-controls={metaHistoricoAberto ? idMetaHistorico : undefined} title={metaHistoricoAberto ? "Recolher histórico da meta diária" : "Abrir histórico da meta diária"}>
            <div className={styles.metaKpiCabecalho}><span>{dados.jornada.completa ? "Jornada concluída" : `${dados.jornada.alvo.nome} por loja/dia`}</span><SinalExpandir aberto={metaHistoricoAberto} /></div>
            <div className={styles.metaKpiLinha}>
              <div className={styles.metaKpiValor}>
                <strong>
                  {dados.jornada.completa
                    ? "Megameta batida"
                    : dados.metaPorLojaDia === null
                      ? "—"
                      : dinheiro.format(dados.metaPorLojaDia)}
                </strong>
                <small className={styles.metaKpiDias}>
                  {dados.jornada.completa
                    ? "Todas as metas conquistadas"
                    : dados.jornada.semMeta
                      ? "Sem meta cadastrada"
                      : dados.diasRestantes === 0
                        ? "Sem dias restantes"
                        : dados.diasRestantes === 1 ? "1 dia restante" : `${dados.diasRestantes} dias restantes`}
                </small>
              </div>
              {dados.variacaoMetaPorLojaDia !== null && (
                <div
                  className={styles.metaKpiComparativo}
                  title="Variação da meta ajustada por loja/dia em relação à meta fixa do mesmo nível"
                  aria-label={`Meta por loja e dia ${
                    dados.variacaoMetaPorLojaDia > 0 ? "acima" : dados.variacaoMetaPorLojaDia < 0 ? "abaixo" : "igual"
                  } à meta fixa em ${textoPercentual(Math.abs(dados.variacaoMetaPorLojaDia))}`}
                >
                  <span className={`${styles.metaKpiIndicador} ${
                    dados.variacaoMetaPorLojaDia > 0
                      ? styles.metaKpiAcima
                      : dados.variacaoMetaPorLojaDia < 0
                        ? styles.metaKpiAbaixo
                        : styles.metaKpiIgual
                  }`}>
                    {dados.variacaoMetaPorLojaDia > 0 ? "↑" : dados.variacaoMetaPorLojaDia < 0 ? "↓" : "→"}{" "}
                    {textoPercentual(Math.abs(dados.variacaoMetaPorLojaDia))}
                  </span>
                  <small className={styles.metaKpiReferencia}>meta fixa</small>
                </div>
              )}
            </div>
          </button>
        )}
        <button type="button" className={`${styles.kpi} ${styles.metaKpiBotao}`}
          onClick={() => alternarCard("ritmo")}
          aria-expanded={ritmoLojasAberto}
          aria-controls={ritmoLojasAberto ? idRitmoLojas : undefined}
          title={ritmoLojasAberto ? "Recolher comparativo diário por loja" : "Abrir comparativo diário por loja"}>
          <div className={styles.metaKpiCabecalho}>
            <span>Média diária por loja</span><SinalExpandir aberto={ritmoLojasAberto} />
          </div>
          <strong>{dados.ritmoPorLojaDia.valor === null ? "—" : dinheiro.format(dados.ritmoPorLojaDia.valor)}</strong>
          {dados.ritmoPorLojaDia.variacao !== null ? (
            <small className={dados.ritmoPorLojaDia.variacao < 0 ? styles.projecaoAbaixo : styles.projecaoAcima}>
              {dados.ritmoPorLojaDia.variacao === 0
                ? "No ritmo necessário"
                : `${dados.ritmoPorLojaDia.variacao < 0 ? "↓" : "↑"} ${textoPercentual(Math.abs(dados.ritmoPorLojaDia.variacao))} ${dados.ritmoPorLojaDia.variacao < 0 ? "abaixo" : "acima"} do necessário`}
            </small>
          ) : (
            <small>{dados.ritmoPorLojaDia.valor === null ? "Aguardando lançamentos" : `${dados.diasLancados} dias com lançamento`}</small>
          )}
        </button>
        {!modoRelatorio && (
          <button
            type="button"
            className={`${styles.kpi} ${styles.metaKpiBotao} ${styles.atencaoKpi}`}
            aria-expanded={pontoAtencaoAberto}
            aria-controls={pontoAtencaoAberto ? idPontoAtencao : undefined}
            title={pontoAtencaoAberto ? "Recolher ponto de atenção" : "Abrir ponto de atenção"}
            onClick={() => alternarCard("atencao")}
          >
            <div className={styles.metaKpiCabecalho}>
              <span>Ponto de atenção</span>
              <SinalExpandir aberto={pontoAtencaoAberto} />
            </div>
            <strong className={styles.atencaoKpiValor}>{resumoPontoAtencao}</strong>
            <small className={temAtraso ? styles.atencaoKpiAtraso : undefined}>{detalhePontoAtencao}</small>
          </button>
        )}
      </div>
      {metaHistoricoAberto && (
        <article id={idMetaHistorico} className={`${styles.card} ${styles.metaHistoricoCard}`}>
          <HistoricoMetaLojaDia historico={dados.historicoMetaLojaDia} auditoria={dados.auditoriaMetaLojaDia} mes={mes} mesAtual={dados.mesAtual} />
        </article>
      )}

      {ritmoLojasAberto && (
        <article id={idRitmoLojas} className={`${styles.card} ${styles.ritmoLojasCard}`} aria-label="Comparativo diário por loja">
          <div className={styles.sectionHeader}>
            <h2>Comparativo de desempenho</h2>
          </div>
          {dados.mesAtual && dados.diasRestantes > 0 && (
            <p className={styles.ritmoLojasNota}>
              Previsão sazonal de vendas · {dados.diasRestantes} {dados.diasRestantes === 1 ? "dia restante" : "dias restantes"}
              {carregandoHistorico ? " · Carregando histórico…" : ""}
            </p>
          )}
          <section className={styles.ritmoGeral}>
            <button type="button" className={styles.ritmoDetalheBotao}
              aria-expanded={detalheRitmoAberto === "geral"}
              aria-controls={detalheRitmoAberto === "geral" ? `${idRitmoLojas}-geral` : undefined}
              onClick={() => alternarDetalheRitmo("geral")}>
              <span className={styles.ritmoDetalheTitulo}>
                <strong>Geral por turno</strong>
                <small>Média por loja / turno</small>
              </span>
              <SinalExpandir aberto={detalheRitmoAberto === "geral"} />
            </button>
            {detalheRitmoAberto === "geral" && (
              <DetalhesRitmoTurnos id={`${idRitmoLojas}-geral`} periodos={dados.periodosGeraisRitmo}
                mesAtual={dados.mesAtual} carregandoHistorico={carregandoHistorico} geral />
            )}
          </section>
          <div className={styles.ritmoLojasGrid}>
            {dados.lojasDetalhadas.map((loja) => {
              const ritmo = loja.comparativoRitmo;
              const detalhe = `loja-${loja.id}`;
              const aberto = detalheRitmoAberto === detalhe;
              const idTurnos = `${idRitmoLojas}-${detalhe}`;
              return (
                <section className={styles.ritmoLoja} key={loja.id}>
                  <button type="button" className={styles.ritmoDetalheBotao}
                    aria-expanded={aberto} aria-controls={aberto ? idTurnos : undefined}
                    aria-label={`${aberto ? "Recolher" : "Mostrar"} turnos de ${loja.nome}`}
                    onClick={() => alternarDetalheRitmo(detalhe)}>
                    <span className={styles.ritmoDetalheTitulo}>
                      <strong>{loja.nome}</strong>
                      <StatusRitmo ritmo={ritmo} jornada={loja.jornada} />
                    </span>
                    <SinalExpandir aberto={aberto} />
                  </button>
                  <IndicadoresRitmo ritmo={ritmo} jornada={loja.jornada} mesAtual={dados.mesAtual}
                    restantes={dados.diasRestantes} carregandoHistorico={carregandoHistorico} />
                  {aberto && (
                    <DetalhesRitmoTurnos id={idTurnos} periodos={loja.periodos}
                      mesAtual={dados.mesAtual} carregandoHistorico={carregandoHistorico} />
                  )}
                </section>
              );
            })}
          </div>
          {dados.mesAtual && dados.diasRestantes > 0 && (
            <small className={styles.ritmoLojasNota}>A previsão usa o saldo estimado de vendas por loja e turno, com ajuste sazonal dos mesmos meses dos dois anos anteriores quando há base completa. Não altera as vendas realizadas nem é garantia de resultado.</small>
          )}
        </article>
      )}

      {(modoRelatorio || pontoAtencaoAberto) && (
        <article id={idPontoAtencao} className={`${styles.card} ${styles.periodoAlerta}`} aria-label="Comparativo de desempenho entre lojas e períodos">
          <div className={styles.periodoAlertaTopo}>
            <div>
              <p className={styles.eyebrow}>Ponto de atenção</p>
              <h2>Menor desempenho</h2>
              <small className={styles.periodoAlertaBase}>Comparativo entre todas as lojas e períodos</small>
            </div>
          </div>
          {dados.periodoMaisAtrasado.status === "atrasado" ? (
            <>
              <div className={styles.periodoAlertaPrincipal}>
                <strong>
                  {dados.periodoMaisAtrasado.loja.codigo || dados.periodoMaisAtrasado.loja.nome}
                  {" · "}
                  {dados.periodoMaisAtrasado.periodo === "manha" ? "Manhã" : "Noite"}
                </strong>
                <b>{textoPercentual(dados.periodoMaisAtrasado.atrasoPercentual)} abaixo do esperado</b>
              </div>
              <div className={styles.periodoAlertaValores}>
                <div><span>Meta acumulada</span><strong>{dinheiro.format(dados.periodoMaisAtrasado.esperado)}</strong></div>
                <div><span>Vendido</span><strong>{dinheiro.format(dados.periodoMaisAtrasado.vendido)}</strong></div>
                <div><span>Diferença</span><strong className={styles.periodoAlertaDeficit}>−{dinheiro.format(dados.periodoMaisAtrasado.atraso)}</strong></div>
              </div>
              <small className={styles.periodoAlertaBase}>
                Até {String(dados.periodoMaisAtrasado.dia).padStart(2, "0")}/{String(dados.periodoMaisAtrasado.mes).padStart(2, "0")}
                {" · "}
                {dados.periodoMaisAtrasado.diasAnalisados} {dados.periodoMaisAtrasado.diasAnalisados === 1 ? "dia completo" : "dias completos"} do período
              </small>
              {dados.mesAtual && (
                <div className={styles.periodoAlertaProjecao}>
                  <h3>
                    Projeção · {dados.periodoMaisAtrasado.loja.codigo || dados.periodoMaisAtrasado.loja.nome}
                    {" · "}
                    {dados.periodoMaisAtrasado.periodo === "manha" ? "Manhã" : "Noite"}
                  </h3>
                  <strong className={`${styles.periodoAlertaProjecaoDestaque} ${dados.periodoMaisAtrasado.percentualProjetado < 100 ? styles.periodoAlertaProjecaoAbaixo : ""}`}>
                    {textoNivelProjetado(dados.periodoMaisAtrasado.percentualProjetado)}
                  </strong>
                  <div className={styles.periodoAlertaProjecaoDetalhes}>
                    <small>
                      {dados.periodoMaisAtrasado.projecao === null ? "—" : dinheiro.format(dados.periodoMaisAtrasado.projecao)} · {dados.periodoMaisAtrasado.percentualProjetado === null ? "sem estimativa" : `${textoPercentual(dados.periodoMaisAtrasado.percentualProjetado)} da meta mensal`}
                    </small>
                    {dados.periodoMaisAtrasado.faltaProjetada > 0 && (
                      <small>
                        Faltariam {dinheiro.format(dados.periodoMaisAtrasado.faltaProjetada)}
                        {dados.periodoMaisAtrasado.adicionalPorPeriodoRestante !== null &&
                          ` · +${dinheiro.format(dados.periodoMaisAtrasado.adicionalPorPeriodoRestante)}/${dados.periodoMaisAtrasado.periodo === "manha" ? "manhã" : "noite"} restante`}
                      </small>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className={styles.periodoAlertaVazio}>
              {dados.periodoMaisAtrasado.status === "em-dia"
                ? "Nenhum período abaixo da meta acumulada."
                : dados.periodoMaisAtrasado.status === "sem-metas"
                  ? "Cadastre as metas de todas as lojas e períodos para comparar."
                  : dados.periodoMaisAtrasado.status === "sem-dados"
                    ? "A comparação estará disponível após o início do mês."
                    : "Aguardando lançamentos de períodos encerrados."}
            </p>
          )}
          {dados.mesAtual && Array.isArray(dados.periodoMaisAtrasado.abaixoDaMetaAcumulada) && (
            <section className={styles.periodoAlertaLista} aria-label="Lojas por turno abaixo da meta acumulada">
              <div className={styles.periodoAlertaListaTopo}>
                <h3>Atenção nos períodos</h3>
                <small>Abaixo da meta acumulada até os turnos concluídos:</small>
              </div>
              {["manha", "noite"].map((periodo) => {
                const emRisco = dados.periodoMaisAtrasado.abaixoDaMetaAcumulada
                  .filter((item) => item.periodo === periodo);
                return (
                  <div className={styles.periodoAlertaListaLinha} key={periodo}>
                    <strong>{periodo === "manha" ? "Manhã" : "Noite"}</strong>
                    <div className={styles.periodoAlertaListaLojas}>
                      {emRisco.length ? emRisco.map((item) => (
                        <span className={styles.periodoAlertaListaLoja} key={item.loja.id} aria-label={`${item.loja.nome || item.loja.codigo}: ${textoPercentual(item.atrasoPercentual)} abaixo da meta acumulada`}>
                          <span title={item.loja.nome || item.loja.codigo}>{item.loja.codigo || (item.loja.nome || "").trim().split(/\s+/).map((palavra) => palavra[0]).join("").toUpperCase()}</span>
                          <b>↓ {textoPercentual(item.atrasoPercentual)}</b>
                        </span>
                      )) : (
                        <small className={styles.periodoAlertaListaVazia}>Nenhuma loja abaixo da meta acumulada</small>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </article>
      )}

      {!modoRelatorio && onAcompanharTurno && (
        <button type="button" className="turn-access-button" style={{ width: "100%" }}
          data-acompanhamento-botao onClick={onAcompanharTurno}>
          Acompanhar turno <span aria-hidden="true">›</span>
        </button>
      )}

      <div
        id={modoRelatorio ? "relatorio-turnos-antes-pa" : "painel-turnos-antes-pa"}
        className={styles.turnosSlot}
      />
      <article className={styles.card}>
        <div className={styles.sectionHeader}><div><p className={styles.eyebrow}>Ranking interativo</p><h2>Toque na loja para abrir os detalhes</h2></div></div>
        <div className={styles.rankList}>
          {dados.ranking.map((loja, indice) => {
            const aberta = Number(lojaAberta) === Number(loja.id);
            const resultadoLoja = nivelFechado(loja.vendido, loja.meta);
            return (
              <div className={styles.rankWrapper} key={loja.id}>
                <button type="button" className={`${styles.rankButton} ${aberta ? styles.rankButtonOpen : ""}`} onClick={() => setLojaAberta(aberta ? null : loja.id)} aria-expanded={aberta} aria-label={`${aberta ? "Recolher" : "Abrir"} detalhes de ${loja.nome}`}>
                  <span className={styles.rankNumber}>{indice + 1}</span>
                  <span className={styles.rankName}><strong>{loja.codigo} — {loja.nome}</strong><small>{dados.mesPassado ? `Fechou em ${resultadoLoja}` : loja.jornada.completa ? "Megameta batida" : `Próximo nível: ${loja.jornada.alvo.nome}`}</small></span>
                  <b>{textoPercentual(loja.percentual)}</b><SinalExpandir aberto={aberta} />
                </button>
                {aberta && (
                  <div className={styles.rankDetails}>
                    <div className={styles.storeOverview}>
                      <div className={styles.storeSold}><span>Vendido</span><strong className={styles.storeSoldAmount}>{dinheiro.format(loja.vendido)}</strong></div>
                      <div className={styles.storeProjection}>
                        <ProjecaoDestaque
                          valor={dados.mesPassado ? loja.vendido : loja.projecao}
                          meta={loja.meta}
                          encerrado={dados.mesPassado}
                        />
                      </div>
                    </div>
                    <Niveis vendido={loja.vendido} jornada={loja.jornada} encerrado={dados.mesPassado} diasRestantes={loja.diasRestantes} />
                    <div className={styles.periodGrid}>{loja.periodos.map((periodo) => <PeriodoDetalhe periodo={periodo} encerrado={dados.mesPassado} key={periodo.nome} />)}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </article>


      <article className={styles.card}>
        <div className={styles.sectionHeader}><div><p className={styles.eyebrow}>Evolução acumulada</p><h2>Realizado, projeção e rotas de meta</h2></div></div>
        <GraficoAcumulado dados={dados.acumuladoGeral} maximo={dados.maiorGrafico} />
      </article>

      <div className={styles.twoColumns}>
        <article className={styles.card}>
          <div className={styles.sectionHeader}><div><p className={styles.eyebrow}>Comparativo das lojas</p><h2>{dados.mesPassado ? "Resultado final por loja" : "Vendido, próximo nível e projeção"}</h2></div></div>
          <div className={styles.barList}>
            {dados.ranking.map((loja) => (
              <div className={styles.barGroup} key={loja.id}>
                <div className={styles.barTitle}><strong>{loja.codigo}</strong><span>{dados.mesPassado ? `Fechou em ${nivelFechado(loja.vendido, loja.meta)}` : loja.jornada.completa ? "Megameta batida" : `Próximo: ${loja.jornada.alvo.nome}`}</span></div>
                <div className={styles.barRow}><span>Vendido</span><div className={styles.barTrack}><div className={styles.barFill} style={{ width: larguraBarra(loja.vendido, maximoLojas) }} /></div><b>{compacto.format(loja.vendido)}</b></div>
                <div className={styles.barRow}><span>{dados.mesPassado ? "Meta" : loja.jornada.alvo.nome}</span><div className={styles.barTrack}><div className={styles.barFillMeta} style={{ width: larguraBarra(dados.mesPassado ? loja.meta : loja.jornada.alvo.valor, maximoLojas) }} /></div><b>{compacto.format(dados.mesPassado ? loja.meta : loja.jornada.alvo.valor)}</b></div>
                {!dados.mesPassado && loja.projecao !== null && <div className={styles.barRow}><span>Projeção</span><div className={styles.barTrack}><div className={styles.barFillProjection} style={{ width: larguraBarra(loja.projecao, maximoLojas) }} /></div><b>{compacto.format(loja.projecao)}</b></div>}
              </div>
            ))}
          </div>
        </article>

        <article className={styles.card}>
          <div className={styles.sectionHeader}><div><p className={styles.eyebrow}>Períodos</p><h2>Manhã × noite por loja</h2></div></div>
          <div className={styles.barList}>
            {dados.ranking.map((loja) => (
              <div className={styles.barGroup} key={loja.id}>
                <div className={styles.barTitle}><strong>{loja.codigo}</strong><span>{dinheiro.format(loja.vendido)}</span></div>
                <div className={styles.barRow}><span>Manhã</span><div className={styles.barTrack}><div className={styles.barFillMorning} style={{ width: larguraBarra(loja.manha, maximoPeriodos) }} /></div><b>{compacto.format(loja.manha)}</b></div>
                <div className={styles.barRow}><span>Noite</span><div className={styles.barTrack}><div className={styles.barFillNight} style={{ width: larguraBarra(loja.noite, maximoPeriodos) }} /></div><b>{compacto.format(loja.noite)}</b></div>
              </div>
            ))}
          </div>
        </article>
      </div>

      <ResumoPADashboard mes={mes} />
      <div id="painel-inteligencia-antes-roteiro" className={styles.inteligenciaSlot} />
      <div id="painel-roteiro-apos-pa" className={styles.roteiroSlot} />
      <div className={styles.twoColumns}>
        <article className={styles.card}>
          <div className={styles.sectionHeader}>
            <div><p className={styles.eyebrow}>Comparativo histórico</p><h2>Mesmo mês, até o mesmo dia</h2></div>
            <div className={styles.filters}>
              <select value={filtroLoja} onChange={(evento) => setFiltroLoja(evento.target.value)} aria-label="Filtrar loja"><option value="geral">Todas as lojas</option>{lojas.map((loja) => <option value={loja.id} key={loja.id}>{loja.codigo}</option>)}</select>
              <select value={filtroPeriodo} onChange={(evento) => setFiltroPeriodo(evento.target.value)} aria-label="Filtrar período"><option value="todos">Todos os períodos</option><option value="manha">Manhã</option><option value="noite">Noite</option></select>
            </div>
          </div>
          {carregandoHistorico ? <p className={styles.loading}>Carregando comparação histórica...</p> : <div className={styles.barList}>{comparativoHistorico.map((item) => <div className={styles.barRow} key={item.ano}><strong>{item.ano}</strong><div className={styles.barTrack}><div className={styles.barFillHistory} style={{ width: larguraBarra(item.total, maximoHistorico) }} /></div><b>{compacto.format(item.total)}</b></div>)}</div>}
        </article>

        <article className={styles.card}>
          <div className={styles.sectionHeader}><div><p className={styles.eyebrow}>Insights automáticos</p><h2>O que merece atenção</h2></div></div>
          <div className={styles.insights}>{insights.length ? insights.map((insight, indice) => <p key={`${indice}-${insight}`}>{insight}</p>) : <p>Preencha metas e lançamentos para gerar os insights.</p>}</div>
        </article>
      </div>
    </section>
  );
}

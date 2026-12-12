"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DashboardEstavel from "@/components/DashboardEstavel";
import RankingAnual from "@/components/RankingAnual";
import ManualUsuario from "@/components/ManualUsuario";
import SinalExpandir from "@/components/SinalExpandir";
import PAVendedoras from "@/components/PAVendedoras";
import MetasImpressao from "@/components/MetasImpressao";
import AcompanhamentoTurno from "@/components/AcompanhamentoTurno";
import ComparativoLancamentos from "@/components/ComparativoLancamentos";
import ConferenciaAthos from "@/components/ConferenciaAthos";
import { createClient } from "@/lib/supabase/client";
import { RECOVERY_URL } from "@/lib/recuperacao.mjs";
import {
  formatarTempoEspera,
  limparRateLimitAuth,
  obterBloqueioRateLimitAuth,
  registrarFalhaRateLimitAuth,
  validarSenhaSegura,
} from "@/lib/authRateLimit.mjs";

const dinheiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const periodos = ["manha", "noite"];

function inicioMes(valor) {
  return `${valor}-01`;
}

function fimMes(valor) {
  const [ano, mes] = valor.split("-").map(Number);
  return `${ano}-${String(mes).padStart(2, "0")}-${String(
    new Date(ano, mes, 0).getDate()
  ).padStart(2, "0")}`;
}

function hojeLocal() {
  const data = new Date();
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(data.getDate()).padStart(2, "0")}`;
}

function dataLocal(ano, mes, dia) {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(
    2,
    "0"
  )}`;
}

function valorParaEdicao(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function interpretarValor(valor) {
  const texto = String(valor ?? "").trim();
  if (!texto) return Number.NaN;
  if (texto.includes(",")) {
    return Number(texto.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(texto)) {
    return Number(texto.replace(/\./g, ""));
  }
  return Number(texto);
}

export default function LiderMetas({ telaInicial = "painel" }) {
  const supabase = useMemo(() => createClient(), []);
  const carregamentoId = useRef(0);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [sessao, setSessao] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [tela, setTela] = useState(telaInicial);
  const [alvoAjuda, setAlvoAjuda] = useState(null);
  const [vendedorasAberta, setVendedorasAberta] = useState(false);

  useEffect(() => {
    function aoAlternarVendedoras(evento) {
      setVendedorasAberta(Boolean(evento.detail?.aberta));
    }

    document.addEventListener("lider-metas:vendedoras", aoAlternarVendedoras);
    return () => document.removeEventListener("lider-metas:vendedoras", aoAlternarVendedoras);
  }, []);

  const abaAtiva = (nome) => !vendedorasAberta && tela === nome;

  useEffect(() => {
    function restaurarAcompanhamento() {
      setMes(hojeLocal().slice(0, 7));
      setTela("acompanhamento");
    }

    window.addEventListener("lider-metas:restaurar-acompanhamento", restaurarAcompanhamento);
    return () => window.removeEventListener("lider-metas:restaurar-acompanhamento", restaurarAcompanhamento);
  }, []);

  useEffect(() => {
    function localizarRodape() {
      setAlvoAjuda(document.querySelector("[data-app-help-target]"));
    }
    localizarRodape();
    const observador = new MutationObserver(localizarRodape);
    observador.observe(document.body, { childList: true });
    return () => observador.disconnect();
  }, []);
  const [mensagem, setMensagem] = useState("");
  const [mes, setMes] = useState(hojeLocal().slice(0, 7));
  const [lojas, setLojas] = useState([]);
  const [vendas, setVendas] = useState([]);
  const [metas, setMetas] = useState([]);
  const [mesFechadoVendas, setMesFechadoVendas] = useState(false);
  const [salvandoFechamento, setSalvandoFechamento] = useState(false);
  const [login, setLogin] = useState({ nome: "", email: "", senha: "" });
  const [modoCadastro, setModoCadastro] = useState(false);
  const [processandoAuth, setProcessandoAuth] = useState(false);
  const [modalVendaAberto, setModalVendaAberto] = useState(false);
  const [modalMetaAberto, setModalMetaAberto] = useState(false);
  const [lancamento, setLancamento] = useState({
    data: hojeLocal(),
    loja_id: "",
    periodo: "manha",
    valor: "",
    observacao: "",
  });
  const [metaForm, setMetaForm] = useState({
    loja_id: "",
    periodo: "manha",
    valor: "",
  });

  useEffect(() => {
    async function iniciar() {
      const { data } = await supabase.auth.getSession();
      setSessao(data.session);
      if (data.session) await carregarPerfil(data.session.user.id);
      setCarregando(false);
    }

    iniciar();

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (_evento, novaSessao) => {
        setSessao(novaSessao);
        if (novaSessao) await carregarPerfil(novaSessao.user.id);
        else setPerfil(null);
      }
    );

    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (perfil?.ativo) carregarDados();
  }, [perfil, mes]);

  // Reconsulta o histórico ao entrar no acompanhamento e ao voltar ao app.
  useEffect(() => {
    if (tela !== "acompanhamento" || !perfil?.ativo) return undefined;
    let ativo = true;

    async function atualizarHistorico() {
      const mesCarregado = mes;
      const { data, error } = await supabase
        .from("vendas_diarias")
        .select("data,loja_id,periodo,valor_vendido")
        .gte("data", inicioMes(mesCarregado))
        .lte("data", fimMes(mesCarregado))
        .order("data", { ascending: true });
      if (!ativo) return;
      if (error) setMensagem("Não foi possível atualizar o histórico de vendas.");
      else setVendas(data || []);
    }

    function aoRetornar() {
      if (document.visibilityState === "visible") atualizarHistorico();
    }

    atualizarHistorico();
    document.addEventListener("visibilitychange", aoRetornar);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", aoRetornar);
    };
  }, [tela, perfil?.ativo, mes, supabase]);

  useEffect(() => {
    if (!modalVendaAberto && !modalMetaAberto) return undefined;

    function fecharComEsc(evento) {
      if (evento.key !== "Escape") return;
      setModalVendaAberto(false);
      setModalMetaAberto(false);
    }

    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", fecharComEsc);

    return () => {
      document.body.style.overflow = overflowAnterior;
      window.removeEventListener("keydown", fecharComEsc);
    };
  }, [modalVendaAberto, modalMetaAberto]);

  async function carregarPerfil(id) {
    const { data, error } = await supabase
      .from("perfis")
      .select("*")
      .eq("id", id)
      .single();

    if (error) setMensagem(error.message);
    setPerfil(data);
  }

  async function carregarDados() {
    const idRequisicao = ++carregamentoId.current;
    const mesCarregado = mes;

    setCarregando(true);
    setVendas([]);
    setMetas([]);
    setMesFechadoVendas(false);

    const [lojasResp, vendasResp, metasResp] = await Promise.all([
      supabase.from("lojas").select("*").eq("ativa", true).order("ordem"),
      supabase
        .from("vendas_diarias")
        .select("*")
        .gte("data", inicioMes(mesCarregado))
        .lte("data", fimMes(mesCarregado))
        .order("data", { ascending: true }),
      supabase
        .from("metas_mensais")
        .select("*")
        .eq("mes", inicioMes(mesCarregado)),
    ]);

    if (idRequisicao !== carregamentoId.current) return;

    const erro = lojasResp.error || vendasResp.error || metasResp.error;
    if (erro) setMensagem(erro.message);

    const lojasCarregadas = lojasResp.data || [];
    setLojas(lojasCarregadas);
    setVendas(vendasResp.data || []);
    setMetas(metasResp.data || []);

    const fechamentoResp = await supabase
      .from("fechamentos_vendas")
      .select("mes")
      .eq("mes", inicioMes(mesCarregado))
      .maybeSingle();

    if (idRequisicao !== carregamentoId.current) return;
    if (!fechamentoResp.error) {
      setMesFechadoVendas(Boolean(fechamentoResp.data));
    }

    setLancamento((atual) => ({
      ...atual,
      loja_id: atual.loja_id || lojasCarregadas[0]?.id || "",
    }));
    setMetaForm((atual) => ({
      ...atual,
      loja_id: atual.loja_id || lojasCarregadas[0]?.id || "",
    }));
    setCarregando(false);
  }

  async function entrar(evento) {
    evento.preventDefault();
    if (processandoAuth) return;
    setMensagem("");

    const email = login.email.trim().toLowerCase();
    const acao = modoCadastro ? "cadastro" : "login";
    const msBloqueio = obterBloqueioRateLimitAuth(acao, email);

    if (msBloqueio > 0) {
      setMensagem(`Muitas tentativas. Tente novamente em ${formatarTempoEspera(msBloqueio)}.`);
      return;
    }

    if (modoCadastro) {
      const erroSenha = validarSenhaSegura(login.senha);
      if (erroSenha) {
        setMensagem(erroSenha);
        return;
      }

      setProcessandoAuth(true);
      const { error } = await supabase.auth.signUp({
        email,
        password: login.senha,
        options: { data: { nome: login.nome.trim() } },
      });

      if (error) {
        const limite = registrarFalhaRateLimitAuth("cadastro", email);
        setMensagem(
          limite.bloqueadoAte
            ? `Muitas tentativas de cadastro. Tente novamente em ${formatarTempoEspera(limite.bloqueadoAte - Date.now())}.`
            : error.message
        );
        setProcessandoAuth(false);
        return;
      }

      limparRateLimitAuth("cadastro", email);
      setMensagem("Cadastro criado. Confirme o e-mail e aguarde a aprovação.");
      setProcessandoAuth(false);
      return;
    }

    setProcessandoAuth(true);
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: login.senha,
    });

    if (error) {
      const limite = registrarFalhaRateLimitAuth("login", email);
      setMensagem(
        limite.bloqueadoAte
          ? `Muitas tentativas de login. Tente novamente em ${formatarTempoEspera(limite.bloqueadoAte - Date.now())}.`
          : "E-mail ou senha incorretos."
      );
      setProcessandoAuth(false);
      return;
    }

    limparRateLimitAuth("login", email);
    setProcessandoAuth(false);
  }

  async function sair() {
    await supabase.auth.signOut();
  }

  function vendaDoSlot(data, lojaId, periodo, lista = vendas) {
    return lista.find(
      (item) =>
        item.data === data &&
        Number(item.loja_id) === Number(lojaId) &&
        item.periodo === periodo
    );
  }

  function preencherSlot(data, lojaId, periodo, lista = vendas) {
    const existente = vendaDoSlot(data, lojaId, periodo, lista);
    setLancamento({
      data,
      loja_id: String(lojaId),
      periodo,
      valor: existente ? valorParaEdicao(existente.valor_vendido) : "",
      observacao: existente?.observacao || "",
    });
  }

  function sequenciaDoDia() {
    return periodos.flatMap((periodo) =>
      lojas.map((loja) => ({ loja_id: loja.id, periodo }))
    );
  }

  function abrirDia(data) {
    if (!lojas.length) {
      setMensagem("Nenhuma loja ativa foi encontrada.");
      return;
    }

    const sequencia = sequenciaDoDia();
    const primeiroPendente =
      sequencia.find(
        (slot) => !vendaDoSlot(data, slot.loja_id, slot.periodo)
      ) || sequencia[0];

    preencherSlot(data, primeiroPendente.loja_id, primeiroPendente.periodo);
    setMensagem("");
    setModalVendaAberto(true);
  }

  function mudarSlot(campo, valor) {
    const lojaId = campo === "loja_id" ? valor : lancamento.loja_id;
    const periodo = campo === "periodo" ? valor : lancamento.periodo;
    preencherSlot(lancamento.data, lojaId, periodo);
  }

  async function salvarVenda(evento, acao = "continuar") {
    evento.preventDefault();
    setMensagem("");

    if (mesFechadoVendas) {
      setMensagem("Este mês está fechado e disponível somente para consulta.");
      return;
    }

    const valor = interpretarValor(lancamento.valor);
    if (!Number.isFinite(valor) || valor < 0) {
      setMensagem("Informe um valor de venda válido.");
      return;
    }

    let observacao = lancamento.observacao.trim();
    if (valor === 0 && !observacao) observacao = "Caixa não aberto";
    if (valor > 0 && observacao === "Caixa não aberto") observacao = "";

    setSalvando(true);
    const { data: vendaSalva, error } = await supabase
      .from("vendas_diarias")
      .upsert(
        {
          data: lancamento.data,
          loja_id: Number(lancamento.loja_id),
          periodo: lancamento.periodo,
          valor_vendido: valor,
          observacao: observacao || null,
          atualizado_por: sessao.user.id,
        },
        { onConflict: "data,loja_id,periodo" }
      )
      .select()
      .single();

    if (error) {
      setMensagem(error.message);
      setSalvando(false);
      return;
    }

    const vendasAtualizadas = [
      ...vendas.filter(
        (item) =>
          !(
            item.data === lancamento.data &&
            Number(item.loja_id) === Number(lancamento.loja_id) &&
            item.periodo === lancamento.periodo
          )
      ),
      vendaSalva,
    ].sort((a, b) => a.data.localeCompare(b.data));

    setVendas(vendasAtualizadas);
    window.dispatchEvent(new Event("lider-metas:venda-salva"));
    setLancamento((atual) => ({
      ...atual,
      valor: valorParaEdicao(vendaSalva.valor_vendido),
      observacao: vendaSalva.observacao || "",
    }));

    if (acao === "fechar") {
      setMensagem("Venda salva com sucesso.");
      setModalVendaAberto(false);
      setSalvando(false);
      return;
    }

    setMensagem("Venda salva. Escolha o próximo card para continuar.");
    setSalvando(false);
  }

  function metaDoSlot(lojaId, periodo) {
    return metas.find(
      (item) =>
        Number(item.loja_id) === Number(lojaId) && item.periodo === periodo
    );
  }

  function abrirMeta(lojaId, periodo) {
    const existente = metaDoSlot(lojaId, periodo);
    setMetaForm({
      loja_id: String(lojaId),
      periodo,
      valor: existente ? valorParaEdicao(existente.valor_meta) : "",
    });
    setMensagem("");
    setModalMetaAberto(true);
  }

  async function salvarMeta(evento) {
    evento.preventDefault();

    if (mesFechadoVendas) {
      setMensagem("Este mês está fechado e as metas ficam somente para consulta.");
      return;
    }

    const valor = interpretarValor(metaForm.valor);

    if (!Number.isFinite(valor) || valor < 0) {
      setMensagem("Informe um valor de meta válido.");
      return;
    }

    setSalvando(true);
    const { error } = await supabase.from("metas_mensais").upsert(
      {
        mes: inicioMes(mes),
        loja_id: Number(metaForm.loja_id),
        periodo: metaForm.periodo,
        valor_meta: valor,
        atualizado_por: sessao.user.id,
      },
      { onConflict: "mes,loja_id,periodo" }
    );

    if (error) {
      setMensagem(error.message);
    } else {
      setMensagem("Meta salva com sucesso.");
      setModalMetaAberto(false);
      await carregarDados();
    }
    setSalvando(false);
  }

  async function fecharMesVendas() {
    const mesFormatado = new Date(`${inicioMes(mes)}T12:00:00`).toLocaleDateString(
      "pt-BR",
      { month: "long", year: "numeric" }
    );
    const confirmou = window.confirm(
      `Confirma o fechamento de ${mesFormatado}? Confira antes com o demonstrativo da loja. Depois do fechamento, este mês ficará somente para consulta e não poderá mais ser alterado.`
    );
    if (!confirmou) return;

    setSalvandoFechamento(true);
    setMensagem("");
    const { error } = await supabase.rpc("fechar_mes_vendas", {
      p_mes: inicioMes(mes),
    });
    setSalvandoFechamento(false);

    if (error) {
      setMensagem(error.message);
      return;
    }

    setMesFechadoVendas(true);
    setModalVendaAberto(false);
    setModalMetaAberto(false);
    setMensagem(`${mesFormatado} foi fechado e agora está somente para consulta.`);
  }

  const diasCalendario = useMemo(() => {
    const [ano, numeroMes] = mes.split("-").map(Number);
    const primeiroDiaSemana = new Date(ano, numeroMes - 1, 1).getDay();
    const totalDias = new Date(ano, numeroMes, 0).getDate();
    const itens = Array(primeiroDiaSemana).fill(null);

    for (let dia = 1; dia <= totalDias; dia += 1) {
      itens.push({ numero: dia, data: dataLocal(ano, numeroMes, dia) });
    }
    while (itens.length % 7 !== 0) itens.push(null);
    return itens;
  }, [mes]);

  function statusDoDia(data) {
    const vendasDoDia = vendas.filter((item) => item.data === data);
    const totalEsperado = lojas.length * periodos.length;
    const preenchidos = vendasDoDia.length;
    const manha = lojas.filter((loja) =>
      vendaDoSlot(data, loja.id, "manha")
    ).length;
    const noite = lojas.filter((loja) =>
      vendaDoSlot(data, loja.id, "noite")
    ).length;

    return {
      preenchidos,
      totalEsperado,
      manha,
      noite,
      completo: totalEsperado > 0 && preenchidos >= totalEsperado,
      parcial: preenchidos > 0 && preenchidos < totalEsperado,
    };
  }

  if (carregando && !sessao) {
    return <div className="central">Carregando...</div>;
  }

  if (!sessao) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand-mark">LM</div>
          <p className="eyebrow">Gestão das lojas</p>
          <h1>Líder Metas</h1>
          <p className="muted">Acompanhe as metas da CB, AA e AB por período.</p>

          <form onSubmit={entrar} className="form-stack">
            {modoCadastro && (
              <label>
                Nome
                <input
                  value={login.nome}
                  onChange={(evento) =>
                    setLogin({ ...login, nome: evento.target.value })
                  }
                  required
                />
              </label>
            )}
            <label>
              E-mail
              <input
                type="email"
                value={login.email}
                onChange={(evento) =>
                  setLogin({ ...login, email: evento.target.value })
                }
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                minLength={modoCadastro ? 8 : 6}
                value={login.senha}
                onChange={(evento) =>
                  setLogin({ ...login, senha: evento.target.value })
                }
                required
              />
            </label>
            <button className="primary-button" disabled={processandoAuth}>
              {processandoAuth ? "Aguarde..." : modoCadastro ? "Criar acesso" : "Entrar"}
            </button>
          </form>

          {mensagem && <p className="message">{mensagem}</p>}
          <button
            className="text-button"
            onClick={() => setModoCadastro(!modoCadastro)}
          >
            {modoCadastro ? "Já tenho acesso" : "Primeiro acesso"}
          </button>
          {!modoCadastro && <a className="text-button" href={RECOVERY_URL}>Esqueci minha senha</a>}
        </section>
      </main>
    );
  }

  if (!perfil?.ativo) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand-mark">LM</div>
          <h1>Aguardando aprovação</h1>
          <p className="muted">
            Seu cadastro foi criado, mas ainda precisa ser liberado pela administradora.
          </p>
          <button className="primary-button" onClick={sair}>Sair</button>
        </section>
      </main>
    );
  }

  const dataModal = new Date(`${lancamento.data}T12:00:00`).toLocaleDateString(
    "pt-BR",
    { weekday: "long", day: "2-digit", month: "long" }
  );
  const slotAtual = vendaDoSlot(
    lancamento.data,
    lancamento.loja_id,
    lancamento.periodo
  );
  const lojaAtual = lojas.find(
    (loja) => Number(loja.id) === Number(lancamento.loja_id)
  );
  const slotsMetas = lojas.flatMap((loja) =>
    periodos.map((periodo) => ({
      loja,
      periodo,
      registro: metaDoSlot(loja.id, periodo),
    }))
  );
  const metasPreenchidas = slotsMetas.filter((item) => item.registro).length;
  const podeVerPA = ["admin", "gestora"].includes(perfil.papel);
  const podeGerenciarFechamento = ["admin", "gestora"].includes(perfil.papel);
  const ultimoDiaMes = fimMes(mes);
  const ultimoDiaCompleto = statusDoDia(ultimoDiaMes).completo;
  const mesChegouAoFim = hojeLocal() >= ultimoDiaMes;
  const podeFecharMes =
    podeGerenciarFechamento &&
    !mesFechadoVendas &&
    ultimoDiaCompleto &&
    mesChegouAoFim;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Gestão de desempenho</p>
          <h1>Líder Metas</h1>
        </div>
        <div className="top-actions">
          <input
            type="month"
            aria-label="Escolher mês"
            value={mes}
            onChange={(evento) => setMes(evento.target.value)}
          />
          {perfil.papel === "admin" && (
            <details
              className="config-navigation"
              onClick={(evento) => {
                const opcao = evento.target.closest(".config-navigation-options button");
                if (opcao) {
                  evento.currentTarget.open = false;
                  evento.currentTarget.querySelector("summary")?.focus();
                }
              }}
              onKeyDown={(evento) => {
                if (evento.key === "Escape") {
                  evento.currentTarget.open = false;
                  evento.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary><span>Configurações</span><SinalExpandir nativo /></summary>
              <div className="config-navigation-options" data-config-navigation-options>
                <button
                  type="button"
                  className={abaAtiva("metas") ? "active" : ""}
                  data-config-metas-botao
                  aria-pressed={abaAtiva("metas")}
                  onClick={() => setTela("metas")}
                >
                  Metas
                </button>
              </div>
            </details>
          )}
          <button type="button" className="secondary-button" onClick={sair}>Sair</button>
        </div>
      </header>

      <nav className="tabs" aria-label="Áreas do Líder Metas" data-tela-inicial={telaInicial}
        onClick={() => {
          const menu = document.querySelector(".top-actions .config-navigation");
          if (menu?.open) menu.open = false;
        }}
      >
        <button
          type="button"
          className={abaAtiva("painel") ? "active" : ""}
          aria-pressed={abaAtiva("painel")}
          onClick={() => setTela("painel")}
        >
          Painel
        </button>
        <button
          type="button"
          className={abaAtiva("lancamentos") ? "active" : ""}
          aria-pressed={abaAtiva("lancamentos")}
          onClick={() => setTela("lancamentos")}
        >
          Lançar vendas
        </button>
        {podeVerPA && (
          <button
            type="button"
            data-ranking-anual-botao
            className={abaAtiva("ranking") ? "active" : ""}
            aria-pressed={abaAtiva("ranking")}
            onClick={() => setTela("ranking")}
          >
            Ranking anual
          </button>
        )}
        {podeVerPA && (
          <button
            type="button"
            data-pa-botao
            className={abaAtiva("pa") ? "active" : ""}
            aria-pressed={abaAtiva("pa")}
            onClick={() => setTela("pa")}
          >
            PA das vendedoras
          </button>
        )}
      </nav>

      {mensagem && <p className="message app-message">{mensagem}</p>}
      {carregando && <p className="muted">Atualizando dados...</p>}

      {tela === "manual" && <ManualUsuario />}
      {tela === "pa" && (
        <PAVendedoras mes={mes} sessao={sessao} perfil={perfil} />
      )}

      {tela === "ranking" && podeVerPA && <RankingAnual />}

      {tela === "painel" && (
        <DashboardEstavel mes={mes} vendas={vendas} metas={metas} lojas={lojas} />
      )}

      {tela === "acompanhamento" && (
        <AcompanhamentoTurno mes={mes} metas={metas} lojas={lojas} vendas={vendas} usuarioId={sessao.user.id} />
      )}

      {tela === "lancamentos" && (
        <section className="calendar-section">
          <div className="panel calendar-panel">
            <div className="calendar-heading">
              <div>
                <p className="eyebrow">Lançamentos do mês</p>
                <h2>{mesFechadoVendas ? "Mês fechado" : "Selecione um dia"}</h2>
                <p className="muted">
                  {mesFechadoVendas
                    ? "Os lançamentos continuam disponíveis para consulta, mas não podem mais ser alterados."
                    : "Toque no dia para preencher ou editar os caixas das lojas."}
                </p>
                <div className="month-close-control">
                  {mesFechadoVendas && (
                    <span className="month-closed-badge">Somente consulta</span>
                  )}
                  {podeFecharMes && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={fecharMesVendas}
                      disabled={salvandoFechamento}
                    >
                      {salvandoFechamento ? "Fechando..." : "Fechar mês"}
                    </button>
                  )}
                </div>
              </div>
              <div className="calendar-legend">
                <span><i className="legend-dot complete" /> Completo</span>
                <span><i className="legend-dot partial" /> Parcial</span>
                <span><i className="legend-dot empty" /> Pendente</span>
              </div>
            </div>

            <div className="calendar-weekdays">
              {diasSemana.map((dia) => <span key={dia}>{dia}</span>)}
            </div>

            <div className="calendar-grid">
              {diasCalendario.map((dia, indice) => {
                if (!dia) {
                  return <div className="calendar-day calendar-day-empty" key={`vazio-${indice}`} />;
                }

                const status = statusDoDia(dia.data);
                const hoje = dia.data === hojeLocal();
                const classeStatus = status.completo
                  ? "complete"
                  : status.parcial
                    ? "partial"
                    : "pending";

                return (
                  <button
                    type="button"
                    className={`calendar-day ${classeStatus} ${hoje ? "today" : ""}`}
                    key={dia.data}
                    onClick={() => abrirDia(dia.data)}
                    aria-label={`Dia ${dia.numero}: ${status.preenchidos} de ${status.totalEsperado} lançamentos preenchidos`}
                  >
                    <span className="calendar-number">{dia.numero}</span>
                    <span className="calendar-periods">
                      <b className={status.manha === lojas.length ? "full" : status.manha > 0 ? "some" : ""}>M</b>
                      <b className={status.noite === lojas.length ? "full" : status.noite > 0 ? "some" : ""}>N</b>
                    </span>
                    {status.preenchidos > 0 && <small>{status.preenchidos}/{status.totalEsperado}</small>}
                  </button>
                );
              })}
            </div>

            <p className="calendar-help">
              M e N ficam verdes quando todas as lojas daquele período foram preenchidas. Valores zerados também contam como preenchidos.
            </p>
          </div>
          <ConferenciaAthos />
          <ComparativoLancamentos mes={mes} vendas={vendas} lojas={lojas} supabase={supabase} carregando={carregando} />
          <aside className="panel turn-access-panel" aria-labelledby="turn-access-title">
            <div className="turn-access-copy">
              <p className="eyebrow" id="turn-access-title">Consulta do turno</p>
              <p id="turn-access-description">
                Simule as vendas e acompanhe o desempenho do turno de hoje. Os valores não preenchem os caixas nem registram vendas.
              </p>
            </div>
            <button
              type="button"
              className="turn-access-button"
              data-acompanhamento-botao
              aria-describedby="turn-access-description"
              onClick={() => {
                setMes(hojeLocal().slice(0, 7));
                setTela("acompanhamento");
              }}
            >
              Acompanhar turno <span aria-hidden="true">›</span>
            </button>
          </aside>
        </section>
      )}

      {tela === "metas" && perfil.papel === "admin" && (
        <section className="meta-manager">
          <div className="panel meta-overview-panel">
            <p className="eyebrow">Mês selecionado</p>
            <h2>Metas cadastradas</h2>
            <div className={`meta-progress-summary ${metasPreenchidas === slotsMetas.length && slotsMetas.length ? "all-filled" : ""}`}>
              {metasPreenchidas === slotsMetas.length && slotsMetas.length
                ? `Todas as ${slotsMetas.length} metas estão preenchidas`
                : `${metasPreenchidas} de ${slotsMetas.length} preenchidas · ${slotsMetas.length - metasPreenchidas} pendentes`}
            </div>

            <div className="history-list meta-status-grid">
              {slotsMetas.map((item) => {
                const configurada = Boolean(item.registro);
                return (
                  <button
                    type="button"
                    className={`history-item meta-status-card ${configurada ? "is-filled" : "is-pending"}`}
                    onClick={() => abrirMeta(item.loja.id, item.periodo)}
                    key={`${item.loja.id}-${item.periodo}`}
                  >
                    <div>
                      <strong>{item.loja.codigo} · {item.periodo === "manha" ? "Manhã" : "Noite"}</strong>
                      <span>{configurada ? "Configurada" : "Pendente"}</span>
                      <small className="meta-card-action">{configurada ? "Toque para editar" : "Toque para preencher"}</small>
                    </div>
                    <b>{dinheiro.format(Number(item.registro?.valor_meta || 0))}</b>
                  </button>
                );
              })}
            </div>

            <MetasImpressao mes={mes} metas={metas} lojas={lojas} />
          </div>
        </section>
      )}

      {modalVendaAberto && (
        <div
          className="modal-backdrop"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setModalVendaAberto(false);
          }}
        >
          <section className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-venda">
            <div className="modal-header">
              <div>
                <p className="eyebrow">Lançamento diário</p>
                <h2 id="titulo-modal-venda">{dataModal}</h2>
              </div>
              <button type="button" className="modal-close" onClick={() => setModalVendaAberto(false)} aria-label="Fechar">×</button>
            </div>

            <form className="form-stack modal-form" onSubmit={(evento) => salvarVenda(evento, "continuar")}>
              <div className="slot-selection">
                <div className="slot-selector-group">
                  <div className="slot-selector-title">
                    <strong>Período</strong>
                    <small>Verde = todas as lojas lançadas</small>
                  </div>
                  <div className="period-card-grid">
                    {periodos.map((periodo) => {
                      const preenchidas = lojas.filter((loja) =>
                        vendaDoSlot(lancamento.data, loja.id, periodo)
                      ).length;
                      const completo = lojas.length > 0 && preenchidas === lojas.length;
                      const parcial = preenchidas > 0 && !completo;
                      const selecionado = lancamento.periodo === periodo;

                      return (
                        <button
                          type="button"
                          className={`slot-period-card ${
                            completo ? "is-complete" : parcial ? "is-partial" : ""
                          } ${selecionado ? "is-selected" : ""}`}
                          onClick={() => mudarSlot("periodo", periodo)}
                          aria-pressed={selecionado}
                          key={periodo}
                        >
                          <strong>{periodo === "manha" ? "Manhã" : "Noite"}</strong>
                          <span>{preenchidas} de {lojas.length} lojas preenchidas</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="slot-selector-group">
                  <div className="slot-selector-title">
                    <strong>Loja</strong>
                    <small>Toque para lançar ou editar</small>
                  </div>
                  <div className="store-card-grid">
                    {lojas.map((loja) => {
                      const venda = vendaDoSlot(
                        lancamento.data,
                        loja.id,
                        lancamento.periodo
                      );
                      const selecionada =
                        Number(lancamento.loja_id) === Number(loja.id);

                      return (
                        <button
                          type="button"
                          className={`slot-store-card ${
                            venda ? "is-filled" : ""
                          } ${selecionada ? "is-selected" : ""}`}
                          onClick={() => mudarSlot("loja_id", String(loja.id))}
                          aria-pressed={selecionada}
                          key={loja.id}
                        >
                          <i>{venda ? "✓" : "+"}</i>
                          <strong>{loja.codigo}</strong>
                          <span>
                            {venda
                              ? dinheiro.format(Number(venda.valor_vendido || 0))
                              : "Pendente"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="slot-current-summary">
                <strong>
                  {lojaAtual?.codigo} · {lancamento.periodo === "manha" ? "Manhã" : "Noite"}
                </strong>
                <span>
                  {slotAtual
                    ? `Lançado: ${dinheiro.format(Number(slotAtual.valor_vendido || 0))}`
                    : "Pendente"}
                </span>
              </div>

              <label>
                Valor vendido
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={lancamento.valor}
                  onChange={(evento) => setLancamento({ ...lancamento, valor: evento.target.value })}
                  autoFocus={!mesFechadoVendas}
                  readOnly={mesFechadoVendas}
                  required
                />
              </label>

              {!mesFechadoVendas && (
                <button
                  type="button"
                  className="zero-button"
                  onClick={() => setLancamento({ ...lancamento, valor: "0,00", observacao: "Caixa não aberto" })}
                >
                  Marcar caixa não aberto
                </button>
              )}

              <div className="modal-actions">
                {mesFechadoVendas ? (
                  <button type="button" className="primary-button" onClick={() => setModalVendaAberto(false)}>Fechar consulta</button>
                ) : (
                  <>
                    <button type="button" className="secondary-button" disabled={salvando} onClick={(evento) => salvarVenda(evento, "fechar")}>Salvar e fechar</button>
                    <button type="submit" className="primary-button" disabled={salvando}>{salvando ? "Salvando..." : "Salvar lançamento"}</button>
                  </>
                )}
              </div>
            </form>
          </section>
        </div>
      )}

      {modalMetaAberto && (
        <div
          className="modal-backdrop"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setModalMetaAberto(false);
          }}
        >
          <section className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-meta">
            <div className="modal-header">
              <div>
                <p className="eyebrow">Configuração mensal</p>
                <h2 id="titulo-modal-meta">Cadastrar meta</h2>
              </div>
              <button type="button" className="modal-close" onClick={() => setModalMetaAberto(false)} aria-label="Fechar">×</button>
            </div>

            <form className="form-stack modal-form" onSubmit={salvarMeta}>
              <label>
                Loja
                <select disabled={mesFechadoVendas} value={metaForm.loja_id} onChange={(evento) => {
                  const lojaId = evento.target.value;
                  const existente = metaDoSlot(lojaId, metaForm.periodo);
                  setMetaForm({ ...metaForm, loja_id: lojaId, valor: existente ? valorParaEdicao(existente.valor_meta) : "" });
                }}>
                  {lojas.map((loja) => <option key={loja.id} value={loja.id}>{loja.codigo} — {loja.nome}</option>)}
                </select>
              </label>

              <label>
                Período
                <select disabled={mesFechadoVendas} value={metaForm.periodo} onChange={(evento) => {
                  const periodo = evento.target.value;
                  const existente = metaDoSlot(metaForm.loja_id, periodo);
                  setMetaForm({ ...metaForm, periodo, valor: existente ? valorParaEdicao(existente.valor_meta) : "" });
                }}>
                  <option value="manha">Manhã</option>
                  <option value="noite">Noite</option>
                </select>
              </label>

              <label>
                Valor da meta
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={metaForm.valor}
                  onChange={(evento) => setMetaForm({ ...metaForm, valor: evento.target.value })}
                  autoFocus={!mesFechadoVendas}
                  readOnly={mesFechadoVendas}
                  required
                />
              </label>

              <p className="muted">Supermeta e Megameta são calculadas automaticamente em 110% e 120%.</p>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setModalMetaAberto(false)}>
                  {mesFechadoVendas ? "Fechar consulta" : "Cancelar"}
                </button>
                {!mesFechadoVendas && (
                  <button type="submit" className="primary-button" disabled={salvando}>{salvando ? "Salvando..." : "Salvar meta"}</button>
                )}
              </div>
            </form>
          </section>
        </div>
      )}
      {alvoAjuda && createPortal(<div className="app-help">
        <button type="button" data-manual-botao aria-pressed={abaAtiva("manual")}
          className={abaAtiva("manual") ? "active" : ""}
          onClick={() => setTela("manual")}>
          Manual do usuário
        </button>
      </div>, alvoAjuda)}
    </main>
  );
}

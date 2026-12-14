"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";

function competenciaAtual() {
  const partes = new Intl.DateTimeFormat("en-CA", {timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit"}).formatToParts(new Date());
  return partes.find(p => p.type === "year").value + "-" + partes.find(p => p.type === "month").value;
}

function mesSeguinte(mes) {
  const [ano, numero] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, numero, 1)).toISOString().slice(0, 10);
}

function exibirCompetencia(data) {
  return data ? data.slice(5, 7) + "/" + data.slice(0, 4) : "";
}

export default function ConfiguracaoVendedoras() {
  const supabase = useMemo(() => createClient(), []);
  const [admin, setAdmin] = useState(false);
  const [aberta, setAberta] = useState(false);
  const [secao, setSecao] = useState("pendentes");
  const [filtro, setFiltro] = useState("ativas");
  const [alvos, setAlvos] = useState({ tabs: null, app: null, menu: null });
  const [vendedoras, setVendedoras] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [alterando, setAlterando] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [liberacaoId, setLiberacaoId] = useState("");
  const [ultimoMes, setUltimoMes] = useState("");

  const localizarAlvos = useCallback(() => {
    const tabs = document.querySelector(".app-shell .tabs");
    const app = document.querySelector(".app-shell");
    const menu = document.querySelector(".app-shell .top-actions [data-config-navigation-options]");
    setAlvos((atual) =>
      atual.tabs === tabs && atual.app === app && atual.menu === menu
        ? atual
        : { tabs, app, menu }
    );
  }, []);

  const verificarAdmin = useCallback(async () => {
    const { data: sessao } = await supabase.auth.getSession();
    const id = sessao.session?.user?.id;
    if (!id) {
      setAdmin(false);
      return;
    }

    const { data } = await supabase
      .from("perfis")
      .select("papel,ativo")
      .eq("id", id)
      .maybeSingle();
    setAdmin(Boolean(data?.ativo && data?.papel === "admin"));
  }, [supabase]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setMensagem("");

    const [perfisResp, paResp] = await Promise.all([
      supabase
        .from("perfis")
        .select("id,nome,papel,ativo,criado_em,aprovado_em")
        .eq("papel", "vendedora")
        .order("criado_em", { ascending: false }),
      supabase
        .from("usuarios_pa")
        .select("id,numero_athos,ativo,athos_liberado_a_partir")
        .eq("tipo_usuario", "vendedora"),
    ]);

    const erro = perfisResp.error || paResp.error;
    if (erro) {
      setMensagem(erro.message);
      setCarregando(false);
      return;
    }

    const paPorId = new Map((paResp.data || []).map((item) => [item.id, item]));
    setVendedoras(
      (perfisResp.data || []).map((item) => ({
        ...item,
        numero_athos: paPorId.get(item.id)?.numero_athos ?? null,
        pa_ativo: paPorId.get(item.id)?.ativo ?? item.ativo,
        athos_liberado_a_partir: paPorId.get(item.id)?.athos_liberado_a_partir ?? null,
      }))
    );
    setCarregando(false);
  }, [supabase]);

  useEffect(() => {
    localizarAlvos();
    verificarAdmin();
    const observer = new MutationObserver(localizarAlvos);
    observer.observe(document.body, { childList: true, subtree: true });

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      verificarAdmin();
      localizarAlvos();
    });

    return () => {
      observer.disconnect();
      listener.subscription.unsubscribe();
    };
  }, [localizarAlvos, supabase, verificarAdmin]);

  useEffect(() => {
    if (!alvos.tabs) return undefined;

    function aoClicarNasAbas(evento) {
      const botao = evento.target.closest("nav.tabs button, [data-manual-botao], [data-config-metas-botao]");
      if (!botao) return;
      if (botao.hasAttribute("data-config-vendedoras-botao")) return;
      setAberta(false);
    }

    document.addEventListener("click", aoClicarNasAbas);
    return () => document.removeEventListener("click", aoClicarNasAbas);
  }, [alvos.tabs]);

  useEffect(() => {
    if (aberta && admin) carregar();
  }, [aberta, admin, carregar]);

  useEffect(() => {
    if (!alvos.app || !alvos.tabs) return undefined;

    const vendedorasAberta = aberta && admin;
    alvos.app.classList.toggle("config-vendedoras-aberta", vendedorasAberta);
    document.dispatchEvent(new CustomEvent("lider-metas:vendedoras", {
      detail: { aberta: vendedorasAberta },
    }));

    return () => {
      alvos.app?.classList.remove("config-vendedoras-aberta");
    };
  }, [aberta, admin, alvos.app, alvos.tabs]);

  async function alterarStatus(vendedora, ativo) {
    setAlterando(vendedora.id);
    setMensagem("");

    const eraPendente = !vendedora.aprovado_em;
    const agora = new Date().toISOString();
    const atualizacaoPerfil = ativo && eraPendente
      ? { ativo: true, aprovado_em: agora }
      : { ativo };

    const perfilResp = await supabase
      .from("perfis")
      .update(atualizacaoPerfil)
      .eq("id", vendedora.id)
      .eq("papel", "vendedora");

    if (perfilResp.error) {
      setMensagem(perfilResp.error.message);
      setAlterando("");
      return;
    }

    const paResp = await supabase
      .from("usuarios_pa")
      .update({ ativo })
      .eq("id", vendedora.id)
      .eq("tipo_usuario", "vendedora");

    if (paResp.error) {
      await supabase
        .from("perfis")
        .update({ ativo: vendedora.ativo, aprovado_em: vendedora.aprovado_em })
        .eq("id", vendedora.id);
      setMensagem(`Não foi possível atualizar o acesso ao PA: ${paResp.error.message}`);
      setAlterando("");
      return;
    }

    if (eraPendente && ativo) {
      setMensagem(`${vendedora.nome} foi aprovada e está com o perfil ativo.`);
      setSecao("cadastradas");
      setFiltro("ativas");
    } else {
      setMensagem(
        ativo
          ? `${vendedora.nome} foi reativada.`
          : `${vendedora.nome} foi desativada. O histórico foi preservado.`
      );
    }

    await carregar();
    setAlterando("");
  }

  async function confirmarLiberacao(evento, vendedora) {
    evento.preventDefault();
    if (!/^\d{4}-\d{2}$/.test(ultimoMes) || ultimoMes > competenciaAtual()) {
      setMensagem("Informe o último mês em que a vendedora utilizou o número Atos.");
      return;
    }
    const liberacao = mesSeguinte(ultimoMes);
    setAlterando(vendedora.id);
    setMensagem("");
    try {
      const { data, error } = await supabase.from("usuarios_pa")
        .update({ athos_liberado_a_partir: liberacao })
        .eq("id", vendedora.id).eq("ativo", false).eq("tipo_usuario", "vendedora")
        .select("id,athos_liberado_a_partir").single();
      if (error) throw error;
      setLiberacaoId("");
      setUltimoMes("");
      await carregar();
      setMensagem("Número Atos liberado para reutilização a partir de " + exibirCompetencia(data.athos_liberado_a_partir) + ". O histórico foi preservado.");
    } catch (erro) {
      setMensagem(erro.message || "Não foi possível liberar o número.");
    } finally {
      setAlterando("");
    }
  }

  if (!admin || !alvos.tabs || !alvos.app || !alvos.menu) return null;

  const pendentes = vendedoras.filter((item) => !item.aprovado_em);
  const cadastradas = vendedoras.filter((item) => Boolean(item.aprovado_em));
  const ativas = cadastradas.filter((item) => item.ativo && item.pa_ativo);
  const desativadas = cadastradas.filter((item) => !(item.ativo && item.pa_ativo));
  const listaCadastradas = filtro === "ativas"
    ? ativas
    : filtro === "desativadas"
      ? desativadas
      : cadastradas;
  const listaExibida = secao === "pendentes" ? pendentes : listaCadastradas;

  return (
    <>
      {createPortal(
        <button
          type="button"
          data-config-vendedoras-botao
          className={aberta ? "active" : ""}
          aria-pressed={aberta}
          onClick={() => {
            setAberta(true);
            const menu = alvos.menu.closest("details");
            if (menu) {
              menu.open = false;
              menu.querySelector("summary")?.focus();
            }
          }}
        >
          Vendedoras{pendentes.length > 0 ? ` (${pendentes.length})` : ""}
        </button>,
        alvos.menu
      )}

      {aberta && createPortal(
        <section className="config-vendedoras-portal" aria-label="Configuração das vendedoras">
          <div className="panel config-vendedoras-panel">
            <div className="config-vendedoras-cabecalho">
              <div>
                <p className="eyebrow">Acessos do PA</p>
                <h2>Configuração das vendedoras</h2>
                <p className="muted">Pedidos novos ficam separados das vendedoras que já foram aprovadas.</p>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <Link className="secondary-button" href="/desempenho-individual">Desempenho individual</Link>
                <button type="button" className="secondary-button" onClick={carregar}>Atualizar</button>
              </div>
            </div>

            <div className="config-vendedoras-resumo">
              <div><strong>{pendentes.length}</strong><span>Solicitações pendentes</span></div>
              <div><strong>{ativas.length}</strong><span>Vendedoras ativas</span></div>
              <div><strong>{desativadas.length}</strong><span>Vendedoras desativadas</span></div>
            </div>

            <div className="config-vendedoras-secoes" role="tablist" aria-label="Visualização de vendedoras">
              <button
                type="button"
                className={secao === "pendentes" ? "active" : ""}
                onClick={() => setSecao("pendentes")}
              >
                Solicitações pendentes{pendentes.length ? ` (${pendentes.length})` : ""}
              </button>
              <button
                type="button"
                className={secao === "cadastradas" ? "active" : ""}
                onClick={() => setSecao("cadastradas")}
              >
                Vendedoras cadastradas ({cadastradas.length})
              </button>
            </div>

            {secao === "cadastradas" && (
              <div className="config-vendedoras-filtros" aria-label="Filtrar vendedoras cadastradas">
                <button type="button" className={filtro === "ativas" ? "active" : ""} onClick={() => setFiltro("ativas")}>Ativas ({ativas.length})</button>
                <button type="button" className={filtro === "desativadas" ? "active" : ""} onClick={() => setFiltro("desativadas")}>Desativadas ({desativadas.length})</button>
                <button type="button" className={filtro === "todas" ? "active" : ""} onClick={() => setFiltro("todas")}>Todas ({cadastradas.length})</button>
              </div>
            )}

            {mensagem && <p className="message">{mensagem}</p>}
            {carregando && <p className="muted">Atualizando vendedoras...</p>}

            {!carregando && listaExibida.length === 0 && (
              <div className="config-vendedoras-vazio">
                {secao === "pendentes"
                  ? "Nenhuma solicitação aguardando aprovação."
                  : filtro === "ativas"
                    ? "Nenhuma vendedora ativa."
                    : filtro === "desativadas"
                      ? "Nenhuma vendedora desativada."
                      : "Nenhuma vendedora cadastrada."}
              </div>
            )}

            <div className="config-vendedoras-lista">
              {listaExibida.map((vendedora) => {
                const ativa = Boolean(vendedora.ativo && vendedora.pa_ativo);
                const pendente = !vendedora.aprovado_em;
                return (
                  <article className={`config-vendedora-card ${pendente ? "is-pending" : ativa ? "is-active" : "is-disabled"}`} key={vendedora.id}>
                    <div className="config-vendedora-info">
                      <div className="config-vendedora-nome">
                        <strong>{vendedora.nome}</strong>
                        <span className={`config-vendedora-status ${pendente ? "pendente" : ativa ? "ativo" : "desativado"}`}>
                          {pendente ? "Aguardando aprovação" : ativa ? "Ativa" : "Desativada"}
                        </span>
                      </div>
                      <span>Nº Athos: {vendedora.numero_athos ?? "não informado"}</span>
                      <small>Cadastro: {new Date(vendedora.criado_em).toLocaleDateString("pt-BR")}</small>
                      {!pendente && !ativa && vendedora.numero_athos != null && <small>
                        {vendedora.athos_liberado_a_partir
                          ? "Reutilização permitida a partir de " + exibirCompetencia(vendedora.athos_liberado_a_partir)
                          : "Número reservado · confirme o último mês de uso"}
                      </small>}
                    </div>
                    <button
                      type="button"
                      className={pendente || !ativa ? "primary-button" : "secondary-button danger-button"}
                      disabled={alterando === vendedora.id}
                      onClick={() => alterarStatus(vendedora, pendente ? true : !ativa)}
                    >
                      {alterando === vendedora.id
                        ? "Salvando..."
                        : pendente
                          ? "Aprovar e ativar"
                          : ativa
                            ? "Desativar perfil"
                            : "Reativar perfil"}
                    </button>
                    {!pendente && !vendedora.ativo && !vendedora.pa_ativo && vendedora.numero_athos != null && <>
                      {liberacaoId === vendedora.id ? (
                        <form onSubmit={e => confirmarLiberacao(e, vendedora)} style={{ display: "grid", gap: 8 }}>
                          <label>Último mês em que utilizou o número
                            <input type="month" required max={competenciaAtual()} value={ultimoMes} onChange={e => setUltimoMes(e.target.value)} />
                          </label>
                          {ultimoMes && <small>Disponível para outra vendedora a partir de {exibirCompetencia(mesSeguinte(ultimoMes))}.</small>}
                          <button type="submit" className="primary-button" disabled={alterando === vendedora.id || !ultimoMes}>Confirmar liberação</button>
                          <button type="button" className="secondary-button" onClick={() => {setLiberacaoId("");setUltimoMes("");}}>Cancelar</button>
                        </form>
                      ) : (
                        <button type="button" className="secondary-button" onClick={() => {setLiberacaoId(vendedora.id);setUltimoMes("");}} disabled={alterando === vendedora.id}>
                          {vendedora.athos_liberado_a_partir ? "Ajustar último mês de uso" : "Liberar número Atos"}
                        </button>
                      )}
                    </>}
                  </article>
                );
              })}
            </div>
          </div>
        </section>,
        alvos.app
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

function mesAtual() {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  return partes.find(p => p.type === "year").value + "-" + partes.find(p => p.type === "month").value;
}

function limitesMes(mes) {
  const [ano, numero] = mes.split("-").map(Number);
  const proximo = new Date(Date.UTC(ano, numero, 1)).toISOString().slice(0, 10);
  return [mes + "-01", proximo];
}

export default function DesempenhoIndividual() {
  const supabase = useMemo(() => createClient(), []);
  const [acesso, setAcesso] = useState("carregando");
  const [vendedoras, setVendedoras] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [filtro, setFiltro] = useState("ativas");
  const [id, setId] = useState("");
  const [mes, setMes] = useState(mesAtual);
  const [lojaId, setLojaId] = useState("");
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [erroDados, setErroDados] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    async function iniciar() {
      try {
        const { data: auth, error: authErro } = await supabase.auth.getUser();
        if (authErro || !auth.user) { if (!cancelado) setAcesso("negado"); return; }
        const { data: perfil, error: perfilErro } = await supabase.from("perfis")
          .select("papel,ativo").eq("id", auth.user.id).maybeSingle();
        if (perfilErro) throw perfilErro;
        if (!perfil?.ativo || perfil.papel !== "admin") {
          if (!cancelado) setAcesso("negado");
          return;
        }
        const [p, u, l] = await Promise.all([
          supabase.from("perfis").select("id,nome,ativo,aprovado_em").eq("papel", "vendedora"),
          supabase.from("usuarios_pa").select("id,nome,numero_athos,ativo").eq("tipo_usuario", "vendedora"),
          supabase.from("lojas").select("id,codigo,nome").order("ordem"),
        ]);
        if (p.error || u.error || l.error) throw p.error || u.error || l.error;
        if (cancelado) return;
        const perfis = new Map((p.data || []).filter(x => x.aprovado_em).map(x => [x.id, x]));
        setVendedoras((u.data || []).filter(x => perfis.has(x.id)).map(x => ({
          ...x, nome: perfis.get(x.id).nome || x.nome, ativo: x.ativo && perfis.get(x.id).ativo,
        })).sort((a,b) => (Number(a.numero_athos) || Infinity) - (Number(b.numero_athos) || Infinity) || a.nome.localeCompare(b.nome, "pt-BR")));
        setLojas(l.data || []);
        setAcesso("permitido");
      } catch (e) {
        if (!cancelado) { setErro(e.message || "Não foi possível carregar os perfis."); setAcesso("erro"); }
      }
    }
    iniciar();
    return () => { cancelado = true; };
  }, [supabase]);

  const visiveis = vendedoras.filter(v => filtro === "todas" || (filtro === "ativas" ? v.ativo : !v.ativo));
  const selecionada = visiveis.find(v => v.id === id);

  useEffect(() => {
    if (!id || !mes || acesso !== "permitido") return undefined;
    let cancelado = false;
    async function carregar() {
      setCarregando(true);
      setErroDados("");
      setDados(null);
      try {
        const [inicio, fim] = limitesMes(mes);
        const d = await supabase.from("dias_pa").select("id,data,situacao")
          .eq("usuario_id", id).gte("data", inicio).lt("data", fim).eq("situacao", "trabalhado").order("data");
        if (d.error) throw d.error;
        const dias = d.data || [];
        let linhas = [];
        if (dias.length) {
          const l = await supabase.from("lancamentos_pa").select("dia_id,loja_id,vendas,pecas")
            .in("dia_id", dias.map(x => x.id));
          if (l.error) throw l.error;
          linhas = l.data || [];
        }
        if (!cancelado) setDados({ id, mes, dias, linhas });
      } catch (e) {
        if (!cancelado) setErroDados(e.message || "Não foi possível consultar o histórico.");
      } finally {
        if (!cancelado) setCarregando(false);
      }
    }
    carregar();
    return () => { cancelado = true; };
  }, [id, mes, acesso, supabase]);

  const resultado = dados?.id === id && dados?.mes === mes ? dados : null;
  const linhas = (resultado?.linhas || []).filter(l => !lojaId || String(l.loja_id) === lojaId);
  const vendas = linhas.reduce((s,l) => s + Number(l.vendas), 0);
  const pecas = linhas.reduce((s,l) => s + Number(l.pecas), 0);
  const diasComRegistro = new Set(linhas.map(l => l.dia_id)).size;
  const formatarPA = (p,v) => v > 0 ? (p/v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

  return (
    <main style={{ maxWidth: 900, margin: "auto", padding: "20px 16px" }}>
      <Link href="/">← Voltar ao Líder Metas</Link>
      <h1>Desempenho individual</h1>
      <p>Histórico por vendedora · dados registrados no Cálculo PA</p>
      {acesso === "carregando" && <p>Verificando acesso...</p>}
      {acesso === "negado" && <p>Acesso restrito à administração.</p>}
      {acesso === "erro" && <p role="alert">{erro}</p>}
      {acesso === "permitido" && <>
        <section className="panel" style={{ display: "grid", gap: 12 }}>
          <label>Status da vendedora
            <select value={filtro} onChange={e => { setFiltro(e.target.value); setId(""); setDados(null); setErroDados(""); setCarregando(false); }}>
              <option value="ativas">Ativas</option><option value="inativas">Inativas</option><option value="todas">Todas</option>
            </select>
          </label>
          <label>Vendedora
            <select value={id} onChange={e => { setId(e.target.value); setDados(null); setErroDados(""); setCarregando(false); }}>
              <option value="">Selecione pelo número e nome</option>
              {visiveis.map(v => <option key={v.id} value={v.id}>{v.numero_athos != null ? String(v.numero_athos).padStart(2, "0") + " — " : ""}{v.nome}{!v.ativo ? " · Inativa" : ""}</option>)}
            </select>
          </label>
          <label>Mês<input type="month" value={mes} onChange={e => { if (e.target.value) setMes(e.target.value); }} /></label>
          <label>Loja<select value={lojaId} onChange={e => setLojaId(e.target.value)}>
            <option value="">Todas as lojas</option>{lojas.map(l => <option key={l.id} value={String(l.id)}>{l.nome}</option>)}
          </select></label>
        </section>
        {selecionada && <section className="panel" style={{ marginTop: 16 }}>
          <h2>{selecionada.nome}</h2>
          <p>{selecionada.ativo ? "Ativa" : "Inativa"} · Código cadastrado: {selecionada.numero_athos ?? "—"}</p>
          {carregando && <p>Carregando registros...</p>}
          {erroDados && <p role="alert">{erroDados}</p>}
          {!carregando && !erroDados && resultado && (linhas.length ? <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>
              <div>Vendas<br/><strong>{vendas}</strong></div>
              <div>Peças<br/><strong>{pecas}</strong></div>
              <div>PA acumulado<br/><strong>{formatarPA(pecas,vendas)}</strong></div>
              <div>Dias com lançamento<br/><strong>{diasComRegistro}</strong></div>
            </div>
            <h3>Histórico diário</h3>
            <div style={{ overflowX: "auto" }}>
              <table><thead><tr><th>Data</th><th>Loja</th><th>Vendas</th><th>Peças</th><th>PA</th></tr></thead>
              <tbody>{resultado.dias.flatMap(d => linhas.filter(l => l.dia_id === d.id).map(l =>
                <tr key={d.id + "-" + l.loja_id}><td>{d.data.split("-").reverse().join("/")}</td><td>{lojas.find(x => String(x.id) === String(l.loja_id))?.codigo || l.loja_id}</td><td>{l.vendas}</td><td>{l.pecas}</td><td>{formatarPA(l.pecas,l.vendas)}</td></tr>
              ))}</tbody></table>
            </div>
          </> : <p>Nenhum lançamento encontrado para esta seleção.</p>)}
          <p>Faturamento e conferência com o Atos serão incluídos na etapa de importação. Nenhum dado é alterado nesta tela.</p>
        </section>}
      </>}
    </main>
  );
}

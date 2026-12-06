"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import ImportarAthos from "@/components/ImportarAthos";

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
  const [revisao, setRevisao] = useState(0);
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
        const athos = await supabase.from("vendas_individuais_athos")
          .select("data,loja_id,vendas,pecas,faturamento_centavos,numero_athos")
          .eq("usuario_id",id).gte("data",inicio).lt("data",fim).order("data");
        if (athos.error) throw athos.error;
        if (!cancelado) setDados({ id, mes, dias, linhas, athos: athos.data || [] });
      } catch (e) {
        if (!cancelado) setErroDados(e.message || "Não foi possível consultar o histórico.");
      } finally {
        if (!cancelado) setCarregando(false);
      }
    }
    carregar();
    return () => { cancelado = true; };
  }, [id, mes, acesso, supabase, revisao]);

  const resultado = dados?.id === id && dados?.mes === mes ? dados : null;
  const linhas = (resultado?.linhas || []).filter(l => !lojaId || String(l.loja_id) === lojaId);
  const vendas = linhas.reduce((s,l) => s + Number(l.vendas), 0);
  const pecas = linhas.reduce((s,l) => s + Number(l.pecas), 0);
  const diasComRegistro = new Set(linhas.map(l => l.dia_id)).size;
  const importados = (resultado?.athos || []).filter(l=>!lojaId || String(l.loja_id)===lojaId);
  const vendasAtos = importados.reduce((s,l)=>s+Number(l.vendas),0);
  const pecasAtos = importados.reduce((s,l)=>s+Number(l.pecas),0);
  const valorAtos = importados.reduce((s,l)=>s+Number(l.faturamento_centavos),0);
  const diasPorId = new Map((resultado?.dias||[]).map(d=>[d.id,d.data]));
  const paPorDiaLoja = new Map(linhas.map(l=>[diasPorId.get(l.dia_id)+"-"+l.loja_id,l]));
  const moeda = v=>(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const formatarPA = (p,v) => v > 0 ? (p/v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

  return (
    <main className="desempenho-individual" style={{ maxWidth: 900, margin: "auto", padding: "20px 16px" }}>
      <Link href="/">← Voltar ao Líder Metas</Link>
      <h1>Desempenho individual</h1>
      <p>Histórico individual · Atos e Cálculo PA</p>
      {acesso === "carregando" && <p>Verificando acesso...</p>}
      {acesso === "negado" && <p>Acesso restrito à administração.</p>}
      {acesso === "erro" && <p role="alert">{erro}</p>}
      {acesso === "permitido" && <>
        <ImportarAthos supabase={supabase} vendedoras={vendedoras} lojas={lojas} mesInicial={mes}
          onSalvo={(usuario,competencia,loja)=>{setFiltro(vendedoras.find(v=>v.id===usuario)?.ativo?"ativas":"todas");setId(usuario);setMes(competencia);setLojaId(loja);setRevisao(v=>v+1);}} />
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
            <h3>Histórico diário · Cálculo PA</h3>
            <p className="muted">Inclui dias lançados sem vendas.</p>
            <div className="di-tabela" role="region" aria-label="Histórico diário PA" tabIndex={0}>
              <table><thead><tr><th>Data</th><th>Loja</th><th>Vendas</th><th>Peças</th><th>PA</th></tr></thead>
              <tbody>{resultado.dias.flatMap(d => linhas.filter(l => l.dia_id === d.id).map(l =>
                <tr key={d.id + "-" + l.loja_id}><td>{d.data.split("-").reverse().join("/")}</td><td>{lojas.find(x => String(x.id) === String(l.loja_id))?.codigo || l.loja_id}</td><td>{l.vendas}</td><td>{l.pecas}</td><td>{formatarPA(l.pecas,l.vendas)}</td></tr>
              ))}</tbody></table>
            </div>
          </> : <p>Nenhum lançamento encontrado para esta seleção.</p>)}
          {!carregando && !erroDados && resultado && <section>
            <h3>Demonstrativos Atos</h3>
            {importados.length ? <>
              <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>
                <div>Faturamento importado<br/><strong>{moeda(valorAtos)}</strong></div>
                <div>Ticket médio<br/><strong>{vendasAtos?moeda(valorAtos/vendasAtos):"—"}</strong></div>
                <div>PA no Atos<br/><strong>{formatarPA(pecasAtos,vendasAtos)}</strong></div>
                <div>Vendas / peças<br/><strong>{vendasAtos} / {pecasAtos}</strong></div>
              </div>
              <p className="muted">{new Set(importados.map(l=>l.data)).size} dias importados · {importados.filter(l=>{const p=paPorDiaLoja.get(l.data+"-"+l.loja_id);return p&&Number(p.vendas)===Number(l.vendas)&&Number(p.pecas)===Number(l.pecas);}).length} de {importados.length} registros conferem com o PA.</p>
              <p className="muted">Comparação restrita aos registros importados.</p>
              <div className="di-tabela" role="region" aria-label="Demonstrativos Atos" tabIndex={0}><table><thead><tr><th>Data</th><th>Loja</th><th>Valor</th><th>Vendas</th><th>Peças</th><th>Conferência PA</th></tr></thead><tbody>
                {importados.map(l=>{const p=paPorDiaLoja.get(l.data+"-"+l.loja_id);return <tr key={l.data+"-"+l.loja_id}>
                  <td>{l.data.split("-").reverse().join("/")}</td><td>{lojas.find(x=>String(x.id)===String(l.loja_id))?.codigo||l.loja_id}</td><td>{moeda(l.faturamento_centavos)}</td><td>{l.vendas}</td><td>{l.pecas}</td><td>{!p?"Sem lançamento PA":Number(p.vendas)===Number(l.vendas)&&Number(p.pecas)===Number(l.pecas)?"Confere":"Divergente: PA "+p.vendas+" vendas / "+p.pecas+" peças"}</td></tr>;})}
              </tbody></table></div>
            </>:<p>Nenhum demonstrativo Atos importado para esta seleção.</p>}
            <p>A conferência não modifica os lançamentos do PA nem as métricas gerais.</p>
          </section>}
        </section>}
      </>}
      <style jsx global>{`
        .desempenho-individual .panel { min-width: 0; }
        .desempenho-individual h3 { font-weight: 650; margin: 20px 0 8px; }
        .desempenho-individual .di-tabela { max-width: 100%; overflow-x: auto; margin: 10px 0 18px; border: 1px solid rgba(128,128,128,.25); border-radius: 10px; }
        .desempenho-individual .di-tabela table { width: 100%; border-collapse: collapse; font-size: .85rem; font-variant-numeric: tabular-nums; }
        .desempenho-individual .di-tabela th, .desempenho-individual .di-tabela td { padding: 10px 12px; white-space: nowrap; text-align: right; border-bottom: 1px solid rgba(128,128,128,.2); }
        .desempenho-individual .di-tabela th { font-size: .78rem; background: rgba(128,128,128,.08); }
        .desempenho-individual .di-tabela th:first-child, .desempenho-individual .di-tabela td:first-child, .desempenho-individual .di-tabela th:nth-child(2), .desempenho-individual .di-tabela td:nth-child(2) { text-align: left; }
        .desempenho-individual .di-tabela tr:last-child td { border-bottom: 0; }
        @media (max-width: 560px) {
          .desempenho-individual .di-tabela th, .desempenho-individual .di-tabela td { padding: 8px; }
          .desempenho-individual .di-tabela table { font-size: .78rem; }
          .desempenho-individual .di-tabela th { font-size: .74rem; }
        }
      `}</style>
    </main>
  );
}

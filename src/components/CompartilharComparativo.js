"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { corteComparativo } from "@/lib/corteComparativo.mjs";
import { resumoComparativo } from "@/lib/resumoComparativo.mjs";
import { minutosDoHorario } from "@/lib/horariosPeriodos";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" });
const periodoNome = { todos: "Manhã e noite", manha: "Manhã", noite: "Noite" };
const botao = { padding: "9px 12px", border: "1px solid currentColor", borderRadius: 8, cursor: "pointer", background: "transparent", color: "inherit", font: "inherit" };

function desenhar(canvas, resumo, legenda, filtroPeriodo) {
  const largura = 1080;
  const altura = 230 + resumo.linhas.length * 172;
  canvas.width = largura;
  canvas.height = altura;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Canvas indisponível");
  // Usa os mesmos tokens de cor da interface, também na imagem exportada.
  const tema = getComputedStyle(canvas);
  const corTema = (token, fallback) => tema.getPropertyValue(token).trim() || fallback;
  const fundo = corTema("--background", "#f6f3fb");
  const superficie = corTema("--surface", "#ffffff");
  const textoPrincipal = corTema("--foreground", "#241a32");
  const primario = corTema("--primary", "#7650a7");
  const primarioEscuro = corTema("--primary-dark", "#5f3c91");
  const neutro = corTema("--muted", "#756a80");
  const borda = corTema("--border", "#e4ddec");
  const texto = (s, x, y, tamanho, cor = textoPrincipal, peso = 400, max = 990) => {
    c.fillStyle = cor;
    c.font = peso + " " + tamanho + "px system-ui, sans-serif";
    c.fillText(s, x, y, max);
  };
  c.fillStyle = fundo;
  c.fillRect(0, 0, largura, altura);
  c.fillStyle = primario;
  c.fillRect(0, 0, largura, 150);
  texto("LÍDER METAS  /  COMPARATIVO HISTÓRICO", 40, 45, 28, "#ffffff", 700);
  texto(legenda, 40, 92, 38, "#ffffff", 700);
  texto("Períodos: " + periodoNome[filtroPeriodo], 40, 129, 24, "#ffffff");
  resumo.linhas.forEach((linha, i) => {
    const y = 165 + i * 172;
    c.fillStyle = i === 0 ? fundo : superficie;
    c.fillRect(28, y, 1024, 160);
    c.strokeStyle = borda;
    c.lineWidth = 2;
    c.strokeRect(29, y + 1, 1022, 158);
    texto(linha.nome, 48, y + 30, 26, primarioEscuro, 700);
    // Prioriza o ano selecionado na leitura: atual, anterior, mais antigo.
    const ordem = resumo.anos.map((_, j) => j).reverse();
    ordem.forEach((j, coluna) => {
      const v = linha.valores[j];
      const x = 48 + 337 * coluna;
      texto(String(resumo.anos[j]), x, y + 56, 22, coluna === 0 ? primarioEscuro : neutro, 600);
      texto(v.total == null ? "Sem dados" : brl.format(v.total) + (v.parcial ? "*" : ""), x, y + 91, 30, textoPrincipal, 700, 315);
      if (j === resumo.anos.length - 1) {
        linha.variacoes.forEach((delta, k) => {
          const cor = delta > 0 ? "#08783d" : delta < 0 ? "#b42318" : neutro;
          const rotulo = resumo.anos[k] + ": " + (delta == null ? "Sem comparação" : pct.format(delta) + "%");
          texto(rotulo, x, y + 119 + k * 26, 23, cor, 600, 315);
        });
      }
    });
  });
  texto("Variações do ano selecionado vs. cada ano indicado. * Dados incompletos.", 40, altura - 34, 21, neutro);
}

export default function CompartilharComparativo({ contexto, vendas, historicos, lojas, filtroPeriodo, minutosAgora, horarios }) {
  const [aberto, setAberto] = useState(false);
  const [arquivo, setArquivo] = useState(null);
  const [mensagem, setMensagem] = useState("");
  const canvasRef = useRef(null);
  const corte = useMemo(() => corteComparativo({
    contexto, vendas, lojas, filtroLoja: "geral", filtroPeriodo, minutosAgora,
    fimManha: minutosDoHorario(horarios.manhaFim),
    fimNoite: minutosDoHorario(horarios.noiteFim),
  }), [contexto, vendas, lojas, filtroPeriodo, minutosAgora, horarios]);
  const resumo = useMemo(() => resumoComparativo({ contexto, corte, lojas, vendas, historicos, filtroPeriodo }),
    [contexto, corte, lojas, vendas, historicos, filtroPeriodo]);
  const mes = String(contexto.numeroMes).padStart(2, "0");
  const legenda = "01/" + mes + " a " + String(corte.dia).padStart(2, "0") + "/" + mes +
    " · até " + (corte.periodo === "manha" ? "manhã" : "noite");
  const nome = "comparativo-" + contexto.ano + "-" + mes + "-" + corte.dia + "-" + filtroPeriodo + ".png";

  useEffect(() => {
    if (!aberto || !corte.dia || !canvasRef.current) return;
    let cancelado = false;
    const canvas = canvasRef.current;
    try {
      desenhar(canvas, resumo, legenda, filtroPeriodo);
      canvas.toBlob(blob => {
        if (!cancelado && blob) setArquivo({ file: new File([blob], nome, { type: "image/png" }), resumo, nome });
        else if (!cancelado) setMensagem("Não foi possível gerar a imagem.");
      }, "image/png");
    } catch {
      setMensagem("Não foi possível gerar a imagem neste navegador.");
    }
    return () => { cancelado = true; };
  }, [aberto, corte.dia, resumo, legenda, filtroPeriodo, nome]);
  const file = arquivo?.resumo === resumo && arquivo?.nome === nome ? arquivo.file : null;
  function baixar() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function compartilhar() {
    if (!file) return;
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Comparativo histórico" });
      } else {
        baixar();
        setMensagem("Imagem exportada. Anexe-a ao grupo do WhatsApp.");
      }
    } catch (erro) {
      if (erro?.name !== "AbortError") setMensagem("Não foi possível compartilhar. Use Baixar PNG.");
    }
  }
  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" style={botao} disabled={!corte.dia} aria-expanded={aberto}
        onClick={() => { setMensagem(""); setAberto(v => !v); }}>
        {aberto ? "Fechar relatório" : "Compartilhar relatório"}
      </button>
      {!corte.dia && <p>Relatório disponível após um turno completo das lojas.</p>}
      {aberto && corte.dia > 0 && (
        <div style={{ marginTop: 10 }}>
          <p>Consolidado e todas as lojas, no mesmo corte. Respeita o filtro de período, não o de loja.</p>
          <canvas ref={canvasRef} role="img" aria-label={"Comparativo histórico: " + legenda + ". " + resumo.linhas.map(l => l.nome + ": " + resumo.anos.map((_, i) => i).reverse().map(i => resumo.anos[i] + " " + (l.valores[i].total == null ? "sem dados" : brl.format(l.valores[i].total) + (l.valores[i].parcial ? ", incompleto" : ""))).join("; ")).join(". ")} style={{ display: "block", width: "100%", maxWidth: 720, height: "auto", borderRadius: 8 }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button type="button" style={botao} disabled={!file} onClick={compartilhar}>Compartilhar imagem</button>
            <button type="button" style={botao} disabled={!file} onClick={baixar}>Baixar PNG</button>
          </div>
          {mensagem && <p role="status">{mensagem}</p>}
        </div>
      )}
    </div>
  );
}

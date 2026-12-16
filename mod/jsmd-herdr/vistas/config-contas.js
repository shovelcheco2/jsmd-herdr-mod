// A seção "Agentes" (era Contas) da área de configurações (vista `config`): quem aparece na vista Agentes e em que ordem, a fonte de
// cada provedor (automática ou manual), as quotas manuais (na unidade que a pessoa digitar, D63), os provedores
// personalizados e as barras da linha compacta. Porte da engrenagem de `herdr/mods/as-contas/main.js` (`main`).
// Grava na hora pelo `gravarConfigDasContas` (o `shared`): a vista Agentes aberta redesenha sozinha. Não lê nada de
// fora: as barras disponíveis vêm do que o leitor da vista Agentes já guardou na memória do módulo. Os provedores são o
// Claude e os dos plugins instalados (D79). Num provedor de saldo com chave (o plugin da DeepSeek), o arquivo da chave (só o caminho; a chave nunca passa por aqui): trocar manda `contas.atualizar` à vista Agentes.
import { div } from "gpui-kit";
import { run } from "herdr";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { formatarValorQuota, montarCrachas, rotuloDaRenovacao } from "../lib/contas/apresentacao.js";
import {
  LIMIARES, adicionarProvedor, alternarLimiar, alternarVisivel, dataDaQuotaParaTexto, limiaresLigados, definirArquivoDaChave, definirFonte, definirLinha, moverProvedor, provedores, removerProvedor, removerQuota,
  salvarQuota, MAX_NA_LINHA,
} from "../lib/contas/config.js";
import { arquivoDaChave as arquivoEmUso, arquivoPadraoDaChaveDe, gravarConfigDasContas, leitorDasContas, lerConfigDasContas } from "../lib/contas-do-mod.js";
import { nota, subtitulo, tituloDaSecao } from "./pecas-config.js";
import { botaoDeTexto } from "./ui.js";
import { iconeDoProvedor } from "./pecas-contas.js";

/** O estado da seção, criado ao entrar nela (num evento ou no `init`, nunca no `render`). */
export function criarEstadoDeContas() {
  const e = {
    sel: null,
    editando: null, // id da quota em edição (null: quota nova)
    erro: null,
    aviso: null,
    inNome: InputState.new({ placeholder: "ex.: Créditos" }),
    inUsado: InputState.new({ placeholder: "0" }),
    inLimite: InputState.new({ placeholder: "ex.: 20" }),
    inUnidade: InputState.new({ placeholder: "ex.: US$, R$, tokens, créditos" }),
    inRenova: InputState.new({ placeholder: "AAAA-MM-DD ou DD/MM (opcional)" }),
    inNovo: InputState.new({ placeholder: "Novo provedor (ex.: OpenRouter)" }),
    inChave: InputState.new({ placeholder: "vazio: o arquivo padrão (abaixo)" }),
  };
  for (const s of campos(e)) s.on("change", (_ev, c) => c?.notify?.());
  // O campo da chave começa com o arquivo do primeiro provedor que lê com chave; escolher outro troca (`linha`).
  const arquivo = provedores(lerConfigDasContas()).find((p) => p.chave)?.arquivo;
  if (arquivo) e.inChave.set_value(arquivo);
  return e;
}

const campos = (e) => [e.inNome, e.inUsado, e.inLimite, e.inUnidade, e.inRenova, e.inNovo, e.inChave];
export const soltarEstadoDeContas = (e) => {
  for (const s of e ? campos(e) : []) s.release?.();
};

function limparFormulario(e) {
  e.editando = null;
  for (const s of [e.inNome, e.inUsado, e.inLimite, e.inUnidade, e.inRenova]) if (s.value()) s.set_value("");
}

/** Aplica uma ação pura à configuração e grava; `{ config, erro }` ou a configuração direto. */
function aplicar(e, f, cx) {
  const r = f(lerConfigDasContas());
  if (r && typeof r === "object" && "erro" in r && "config" in r) {
    e.erro = r.erro;
    if (!r.erro) gravarConfigDasContas(r.config);
  } else {
    e.erro = null;
    gravarConfigDasContas(r);
  }
  cx?.notify?.();
  return r;
}

export function corpoContas(t, e) {
  const cab = tituloDaSecao(t, "Agentes", "O que a vista Agentes mostra: ordem, quem aparece, a fonte de cada provedor, quotas manuais, as barras da linha e os avisos de limite. Vale na hora.");
  if (!e) return v_flex().gap(8).child(cab).child(nota(t, "contas-sem", "Agentes indisponíveis durante a checagem do herdr-app."));
  const cfg = lerConfigDasContas();
  const lista = provedores(cfg);
  const sel = lista.find((p) => p.id === e.sel) ?? lista[0];
  const agora = Date.now();
  const campo = (estado, id) => Input.new(estado).id(id).h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input)
    .text_size(12).text_color(t.foreground);
  const rotuloDoCampo = (texto) => div().text_size(11).text_color(t.muted).child(texto);

  const linha = (p, i) => {
    const marcado = p.id === sel.id;
    const fonte = !p.leitor ? "sem fonte automática" : p.fonte === "auto" ? "automática" : "manual";
    return h_flex().id(`prov-${p.id}`).h(40).px(10).gap(8).flex_none().items_center().rounded(6)
      .bg(marcado ? t.selected : t.raised).border(1).border_color(marcado ? t.accent : t.border)
      .child(h_flex().id(`prov-sel-${p.id}`).flex_1().min_w(0).h_full().gap(8).items_center().cursor_pointer()
        .tooltip(`Editar ${p.nome}: fonte, quotas manuais e barras da linha`)
        .on_click((_ev, c) => {
          e.sel = p.id;
          e.erro = null;
          limparFormulario(e);
          if (p.chave && e.inChave.value() !== (p.arquivo ?? "")) e.inChave.set_value(p.arquivo ?? "");
          c?.notify?.();
        })
        .child(iconeDoProvedor(t, p, 16))
        .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(p.visivel ? t.foreground : t.muted).child(p.nome))
        .child(div().flex_none().text_size(11).text_color(t.muted).child(p.visivel ? fonte : `oculto · ${fonte}`)))
      .child(botaoDeTexto(t, { id: `prov-subir-${p.id}`, rotulo: "↑", dica: `Subir ${p.nome} na vista Agentes`, aoClicar: (_ev, c) => aplicar(e, (x) => moverProvedor(x, p.id, -1), c), ativo: i > 0 }))
      .child(botaoDeTexto(t, { id: `prov-descer-${p.id}`, rotulo: "↓", dica: `Descer ${p.nome} na vista Agentes`, aoClicar: (_ev, c) => aplicar(e, (x) => moverProvedor(x, p.id, 1), c), ativo: i < lista.length - 1 }))
      .child(botaoDeTexto(t, { id: `prov-ver-${p.id}`, rotulo: p.visivel ? "Esconder" : "Mostrar", dica: p.visivel ? `Esconder ${p.nome} (não é mais lido)` : `Mostrar ${p.nome} na vista Agentes`, aoClicar: (_ev, c) => aplicar(e, (x) => alternarVisivel(x, p.id), c) }))
      .when(p.personalizado, (el) => el.child(botaoDeTexto(t, { id: `prov-remover-${p.id}`, rotulo: "Remover", dica: `Remover o provedor ${p.nome} e as quotas dele`, aoClicar: (_ev, c) => {
        if (e.sel === p.id) e.sel = null;
        aplicar(e, (x) => removerProvedor(x, p.id), c);
      }, perigo: true })));
  };

  // A fonte do escolhido.
  const fonte = sel.leitor
    ? h_flex().gap(6).flex_none()
      .child(botaoDeTexto(t, { id: "fonte-auto", rotulo: "Automática", dica: `Ler ${sel.nome} pela fonte local, sem gastar tokens`, aoClicar: (_ev, c) => aplicar(e, (x) => definirFonte(x, sel.id, "auto"), c), marcado: sel.fonte === "auto" }))
      .child(botaoDeTexto(t, { id: "fonte-manual", rotulo: "Manual", dica: `Usar só as quotas manuais em ${sel.nome}`, aoClicar: (_ev, c) => aplicar(e, (x) => definirFonte(x, sel.id, "manual"), c), marcado: sel.fonte === "manual" }))
    : nota(t, "fonte-sem-leitor", `${sel.nome} não tem fonte automática: as barras são as quotas manuais.`);

  // As barras da linha compacta (o alfinete do crachá), entre as que o provedor tem agora.
  const cracha = montarCrachas({ config: cfg, ver: leitorDasContas.ver, agora }).find((c) => c.id === sel.id);
  const escolha = cfg.linha?.[sel.id] ?? [];
  const barras = cracha?.barras ?? [];
  const linhaDoCracha = v_flex().gap(4).flex_none()
    .child(h_flex().gap(6).flex_wrap().children(barras.map((b) => {
      const ligada = escolha.includes(b.id);
      return botaoDeTexto(t, { id: `linha-${sel.id}-${b.id}`, rotulo: ligada ? `✓ ${b.rotulo}` : b.rotulo, dica: ligada ? `Tirar "${b.rotulo}" da linha de ${sel.nome}` : `Mostrar "${b.rotulo}" na linha de ${sel.nome} (até ${MAX_NA_LINHA})`, aoClicar: (_ev, c) => aplicar(e, (x) => definirLinha(x, sel.id, ligada ? escolha.filter((id) => id !== b.id) : [...escolha, b.id]), c), marcado: ligada });
    }))
      .when(escolha.length > 0, (el) => el.child(botaoDeTexto(t, { id: `linha-padrao-${sel.id}`, rotulo: "Padrão", dica: "Voltar ao padrão: 5 h e semana", aoClicar: (_ev, c) => aplicar(e, (x) => definirLinha(x, sel.id, []), c) }))))
    .when(!barras.length, (el) => el.child(nota(t, "linha-sem-barras", sel.fonte === "manual"
      ? "Sem quotas ainda: acrescente abaixo."
      : "Ainda sem barras lidas: abra a vista Agentes (no painel da direita) para ler.")));

  // As quotas manuais.
  const quota = (q) => h_flex().id(`quota-${q.id}`).h(36).px(10).gap(8).flex_none().items_center().rounded(6).bg(t.raised).border(1).border_color(t.border)
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(q.nome))
    .child(div().flex_none().text_size(11.5).text_color(t.muted)
      .child([formatarValorQuota(q.usado, q.limite, q.unidade) ?? `${q.usado}/${q.limite}`, q.renovaEm ? `renova ${rotuloDaRenovacao(q.renovaEm, agora)}` : null].filter(Boolean).join(" · ")))
    .child(botaoDeTexto(t, { id: `editar-quota-${q.id}`, rotulo: "Editar", dica: `Editar a quota ${q.nome}`, aoClicar: (_ev, c) => {
      e.editando = q.id;
      e.erro = null;
      e.inNome.set_value(q.nome);
      e.inUsado.set_value(String(q.usado));
      e.inLimite.set_value(String(q.limite));
      e.inUnidade.set_value(q.unidade ?? "");
      e.inRenova.set_value(dataDaQuotaParaTexto(q.renovaEm));
      c?.notify?.();
    } }))
    .child(botaoDeTexto(t, { id: `remover-quota-${q.id}`, rotulo: "Remover", dica: `Remover a quota ${q.nome}`, aoClicar: (_ev, c) => {
      if (e.editando === q.id) limparFormulario(e);
      aplicar(e, (x) => removerQuota(x, sel.id, q.id), c);
    }, perigo: true }));

  const formulario = v_flex().id("form-quota").gap(6).p(10).flex_none().rounded(8).border(1).border_color(e.editando ? t.accent : t.border)
    .child(h_flex().gap(8)
      .child(v_flex().flex_1().gap(2).child(rotuloDoCampo("Nome")).child(campo(e.inNome, "campo-quota-nome")))
      .child(v_flex().flex_1().gap(2).child(rotuloDoCampo("Unidade (como quiser)")).child(campo(e.inUnidade, "campo-quota-unidade"))))
    .child(h_flex().gap(8)
      .child(v_flex().flex_1().gap(2).child(rotuloDoCampo("Usado")).child(campo(e.inUsado, "campo-quota-usado")))
      .child(v_flex().flex_1().gap(2).child(rotuloDoCampo("Limite")).child(campo(e.inLimite, "campo-quota-limite")))
      .child(v_flex().flex_1().gap(2).child(rotuloDoCampo("Renova")).child(campo(e.inRenova, "campo-quota-renova"))))
    .child(h_flex().gap(6).justify_end()
      .when(Boolean(e.editando), (el) => el.child(botaoDeTexto(t, { id: "cancelar-quota", rotulo: "Cancelar", dica: "Descartar a edição desta quota", aoClicar: (_ev, c) => {
        limparFormulario(e);
        e.erro = null;
        c?.notify?.();
      } })))
      .child(botaoDeTexto(t, { id: "salvar-quota", rotulo: e.editando ? "Salvar quota" : "Acrescentar quota", dica: e.editando ? "Gravar a quota editada" : `Acrescentar a quota em ${sel.nome}`, aoClicar: (_ev, c) => {
        const r = aplicar(e, (x) => salvarQuota(x, sel.id, {
          id: e.editando ?? undefined, nome: e.inNome.value(), usado: e.inUsado.value(), limite: e.inLimite.value(), unidade: e.inUnidade.value(), renovaEm: e.inRenova.value(),
        }), c);
        if (!r.erro) {
          limparFormulario(e);
          c?.notify?.();
        }
      }, marcado: true })));

  // O arquivo da chave (provedor com `chave`, como a DeepSeek): o caminho, nunca a chave.
  const gravarArquivo = (texto, c) => {
    const r = aplicar(e, (x) => definirArquivoDaChave(x, sel.id, texto), c);
    if (!r.erro) {
      if (e.inChave.value() !== (r.config.itens[sel.id]?.arquivo ?? "")) e.inChave.set_value(r.config.itens[sel.id]?.arquivo ?? "");
      run("jsmd-herdr.contas.atualizar"); // a vista Agentes à mostra relê com o arquivo novo
      c?.notify?.();
    }
  };
  const arquivoDaChave = v_flex().id("arquivo-chave").gap(6).flex_none()
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().child(campo(e.inChave, "campo-arquivo-chave")))
      .child(botaoDeTexto(t, { id: "salvar-arquivo-chave", rotulo: "Salvar", dica: `Usar este arquivo para a chave de ${sel.nome} (absoluto ou ~/…; vazio: o padrão)`, aoClicar: (_ev, c) => gravarArquivo(e.inChave.value(), c), marcado: true }))
      .when(Boolean(sel.arquivo), (el) => el.child(botaoDeTexto(t, { id: "arquivo-chave-padrao", rotulo: "Padrão", dica: `Voltar ao arquivo padrão (${arquivoPadraoDaChaveDe(sel.id)})`, aoClicar: (_ev, c) => gravarArquivo("", c) }))))
    .child(nota(t, "arquivo-chave-em-uso", `Em uso: ${sel.chave ? arquivoEmUso(sel.id) : ""}`))
    .child(nota(t, "arquivo-chave-como", "O arquivo tem só a chave da API (sk-…), numa linha. Proteja com chmod 600: se estiver mais aberto, a vista Agentes avisa. A chave vai ao curl pela entrada padrão e não aparece em comando, log nem configuração."));

  const novo = h_flex().gap(6).flex_none().items_center()
    .child(div().flex_1().child(campo(e.inNovo, "campo-novo-provedor")))
    .child(botaoDeTexto(t, { id: "acrescentar-provedor", rotulo: "Acrescentar provedor", dica: "Criar um provedor personalizado (só quotas manuais)", aoClicar: (_ev, c) => {
      const r = aplicar(e, (x) => adicionarProvedor(x, e.inNovo.value()), c);
      if (!r.erro) {
        e.sel = r.id;
        e.inNovo.set_value("");
        limparFormulario(e);
        c?.notify?.();
      }
    } }));

  // Os avisos de limite (HERDR-100): globais, cada limiar liga e desliga.
  const ligados = limiaresLigados(cfg);
  const avisos = h_flex().id("avisos-de-limite").gap(6).flex_none()
    .children(LIMIARES.map((n) => botaoDeTexto(t, {
      id: `aviso-limiar-${n}`, rotulo: `${n}%`, dica: `Avisar quando uma janela passar de ${n}%`, marcado: ligados.includes(n),
      aoClicar: (_ev, c) => aplicar(e, (x) => alternarLimiar(x, n), c),
    })));

  return v_flex().gap(8)
    .child(cab)
    .child(v_flex().id("provedores").gap(4).children(lista.map(linha)))
    .child(novo)
    .when(Boolean(e.erro), (el) => el.child(div().id("erro-contas").text_size(12).text_color(t.blocked).child(e.erro ?? "")))
    .child(subtitulo(t, "Avisos de limite"))
    .child(avisos)
    .child(nota(t, "nota-avisos", "Avisa uma vez por janela (5 h, semana e teto por modelo) ao passar do limiar; quotas manuais e saldo não avisam."))
    .child(subtitulo(t, `${sel.nome}: fonte`))
    .child(fonte)
    .when(sel.fonte === "auto" && !sel.saldo, (el) => el.child(nota(t, "nota-auto", "Lido sem gastar tokens. Medidores automáticos não mostram dinheiro (US$).")))
    .when(sel.fonte === "auto" && Boolean(sel.saldo), (el) => el
      .child(nota(t, "nota-saldo", `É saldo em dinheiro, na moeda que a API devolver; não é medidor de limite.${sel.nota ? ` ${sel.nota}` : ""}`))
      .when(Boolean(sel.chave), (el2) => el2
        .child(subtitulo(t, `${sel.nome}: arquivo da chave`))
        .child(arquivoDaChave)))
    .when(!sel.saldo || sel.fonte === "manual", (el) => el
      .child(subtitulo(t, `${sel.nome}: barras da linha (até ${MAX_NA_LINHA}; sem escolha, 5 h e semana)`))
      .child(linhaDoCracha))
    .when(sel.fonte === "manual", (el) => el
      .child(subtitulo(t, `${sel.nome}: quotas manuais`))
      .child(v_flex().id("quotas").gap(4).children(sel.quotas.length ? sel.quotas.map(quota) : [nota(t, "sem-quotas", "Nenhuma quota ainda.")]))
      .child(formulario));
}

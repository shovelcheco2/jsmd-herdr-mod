// A seção "Agentes próprios" da área de configurações (vista `config`, HERDR-124): um programa que o herdr vê como
// outro (o `empresa-claude` é o `claude` com outro CLAUDE_CONFIG_DIR) ganha nome e um selo, o logo da empresa no
// canto inferior esquerdo do ícone. Cada um é: nome, programa base (a chave do herdr), a regra VARIÁVEL=valor que o
// reconhece no ambiente do processo e a imagem do selo (copiada para a casa do herdr-app). Grava no `shared`: as
// vistas abertas redesenham sozinhas. Regras e reconhecimento: `lib/agentes-proprios.js`.
import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { pickFiles, terminals } from "herdr";
import { comSelo, removerAgente, salvarAgente } from "../lib/agentes-proprios.js";
import { apagarSelo, copiarSelo, gravarConfigDosAgentesProprios, lerConfigDosAgentesProprios } from "../lib/agentes-proprios-do-mod.js";
import { nota, subtitulo, tituloDaSecao } from "./pecas-config.js";
import { botaoDeTexto, iconeDoPrograma } from "./ui.js";

/** O estado da seção, criado ao entrar nela (num evento ou no `init`, nunca no `render`). */
export function criarEstadoDosProprios() {
  const e = {
    editando: null, // id em edição (null: um novo)
    erro: null,
    aviso: null,
    salvando: false,
    inNome: InputState.new({ placeholder: "ex.: Claude da Empresa" }),
    inBase: InputState.new({ placeholder: "ex.: claude" }),
    inRegra: InputState.new({ placeholder: "ex.: CLAUDE_CONFIG_DIR=~/.claude-empresa" }),
    inSelo: InputState.new({ placeholder: "a imagem do logo: ~/logos/empresa.svg (SVG, PNG, JPG ou WebP)" }),
  };
  e.inBase.set_value("claude");
  for (const s of campos(e)) s.on("change", (_ev, c) => c?.notify?.());
  return e;
}

const campos = (e) => [e.inNome, e.inBase, e.inRegra, e.inSelo];
export const soltarEstadoDosProprios = (e) => {
  for (const s of e ? campos(e) : []) s.release?.();
};

function limpar(e) {
  e.editando = null;
  for (const s of [e.inNome, e.inRegra, e.inSelo]) if (s.value()) s.set_value("");
  if (e.inBase.value() !== "claude") e.inBase.set_value("claude");
}

/** O Program da base para a prévia: o de um terminal que já roda o programa, ou o ícone que o herdr traz. */
function programaDaBase(base) {
  const visto = (terminals() ?? []).find((x) => x?.program?.key === base)?.program;
  return visto ?? { key: base, name: base, icon: `icons/${base}.svg`, tint: false, tile: null, color: null };
}

/**
 * Salva o formulário: valida, copia a imagem nova (se o campo não é o selo já gravado) e grava. A cópia espera um
 * `await`: vai numa tarefa (o `cx` do clique não vale depois dele).
 */
function salvar(e, cx) {
  if (e.salvando) return;
  const atual = lerConfigDosAgentesProprios();
  const antigo = atual.itens.find((i) => i.id === e.editando) ?? null;
  const dados = { id: e.editando, nome: e.inNome.value(), base: e.inBase.value(), regra: e.inRegra.value() };
  const prova = salvarAgente(atual, { ...dados, selo: antigo?.selo ?? null });
  if (prova.erro) {
    e.erro = prova.erro;
    cx.notify();
    return;
  }
  const campoSelo = e.inSelo.value().trim();
  const mesmoSelo = campoSelo === (antigo?.selo ?? "");
  e.salvando = true;
  e.erro = null;
  cx.notify();
  cx.spawn(async (c) => {
    let selo = antigo?.selo ?? null;
    if (!campoSelo) selo = null;
    else if (!mesmoSelo) {
      const r = await copiarSelo(campoSelo, prova.id);
      if (r.erro) {
        e.erro = r.erro;
        e.salvando = false;
        c.notify();
        return;
      }
      selo = r.selo;
    }
    const r = salvarAgente(lerConfigDosAgentesProprios(), { ...dados, id: prova.id, selo });
    e.salvando = false;
    if (r.erro) e.erro = r.erro;
    else {
      gravarConfigDosAgentesProprios(r.config);
      if (antigo?.selo && antigo.selo !== selo) apagarSelo(antigo.selo);
      e.aviso = `${r.config.itens.find((i) => i.id === r.id)?.nome ?? "Agente"} salvo.`;
      limpar(e);
    }
    c.notify();
  });
}

export function corpoProprios(t, e) {
  const cab = tituloDaSecao(t, "Agentes próprios",
    "Um programa com outra conta ou outra configuração (ex.: o claude da empresa) ganha nome e selo próprios: o logo da empresa no canto do ícone, na barra, nas abas e nas notificações; e uma linha própria na vista Agentes, com o uso da conta dele.");
  if (!e) return v_flex().gap(8).child(cab).child(nota(t, "proprios-sem", "Indisponível durante a checagem do herdr-app."));
  const cfg = lerConfigDosAgentesProprios();
  const campo = (estado, id) => Input.new(estado).id(id).h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input)
    .text_size(12).text_color(t.foreground);
  const rotulo = (texto) => div().text_size(11).text_color(t.muted).child(texto);

  const linha = (i) => {
    const marcado = e.editando === i.id;
    return h_flex().id(`proprio-${i.id}`).h(40).px(10).gap(10).flex_none().items_center().rounded(6)
      .bg(marcado ? t.selected : t.raised).border(1).border_color(marcado ? t.accent : t.border)
      .child(div().flex_none().p(3).child(iconeDoPrograma(t, comSelo(programaDaBase(i.base), i), 18)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).text_color(t.foreground).child(i.nome))
        .child(div().truncate().text_size(11).text_color(t.muted).child(`${i.base} com ${i.variavel}=${i.valor}${i.selo ? "" : " · sem selo"}`)))
      .child(botaoDeTexto(t, { id: `editar-proprio-${i.id}`, rotulo: "Editar", dica: `Editar ${i.nome}: nome, programa, regra e selo`, aoClicar: (_ev, c) => {
        e.editando = i.id;
        e.erro = null;
        e.aviso = null;
        e.inNome.set_value(i.nome);
        e.inBase.set_value(i.base);
        e.inRegra.set_value(`${i.variavel}=${i.valor}`);
        e.inSelo.set_value(i.selo ?? "");
        c?.notify?.();
      } }))
      .child(botaoDeTexto(t, { id: `remover-proprio-${i.id}`, rotulo: "Remover", dica: `Remover ${i.nome} (o programa volta a aparecer como ${i.base})`, perigo: true, aoClicar: (_ev, c) => {
        gravarConfigDosAgentesProprios(removerAgente(lerConfigDosAgentesProprios(), i.id));
        apagarSelo(i.selo);
        if (e.editando === i.id) limpar(e);
        e.aviso = null;
        c?.notify?.();
      } }));
  };

  const escolher = (_ev, x) => x.spawn(async (c) => {
    let escolhidos = null;
    try {
      escolhidos = await pickFiles({ prompt: "Usar como selo" });
    } catch (err) {
      e.erro = `O seletor de arquivos falhou: ${err}`;
    }
    if (escolhidos?.[0]) e.inSelo.set_value(escolhidos[0]);
    c.notify();
  });

  const formulario = v_flex().id("form-proprio").gap(6).p(10).flex_none().rounded(8).border(1).border_color(e.editando ? t.accent : t.border)
    .child(h_flex().gap(8)
      .child(v_flex().flex_1().gap(2).child(rotulo("Nome (aparece na dica)")).child(campo(e.inNome, "campo-proprio-nome")))
      .child(v_flex().w(150).flex_none().gap(2).child(rotulo("Programa (chave do herdr)")).child(campo(e.inBase, "campo-proprio-base"))))
    .child(v_flex().gap(2).child(rotulo("Reconhecer pelo ambiente do processo (VARIÁVEL=valor; ~/ é a casa de quem roda)"))
      .child(campo(e.inRegra, "campo-proprio-regra")))
    .child(v_flex().gap(2).child(rotulo("Selo: o logo da empresa, desenhado no canto inferior esquerdo do ícone"))
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().child(campo(e.inSelo, "campo-proprio-selo")))
        .child(botaoDeTexto(t, { id: "escolher-selo", rotulo: "Escolher…", dica: "Escolher a imagem do selo (SVG, PNG, JPG ou WebP)", aoClicar: escolher }))))
    .child(h_flex().gap(6).justify_end()
      .when(Boolean(e.editando), (el) => el.child(botaoDeTexto(t, { id: "cancelar-proprio", rotulo: "Cancelar", dica: "Descartar a edição", aoClicar: (_ev, c) => {
        limpar(e);
        e.erro = null;
        c?.notify?.();
      } })))
      .child(botaoDeTexto(t, {
        id: "salvar-proprio", rotulo: e.salvando ? "Salvando…" : e.editando ? "Salvar" : "Acrescentar",
        dica: e.editando ? "Gravar as mudanças deste agente" : "Acrescentar o agente próprio", aoClicar: (_ev, c) => salvar(e, c), marcado: true, ativo: !e.salvando,
      })));

  return v_flex().gap(8)
    .child(cab)
    .child(v_flex().id("proprios").gap(4).children(cfg.itens.length ? cfg.itens.map(linha)
      : [nota(t, "proprios-vazio", "Nenhum ainda. Exemplo: Claude da Empresa, programa claude, regra CLAUDE_CONFIG_DIR=~/.claude-empresa e o logo da empresa como selo.")]))
    .when(Boolean(e.erro), (el) => el.child(div().id("erro-proprios").text_size(12).text_color(t.blocked).child(e.erro ?? "")))
    .when(Boolean(e.aviso) && !e.erro, (el) => el.child(div().id("aviso-proprios").text_size(12).text_color(t.working).child(e.aviso ?? "")))
    .child(subtitulo(t, e.editando ? "Editar" : "Novo agente próprio"))
    .child(formulario)
    .child(nota(t, "proprios-como", "O mod lê, uma vez por processo, o ambiente do programa em primeiro plano do terminal (/proc/<pid>/environ, também em outra máquina) e só guarda as variáveis das regras. Um alias como empresa-claude='CLAUDE_CONFIG_DIR=~/.claude-empresa claude' é reconhecido assim, digitado em qualquer terminal."));
}

// A seção "Gestor e equipe" da área de configurações (M3, D51/D64/D75/D76), por pasta: os provedores liberados (pasta
// nova: só o Claude), o gestor e os trabalhadores (programa, modelo, esforço, "quando usar"), os limites (simultâneos,
// worktree, PR, teto de uso de 5 h), os três textos do usuário por pasta ("para o gestor", "para os trabalhadores" e
// "para o planejador", M7, somados ao fim das orientações de cada papel; o protocolo é fixo) e as instruções de cada
// épico (vão no épico, pelo programa de tickets), e a prévia das orientações que o PRÓXIMO gestor e os trabalhadores
// recebem. A equipe grava por `publicar` (`jsmd-herdr.equipe`). Lê o programa de tickets só ao entrar, ao trocar de
// pasta e ao escolher um épico (eventos: `trocarPasta` roda no `init` e no clique, nunca no `render`). Os programas são
// o Claude e os dos plugins instalados (D79); o que a equipe guarda de um plugin que saiu aparece marcado e fica
// guardado, sem entrar no gestor.
import { div } from "gpui-kit";
import { Input, InputState, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import {
  acrescentarMembro, bloquearProvedor, definirLimites, editarMembro, equipeDaPasta, equipeGuardada, liberarProvedor, motivoDaIndisponivel, nomeDoPrograma, programaInstalado,
  programas, removerMembro,
} from "./equipe.js";
import { definirInstrucoesDoEpico, gravarEquipe, lerEquipeDoMod, previaDasOrientacoes } from "./gestor-do-mod.js";
import { tickets } from "./tickets-do-mod.js";
import { cena } from "../../vistas/estado.js";
import { nota, subtitulo, tituloDaSecao } from "../../vistas/pecas-config.js";
import { blocoDePasta, botaoDeTexto } from "../../vistas/ui.js";

const ESFORCOS = ["low", "medium", "high"];

/** O estado da seção, criado ao entrar nela (num evento ou no `init`, nunca no `render`). */
export function criarEstadoDoGestor(cx) {
  const c = cena();
  const pastas = c.estado.pastas;
  const e = {
    pasta: pastas.some((p) => p.id === c.escopo) ? c.escopo : pastas[0]?.id ?? null,
    editando: null, // "gestor" | índice do trabalhador
    rascunho: null, // { programa, esforco } do membro em edição
    epicos: null, // os épicos da pasta (lidos ao entrar e ao trocar de pasta)
    epico: null,
    previa: null, // { gestor, trabalhador, caminhos }
    verPrevia: "gestor",
    aviso: null,
    inModelo: InputState.new({ placeholder: "ex.: sonnet, gpt-5.6-luna" }),
    inQuando: InputState.new({ placeholder: "Quando o gestor deve escolher este" }),
    inParaGestor: TextareaState.new({ placeholder: "O que o gestor desta pasta deve saber além do protocolo (opcional)", rows: 4 }),
    inParaTrabalhadores: TextareaState.new({ placeholder: "O que os trabalhadores desta pasta devem saber além do protocolo (opcional)", rows: 4 }),
    inParaPlanejador: TextareaState.new({ placeholder: "O que o planejador desta pasta deve saber ao dividir um épico (opcional)", rows: 3 }),
    inEpico: TextareaState.new({ placeholder: "Instruções só para este épico (o gestor dele as lê)", rows: 3 }),
  };
  for (const s of campos(e)) s.on("change", (_ev, x) => x?.notify?.());
  trocarPasta(e, e.pasta, cx);
  return e;
}

const campos = (e) => [e.inModelo, e.inQuando, e.inParaGestor, e.inParaTrabalhadores, e.inParaPlanejador, e.inEpico];
export const soltarEstadoDoGestor = (e) => {
  for (const s of e ? campos(e) : []) s.release?.();
};

/** Recalcula a prévia (a equipe mudou ou a pasta mudou). */
function recalcular(e, cx) {
  const pasta = e.pasta;
  if (!pasta) return;
  cx?.spawn?.(async (x) => {
    const p = await previaDasOrientacoes(pasta).catch(() => null);
    if (e.pasta === pasta) e.previa = p;
    x.notify();
  });
}

/** Troca a pasta da seção: relê a equipe nos campos, os épicos e a prévia. Só num evento (clique) ou no `init`. */
function trocarPasta(e, pasta, cx) {
  e.pasta = pasta;
  e.editando = null;
  e.epicos = null;
  e.epico = null;
  e.previa = null;
  e.aviso = null;
  e.inEpico.set_value("");
  const eq = pasta ? equipeDaPasta(lerEquipeDoMod(), pasta) : null;
  e.inParaGestor.set_value(eq?.paraGestor ?? "");
  e.inParaTrabalhadores.set_value(eq?.paraTrabalhadores ?? "");
  e.inParaPlanejador.set_value(eq?.paraPlanejador ?? "");
  if (!pasta) return;
  recalcular(e, cx);
  cx?.spawn?.(async (x) => {
    const r = await tickets(["listar", "--pasta", pasta]);
    if (e.pasta !== pasta) return;
    e.epicos = r.ok ? r.epicos.map((ep) => ({ id: ep.id, titulo: ep.titulo })) : [];
    if (!r.ok) e.aviso = { texto: `Épicos não lidos: ${r.erro}`, erro: true };
    x.notify();
  });
}

function escolherEpico(e, id, cx) {
  e.epico = id;
  e.inEpico.set_value("");
  const pasta = e.pasta;
  cx?.spawn?.(async (x) => {
    const r = await tickets(["listar", "--pasta", pasta, "--epico", id]);
    if (e.epico !== id) return;
    e.inEpico.set_value(r.ok ? r.epicos[0]?.instrucoes ?? "" : "");
    if (!r.ok) e.aviso = { texto: `Instruções do épico não lidas: ${r.erro}`, erro: true };
    x.notify();
  });
}

/** Aplica uma edição de `lib/equipe.js` à pasta e grava; a prévia se refaz. */
function mudar(e, f, cx) {
  gravarEquipe(f(lerEquipeDoMod(), e.pasta));
  e.aviso = null;
  recalcular(e, cx);
  cx?.notify?.();
}

function abrirEdicao(e, qual, m) {
  e.editando = qual;
  e.rascunho = { programa: m.programa, esforco: m.esforco };
  e.inModelo.set_value(m.modelo);
  e.inQuando.set_value(qual === "gestor" ? "" : m.quandoUsar);
}

function salvarEdicao(e, cx) {
  const parcial = { ...e.rascunho, modelo: e.inModelo.value().trim() };
  if (e.editando !== "gestor") parcial.quandoUsar = e.inQuando.value().trim();
  const antes = lerEquipeDoMod();
  const depois = editarMembro(antes, e.pasta, e.editando, parcial);
  // Modelo fora do formato (`lib/equipe.js`) volta ao padrão do programa: a pessoa vê na linha o que ficou.
  gravarEquipe(depois);
  e.editando = null;
  recalcular(e, cx);
  cx?.notify?.();
}

export function corpoGestor(t, e, cx, { irPara = null } = {}) {
  const cab = tituloDaSecao(t, "Gestor e equipe", "Por pasta: quem o gestor pode chamar, com que modelo, os limites e as instruções. Vale para o próximo gestor que nascer.");
  if (!e) return v_flex().gap(8).child(cab).child(nota(t, "gestor-sem", "Indisponível durante a checagem do herdr-app."));
  const c = cena();
  const pastas = c.estado.pastas;
  if (!pastas.length) return v_flex().gap(8).child(cab).child(nota(t, "gestor-sem-pastas", "Crie uma pasta antes (seção Pastas): a equipe é por pasta."));
  const pasta = pastas.find((p) => p.id === e.pasta);
  const campo = (estado, id) => Input.new(estado).id(id).h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).text_size(12).text_color(t.foreground);
  const area = (estado, id, alto) => Textarea.new(estado).id(id).h(alto).px(8).py(4).rounded(6).border(1).border_color(t.border).bg(t.input).text_size(12).text_color(t.foreground);
  const rotulo = (texto) => div().text_size(11).text_color(t.muted).child(texto);
  const linhaDe = (...filhos) => h_flex().gap(6).flex_none().flex_wrap().items_center().children(filhos);

  const escolhaDePasta = linhaDe(...pastas.map((p) => botaoDeTexto(t, {
    id: `gestor-pasta-${p.id}`, rotulo: h_flex().gap(6).items_center().child(blocoDePasta(t, p.cor, 14)).child(div().child(p.nome)),
    marcado: p.id === e.pasta, dica: `Ver e editar a equipe da pasta ${p.nome}`,
    aoClicar: (_ev, x) => { trocarPasta(e, p.id, x); x.notify(); },
  })));

  // A pasta escolhida sumiu (apagada com a seção aberta): só a escolha, até um clique trocar (o desenho não troca).
  if (!pasta) return v_flex().gap(8).child(cab).child(escolhaDePasta).child(nota(t, "gestor-pasta-sumiu", "A pasta escolhida não existe mais: escolha outra."));
  // A guardada (com o que é de plugin fora, para a lista bater com os índices que se editam) e a que vale agora.
  const eq = equipeGuardada(lerEquipeDoMod(), e.pasta);
  const efetiva = equipeDaPasta(lerEquipeDoMod(), e.pasta);
  const liberados = efetiva.provedores;
  const NOME = Object.fromEntries(programas().map((p) => [p, nomeDoPrograma(p)]));

  const provedores = linhaDe(...programas().map((p) => {
    const liberado = liberados.includes(p);
    const ultimo = liberado && liberados.length === 1;
    return botaoDeTexto(t, {
      id: `gestor-prov-${p}`, rotulo: `${liberado ? "✓ " : ""}${NOME[p]}`, marcado: liberado, ativo: !ultimo,
      dica: ultimo ? "A pasta precisa de pelo menos um provedor" : liberado ? `Bloquear ${NOME[p]} nesta pasta (sai da equipe e das orientações)` : `Liberar ${NOME[p]} nesta pasta`,
      aoClicar: (_ev, x) => mudar(e, (s, id) => (liberado ? bloquearProvedor(s, id, p) : liberarProvedor(s, id, p)), x),
    });
  }));

  const formulario = (qual) => {
    const r = e.rascunho;
    return v_flex().id("gestor-form").gap(6).p(10).flex_none().rounded(8).border(1).border_color(t.accent)
      .child(rotulo("Programa"))
      .child(linhaDe(...liberados.map((p) => botaoDeTexto(t, { id: `gestor-form-prog-${p}`, rotulo: NOME[p], marcado: r.programa === p, dica: `Usar ${NOME[p]}`,
        aoClicar: (_ev, x) => { r.programa = p; x.notify(); } }))))
      .child(h_flex().gap(8)
        .child(v_flex().flex_1().gap(2).child(rotulo("Modelo")).child(campo(e.inModelo, "gestor-campo-modelo")))
        .child(v_flex().gap(2).child(rotulo("Esforço")).child(linhaDe(...[...new Set([...ESFORCOS, r.esforco])].map((x) => botaoDeTexto(t, {
          id: `gestor-form-esforco-${x}`, rotulo: x, marcado: r.esforco === x, dica: `Esforço ${x}`, aoClicar: (_ev, c2) => { r.esforco = x; c2.notify(); },
        }))))))
      .when(qual !== "gestor", (el) => el.child(rotulo("Quando usar (o gestor lê)")).child(campo(e.inQuando, "gestor-campo-quando")))
      .child(h_flex().gap(6).justify_end()
        .child(botaoDeTexto(t, { id: "gestor-form-cancelar", rotulo: "Cancelar", dica: "Descartar a edição", aoClicar: (_ev, x) => { e.editando = null; x.notify(); } }))
        .child(botaoDeTexto(t, { id: "gestor-form-salvar", rotulo: "Salvar", primario: true, dica: "Gravar na equipe da pasta", aoClicar: (_ev, x) => salvarEdicao(e, x) })));
  };

  const membro = (m, qual, i) => e.editando === qual ? formulario(qual) : !programaInstalado(m.programa) ? dormente(m, qual, i) : h_flex().id(`gestor-membro-${qual}`).min_h(40).px(10).py(4).gap(8).flex_none().items_center().rounded(6)
    .bg(t.raised).border(1).border_color(t.border)
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().text_size(12.5).text_color(t.foreground).child(`${nomeDoPrograma(m.programa)} · ${m.modelo} · esforço ${m.esforco}`))
      .when(qual !== "gestor", (el) => el.child(div().truncate().text_size(11.5).text_color(t.muted).child(m.quandoUsar))))
    .child(botaoDeTexto(t, { id: `gestor-editar-${qual}`, rotulo: "Editar", dica: qual === "gestor" ? "Trocar o programa, o modelo ou o esforço do gestor" : "Editar este trabalhador",
      aoClicar: (_ev, x) => { abrirEdicao(e, qual, m); x.notify(); } }))
    .when(qual !== "gestor", (el) => el.child(botaoDeTexto(t, { id: `gestor-remover-${qual}`, rotulo: "Remover", perigo: true, ativo: eq.trabalhadores.length > 1,
      dica: eq.trabalhadores.length > 1 ? "Tirar este trabalhador da equipe" : "A equipe precisa de pelo menos um trabalhador",
      aoClicar: (_ev, x) => mudar(e, (s, id) => removerMembro(s, id, i), x) })));

  // Membro de um programa cujo plugin saiu: fica guardado (reinstalar o plugin o traz de volta) e o gestor não o usa.
  const dormente = (m, qual, i) => h_flex().id(`gestor-membro-${qual}`).min_h(40).px(10).py(4).gap(8).flex_none().items_center().rounded(6)
    .border(1).border_color(t.border)
    .child(v_flex().flex_1().min_w(0)
      .child(div().truncate().text_size(12.5).text_color(t.muted).child(`${nomeDoPrograma(m.programa)} · ${m.modelo} · esforço ${m.esforco}`))
      .child(div().truncate().text_size(11.5).text_color(t.dim).child(qual === "gestor"
        ? efetiva.gestor
          ? `Sem o plugin ${m.programa}: o próximo gestor nasce ${nomeDoPrograma(efetiva.gestor.programa)} até o plugin voltar.`
          : `Sem o plugin ${m.programa}: nenhum gestor nasce nesta pasta até o plugin voltar ou outro provedor ser liberado.`
        : `Sem o plugin ${m.programa}: guardado, o gestor não usa. Reinstale o plugin para voltar.`)))
    .when(qual !== "gestor", (el) => el.child(botaoDeTexto(t, { id: `gestor-remover-${qual}`, rotulo: "Remover", perigo: true, ativo: eq.trabalhadores.length > 1,
      dica: eq.trabalhadores.length > 1 ? "Tirar este trabalhador da equipe" : "A equipe precisa de pelo menos um trabalhador",
      aoClicar: (_ev, x) => mudar(e, (s, id) => removerMembro(s, id, i), x) })));

  const numero = (id, rotuloTxt, valor, passo, min, max, chave, sufixo = "") => h_flex().gap(6).items_center().flex_none()
    .child(div().w(170).text_size(12.5).text_color(t.foreground).child(rotuloTxt))
    .child(botaoDeTexto(t, { id: `${id}-menos`, rotulo: "−", dica: `Diminuir (${rotuloTxt})`, ativo: valor > min, aoClicar: (_ev, x) => mudar(e, (s, p) => definirLimites(s, p, { [chave]: Math.max(min, valor - passo) }), x) }))
    .child(div().id(id).w(48).text_size(13).font_weight(700).text_color(t.foreground).child(`${valor}${sufixo}`))
    .child(botaoDeTexto(t, { id: `${id}-mais`, rotulo: "+", dica: `Aumentar (${rotuloTxt})`, ativo: valor < max, aoClicar: (_ev, x) => mudar(e, (s, p) => definirLimites(s, p, { [chave]: Math.min(max, valor + passo) }), x) }));
  const escolha = (id, rotuloTxt, chave, opcoes) => h_flex().gap(6).items_center().flex_none()
    .child(div().w(170).text_size(12.5).text_color(t.foreground).child(rotuloTxt))
    .children(opcoes.map(([v, nome, dica]) => botaoDeTexto(t, { id: `${id}-${v}`, rotulo: nome, marcado: eq[chave] === v, dica,
      aoClicar: (_ev, x) => mudar(e, (s, p) => definirLimites(s, p, { [chave]: v }), x) })));

  const epicoSel = e.epicos?.find((x) => x.id === e.epico);
  const previa = e.previa?.[e.verPrevia];

  return v_flex().gap(8)
    .child(cab)
    .child(escolhaDePasta)
    .when(Boolean(e.aviso), (el) => el.child(div().id("gestor-aviso").text_size(12).text_color(e.aviso?.erro ? t.blocked : t.muted).child(e.aviso?.texto ?? "")))
    .child(subtitulo(t, `Provedores liberados em ${pasta.nome} (pasta nova: só o Claude)`))
    .child(provedores)
    // Só o Claude instalado (B6): a linha discreta que leva à seção Plugins.
    .when(programas().length === 1, (el) => el.child(h_flex().id("gestor-so-claude").gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.muted).child("Só o Claude está instalado nesta máquina. Outros provedores entram como plugins."))
      .when(Boolean(irPara), (x) => x.child(botaoDeTexto(t, { id: "gestor-instalar-provedores", rotulo: "Instalar provedores",
        dica: "Ir para a seção Plugins para instalar ou remover provedores", aoClicar: (_ev, c) => irPara?.("plugins", c) })))))
    .when(Boolean(motivoDaIndisponivel(efetiva)), (el) => el.child(div().id("gestor-indisponivel").text_size(12).text_color(t.blocked)
      .child(`Esta pasta só liberou provedores sem plugin: ${motivoDaIndisponivel(efetiva) ?? ""}.`)))
    .child(subtitulo(t, "Gestor"))
    .child(membro(eq.gestor, "gestor", -1))
    .child(subtitulo(t, "Trabalhadores"))
    .child(v_flex().id("gestor-trabalhadores").gap(4).children(eq.trabalhadores.map((m, i) => membro(m, i, i))))
    .child(linhaDe(...liberados.map((p) => botaoDeTexto(t, { id: `gestor-mais-${p}`, rotulo: `+ ${NOME[p]}`, dica: `Acrescentar um trabalhador ${NOME[p]} (com o modelo padrão; edite depois)`,
      aoClicar: (_ev, x) => mudar(e, (s, id) => acrescentarMembro(s, id, { programa: p }), x) }))))
    .child(subtitulo(t, "Limites"))
    .child(numero("gestor-simultaneos", "Simultâneos (no máximo)", eq.simultaneos, 1, 1, 8, "simultaneos"))
    .child(escolha("gestor-worktree", "Cada ticket", "worktree", [["nova", "Worktree nova", "Cada ticket numa worktree nova do repositório"], ["mesma", "Mesma pasta", "Todos na pasta do repositório, sem worktree"]]))
    .child(escolha("gestor-pr", "Push e PR", "pr", [["com-clique", "Só com clique", "Sem push nem PR sem autorização sua"], ["nunca", "Nunca", "Nunca dar push nem abrir PR"]]))
    .child(numero("gestor-teto", "Pausa acima do uso de 5 h", eq.tetoUso5h, 5, 5, 100, "tetoUso5h", "%"))
    .child(subtitulo(t, "Instruções da pasta (somadas ao fim das orientações; o protocolo não muda)"))
    .child(rotulo("Para o gestor"))
    .child(area(e.inParaGestor, "gestor-para-gestor", 84))
    .child(rotulo("Para os trabalhadores"))
    .child(area(e.inParaTrabalhadores, "gestor-para-trabalhadores", 84))
    .child(rotulo("Para o planejador (o chat que divide um épico em propostas de ticket; usa o programa e o modelo do gestor)"))
    .child(area(e.inParaPlanejador, "gestor-para-planejador", 64))
    .child(h_flex().justify_end().child(botaoDeTexto(t, { id: "gestor-instrucoes-salvar", rotulo: "Salvar instruções da pasta", dica: "Gravar os três textos na equipe da pasta (o próximo gestor, os trabalhadores dele e o próximo planejador recebem)",
      aoClicar: (_ev, x) => mudar(e, (s, p) => definirLimites(s, p, {
        paraGestor: e.inParaGestor.value(), paraTrabalhadores: e.inParaTrabalhadores.value(), paraPlanejador: e.inParaPlanejador.value(),
      }), x) })))
    .child(subtitulo(t, "Instruções por épico (vão no épico; o gestor dele as lê)"))
    .child(e.epicos === null
      ? nota(t, "gestor-epicos-lendo", "lendo os épicos…")
      : e.epicos.length
        ? linhaDe(...e.epicos.map((ep) => botaoDeTexto(t, { id: `gestor-epico-${ep.id}`, rotulo: ep.titulo || ep.id, marcado: ep.id === e.epico, dica: `Editar as instruções do épico ${ep.titulo || ep.id}`,
          aoClicar: (_ev, x) => { escolherEpico(e, ep.id, x); x.notify(); } })))
        : nota(t, "gestor-sem-epicos", "Nenhum épico nesta pasta (crie na janela Épicos)."))
    .when(Boolean(epicoSel), (el) => el
      .child(area(e.inEpico, "gestor-instrucoes-epico", 64))
      .child(h_flex().justify_end().child(botaoDeTexto(t, { id: "gestor-epico-salvar", rotulo: "Salvar instruções do épico", dica: "Gravar no épico pelo programa de tickets",
        aoClicar: (_ev, x) => {
          const alvo = { idDoEpico: e.epico, idDaPasta: e.pasta, instrucoes: e.inEpico.value() };
          x.spawn(async (y) => {
            const r = await definirInstrucoesDoEpico(alvo);
            e.aviso = r.ok ? { texto: "Instruções do épico gravadas.", erro: false } : { texto: `Não gravou: ${r.erro}`, erro: true };
            y.notify();
          });
        } }))))
    .child(subtitulo(t, "Prévia: as orientações que o próximo gestor, os trabalhadores dele e o planejador recebem"))
    .child(linhaDe(
      botaoDeTexto(t, { id: "gestor-previa-gestor", rotulo: "Do gestor", marcado: e.verPrevia === "gestor", dica: "Ver as orientações do gestor", aoClicar: (_ev, x) => { e.verPrevia = "gestor"; x.notify(); } }),
      botaoDeTexto(t, { id: "gestor-previa-trabalhador", rotulo: "Do trabalhador", marcado: e.verPrevia === "trabalhador", dica: "Ver as orientações dos trabalhadores", aoClicar: (_ev, x) => { e.verPrevia = "trabalhador"; x.notify(); } }),
      botaoDeTexto(t, { id: "gestor-previa-planejador", rotulo: "Do planejador", marcado: e.verPrevia === "planejador", dica: "Ver as orientações do planejador (o \"Planejar\" de um épico)", aoClicar: (_ev, x) => { e.verPrevia = "planejador"; x.notify(); } }),
    ))
    .when(Boolean(e.previa), (el) => el.child(nota(t, "gestor-previa-onde", `Gravadas em ${e.previa?.caminhos?.[e.verPrevia] ?? ""} quando um ${e.verPrevia === "planejador" ? "planejador" : "gestor"} desta pasta nasce.`)))
    .child(previa
      ? v_flex().id("gestor-previa").flex_none().p(10).rounded(6).bg(t.surface).border(1).border_color(t.border).text_size(11.5).font_family("Geist Mono")
        .text_color(t.foreground).children(previa.split("\n").map((l) => div().min_h(14).child(l || " ")))
      : nota(t, "gestor-previa-lendo", "montando a prévia…"));
}

// Vista `config` da M1: a área de configurações do jsmd-herdr (um diálogo, 880x600). Navegação à esquerda, corpo rolável
// à direita; `props().secao` escolhe a seção de abertura. Molde: o `powertools-settings` do over9k (MIT).
// Nada lê nem grava arquivo com a vista fechada: o `keys.json` só é lido ao entrar na seção Teclas; tema, layout e
// pastas vêm da memória do herdr. Nenhum timer. Para somar seção (ex.: Editor externo): uma entrada em SECOES e um
// método `corpo<Nome>(t, cx)`.
import { div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, commands, exec, home, layout, props, readTextFile, run, settings, shared, theme, themes, layouts, window, writeTextFile } from "herdr";
import { CHAVE_DA_ORDEM, SEMPRE_LIGADAS, filhoAtivo, janelasDoLayout, janelasLigadas, lerDesligadas, noDoLayout, todasAsJanelas, valorDasJanelas } from "../lib/janela.js";
import { registro } from "../lib/registro.js";
import { moverPasta } from "../lib/pastas.js";
import {
  acaoTexto, avisos, definir, filtrar, lerAcao, lerKeys, nomeDaSecao, normalizarTecla, remover, secoes, serializar, sobre,
  sugestoes, teclaLegivel,
} from "../lib/atalhos.js";
import { SECAO as SECAO_DO_MOD, LAYOUT, teclaDaJanela } from "../lib/teclas.js";
import { CHAVE as CHAVE_EDITOR, PERSONALIZADO, PROGRAMAS, lerConfig as lerEditorExterno, testar as testarEditor } from "../lib/editor-externo.js";
import { publicar } from "../lib/publicar.js";
import { abrirDialogoDaPasta, cena, mudarPastas } from "./estado.js";
import { coresDaAmostra, linhaDeEscolha, nomesDoTemaAtual, nota, resumoDasRegras, subtitulo, tituloDaSecao } from "./pecas-config.js";
import { blocoDePasta, botao, botaoDeTexto, icone, segurar } from "./ui.js";
import { corpoContas, criarEstadoDeContas, soltarEstadoDeContas } from "./config-contas.js";
import { corpoProprios, criarEstadoDosProprios, soltarEstadoDosProprios } from "./config-proprios.js";
import { corpoPlugins, criarEstadoDePlugins, soltarEstadoDePlugins } from "./config-plugins.js";

/** As seções do núcleo, na ordem da navegação (`posicao`). `icone` é um arquivo de `icones/`. */
export const SECOES = [
  { id: "aparencia", nome: "Aparência", icone: "image", dica: "Tema e layout", posicao: 10 },
  { id: "pastas", nome: "Pastas", icone: "folder", dica: "Criar, editar e ordenar as pastas", posicao: 20 },
  { id: "teclas", nome: "Teclas", icone: "tool", dica: "Atalhos de teclado (keys.json)", posicao: 30 },
  { id: "painel", nome: "Painel", icone: "split", dica: "O painel da direita: que janela mostrar e se fica à mostra", posicao: 40 },
  { id: "editor", nome: "Editor externo", icone: "link", dica: "O programa que abre arquivos fora do jsmd-herdr: padrão, comando personalizado e teste", posicao: 50 },
  { id: "contas", nome: "Agentes", icone: "sliders", dica: "Provedores da vista Agentes: ordem, fonte, quotas manuais e barras", posicao: 60 },
  { id: "proprios", nome: "Agentes próprios", icone: "image", dica: "Programa com outra conta (ex.: o claude da empresa): nome e o selo da empresa no ícone", posicao: 80 },
  { id: "plugins", nome: "Plugins", icone: "plugins", dica: "Instalar, atualizar e remover plugins opcionais", posicao: 90 },
  { id: "herdr", nome: "Herdr", icone: "gear", dica: "Configurações e ajuda do próprio herdr", posicao: 100 },
];

const IDS_DO_NUCLEO = new Set(SECOES.map((s) => s.id));

/** As seções da navegação: as do núcleo mais as registradas por plugins (`config.secoes`), ordenadas por `posicao`. */
export function todasAsSecoes() {
  const extras = registro().config.secoes.filter((s) => !IDS_DO_NUCLEO.has(s.id));
  if (!extras.length) return SECOES;
  return [...SECOES, ...extras]
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.posicao - b.s.posicao || a.i - b.i)
    .map((x) => x.s);
}

const secaoDePlugin = (id) => (!IDS_DO_NUCLEO.has(id) ? registro().config.secoes.find((s) => s.id === id) ?? null : null);

const SO_MODIFICADOR = new Set(["shift", "control", "ctrl", "alt", "cmd", "platform", "fn", "super", "meta"]);

export const caminhoDoKeys = () => `${appHome()}/keys.json`;

export class Config {
  init(p, cx) {
    const dado = p ?? props() ?? {};
    this.secao = todasAsSecoes().some((s) => s.id === dado.secao) ? dado.secao : SECOES[0].id;
    this.overlay = dado.overlay;
    this.teclas = null; // o estado da seção Teclas, criado ao entrar nela
    this.contas = null; // o estado da seção Contas (os campos de quota), idem
    this.proprios = null; // o estado da seção Agentes próprios (o formulário), idem
    this.editorExt = null; // o estado da seção Editor externo (o campo do comando e o resultado do teste), idem
    this.plugins = null; // o estado do gerenciador (a listagem, o plano, a busca), idem: só lê com a seção à mostra
    this.estadosDePlugin = new Map(); // id da seção de plugin -> estado criado ao entrar (solto no close)
    this.errosDePlugin = new Map(); // id da seção de plugin -> mensagem se criar() falhou
    // O foco da raiz (para o Esc chegar antes de a pessoa clicar em algo) nasce aqui: no `render` a plataforma recusa.
    this.foco = checking() ? null : cx.focus_handle();
    this.entrar(cx); // a seção de abertura prepara o que precisa (Teclas lê o keys.json; Contas cria os campos)
  }

  close() {
    for (const e of this.teclas ? [this.teclas.busca, this.teclas.inTecla, this.teclas.inAcao] : []) e.release?.();
    soltarEstadoDeContas(this.contas);
    soltarEstadoDosProprios(this.proprios);
    soltarEstadoDePlugins(this.plugins);
    this.editorExt?.comando.release?.();
    for (const [id, estado] of this.estadosDePlugin) {
      const extra = secaoDePlugin(id);
      try {
        extra?.soltar?.(estado);
      } catch {
        // erro ao soltar uma seção de plugin não impede liberar as demais
      }
    }
    this.estadosDePlugin.clear();
  }

  fechar() {
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  ir(secao, cx) {
    if (!todasAsSecoes().some((s) => s.id === secao)) return;
    this.secao = secao;
    this.entrar(cx);
    cx.notify();
  }

  /** O que a seção precisa ao abrir: só a Teclas lê (o `keys.json`), e só uma vez por abertura do diálogo. */
  entrar(cx) {
    const extra = secaoDePlugin(this.secao);
    if (extra) {
      if (!checking() && !this.estadosDePlugin.has(extra.id) && !this.errosDePlugin.has(extra.id)) {
        if (extra.criar) {
          try {
            this.estadosDePlugin.set(extra.id, extra.criar(cx));
          } catch (e) {
            this.errosDePlugin.set(extra.id, e instanceof Error ? e.message : String(e));
          }
        } else {
          this.estadosDePlugin.set(extra.id, null);
        }
      }
      return;
    }
    if (this.secao === "contas" && !this.contas && !checking()) this.contas = criarEstadoDeContas();
    if (this.secao === "proprios" && !this.proprios && !checking()) this.proprios = criarEstadoDosProprios();
    if (this.secao === "plugins" && !this.plugins && !checking()) this.plugins = criarEstadoDePlugins(cx);
    if (this.secao === "editor" && !this.editorExt && !checking()) {
      const comando = InputState.new({ placeholder: "ex.: /opt/editor/bin/editor {file}  ou  code -r {file}" });
      comando.set_value(lerEditorExterno(shared(CHAVE_EDITOR)).comando);
      comando.on("change", (_ev, c) => c?.notify?.());
      this.editorExt = { comando, resultado: null, testando: false };
    }
    if (this.secao !== "teclas" || this.teclas || checking()) return;
    const e = this.teclas = {
      texto: null, // o keys.json como foi lido (o "esperado" da gravação)
      keys: {}, erro: null, aviso: null, carregando: true,
      anterior: undefined, // o texto antes da última gravação (para o Desfazer)
      edicao: null, // { secao, antiga } enquanto uma linha está aberta
      gravando: false,
      comandos: [],
      handle: cx.focus_handle(),
      busca: InputState.new({ placeholder: "Buscar por tecla, comando ou seção" }),
      inTecla: InputState.new({ placeholder: "ex.: ctrl-shift-k" }),
      inAcao: InputState.new({ placeholder: "comando, ex.: space.new" }),
    };
    for (const s of [e.busca, e.inTecla, e.inAcao]) s.on("change", (_ev, c) => c?.notify?.());
    try { e.comandos = commands() ?? []; } catch { e.comandos = []; }
    cx.spawn(async (c) => {
      await this.carregar();
      e.carregando = false;
      c.notify();
    });
  }

  async carregar() {
    const e = this.teclas;
    const texto = await readTextFile(caminhoDoKeys()).catch(() => null);
    const r = lerKeys(texto);
    e.texto = texto;
    if (r.ok) {
      e.keys = r.keys;
      e.erro = null;
    } else e.erro = r.erro;
  }

  /** Grava o objeto novo; se o arquivo mudou por fora, relê e pede para tentar de novo. */
  async gravar(novo, mensagem) {
    const e = this.teclas;
    const antes = e.texto;
    const texto = serializar(novo);
    try {
      await writeTextFile(caminhoDoKeys(), texto, antes ?? null);
    } catch {
      await this.carregar();
      e.aviso = { texto: "O keys.json mudou por fora: recarreguei. Tente de novo." };
      return false;
    }
    e.anterior = antes ?? null;
    e.texto = texto;
    e.keys = novo;
    e.aviso = { texto: mensagem, desfazer: true };
    return true;
  }

  async desfazer() {
    const e = this.teclas;
    if (e.anterior === undefined) return;
    const volta = e.anterior;
    try {
      await writeTextFile(caminhoDoKeys(), volta ?? "{}\n", e.texto);
    } catch {
      await this.carregar();
      e.aviso = { texto: "O keys.json mudou por fora: não deu para desfazer." };
      return;
    }
    e.texto = volta ?? "{}\n";
    e.keys = lerKeys(e.texto).keys ?? {};
    e.anterior = undefined;
    e.aviso = { texto: "Desfeito." };
  }

  abrirEdicao(secao, linha) {
    const e = this.teclas;
    e.edicao = { secao, antiga: linha?.tecla ?? null };
    e.gravando = false;
    e.inTecla.set_value(linha?.tecla ?? "");
    e.inAcao.set_value(linha ? acaoTexto(linha.acao) : "");
    e.aviso = null;
  }

  fecharEdicao() {
    this.teclas.edicao = null;
    this.teclas.gravando = false;
  }

  /** A entrada em edição, lida dos campos: { tecla, acao } ou o motivo de não dar para gravar. */
  entrada() {
    const e = this.teclas;
    const tecla = normalizarTecla(e.inTecla.value());
    const acao = lerAcao(e.inAcao.value());
    if (!tecla) return { falta: "Escolha a tecla." };
    if (acao == null) return { falta: e.inAcao.value().trim() ? "Ação inválida (JSON precisa de \"command\")." : "Escolha a ação." };
    return { tecla, acao };
  }

  async salvar(cx) {
    const e = this.teclas;
    const en = this.entrada();
    if (!e.edicao || en.falta) return;
    const { secao, antiga } = e.edicao;
    const ok = await this.gravar(definir(e.keys, secao, antiga, en.tecla, en.acao),
      `${teclaLegivel(en.tecla)} → ${acaoTexto(en.acao)} (${nomeDaSecao(secao)})`);
    if (ok) this.fecharEdicao();
    cx.notify();
  }

  async tirar(secao, tecla, cx) {
    const e = this.teclas;
    await this.gravar(remover(e.keys, secao, tecla), `${teclaLegivel(tecla)} removido (${nomeDaSecao(secao)})`);
    if (e.edicao?.antiga === tecla && e.edicao?.secao === secao) this.fecharEdicao();
    cx.notify();
  }

  /** Esc fecha o diálogo; gravando uma tecla, a próxima combinação vira a tecla (Esc sozinho cancela a gravação). */
  teclaPressionada(ev, cx) {
    const e = this.teclas;
    const solto = !ev.modifiers?.control && !ev.modifiers?.alt && !ev.modifiers?.shift;
    if (e?.gravando) {
      cx.stop_propagation();
      if (ev.key === "escape" && solto) e.gravando = false;
      else if (!SO_MODIFICADOR.has(String(ev.key ?? "").toLowerCase())) {
        e.inTecla.set_value(normalizarTecla(ev.keystroke ?? ev.key));
        e.gravando = false;
      }
      cx.notify();
    } else if (ev.key === "escape" && solto) this.fechar();
  }

  render(cx) {
    const t = theme();
    const lista = todasAsSecoes();
    const atual = lista.find((s) => s.id === this.secao) ?? lista[0];
    const nav = v_flex().id("nav").w(190).h_full().flex_none().p(8).gap(2).bg(t.chrome).border_r(1).border_color(t.border)
      .child(div().px(8).h(30).flex_none().flex().items_center().text_size(13).font_weight(700).text_color(t.foreground).child("Configurações"))
      .children(lista.map((s) => this.itemDaNavegacao(t, s, cx)));
    const corpo = v_flex().id("corpo").flex_1().min_w(0).h_full().p(18).gap(12).overflow_y_scroll().child(this.corpoAtual(t, cx));
    return v_flex().id("config").size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .when(Boolean(this.teclas?.handle ?? this.foco), (el) => el.track_focus(this.teclas?.handle ?? this.foco).tab_index(0))
      .on_key_down((ev, c) => this.teclaPressionada(ev, c))
      .child(h_flex().h(40).flex_none().px(14).items_center().gap(8).border_b(1).border_color(t.border)
        .child(div().flex_1().text_size(13).font_weight(700).child(`jsmd-herdr: ${atual.nome}`))
        .child(botao(t, { id: "close", icone: "close", dica: "Fechar (Esc)", aoClicar: () => this.fechar() })))
      .child(h_flex().flex_1().min_h(0).child(nav).child(corpo));
  }

  corpoAtual(t, cx) {
    const extra = secaoDePlugin(this.secao);
    if (extra) return this.corpoDePlugin(t, extra, cx);
    const metodo = `corpo${this.secao[0].toUpperCase() + this.secao.slice(1)}`;
    return typeof this[metodo] === "function" ? this[metodo](t, cx) : this.corpoAparencia(t, cx);
  }

  corpoDePlugin(t, s, cx) {
    const erroCriar = this.errosDePlugin.get(s.id);
    if (erroCriar) {
      return v_flex().gap(8)
        .child(tituloDaSecao(t, s.nome, s.dica))
        .child(nota(t, `erro-secao-${s.id}`, `Não foi possível abrir esta seção (${s.plugin}): ${erroCriar}`));
    }
    const estado = this.estadosDePlugin.has(s.id) ? this.estadosDePlugin.get(s.id) : null;
    try {
      const el = s.render(t, estado, cx, { irPara: (secao, c) => this.ir(secao, c) });
      if (el != null) return el;
      return v_flex().gap(8)
        .child(tituloDaSecao(t, s.nome, s.dica))
        .child(nota(t, `vazio-secao-${s.id}`, "Nada a mostrar nesta seção."));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return v_flex().gap(8)
        .child(tituloDaSecao(t, s.nome, s.dica))
        .child(nota(t, `erro-secao-${s.id}`, `Erro ao desenhar esta seção (${s.plugin}): ${msg}`));
    }
  }

  itemDaNavegacao(t, s, cx) {
    const ativa = s.id === this.secao;
    return h_flex().id(`secao-${s.id}`).h(32).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer().text_size(13)
      .bg(ativa ? t.selected : t.chrome).text_color(ativa ? t.foreground : t.muted).hover((e) => e.bg(t.hover))
      .tooltip(`${s.dica} (${s.nome})`)
      .on_mouse_down("left", segurar).on_click((_e, c) => this.ir(s.id, c))
      .child(svg(icone(s.icone)).size(15).flex_none().text_color(ativa ? t.foreground : t.muted))
      .child(div().flex_1().min_w(0).truncate().child(s.nome));
  }

  // --- Aparência ---

  corpoAparencia(t) {
    const temas = temasDoHerdr();
    const atuais = nomesDoTemaAtual(settings?.());
    const nomeDoLayout = shared("layout");
    const lista = layoutsDoHerdr();
    return v_flex().gap(8)
      .child(tituloDaSecao(t, "Aparência", "O tema muda as cores; o layout muda a organização da janela."))
      .child(subtitulo(t, "Tema"))
      .child(v_flex().id("temas").gap(4).children(temas.length
        ? temas.map((m) => linhaDeEscolha(t, {
          id: `tema-${m.name}`, nome: m.name, marcada: atuais.includes(m.name), dica: `Aplicar o tema ${m.name}`,
          aoClicar: () => run("app.theme", { name: m.name }),
          antes: h_flex().gap(2).flex_none().children(coresDaAmostra(m.colors).map((c) => div().size(14).rounded(3).bg(c))),
        }))
        : [nota(t, "sem-temas", "O herdr não informou temas.")]))
      .child(subtitulo(t, "Layout"))
      .child(v_flex().id("layouts").gap(4).children(lista.length
        ? lista.map((nome) => linhaDeEscolha(t, {
          id: `layout-${nome}`, nome, marcada: nome === nomeDoLayout, dica: `Trocar para o layout ${nome}`,
          aoClicar: () => run("layout.switch", { name: nome }),
        }))
        : [nota(t, "sem-layouts", "O herdr não informou layouts.")]))
      .child(nota(t, "nota-layout", `O jsmd-herdr só aparece no layout ${LAYOUT}; nos outros, o herdr volta ao que era.`));
  }

  // --- Pastas ---

  corpoPastas(t, cx) {
    const c = cena();
    const pastas = c.estado.pastas;
    const n = (p) => c.espacos.filter((s) => c.pastaDe(s) === p.id).length;
    const casa = home();
    const linha = (p, i) => h_flex().id(`pasta-${p.id}`).h(46).px(10).gap(10).flex_none().items_center().rounded(6).bg(t.raised)
      .border(1).border_color(t.border)
      .child(blocoDePasta(t, p.cor, 24))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(13).child(p.nome))
        .child(div().truncate().text_size(11.5).text_color(t.muted).child(resumoDasRegras(p, c.repos, casa))))
      .child(div().flex_none().text_size(11.5).text_color(t.muted).child(`${n(p)} ${n(p) === 1 ? "espaço" : "espaços"}`))
      .child(botaoDeTexto(t, { id: `subir-${p.id}`, rotulo: "↑", dica: `Subir a pasta ${p.nome}`, aoClicar: (_e, c) => this.mover(p, i - 1, c), ativo: i > 0 }))
      .child(botaoDeTexto(t, { id: `descer-${p.id}`, rotulo: "↓", dica: `Descer a pasta ${p.nome}`, aoClicar: (_e, c) => this.mover(p, i + 1, c), ativo: i < pastas.length - 1 }))
      .child(botaoDeTexto(t, { id: `editar-${p.id}`, rotulo: "Editar", dica: `Editar a pasta ${p.nome} (nome, cor e regras)`, aoClicar: () => abrirDialogoDaPasta(p.id) }));
    return v_flex().gap(8)
      .child(tituloDaSecao(t, "Pastas", "Agrupam os espaços por regra (caminho, repositório, máquina) ou por arrasto. A ordem daqui é a da barra."))
      .child(h_flex().flex_none().child(botaoDeTexto(t, { id: "nova-pasta", rotulo: "Nova pasta", dica: "Criar uma pasta nova", aoClicar: () => abrirDialogoDaPasta(null), marcado: true })))
      .child(v_flex().id("pastas").gap(4).children(pastas.length
        ? pastas.map(linha)
        : [nota(t, "sem-pastas", "Nenhuma pasta ainda: os espaços ficam todos em \"Fora de pasta\".")]))
      .when(Boolean(this.erroDasPastas), (e) => e.child(div().id("erro-pastas").text_size(12).text_color(t.blocked).child(this.erroDasPastas)));
  }

  mover(pasta, indice, cx) {
    this.erroDasPastas = mudarPastas((e) => moverPasta(e, pasta.id, indice));
    cx.notify();
  }

  // --- Painel ---

  corpoPainel(t) {
    // O herdr lembra sozinho, por layout, o que está escondido e o filho do stack: aqui se age no layout na hora e se
    // marca o que ele diz agora.
    const l = layout();
    const todas = janelasDoLayout(l, todasAsJanelas(registro().janelas));
    const desligadas = lerDesligadas(shared(CHAVE_DA_ORDEM));
    const janelas = janelasLigadas(todas, desligadas);
    const mostrada = filhoAtivo(l, "janelas") ?? janelas[0]?.id;
    const visivel = !noDoLayout(l, "painel")?.hidden;
    // Desligar a janela à mostra passa o painel para Arquivos; a escolha dura junto da ordem (`lib/janela.js`).
    const alternar = (j) => {
      const nova = desligadas.includes(j.id) ? desligadas.filter((id) => id !== j.id) : [...desligadas, j.id];
      publicar(CHAVE_DA_ORDEM, valorDasJanelas(shared(CHAVE_DA_ORDEM), { desligadas: nova }));
      if (nova.includes(j.id) && mostrada === j.id) run("layout.select", { stack: "janelas", child: "arquivos" });
    };
    const liga = (j) => {
      const fixa = SEMPRE_LIGADAS.includes(j.id);
      const off = desligadas.includes(j.id);
      return linhaDeEscolha(t, {
        id: `liga-${j.id}`, nome: off ? `${j.nome} · desligada` : j.nome, marcada: !off, rotuloMarca: fixa ? "sempre" : "ligada",
        dica: fixa ? `${j.nome} sempre aparece no painel: não dá para desligar`
          : off ? `Ligar a janela ${j.nome}: volta à faixa e à lista do painel` : `Desligar a janela ${j.nome}: some da faixa e da lista do painel`,
        antes: svg(icone(j.icone)).size(14).flex_none().text_color(t.muted),
        aoClicar: fixa ? () => {} : () => alternar(j),
      });
    };
    return v_flex().gap(8)
      .child(tituloDaSecao(t, "Painel", `O painel da direita (${janelas.map((j) => j.nome).join(", ")}). O herdr lembra o que você deixou.`))
      .child(subtitulo(t, "Janela"))
      .child(v_flex().id("janelas").gap(4).children(janelas.map((j) => linhaDeEscolha(t, {
        id: `janela-${j.id}`, nome: j.nome, marcada: mostrada === j.id, rotuloMarca: "à mostra", dica: `Mostrar ${j.nome} no painel (${teclaDaJanela(j.id)})`,
        antes: svg(icone(j.icone)).size(14).flex_none().text_color(t.muted),
        aoClicar: () => (run("layout.show", { id: "painel" }), run("layout.select", { stack: "janelas", child: j.id })),
      }))))
      .child(subtitulo(t, "Janelas que aparecem"))
      .child(v_flex().id("janelas-ligadas").gap(4).children(todas.map(liga)))
      .child(subtitulo(t, "Visível"))
      .child(v_flex().id("visibilidade").gap(4)
        .child(linhaDeEscolha(t, {
          id: "painel-visivel", nome: "Mostrar o painel", marcada: visivel, rotuloMarca: "agora", dica: "Mostrar o painel (ctrl-alt-b alterna)",
          aoClicar: () => run("layout.show", { id: "painel" }),
        }))
        .child(linhaDeEscolha(t, {
          id: "painel-escondido", nome: "Esconder o painel", marcada: !visivel, rotuloMarca: "agora", dica: "Esconder o painel (ctrl-alt-b alterna)",
          aoClicar: () => run("layout.hide", { id: "painel" }),
        })));
  }

  // --- Editor externo (lib/editor-externo.js) ---

  corpoEditor(t, cx) {
    const cab = tituloDaSecao(t, "Editor externo", "O programa que \"Abrir com o editor externo\" usa nos menus de Arquivos e Git. Só roda um da lista ou um caminho absoluto que você escolher aqui; nunca por shell.");
    const e = this.editorExt;
    if (!e) return v_flex().gap(8).child(cab).child(nota(t, "editor-sem", "Indisponível durante a checagem do herdr-app."));
    const cfg = lerEditorExterno(shared(CHAVE_EDITOR));
    const gravar = (parcial) => publicar(CHAVE_EDITOR, { ...cfg, ...parcial });
    const escolha = (id, nome, dica, padrao) => linhaDeEscolha(t, {
      id: `editor-${id ?? "auto"}`, nome, dica, marcada: cfg.padrao === padrao, rotuloMarca: "padrão",
      aoClicar: (_e, c) => { gravar({ padrao }); e.resultado = null; c.notify(); },
    });
    const salvarComando = (_e, c) => { gravar({ comando: e.comando.value().trim() }); e.resultado = { ok: true, texto: "Comando salvo." }; c.notify(); };
    // O `cx` do render não vale depois dele (a plataforma recusa): o clique usa o seu.
    const testar = (_e, x) => {
      if (e.testando) return;
      const atual = { ...cfg, comando: e.comando.value().trim() };
      e.testando = true;
      e.resultado = null;
      x.notify();
      x.spawn(async (c) => {
        e.resultado = await testarEditor(atual, exec);
        e.testando = false;
        c.notify();
      });
    };
    return v_flex().gap(8).child(cab)
      .child(subtitulo(t, "Padrão"))
      .child(v_flex().id("editor-lista").gap(4)
        .child(escolha(null, "Automático (o primeiro da lista que estiver instalado)", "Usa o primeiro programa da lista que existir no PATH, na hora de abrir", null))
        .children(PROGRAMAS.map((p) => escolha(p.id, `${p.nome} (${p.bin})`, `Abrir com o ${p.nome}`, p.id)))
        .child(escolha(PERSONALIZADO, "Comando personalizado (abaixo)", "Usar o comando escrito abaixo", PERSONALIZADO)))
      .child(subtitulo(t, "Comando personalizado"))
      .child(nota(t, "editor-ajuda", "Um programa da lista ou um caminho absoluto, mais os argumentos. {file} é o arquivo e {line} a linha; sem {file}, o arquivo vai no fim."))
      .child(h_flex().id("editor-comando").h(32).px(10).flex_none().items_center().rounded(6).bg(t.input).border(1).border_color(t.border)
        .child(Input.new(e.comando).flex_1().text_size(12.5).text_color(t.foreground)))
      .child(h_flex().gap(8).items_center()
        .child(botaoDeTexto(t, { id: "editor-salvar", rotulo: "Salvar comando", dica: "Gravar o comando personalizado", aoClicar: salvarComando, marcado: true }))
        .child(botaoDeTexto(t, { id: "editor-testar", rotulo: e.testando ? "Testando…" : "Testar", dica: "Confere se o editor escolhido existe (não abre nada)", aoClicar: testar }))
        .when(Boolean(e.resultado), (el) => el.child(div().id("editor-resultado").flex_1().min_w(0).text_size(12)
          .text_color(e.resultado.ok ? t.working : t.blocked).child(e.resultado.texto))));
  }

  // --- Contas (vistas/config-contas.js) ---

  corpoContas(t) {
    return corpoContas(t, this.contas);
  }

  // --- Agentes próprios (vistas/config-proprios.js) ---

  corpoProprios(t) {
    return corpoProprios(t, this.proprios);
  }

  // --- Herdr ---

  // --- Plugins (o gerenciador, vistas/config-plugins.js) ---

  corpoPlugins(t) {
    return corpoPlugins(t, this.plugins);
  }

  corpoHerdr(t) {
    const ir = (nome, args) => () => {
      this.fechar();
      run(nome, args);
    };
    const item = (id, rotulo, dica, texto, acao) => h_flex().gap(12).flex_none().items_center()
      .child(div().w(220).flex_none().child(botaoDeTexto(t, { id, rotulo, dica, aoClicar: acao })))
      .child(div().flex_1().min_w(0).text_size(12).text_color(t.muted).child(texto));
    return v_flex().gap(10)
      .child(tituloDaSecao(t, "Herdr", "O que é do herdr (e não do jsmd-herdr) fica nas telas dele. Estes botões abrem cada uma."))
      .child(item("herdr-settings", "Configurações do herdr", "Abrir as configurações do herdr", "Tema, fontes, máquinas (ssh), alertas, atualizações e privacidade.", ir("app.settings")))
      .child(item("herdr-layout", "Escolher layout", "Abrir o seletor de layout do herdr (Configurações, Aparência)", "Troca a organização inteira da janela. O jsmd-herdr só aparece no layout jsmd-herdr-mod.", ir("app.settings", { section: "look" })))
      .child(item("herdr-help", "Ajuda do herdr", "Abrir a ajuda do herdr", "Atalhos, comandos e como o herdr funciona.", ir("app.help")))
      // O jsmd-herdr não grava na configuração do herdr-core (L9): só diz o que a opção faz e a linha a pôr.
      .child(nota(t, "nota-restore-screen", "Tela de volta depois de reiniciar: com restore_screen = true no ~/.config/herdr-core/config.toml (herdr-core 0.1.21 ou mais novo), um terminal reaberto mostra de novo o que estava na tela antes de o core parar. O jsmd-herdr não mexe nesse arquivo."));
  }

  // --- Teclas ---

  corpoTeclas(t, cx) {
    const e = this.teclas;
    const cab = tituloDaSecao(t, "Teclas", "Grava no keys.json do herdr, que vale na hora. Vence a seção mais específica: terminal, depois layout, depois geral.");
    if (!e) return v_flex().gap(8).child(cab).child(nota(t, "teclas-sem", "Teclas indisponíveis durante a checagem do herdr-app."));
    const mac = window()?.platform === "macos";
    const chip = (tecla) => div().flex_none().px(7).py(2).rounded(6).bg(t.raised).border(1).border_color(t.border).text_size(11.5)
      .font_weight(700).text_color(t.foreground).child(teclaLegivel(tecla, mac) || "—");
    const campo = (estado, id) => Input.new(estado).id(id).h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input)
      .text_size(12).text_color(t.foreground);

    const editor = (secao) => {
      const en = this.entrada();
      const lista = en.falta ? [] : avisos(e.keys, secao, e.edicao.antiga, en.tecla, en.acao, e.comandos);
      const sug = sugestoes(e.inAcao.value(), e.comandos);
      return v_flex().id(`editor-${secao}`).m(4).p(8).gap(6).rounded(8).border(1).border_color(t.accent).bg(t.raised)
        .child(h_flex().gap(6).items_center()
          .child(div().w(160).flex_none().child(campo(e.inTecla, "campo-tecla")))
          .child(botaoDeTexto(t, { id: "gravar-tecla", rotulo: e.gravando ? "Pressione… (Esc cancela)" : "Gravar tecla", dica: "Aperte a combinação no teclado para preencher a tecla", aoClicar: (_ev, c) => {
              e.gravando = !e.gravando;
              if (e.gravando) e.handle.focus();
              c?.notify?.();
            }, marcado: e.gravando }))
          .child(div().flex_1())
          .when(Boolean(e.inTecla.value().trim()), (el) => el.child(chip(normalizarTecla(e.inTecla.value())))))
        .child(campo(e.inAcao, "campo-acao"))
        .when(sug.length > 0, (el) => el.child(v_flex().gap(1).children(sug.map((c) =>
          h_flex().id(`sug-${c.name}`).h(24).px(6).gap(8).items_center().rounded(5).cursor_pointer()
            .hover((h) => h.bg(t.hover)).tooltip(`Usar o comando ${c.name}`)
            .on_click((_ev, c2) => { e.inAcao.set_value(c.name); c2?.notify?.(); })
            .child(div().flex_none().text_size(11.5).text_color(t.foreground).child(c.name))
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(c.about ?? ""))))))
        .children(lista.map((a, i) => div().id(`aviso-${i}`).text_size(11.5).text_color(t.blocked).child(`⚠ ${a}`)))
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().text_size(11.5).text_color(t.muted).child(en.falta ?? ""))
          .child(botaoDeTexto(t, { id: "cancelar", rotulo: "Cancelar", dica: "Descartar a edição desta tecla", aoClicar: (_ev, c) => { this.fecharEdicao(); c?.notify?.(); } }))
          .child(botaoDeTexto(t, { id: "salvar", rotulo: "Salvar", dica: "Gravar no keys.json", aoClicar: (_ev, c) => c.spawn(async (c2) => this.salvar(c2)), marcado: true, ativo: !en.falta })));
    };

    const linha = (secao, l) => {
      if (e.edicao?.secao === secao && e.edicao?.antiga === l.tecla) return editor(secao);
      const dica = sobre(l.acao, e.comandos);
      const nosso = secao === SECAO_DO_MOD && dica;
      return h_flex().id(`atalho-${secao}-${l.tecla}`).min_h(30).px(8).py(3).gap(10).items_center().rounded(6).flex_none()
        .hover((h) => h.bg(t.hover)).cursor_pointer().tooltip(dica ?? `Editar a tecla ${teclaLegivel(l.tecla, mac)}`)
        .on_click((_ev, c) => { this.abrirEdicao(secao, l); c?.notify?.(); })
        .child(div().w(150).flex_none().child(chip(l.tecla)))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(12).text_color(t.foreground).child(nosso ? dica : acaoTexto(l.acao)))
          .when(Boolean(nosso), (el) => el.child(div().truncate().text_size(10.5).text_color(t.dim).child(acaoTexto(l.acao)))))
        .child(h_flex().id(`tirar-${secao}-${l.tecla}`).size(24).flex_none().items_center().justify_center().rounded(6)
          .text_size(12).text_color(t.muted).cursor_pointer().hover((h) => h.bg(t.raised).text_color(t.blocked))
          .tooltip(`Remover a tecla ${teclaLegivel(l.tecla, mac)}`).on_mouse_down("left", segurar)
          .on_click((_ev, c) => { c?.stop_propagation?.(); c.spawn(async (c2) => this.tirar(secao, l.tecla, c2)); })
          .child("✕"));
    };

    const grupos = filtrar(secoes(e.keys), e.busca.value());
    const secaoEl = (s) => v_flex().id(`secao-de-teclas-${s.secao}`).gap(1).mt(8).flex_none()
      .child(h_flex().h(26).px(4).items_center().gap(8)
        .child(div().flex_1().text_size(11.5).font_weight(700).text_color(t.muted).child(nomeDaSecao(s.secao)))
        .child(botaoDeTexto(t, { id: `novo-${s.secao}`, rotulo: "+ Nova", dica: `Acrescentar uma tecla em ${nomeDaSecao(s.secao)}`, aoClicar: (_ev, c) => { this.abrirEdicao(s.secao, null); c?.notify?.(); } })))
      .when(e.edicao?.secao === s.secao && e.edicao.antiga == null, (el) => el.child(editor(s.secao)))
      .children(s.linhas.map((l) => linha(s.secao, l)))
      .when(!s.linhas.length && e.edicao?.secao !== s.secao, (el) => el.child(div().px(8).text_size(11.5).text_color(t.muted).child("Nenhuma tecla aqui.")));

    const rodape = e.aviso
      ? h_flex().id("aviso-teclas").h(32).px(10).gap(8).flex_none().items_center().rounded(6).bg(t.raised)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(e.aviso.texto))
        .when(Boolean(e.aviso.desfazer), (el) => el.child(botaoDeTexto(t, { id: "desfazer", rotulo: "Desfazer", dica: "Voltar o keys.json ao texto de antes da gravação", aoClicar: (_ev, c) => c.spawn(async (c2) => { await this.desfazer(); c2.notify(); }) })))
      : null;

    return v_flex().gap(8).child(cab)
      .child(campo(e.busca, "busca-teclas"))
      .when(Boolean(e.erro), (el) => el.child(div().id("erro-teclas").p(8).rounded(6).bg(t.raised).text_size(12).text_color(t.blocked)
        .child(`Não dá para editar: ${e.erro}. Corrija o arquivo à mão.`)))
      .when(e.carregando, (el) => el.child(nota(t, "lendo-teclas", "lendo o keys.json…")))
      .when(!e.erro && !e.carregando, (el) => el.child(v_flex().id("lista-teclas").gap(2).children(grupos.length
        ? grupos.map(secaoEl)
        : [div().p(8).text_size(12).text_color(t.muted).child("Nada casa com a busca.")])))
      .when(Boolean(rodape), (el) => el.child(rodape));
  }
}

/** Os temas do herdr, tolerando a API ausente (checagem) ou torta. */
function temasDoHerdr() {
  try {
    return (themes?.() ?? []).filter((m) => m && typeof m.name === "string");
  } catch {
    return [];
  }
}

function layoutsDoHerdr() {
  try {
    return (layouts?.() ?? []).filter((n) => typeof n === "string");
  } catch {
    return [];
  }
}

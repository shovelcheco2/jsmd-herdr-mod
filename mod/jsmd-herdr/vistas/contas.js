// Vista `contas` (painel direito): o uso de cada conta, sem daemon. Uma linha por provedor, na ordem e com a
// visibilidade da configuração, com até duas barras (5 h e semana no padrão), %, quando renova, o que está esgotado e
// a espera do `delegate.sh`; o clique abre o crachá com todas as barras e o alfinete que escolhe as da linha. Porte de
// `herdr/mods/as-contas/main.js` (`main`), que desenhava o que o daemon lia.
//
// Quando lê (vista "sem evento", D52): pelo `periodico`, ao aparecer (evento: lê mesmo com a janela inativa) e a cada
// 15 min, só à mostra e com a janela ativa; o "atualizar" força (sem repetir a que está em voo); uma leitura presa há
// mais de 3 min é largada. Cada provedor passa pelo leitor único do módulo (`lib/contas-do-mod.js`), que não repete o que já está na
// fila e descarta resposta atrasada; o resultado fica na memória do módulo e um resumo vai ao `shared`. Na primeira
// abertura, a configuração do daemon antigo (`agentshiftd`) (`provedores.json`) é migrada.
//
// Os provedores são o Claude (núcleo) e os dos plugins instalados (D79): sem plugin, só o Claude aparece e nada de
// outro provedor é lido. Um provedor de saldo (o plugin da DeepSeek) mostra dinheiro na moeda da API, não barra (D63
// vale para os medidores); sem o arquivo da chave, o bloco dele diz onde gravar e como proteger; o comando
// `contas.atualizar` (que as configurações mandam ao trocar o arquivo) relê.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, home, readTextFile, shared, theme, window } from "herdr";
import { alternarNaLinha, barrasDaLinha, crachasVisiveis, dicaDoCracha, horaCurta, idade, idsParaLer, montarCrachas, pilulas, resumoParaShared, textoDaBarra, textoDoSaldo } from "../lib/contas/apresentacao.js";
import { formatarSaldo } from "../lib/contas/chave.js";
import { definirLinha, normalizarConfig } from "../lib/contas/config.js";
import { migrar, origemDaMigracao } from "../lib/contas/migracao.js";
import { CHAVES_DAS_CONTAS, arquivoDaChave, gravarConfigDasContas, leitorDasContas, lerConfigDasContas, publicarResumoDasContas } from "../lib/contas-do-mod.js";
import { janelaAtiva } from "../lib/janela.js";
import { avaliarLimitesDoMod } from "../lib/limites-do-mod.js";
import { registro } from "../lib/registro.js";
import { criarPeriodico } from "../lib/periodico.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPresenca } from "../lib/presenca.js";
import { abrirConfiguracoes } from "./estado.js";
import { corDe, iconeDoProvedor, medidor, mono, pilula } from "./pecas-contas.js";
import { botao, botaoDeTexto, icone, segurar } from "./ui.js";

const INTERVALO_MS = 900_000; // 15 min
// Uma leitura em voo há mais que isto (um processo que não volta) é largada no próximo tique.
const PRAZO_MS = 180_000;

let migrando = false; // uma migração por módulo, mesmo com várias cópias

export class Contas {
  init(_props, cx) {
    this.despertador = criarDespertador(); // cada provedor lido chega fora de uma chamada: acorda por ele
    this.abertos = new Set();
    this.avisoDaMigracao = null;
    // O periódico lê a primeira vez no primeiro desenho; o prazo dele larga a leitura presa, e `ler` larga a do leitor.
    this.p = criarPeriodico({ intervaloMs: INTERVALO_MS, prazoMs: PRAZO_MS, ler: () => this.ler() });
    this.presenca = criarPresenca({ aoVoltar: () => this.p.invalidar() });
    if (checking()) return;
    this.presenca.armar(cx);
    this.p.armar(cx);
    this.despertador.armar(cx);
  }

  close() {
    this.despertador.soltar();
  }

  /**
   * Pede ao leitor único os provedores visíveis com fonte automática; cada um que chega redesenha. No fim, uma
   * avaliação do aviso de limite (`lib/limites-do-mod.js`, HERDR-100) com o que foi lido.
   */
  async ler() {
    if (leitorDasContas.ocupadoHa() > PRAZO_MS) leitorDasContas.descartar(); // presa (um processo que não volta)
    await leitorDasContas.pedir(idsParaLer(lerConfigDasContas()), () => {
      this.publicarResumo();
      this.despertador.acordar();
    });
    void avaliarLimitesDoMod();
  }

  /**
   * `contas.atualizar`: relê (as configurações mandam ao trocar o arquivo da chave de um provedor de saldo). Diferente do clique,
   * vale mesmo com uma leitura em voo: o periódico descarta a geração velha e o próximo desenho lê de novo, já com o
   * arquivo novo. O `main.js` pede o desenho depois do comando.
   */
  comando({ acao }, _cx) {
    if (acao === "atualizar" && !checking()) this.p.invalidar();
  }

  atualizar(cx) {
    if (checking()) return;
    if (this.p.lendo) return; // com uma em voo, o clique não repete
    this.p.invalidar(); // é evento: lê já, mesmo com a janela inativa
    this.p.noRender(cx);
    cx.notify();
  }

  publicarResumo() {
    const agora = Date.now();
    const lista = montarCrachas({ config: lerConfigDasContas(), ver: leitorDasContas.ver, agora });
    publicarResumoDasContas(resumoParaShared(lista, leitorDasContas.ultimaLeitura(), agora));
  }

  /** Primeira abertura: traz a configuração do `provedores.json` antigo (só lê a origem). */
  migrar(cx) {
    if (migrando || normalizarConfig(shared(CHAVES_DAS_CONTAS.config)).migrado) return;
    migrando = true;
    cx.spawn(async (cx) => {
      let texto = null;
      try {
        texto = await readTextFile(origemDaMigracao(home()));
      } catch {
        texto = null; // grande demais ou ilegível: nada a migrar
      }
      try {
        const r = migrar(texto, lerConfigDasContas());
        gravarConfigDasContas(r.config);
        this.avisoDaMigracao = r.aviso;
      } finally {
        migrando = false;
      }
      cx.notify();
    });
  }

  alternar(id, cx) {
    if (this.abertos.has(id)) this.abertos.delete(id);
    else this.abertos.add(id);
    cx.notify();
  }

  /** Liga ou desliga a barra na linha compacta (o alfinete): alterna sobre o que a linha mostra agora. */
  fixar(c, idBarra, cx) {
    const cfg = lerConfigDasContas();
    const base = barrasDaLinha(c, cfg.linha?.[c.id]).map((b) => b.id);
    gravarConfigDasContas(definirLinha(cfg, c.id, alternarNaLinha(base, idBarra)));
    cx.notify();
  }

  render(cx) {
    if (!checking()) {
      this.presenca.noRender();
      this.migrar(cx);
      // Aparecer e o "atualizar" são eventos: leem mesmo com a janela inativa. A repetição de 15 min espera a ativa.
      this.p.noRender(cx, janelaAtiva(window()));
    }
    const t = theme();
    const agora = Date.now();
    const cfg = lerConfigDasContas();
    const crachas = crachasVisiveis({ config: cfg, ver: leitorDasContas.ver, lendo: leitorDasContas.lendo, agora });
    const ultima = leitorDasContas.ultimaLeitura();
    const lendo = leitorDasContas.ocupado();
    const quando = lendo ? "lendo…" : ultima ? `lido às ${horaCurta(ultima)}` : "ainda não lido";

    const cabecalho = h_flex().id("contas-topo").h(36).flex_none().px(10).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(11).font_weight(700).text_color(t.muted).child("Uso dos agentes"))
      .child(mono(div().id("contas-quando").flex_none().text_color(t.dim), 10.5).child(quando))
      .child(botao(t, {
        id: "contas-atualizar",
        icone: "refresh",
        dica: ultima ? `Atualizar agora (última leitura às ${horaCurta(ultima)}, ${idade(ultima, agora)})` : "Atualizar agora (ainda não leu)",
        ativo: lendo,
        aoClicar: (_e, cx) => this.atualizar(cx),
      }))
      .child(botao(t, { id: "contas-config", icone: "gear", dica: "Configurar provedores, ordem e quotas manuais", aoClicar: () => abrirConfiguracoes("contas") }));

    const lista = v_flex().id("contas-lista").flex_1().min_h(0).overflow_y_scrollbar().pb(8).gap(2)
      .when(Boolean(this.avisoDaMigracao), (el) => el.child(div().id("contas-aviso").mx(10).my(4).px(10).py(6).rounded(6).bg(t.raised)
        .text_size(11.5).text_color(t.foreground).child(this.avisoDaMigracao ?? "")))
      .when(!crachas.length, (el) => el.child(v_flex().id("contas-vazio").mx(10).my(6).p(12).gap(8).rounded(8).bg(t.raised).border(1).border_color(t.border)
        .child(div().text_size(12.5).font_weight(700).text_color(t.foreground).child("Nenhum provedor visível."))
        .child(div().text_size(11.5).text_color(t.muted).child("Mostre o Claude (ou outro provedor instalado) nas configurações, ou instale plugins de outros provedores."))
        .child(h_flex().gap(6).flex_wrap()
          .child(botao(t, { id: "contas-vazio-config", icone: "gear", rotulo: "Escolher provedores", dica: "Abrir as configurações das contas", aoClicar: () => abrirConfiguracoes("contas") }))
          .child(botao(t, { id: "contas-vazio-plugins", icone: "plugins", rotulo: "Instalar provedores", dica: "Abrir o gerenciador de plugins para instalar outros provedores", aoClicar: () => abrirConfiguracoes("plugins") })))))
      .children(crachas.map((c) => (this.abertos.has(c.id) ? this.cracha(t, c, cfg, agora) : this.linha(t, c, cfg, agora))));

    // Só o Claude (nenhum provedor de plugin instalado, B6): uma linha discreta leva ao gerenciador.
    const soClaude = registro().provedores.length === 1;
    return v_flex().id("contas").size_full().min_h(0).bg(t.chrome).overflow_hidden()
      .child(cabecalho)
      .child(lista)
      .when(soClaude, (el) => el.child(h_flex().id("contas-plugins-dica").flex_none().px(12).pt(6).gap(6).items_center()
        .child(div().flex_1().min_w(0).text_size(10.5).text_color(t.dim).child("Outros provedores entram como plugins."))
        .child(botaoDeTexto(t, { id: "contas-instalar-plugins", rotulo: "Instalar plugins", dica: "Abrir o gerenciador de plugins", aoClicar: () => abrirConfiguracoes("plugins") }))))
      .child(div().flex_none().px(12).py(6).text_size(10.5).text_color(t.dim)
        .child("Lê ao abrir e a cada 15 min com a janela ativa, sem gastar tokens."));
  }

  // Uma linha por provedor: a faixa na cor dele, o ícone, o nome, as pílulas e até duas barras.
  linha(t, c, cfg, agora) {
    const barras = barrasDaLinha(c, cfg.linha?.[c.id]);
    const ps = pilulas(c, agora);
    const faixa = c.esgotada ? t.blocked : c.esperaAte ? t.blocked : corDe(t, c.id);
    // A linha de cima: faixa, ícone, nome e barras. As pílulas vão na de baixo, inteiras (quebram de linha se faltar lugar).
    return v_flex().id(`conta-${c.id}`).flex_none().mx(6).px(8).py(6).gap(4).rounded(6).cursor_pointer()
      .hover((h) => h.bg(t.hover))
      .tooltip(dicaDoCracha(c, agora))
      .on_mouse_down("left", segurar)
      .on_click((_e, cx) => this.alternar(c.id, cx))
      .child(h_flex().w_full().gap(8).items_center()
        .child(div().w(3).h(barras.length > 1 ? 26 : 18).flex_none().rounded(2).bg(faixa))
        .child(iconeDoProvedor(t, c, 16))
        .child(div().w(96).flex_none().min_w(0).truncate().text_size(12.5).font_weight(600).text_color(c.esgotada ? t.blocked : t.foreground).child(c.nome))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .when(Boolean(c.saldo), (el) => el.child(this.saldoNaLinha(t, c)))
          .when(!c.saldo && !barras.length, (el) => el.child(div().truncate().text_size(11).text_color(c.aviso?.tipo === "erro" ? t.blocked : t.muted).child(c.linha)))
          .children(barras.map((b) => medidor(t, b, { agora, esgotada: c.esgotada }))))
        .when(c.lendo, (el) => el.child(svg(icone("spinner")).size(12).flex_none().text_color(t.muted).spin(900))))
      .when(ps.length > 0, (el) => el.child(h_flex().id(`pilulas-${c.id}`).w_full().min_w(0).pl(19).gap(4).flex_wrap().children(ps.map((p, i) => pilula(t, p, `pilula-${c.id}-${i}`)))))
      .when(Boolean(c.semChave), (el) => el.child(this.comoConfigurar(t, c)));
  }

  // O saldo na linha compacta (provedor de saldo, como a DeepSeek): "Saldo" e o dinheiro de cada moeda; sem saldo, o estado ou o erro.
  // Um erro depois de um saldo bom: o saldo antigo fica, com a hora em que foi lido, e o erro vem embaixo, em alerta.
  saldoNaLinha(t, c) {
    if (c.saldos.length) {
      const erro = c.aviso && c.aviso.tipo !== "sem-chave" ? c.aviso.texto : null;
      return v_flex().w_full().min_w(0).gap(2)
        .child(h_flex().id(`saldo-${c.id}`).w_full().min_w(0).gap(6).items_center()
          .child(div().flex_none().text_size(10.5).font_weight(600).text_color(t.muted).child("Saldo"))
          .child(mono(div().flex_1().min_w(0).truncate().text_color(c.disponivel === false ? t.blocked : t.foreground), 11.5)
            .child(c.saldos.map((s) => formatarSaldo(s.total, s.moeda)).join(" · "))))
        .when(Boolean(erro), (el) => el.child(div().id(`aviso-${c.id}`).w_full().text_size(11).text_color(t.blocked)
          .child(`${erro}${c.vistoEm ? ` (saldo lido às ${horaCurta(c.vistoEm)})` : ""}`)));
    }
    if (c.semChave) return div().truncate().text_size(11).font_weight(600).text_color(t.muted).child("Sem chave: veja abaixo");
    const alerta = Boolean(c.aviso) && c.aviso.tipo !== "sem-chave";
    return div().id(`aviso-${c.id}`).w_full().text_size(11).text_color(alerta ? t.blocked : t.muted).child(c.linha);
  }

  // Sem o arquivo da chave: onde gravar, como proteger e o botão das configurações (outro arquivo).
  comoConfigurar(t, c) {
    const arquivo = arquivoDaChave(c.id) ?? "";
    return v_flex().id(`config-${c.id}`).w_full().min_w(0).mt(2).p(8).gap(4).rounded(6).bg(t.raised).border(1).border_color(t.border)
      .child(div().text_size(11).text_color(t.foreground).child("Sem chave. Para ver o saldo, grave só a chave da API (sk-…), numa linha, em:"))
      .child(mono(div().w_full().text_color(t.foreground), 10.5).child(arquivo))
      .child(div().text_size(11).text_color(t.muted).child("e deixe só você ler: chmod 600 nesse arquivo."))
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().min_w(0).text_size(10.5).text_color(t.dim).child("Prefere outro arquivo?"))
        .child(botao(t, {
          id: `${c.id}-configurar`,
          icone: "gear",
          rotulo: "Configurar",
          dica: `Abrir as configurações das contas (arquivo da chave de ${c.nome})`,
          aoClicar: (_e, cx) => {
            cx.stop_propagation();
            abrirConfiguracoes("contas");
          },
        })));
  }

  // O crachá aberto: todas as barras com o detalhe e o alfinete; o cabeçalho fecha.
  cracha(t, c, cfg, agora) {
    const naLinha = new Set(barrasDaLinha(c, cfg.linha?.[c.id]).map((b) => b.id));
    const ps = pilulas(c, agora);
    const rotuloW = c.barras.some((b) => String(b.rotulo).length > 3) ? 52 : 30;
    const barra = (b) => h_flex().w_full().min_w(0).gap(4).items_center()
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(medidor(t, b, { agora, esgotada: c.esgotada, rotuloW, alturaTrilho: 6 }))
        .when(Boolean(b.detalhe), (el) => el.child(mono(div().pl(rotuloW + 6).truncate().text_color(t.dim), 10).child(b.detalhe ?? ""))))
      .child(botao(t, {
        id: `fixar-${c.id}-${b.id}`,
        icone: "check",
        tamanho: 20,
        ativo: naLinha.has(b.id),
        dica: naLinha.has(b.id) ? `Tirar "${b.rotulo}" da linha de ${c.nome}` : `Mostrar "${b.rotulo}" na linha de ${c.nome} (${textoDaBarra(b, agora)})`,
        aoClicar: (e, cx) => {
          cx.stop_propagation();
          this.fixar(c, b.id, cx);
        },
      }));
    return v_flex().id(`cracha-${c.id}`).flex_none().mx(6).p(10).gap(6).rounded(8).border(1).border_color(c.esgotada ? t.blocked : corDe(t, c.id)).bg(t.raised)
      .child(h_flex().id(`conta-${c.id}`).w_full().gap(8).items_center().cursor_pointer()
        .tooltip(`Fechar o crachá de ${c.nome}`)
        .on_mouse_down("left", segurar)
        .on_click((_e, cx) => this.alternar(c.id, cx))
        .child(iconeDoProvedor(t, c, 22))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().truncate().text_size(13).font_weight(700).text_color(t.foreground).child(c.nome))
          .child(div().truncate().text_size(10.5).text_color(c.aviso?.tipo === "erro" ? t.blocked : t.muted)
            .child([c.linha, c.aviso && (c.barras.length || c.saldos?.length) ? c.aviso.texto : null, c.vistoEm ? `medido ${idade(c.vistoEm, agora)}` : null].filter(Boolean).join(" · "))))
        .child(svg(icone("chevron-down")).size(12).flex_none().text_color(t.muted)))
      .when(ps.length > 0, (el) => el.child(h_flex().gap(4).flex_wrap().children(ps.map((p, i) => pilula(t, p, `cracha-pilula-${c.id}-${i}`)))))
      .children(c.barras.map(barra))
      .when(Boolean(c.saldo) && c.fonte === "auto", (el) => el
        .children((c.saldos ?? []).map((s, i) => mono(div().id(`saldo-${c.id}-${i}`).w_full().text_color(t.foreground), 11).child(textoDoSaldo(s))))
        .when(Boolean(c.semChave), (el2) => el2.child(this.comoConfigurar(t, c)))
        .child(div().text_size(10.5).text_color(t.dim)
          .child(c.nota ?? "É saldo, não limite: dinheiro na moeda da conta.")))
      .when(!c.barras.length && !(c.saldo && c.fonte === "auto"), (el) => el.child(div().text_size(11).text_color(t.muted)
        .child(c.fonte === "manual" ? "Sem quotas: adicione nas configurações (engrenagem acima)." : "Sem barras ainda.")));
  }
}

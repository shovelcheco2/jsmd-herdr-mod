// Os plugins embutidos do repositório, para os testes: o índice do repositório vem vazio (o instalador o gera na casa),
// e a maior parte dos testes roda como a casa de quem usa todos os provedores. `test/setup.ts` liga todos antes de cada
// arquivo; o teste "sem plugin" chama `usarPlugins([])`.
import agy from "../mod/jsmd-herdr/plugins/agy/plugin.js";
import codex from "../mod/jsmd-herdr/plugins/codex/plugin.js";
import cursor from "../mod/jsmd-herdr/plugins/cursor/plugin.js";
import deepseek from "../mod/jsmd-herdr/plugins/deepseek/plugin.js";
import esperas from "../mod/jsmd-herdr/plugins/esperas/plugin.js";
import fireworks from "../mod/jsmd-herdr/plugins/fireworks/plugin.js";
import fluxo from "../mod/jsmd-herdr/plugins/fluxo/plugin.js";
import grok from "../mod/jsmd-herdr/plugins/grok/plugin.js";
import kiro from "../mod/jsmd-herdr/plugins/kiro/plugin.js";
import portas from "../mod/jsmd-herdr/plugins/portas/plugin.js";

/** Na ordem do catálogo antigo (antes dos plugins); a vista ordena pela `posicao` de cada provedor. */
export const TODOS = [codex, agy, kiro, grok, deepseek, cursor, fireworks, esperas, portas, fluxo];
export const IDS = TODOS.map((p) => p.id);

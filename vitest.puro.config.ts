// Testes que só tocam módulos puros do mod: sem os calços da plataforma (`herdr`, `gpui-kit`, `gpui-base`) e sem o
// `test/setup.ts`. Se um deles passar a importar um módulo da plataforma, o teste quebra aqui em vez de passar pelo calço.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["test/plugins/fluxo/migracao.test.ts"], fileParallelism: false },
});

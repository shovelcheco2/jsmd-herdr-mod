import { describe, expect, it } from "vitest";
import { citar, jsonDaUltimaLinha, linhaDeComando } from "../../mod/jsmd-herdr/lib/shell.js";

describe("lib/shell.js", () => {
  it("cita só quando precisa; aspa simples dentro vira '\\''", () => {
    expect(citar("/casa/x.mjs")).toBe("/casa/x.mjs");
    expect(citar("a b")).toBe("'a b'");
    expect(citar("t'x")).toBe(`'t'\\''x'`);
    expect(citar("$(rm -rf /)")).toBe("'$(rm -rf /)'");
    expect(linhaDeComando(["node", "/a b/t.mjs", "claude"])).toBe("node '/a b/t.mjs' claude");
  });
  it("lê o JSON da última linha não vazia; o que não é JSON vira null", () => {
    expect(jsonDaUltimaLinha('aviso\n{"ok":true}\n\n')).toEqual({ ok: true });
    expect(jsonDaUltimaLinha("não é json")).toBeNull();
    expect(jsonDaUltimaLinha(undefined)).toBeNull();
  });
  it("é a única cópia: gestor.js e orientacoes.js não têm a sua", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["gestor.js", "orientacoes.js", "gestor-do-mod.js", "tickets-do-mod.js"]) {
      const fonte = readFileSync(new URL(`../../mod/jsmd-herdr/plugins/fluxo/${f}`, import.meta.url), "utf8");
      expect(fonte, f).not.toMatch(/replace\(\/'\/g/);
      expect(fonte, f).not.toMatch(/split\("\\n"\)\.filter\(Boolean\)\.at\(-1\)/);
    }
  });
});

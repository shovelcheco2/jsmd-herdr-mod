# jsmd-herdr (mod do herdr-app). Uso: make (lista os comandos)
.DEFAULT_GOAL := help
.PHONY: help core test check hooks captura instalar instalar-usuario

help: ## Lista os comandos
	@awk 'BEGIN{FS=":.*## "} /^[a-z-]+:.*## /{printf "  \033[36m%-12s\033[0m %s\n",$$1,$$2}' $(MAKEFILE_LIST)

core: ## Baixa o herdr-core da versão fixa para o cache (confere o sha256)
	scripts/core.sh

test: ## Testes (Vitest); sobem um core e um herdr-app isolados
	npm test

check: ## Testes, typecheck e a varredura de regras do mod
	@command -v xvfb-run >/dev/null && command -v herdr-app >/dev/null || echo "AVISO: sem xvfb-run ou sem herdr-app, os testes de janela e o herdr-app check serão PULADOS"
	npm test
	npm run test:puro
	npm run typecheck
	npm run varredura

hooks: ## Liga o pre-commit versionado (.githooks: tipos e varredura)
	git config core.hooksPath .githooks

captura: ## Abre o mod na janela isolada e grava a captura. Uso: make captura ARQ=<arquivo.png>
	@test -n "$(ARQ)" || { echo "defina ARQ=<arquivo.png>"; exit 1; }
	AS_CAPTURA="$(abspath $(ARQ))" npx vitest run test/bancada/mod.test.ts

instalar: ## Instala o mod e os layouts numa casa do herdr-app (pergunta antes). Uso: make instalar CASA=<pasta> [TECLAS=1]
	@test -n "$(CASA)" || { echo "defina CASA=<pasta da casa do herdr-app>; nada vai para ~/.config sem um caminho explícito"; exit 1; }
	@echo "Vai copiar mod/jsmd-herdr para $(CASA)/mods/jsmd-herdr e layouts/*.json para $(CASA)/layouts."
	@echo "Arquivos editados por você ou que não são deste instalador ficam como estão."
	@test -z "$(TECLAS)" || echo "Também vai juntar as teclas do jsmd-herdr à seção layout:jsmd-herdr-mod de $(CASA)/keys.json (nenhuma tecla sua é trocada)."
	@printf 'Instalar em %s? [s/N] ' "$(CASA)"; read r; [ "$$r" = s ] || { echo "nada feito"; exit 1; }
	node instalar.ts --casa "$(CASA)"$(if $(TECLAS), --teclas)

instalar-usuario: ## Backup e instalação na casa de verdade (~/.config/herdr-app), sem perguntar. Uso: make instalar-usuario [TECLAS=1]
	scripts/instalar-usuario.sh$(if $(TECLAS), --teclas)

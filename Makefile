.PHONY: check test build package runtime-check
JCO ?= jco
PYTHON ?= ../../../.venv/bin/python
check: test
	node --check static/app.js
	node --check static/bridge.js
	node dev/scripts/check.mjs

test:
	cd dev && npm test

build:
	node dev/scripts/bundle.mjs
	$(JCO) componentize dev/dist/index.js --disable all --enable clocks --enable random --enable stdio --wit wasm/lnbits-extension.wit --world-name extension -o wasm/module.wasm

package:
	$(PYTHON) dev/scripts/package.py

runtime-check:
	$(PYTHON) dev/scripts/runtime_check.py

.PHONY: format
format:
	../../../node_modules/.bin/prettier --write --ignore-path /dev/null config.json README.md static/*.js static/*.css ui/*.html dev/src/*.js dev/test/*.js dev/scripts/*.mjs dev/package.json storage/schema.json storage/migrations/*.json
	$(PYTHON) -m black --target-version py312 dev/scripts/*.py

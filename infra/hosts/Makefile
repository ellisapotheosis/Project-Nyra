# Canonical controls for two independent canary projects.
HOSTS_DIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
AIO := $(HOSTS_DIR)/worker-rtx5090-aio
PYTHON ?= python3
WORKER_CONTEXT ?=
ORACLE_CONTEXT ?=
WORKER_HOSTNAME ?=
ORACLE_HOSTNAME ?=
WORKER_DAEMON_NAME ?=
ORACLE_DAEMON_NAME ?=
WORKER_PLATFORM ?=
ORACLE_PLATFORM ?=
ORACLE_EXPECTED_WORKER_FQDN ?=
WORKER_ENV_FILE ?=
ORACLE_ENV_FILE ?=
NYRA_AIO_APPLY ?= 0
AIO_COMPAT ?=
TOOL = PYTHONDONTWRITEBYTECODE=1 $(PYTHON) "$(AIO)/tools/compose_split.py"
CONFIRM = $(if $(filter 1,$(NYRA_AIO_APPLY)),--confirm,)
COMPAT = $(if $(filter 1,$(AIO_COMPAT)),--compat,)
.DEFAULT_GOAL := help
.PHONY: help audit plan host-snapshot host-env-examples compose-config config config-worker config-oracle worker-5090-config host-layout-validate makefile-check validate test npu-config npu-health secrets-check up-worker up-worker-5090 up-oracle stop-worker stop-oracle status-worker status-oracle up down up-all down-all up-orchestrator down-orchestrator up-worker-3090ti down-worker-3090ti down-oracle down-worker-5090 worker-3090ti-config context-check stack-status openclaw-status clean-local-wrong-host-containers host-plan

help:
	@printf '%s\n' 'Nyra two-host AIO (staged, no production project overrides)' \
	  '  make plan / audit                    Show canonical and archived locations; no daemon' \
	  '  make config                         Render both stacks separately with synthetic fixtures' \
	  '  make test / validate                Run route/dispatch and layout contracts' \
	  '  make status-worker / status-oracle  Requires independently verified hostname, daemon name, platform, context and env' \
	  '  make up-worker / up-oracle          Also requires NYRA_AIO_APPLY=1; Oracle up verifies designated worker peer' \
	  '  make stop-worker / stop-oracle      Stop only the selected canary services; never delete volumes'

audit plan:
	@PYTHONDONTWRITEBYTECODE=1 $(PYTHON) "$(AIO)/tools/aio_preflight.py" audit
	@printf '%s\n' 'Archived hosts: _archive/{orchestrator,worker-rtx3090ti}; RTX 3060 files were already absent.'

host-snapshot:
	@PYTHONDONTWRITEBYTECODE=1 $(PYTHON) "$(AIO)/tools/aio_preflight.py" host

host-env-examples:
	@test -f "$(AIO)/.env.aio.example"
	@test -f "$(AIO)/tools/render.env.fixture"

host-layout-validate:
	@PYTHONDONTWRITEBYTECODE=1 $(PYTHON) "$(HOSTS_DIR)/../../scripts/maintenance/validate_host_layout.py"

host-plan:
	@cat "$(HOSTS_DIR)/host-service-plan.yaml"

config compose-config: config-worker config-oracle

config-worker worker-5090-config:
	@$(TOOL) config worker $(COMPAT)

config-oracle:
	@$(TOOL) config oracle $(COMPAT)

test:
	@PYTHONDONTWRITEBYTECODE=1 $(PYTHON) -m unittest discover -s "$(AIO)/tools" -v

makefile-check: audit host-layout-validate

validate: host-env-examples makefile-check test config

npu-config npu-health:
	@echo 'NPU is deferred; no authoritative NPU profile is checked in.' >&2
	@exit 2

secrets-check:
	@echo 'No live secrets inspected. Supply a protected per-host env file for a scoped status or launch.' >&2
	@exit 2

up-worker up-worker-5090:
	@$(TOOL) up worker $(COMPAT) --context "$(WORKER_CONTEXT)" --expected-hostname "$(WORKER_HOSTNAME)" --expected-daemon-name "$(WORKER_DAEMON_NAME)" --expected-platform "$(WORKER_PLATFORM)" --env-file "$(WORKER_ENV_FILE)" $(CONFIRM)

up-oracle:
	@$(TOOL) up oracle $(COMPAT) --context "$(ORACLE_CONTEXT)" --expected-hostname "$(ORACLE_HOSTNAME)" --expected-daemon-name "$(ORACLE_DAEMON_NAME)" --expected-platform "$(ORACLE_PLATFORM)" --expected-worker-fqdn "$(ORACLE_EXPECTED_WORKER_FQDN)" --env-file "$(ORACLE_ENV_FILE)" $(CONFIRM)

stop-worker:
	@$(TOOL) stop worker $(COMPAT) --context "$(WORKER_CONTEXT)" --expected-hostname "$(WORKER_HOSTNAME)" --expected-daemon-name "$(WORKER_DAEMON_NAME)" --expected-platform "$(WORKER_PLATFORM)" --env-file "$(WORKER_ENV_FILE)" $(CONFIRM)

stop-oracle:
	@$(TOOL) stop oracle $(COMPAT) --context "$(ORACLE_CONTEXT)" --expected-hostname "$(ORACLE_HOSTNAME)" --expected-daemon-name "$(ORACLE_DAEMON_NAME)" --expected-platform "$(ORACLE_PLATFORM)" --expected-worker-fqdn "$(ORACLE_EXPECTED_WORKER_FQDN)" --env-file "$(ORACLE_ENV_FILE)" $(CONFIRM)

status-worker:
	@$(TOOL) status worker $(COMPAT) --context "$(WORKER_CONTEXT)" --expected-hostname "$(WORKER_HOSTNAME)" --expected-daemon-name "$(WORKER_DAEMON_NAME)" --expected-platform "$(WORKER_PLATFORM)" --env-file "$(WORKER_ENV_FILE)"

status-oracle:
	@$(TOOL) status oracle $(COMPAT) --context "$(ORACLE_CONTEXT)" --expected-hostname "$(ORACLE_HOSTNAME)" --expected-daemon-name "$(ORACLE_DAEMON_NAME)" --expected-platform "$(ORACLE_PLATFORM)" --expected-worker-fqdn "$(ORACLE_EXPECTED_WORKER_FQDN)" --env-file "$(ORACLE_ENV_FILE)"

up down up-all down-all down-oracle down-worker-5090 up-orchestrator down-orchestrator up-worker-3090ti down-worker-3090ti worker-3090ti-config context-check stack-status openclaw-status clean-local-wrong-host-containers:
	@echo 'Historical or broad operation disabled. Pick an explicit staged host target; see infra/hosts/README.md.' >&2
	@exit 2

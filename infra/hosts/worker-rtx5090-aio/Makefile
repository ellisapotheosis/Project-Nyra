# Two-host AIO profile wrapper. The AIO files are deliberately explicit about
# which daemon owns each stack; this prevents an iPhone-triggered or local
# invocation from accidentally starting both planes on one Docker context.

INFISICAL_ENV ?= prod
INFISICAL_PATHS ?= /hosts/shared,/hosts/worker-rtx5090,/hosts/oracle-vps
ORACLE_CONTEXT ?= oracle-vps
WORKER_5090_CONTEXT ?= default

.DEFAULT_GOAL := help
.PHONY: help up down config secrets-check npu-config npu-health

help:
	@printf '%s\n' 'Worker RTX 5090 AIO profile' \
	  '  make up    Start Oracle, then the RTX 5090 GPU stack' \
	  '  make down  Stop the RTX 5090 GPU stack, then Oracle'

config:
	@env POSTGRES_PASSWORD=render-only-not-a-secret LITELLM_MASTER_KEY=render-only-not-a-secret docker compose --env-file /dev/null -f docker-compose.worker.yml config --quiet
	@env POSTGRES_PASSWORD=render-only-not-a-secret LITELLM_MASTER_KEY=render-only-not-a-secret docker compose --env-file /dev/null -f docker-compose.oracle-vps.yml config --quiet
	@echo 'AIO Compose contracts render successfully.'

secrets-check:
	@INFISICAL_ENV=$(INFISICAL_ENV) INFISICAL_PATHS=$(INFISICAL_PATHS) bash ../../scripts/inject-secrets.sh sh -c 'test -n "$${INFISICAL_ENV}"'
	@echo 'AIO Infisical paths resolved: $(INFISICAL_PATHS)'

npu-config:
	@docker compose --env-file /dev/null -f docker-compose.npu.yml config --quiet
	@echo 'NPU Compose contract renders successfully.'

npu-health:
	@docker compose --env-file /dev/null -f docker-compose.npu.yml --profile npu ps --status running || true
	@printf '%s\n' 'Run the service health check after opt-in startup: curl -fsS http://127.0.0.1:$${NPU_SERVICE_PORT:-8090}/health'

up:
	INFISICAL_ENV=$(INFISICAL_ENV) DOCKER_CONTEXT=$(ORACLE_CONTEXT) $(MAKE) --no-print-directory -C ../oracle-vps up
	INFISICAL_ENV=$(INFISICAL_ENV) DOCKER_CONTEXT=$(WORKER_5090_CONTEXT) $(MAKE) --no-print-directory -C ../worker-rtx5090 up

down:
	INFISICAL_ENV=$(INFISICAL_ENV) DOCKER_CONTEXT=$(WORKER_5090_CONTEXT) $(MAKE) --no-print-directory -C ../worker-rtx5090 down
	INFISICAL_ENV=$(INFISICAL_ENV) DOCKER_CONTEXT=$(ORACLE_CONTEXT) $(MAKE) --no-print-directory -C ../oracle-vps down

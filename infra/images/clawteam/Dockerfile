# Intentionally unbuildable historical image entrypoint.
# See infra/hosts/CLAWTEAM-MIGRATION.md and Dockerfile.historical.txt.
# A scratch stage avoids base downloads and deliberately has no executable.
# Do not replace with a live daemon; use a separately reviewed CLI trial.
FROM scratch
RUN ["/nyra-legacy-clawteam-disabled-see-CLAWTEAM-MIGRATION.md"]

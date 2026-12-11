# LiteLLM owns the MCP process lifecycle.  This image intentionally contains
# the stdio runtimes used by the registered MCP servers, replacing the former
# per-server Supergateway sidecars.
# v1.110.3 includes the portable Agent Skills Hub API and dashboard support.
# Keep the image digest-pinned so the control plane is reproducible.
FROM ghcr.io/berriai/litellm@sha256:f17976d93966f5ea2d6de243444447f59e0d9ae4fbeb8eb0d07c72b2ce6f0c3c

USER root

RUN apk add --no-cache git nodejs npm py3-pip chromium ca-certificates \
    && /usr/bin/python3 -m pip install --no-cache-dir --break-system-packages uv \
    && npm cache clean --force \
    && true

# Keep browser automation inside the router process boundary as well. The
# browser is used only by the `nyra_playwright` stdio child, never published.
ENV PLAYWRIGHT_BROWSERS_PATH=/usr/lib/chromium

# The router only needs a mount point; the host repository is mounted read-only
# by Compose. Individual MCP subprocesses receive this as their working path.
RUN mkdir -p /workspace /tmp/.npm /tmp/.uv-cache \
    && chmod 1777 /tmp/.npm /tmp/.uv-cache

USER 1000

import axios, { AxiosInstance } from "axios";
import { EventBus } from "../events/EventBus";
import { SystemEvent, MCPServerStatus, GPUMetrics } from "../types";
import { config } from "../config";
import { createLogger } from "../utils/logger";

const logger = createLogger("litellm-integration");

export class NexusIntegration {
  private client: AxiosInstance | null = null;
  private pollingInterval: NodeJS.Timeout | null = null;
  private eventBus: EventBus;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;

    if (config.litellmUrl) {
      this.client = axios.create({
        baseURL: config.litellmUrl,
        timeout: 5000,
        headers: config.litellmApiKey
          ? { Authorization: `Bearer ${config.litellmApiKey}` }
          : {},
      });
      logger.info(
        { url: config.litellmUrl },
        "LiteLLM integration initialized"
      );
    } else {
      logger.warn("LiteLLM URL not configured, integration disabled");
    }
  }

  async startPolling(interval: number = 10000) {
    if (!this.client) {
      logger.warn("LiteLLM client not initialized, polling disabled");
      return;
    }

    this.pollingInterval = setInterval(async () => {
      try {
        await this.pollMCPStatus();
        await this.pollGPUMetrics();
      } catch (error) {
        logger.error({ error }, "Polling error");
      }
    }, interval);

    logger.info({ interval }, "Started polling LiteLLM");

    // Poll immediately on start
    await this.pollMCPStatus();
    await this.pollGPUMetrics();
  }

  stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
      logger.info("Stopped polling LiteLLM");
    }
  }

  private async pollMCPStatus() {
    try {
      const response = await this.client!.get("/mcp/status");
      const mcpServers: MCPServerStatus[] = response.data.servers || [];

      const event: SystemEvent = {
        type: "mcp_status",
        source: "litellm",
        timestamp: new Date().toISOString(),
        data: { servers: mcpServers },
      };

      this.eventBus.emit("mcp:status", event);
    } catch (error: any) {
      logger.error({ error: error.message }, "Failed to poll MCP status");
    }
  }

  private async pollGPUMetrics() {
    try {
      const response = await this.client!.get("/gpu/metrics");
      const gpuMetrics: GPUMetrics[] = response.data.workers || [];

      const event: SystemEvent = {
        type: "gpu_metrics",
        source: "litellm",
        timestamp: new Date().toISOString(),
        data: { workers: gpuMetrics },
      };

      this.eventBus.emit("gpu:metrics", event);
    } catch (error: any) {
      logger.error({ error: error.message }, "Failed to poll GPU metrics");
    }
  }

  async queryToolDiscovery(): Promise<void> {
    if (!this.client) return;

    try {
      const response = await this.client.get("/mcp/tools");
      const tools = response.data.tools || [];

      const event: SystemEvent = {
        type: "tool_discovery",
        source: "litellm",
        timestamp: new Date().toISOString(),
        data: { tools },
      };

      this.eventBus.emit("tools:discovery", event);
    } catch (error: any) {
      logger.error({ error: error.message }, "Failed to query tool discovery");
    }
  }

  async sendCommand(command: string, params: any): Promise<any> {
    if (!this.client) {
      throw new Error("LiteLLM client not initialized");
    }

    try {
      const response = await this.client.post("/command", {
        command,
        params,
      });
      return response.data;
    } catch (error: any) {
      logger.error({ error: error.message, command }, "Failed to send command");
      throw error;
    }
  }
}

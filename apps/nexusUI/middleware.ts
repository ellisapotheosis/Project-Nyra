import { NextResponse } from "next/server";
import { getPluginConfig } from "@/lib/plugin-contract";

export function middleware() {
  const response = NextResponse.next();
  if (process.env.NYRA_NEXUS_PLUGIN_MODE === "1") {
    const config = getPluginConfig(process.env);
    response.headers.set("Content-Security-Policy", "frame-ancestors " + (config?.parentOrigin ?? "'none'"));
    response.headers.set("Cache-Control","no-store");
    response.headers.set("Referrer-Policy","no-referrer");
  }
  return response;
}

export const config = { matcher: ["/"] };

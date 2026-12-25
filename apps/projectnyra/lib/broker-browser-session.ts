import type { SupabaseClient } from "@supabase/supabase-js";

const AUTH_ORIGIN = "https://api.projectnyra.com";
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const KEY = /^[A-Za-z0-9_.-]{16,8192}$/;
type ConfigInput = { enabled?: string; origin?: string; key?: string };

function publishableKey(value?: string): value is string {
  if (!value || !KEY.test(value)) return false;
  if (value.startsWith("sb_publishable_")) return true;
  if (!JWT.test(value)) return false;
  // This unverified decode only rejects credential types other than anon.
  // It is never an authentication or authorization decision.
  try {
    const segment=value.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    const payload=JSON.parse(atob(segment.padEnd(Math.ceil(segment.length/4)*4,"=")));
    return payload?.role==="anon";
  } catch { return false; }
}

export function brokerBrowserConfiguration(input: ConfigInput = {
  enabled:process.env.NEXT_PUBLIC_NYRA_BROKER_SESSION_UI_ENABLED,
  origin:process.env.NEXT_PUBLIC_SUPABASE_URL,
  key:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
}): {origin:string;key:string}|null {
  if (input.enabled!=="true" || input.origin!==AUTH_ORIGIN || !publishableKey(input.key)) return null;
  return {origin:AUTH_ORIGIN,key:input.key};
}

export function restrictedAuthFetch(fetcher: typeof fetch = fetch): typeof fetch {
  return async (input,init) => {
    const raw=typeof input==="string" ? input : input instanceof URL ? input.href : input.url;
    const url=new URL(raw);
    if (url.origin!==AUTH_ORIGIN || url.username || url.password ||
        !["/auth/v1/token","/auth/v1/user","/auth/v1/logout"].includes(url.pathname))
      throw new Error("Broker auth destination not permitted.");
    return fetcher(input,{...init,redirect:"error",cache:"no-store",credentials:"omit"});
  };
}

let browserClient: Promise<SupabaseClient|null>|null = null;
export function getBrokerBrowserClient(): Promise<SupabaseClient|null> {
  if (typeof window==="undefined") return Promise.resolve(null);
  const configuration=brokerBrowserConfiguration();
  if (!configuration) return Promise.resolve(null);
  if (!browserClient) {
    // SDK is lazy-loaded only with the explicit UI flag and reviewed origin.
    // Memory-only session: never put a refresh token in persistent browser storage.
    browserClient=import("@supabase/supabase-js").then(({createClient})=>createClient(configuration.origin,configuration.key,{
      auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:true},
      global:{fetch:restrictedAuthFetch()},
    })).catch(()=>{browserClient=null;return null;});
  }
  return browserClient;
}

async function sessionToken(): Promise<string|null> {
  const client=await getBrokerBrowserClient();
  if(!client)return null;
  const {data,error}=await client.auth.getSession();
  return error ? null : data.session?.access_token ?? null;
}

export async function brokerOwnerAuthorization(
  url:string,
  method:string,
  readToken:()=>Promise<string|null> = sessionToken,
): Promise<string|null> {
  // Never attach an application user token to another API route, an absolute
  // URL, a query string, a mutation or a third-party origin. The owner API
  // validates the token at Auth on every qualifying request.
  if(url!=="/api/leads" || method.toUpperCase()!=="GET") return null;
  try {
    const token=await readToken();
    return token && token.length<=8192 && JWT.test(token) ? "Bearer "+token : null;
  } catch {return null;}
}

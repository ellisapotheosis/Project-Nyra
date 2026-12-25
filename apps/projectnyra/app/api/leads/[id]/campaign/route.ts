import { denyMutation } from "@/lib/server/broker-api-response";
export async function PATCH(_request: Request) { return denyMutation(); }

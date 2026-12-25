import { denyMutation } from "@/lib/server/broker-api-response";
export async function POST(_request: Request) { return denyMutation(); }

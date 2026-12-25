import { NextResponse } from "next/server";
import { brokerDemoReadAccess, brokerMutationUnavailable } from "./broker-access-policy";

const NO_STORE = { "Cache-Control": "private, no-store" };
export function unavailable(status = 503) {
  const messages: Record<number, string> = {
    400: "Invalid synthetic preview request.",
    401: "Verified broker session required.",
    403: "Broker access denied.",
    404: "Preview record not found.",
    503: "Broker integration is not qualified for this operation.",
  };
  return NextResponse.json({ error: messages[status] ?? messages[503] }, { status, headers: NO_STORE });
}
export function brokerJson(data: object) {
  return NextResponse.json(data, { headers: NO_STORE });
}
export function demoRead(makeData: () => object) {
  return brokerDemoReadAccess().kind === "demo"
    ? brokerJson({ ...makeData(), source: "mock" })
    : unavailable();
}
export function denyMutation() {
  return unavailable(brokerMutationUnavailable().status);
}

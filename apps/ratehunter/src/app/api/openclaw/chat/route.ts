// Retain the stable route, but fail closed until a dedicated private
// zero-cost borrower backend, tenant authorization and abuse controls have
// passed a synthetic end-to-end acceptance check. Legacy public endpoint
// variables must never reactivate an unverified relay.
export async function POST(request: Request) {
  // Deliberately do not parse, log or forward the request body.
  void request;
  return Response.json(
    { reply: "Online chat is temporarily unavailable. Please contact Ellis directly at (949) 449-9570." },
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

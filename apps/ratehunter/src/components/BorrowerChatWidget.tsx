// Retain the component entry point without offering a message composer while
// the private borrower backend is unverified. No browser URL override or
// unconsented forwarding of customer information.
export function BorrowerChatWidget() {
  return (
    <aside
      aria-label="Contact RateHunter"
      className="fixed bottom-5 right-5 z-50 max-w-[min(92vw,380px)] rounded-2xl border border-white/15 bg-[#0a1628] px-5 py-4 text-white shadow-xl"
    >
      <p className="mb-1 text-sm font-semibold">Have mortgage questions?</p>
      <p className="mb-3 text-xs text-white/70">
        Online chat is temporarily unavailable. Speak with Ellis directly.
      </p>
      <a
        href="tel:+19494499570"
        className="inline-flex rounded-xl bg-[#32c9a8] px-4 py-2 text-sm font-semibold text-[#0a1628] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Call Ellis
      </a>
    </aside>
  );
}

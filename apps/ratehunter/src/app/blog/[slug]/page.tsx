import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default async function BlogArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <main className="min-h-screen bg-[#080812] px-6 py-24 text-white">
      <article className="mx-auto max-w-3xl">
        <Link
          href="/blog"
          className="mb-12 inline-flex items-center gap-2 text-indigo-300 hover:text-violet-200"
        >
          <ArrowLeft size={16} /> Back to education hub
        </Link>
        <p className="mb-4 text-sm font-semibold uppercase tracking-[.2em] text-violet-300">
          RateHunter education
        </p>
        <h1 className="text-5xl font-bold tracking-tight">
          {slug.replaceAll("-", " ")}
        </h1>
        <p className="mt-8 rounded-2xl border border-violet-400/20 bg-violet-950/20 p-6 text-slate-300">
          The listing for this article is available, but the complete source
          article body is not currently published in this migration. We are
          intentionally not inventing educational or lending guidance. Contact
          Ellis for a discussion tailored to your scenario.
        </p>
        <Link
          href="/contact"
          className="mt-8 inline-flex rounded-full bg-indigo-500 px-5 py-3 font-semibold hover:bg-violet-500"
        >
          Contact Ellis
        </Link>
      </article>
    </main>
  );
}

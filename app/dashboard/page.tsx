import { Suspense } from "react";
import Link from "next/link";
import { requireVerifiedUser } from "@/lib/auth";
import { AccountMenu } from "@/components/AccountMenu";

function ShieldIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="h-5 w-5"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

async function DashboardContent() {
  const user = await requireVerifiedUser();

  return (
    <div className="flex min-h-screen flex-col bg-[#F3EFE5] text-[#252B27]">
      <nav className="flex items-center justify-between border-b border-[#DCD7CA] px-6 py-5 md:px-14">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#24483B] text-[#F3EFE5]">
            <ShieldIcon />
          </div>
          <div>
            <span className="block font-serif text-2xl font-bold tracking-tight">
              TrustVault
            </span>
            <span className="block text-[9px] uppercase tracking-[0.25em] text-[#887D6D]">
              The Private Archive
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="hidden text-sm text-[#706E63] hover:text-[#24483B] sm:inline"
          >
            Home
          </Link>
          <AccountMenu email={user.email ?? ""} isVerified={true} />
        </div>
      </nav>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 md:px-14 md:py-16">
        <div className="flex flex-col justify-between gap-6 border-b border-[#DCD7CA] pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#9B6949]">
              Verified Archive
            </p>
            <h1 className="mt-2 font-serif text-4xl tracking-tight md:text-5xl">
              Your Document Dashboard
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-[#777367]">
              Signed in as{" "}
              <span className="font-semibold text-[#252B27]">{user.email}</span>
              . Your session and email verification are enforced on the server.
            </p>
          </div>

          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#E5EBDD] px-4 py-2 text-xs font-semibold text-[#24483B]">
            <span className="h-2 w-2 rounded-full bg-[#65866B]" />
            Verified Session Active
          </span>
        </div>

        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <article className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-7 shadow-lg shadow-[#554A37]/5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Next Milestone
            </p>
            <h2 className="mt-2 font-serif text-2xl">My Documents</h2>
            <p className="mt-3 text-sm leading-7 text-[#777367]">
              Private document uploads, Supabase Storage buckets, and
              owner-only controls will be implemented in the next phase.
            </p>
          </article>

          <article className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-7 shadow-lg shadow-[#554A37]/5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Next Milestone
            </p>
            <h2 className="mt-2 font-serif text-2xl">Shared With Me</h2>
            <p className="mt-3 text-sm leading-7 text-[#777367]">
              Granular view/download permissions, immediate revocation, and
              audit logging will appear here once document sharing is enabled.
            </p>
          </article>
        </section>
      </main>

      <footer className="flex flex-col justify-between gap-3 bg-[#24483B] px-6 py-6 text-[#F3EFE5] md:flex-row md:items-center md:px-14">
        <p className="font-serif text-xl">
          TrustVault<span className="text-[#C68B61]">.</span>
        </p>
        <p className="text-xs text-[#C8D0C5]">
          Private by default · Trust by design
        </p>
      </footer>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F3EFE5] text-sm text-[#777367]">
          Verifying archive session...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

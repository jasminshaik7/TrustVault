import { Suspense } from "react";
import Link from "next/link";
import { requireVerifiedUser } from "@/lib/auth";
import { ArchiveNav } from "@/components/ArchiveNav";

async function DashboardContent() {
  const user = await requireVerifiedUser();

  return (
    <div className="flex min-h-screen flex-col bg-[#F3EFE5] text-[#252B27]">
      <ArchiveNav email={user.email ?? ""} active="dashboard" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-16 md:px-14 md:py-24">
        <div className="flex flex-col justify-between gap-6 border-b border-[#DCD7CA] pb-10 md:flex-row md:items-end">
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

        <section className="mt-12 grid gap-7 md:grid-cols-3">
          <Link
            href="/documents"
            className="group rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-8 shadow-lg shadow-[#554A37]/5 transition hover:-translate-y-0.5 hover:border-[#24483B]/40 md:p-9"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Owner Workspace
            </p>
            <h2 className="mt-2 font-serif text-2xl group-hover:text-[#24483B]">
              My Documents
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#777367]">
              Upload private files, preview or download, share with verified
              users, change permissions, and revoke access immediately.
            </p>
            <span className="mt-5 inline-block text-xs font-semibold text-[#24483B]">
              Open My Documents ↗
            </span>
          </Link>

          <Link
            href="/shared"
            className="group rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-8 shadow-lg shadow-[#554A37]/5 transition hover:-translate-y-0.5 hover:border-[#24483B]/40 md:p-9"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Recipient View
            </p>
            <h2 className="mt-2 font-serif text-2xl group-hover:text-[#24483B]">
              Shared With Me
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#777367]">
              Access documents shared with your account with server-enforced
              view or download permissions.
            </p>
            <span className="mt-5 inline-block text-xs font-semibold text-[#24483B]">
              Open Shared With Me ↗
            </span>
          </Link>

          <Link
            href="/documents#audit-log"
            className="group rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-8 shadow-lg shadow-[#554A37]/5 transition hover:-translate-y-0.5 hover:border-[#24483B]/40 md:p-9"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Accountability
            </p>
            <h2 className="mt-2 font-serif text-2xl group-hover:text-[#24483B]">
              Audit Log
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#777367]">
              Inspect the tamper-evident SHA-256 hash-chained log of your
              document activity and logins.
            </p>
            <span className="mt-5 inline-block text-xs font-semibold text-[#24483B]">
              View Audit Log ↗
            </span>
          </Link>
        </section>
      </main>

      <footer className="flex flex-col justify-between gap-3 bg-[#24483B] px-6 py-8 text-[#F3EFE5] md:flex-row md:items-center md:px-14 md:py-10">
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

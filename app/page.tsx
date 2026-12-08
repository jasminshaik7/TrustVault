import { Suspense } from "react";
import Link from "next/link";
import { getServerUser } from "@/lib/auth";
import { AccountMenu } from "@/components/AccountMenu";

const documents = [
  { name: "Project Proposal.pdf", type: "PDF", date: "Today, 10:42 AM", access: "Private", color: "bg-[#E8D8C7]" },
  { name: "Financial Report.pdf", type: "PDF", date: "Yesterday", access: "Shared", color: "bg-[#DCE5D8]" },
  { name: "Company Agreement.docx", type: "DOCX", date: "Dec 02, 2026", access: "Private", color: "bg-[#E7E0D3]" },
];

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.6">
      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

async function NavAuthActions() {
  const user = await getServerUser();

  if (user) {
    return (
      <AccountMenu
        email={user.email ?? ""}
        isVerified={Boolean(user.email_confirmed_at)}
      />
    );
  }

  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <Link
        href="/login?mode=signin"
        className="rounded-full border border-[#C9C2B4] px-4 py-2.5 text-sm font-medium text-[#3F4D41] transition hover:bg-[#E9E4D9] sm:px-5"
      >
        Sign in
      </Link>
      <Link
        href="/login?mode=signup"
        className="rounded-full bg-[#24483B] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#18372C] sm:px-5"
      >
        Get started
      </Link>
    </div>
  );
}

async function UnverifiedNoticeBanner() {
  const user = await getServerUser();

  if (!user || user.email_confirmed_at) {
    return null;
  }

  return (
    <div className="border-b border-[#B77950]/40 bg-[#F6EDE3] px-6 py-3 text-xs text-[#6E4528] md:px-14">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p>
          <span className="font-semibold">Email verification required:</span>{" "}
          Please confirm <span className="font-semibold">{user.email}</span>{" "}
          before accessing protected document pages.
        </p>
        <Link
          href="/login?verification_required=1"
          className="font-semibold text-[#24483B] underline underline-offset-4 hover:opacity-80"
        >
          Verify email →
        </Link>
      </div>
    </div>
  );
}

async function HeroAuthCtas() {
  const user = await getServerUser();

  if (user && user.email_confirmed_at) {
    return (
      <div className="mt-9 flex flex-wrap gap-4">
        <Link
          href="/dashboard"
          className="rounded-full bg-[#24483B] px-7 py-4 text-sm font-semibold text-white shadow-lg shadow-[#24483B]/10 transition hover:-translate-y-0.5 hover:bg-[#18372C]"
        >
          Enter your archive ↗
        </Link>
        <a
          href="#features"
          className="rounded-full border border-[#C9C2B4] px-7 py-4 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9]"
        >
          Discover TrustVault
        </a>
      </div>
    );
  }

  if (user && !user.email_confirmed_at) {
    return (
      <div className="mt-9 flex flex-wrap gap-4">
        <Link
          href="/login?verification_required=1"
          className="rounded-full bg-[#B77950] px-7 py-4 text-sm font-semibold text-white shadow-lg shadow-[#B77950]/15 transition hover:-translate-y-0.5 hover:bg-[#9B6949]"
        >
          Verify email to continue ↗
        </Link>
        <a
          href="#features"
          className="rounded-full border border-[#C9C2B4] px-7 py-4 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9]"
        >
          Discover TrustVault
        </a>
      </div>
    );
  }

  return (
    <div className="mt-9 flex flex-wrap gap-4">
      <Link
        href="/login?mode=signup"
        className="rounded-full bg-[#24483B] px-7 py-4 text-sm font-semibold text-white shadow-lg shadow-[#24483B]/10 transition hover:-translate-y-0.5 hover:bg-[#18372C]"
      >
        Create account ↗
      </Link>
      <Link
        href="/login?mode=signin"
        className="rounded-full border border-[#C9C2B4] px-7 py-4 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9]"
      >
        Sign in
      </Link>
      <a
        href="#features"
        className="rounded-full border border-transparent px-4 py-4 text-sm font-semibold text-[#706E63] transition hover:text-[#24483B]"
      >
        Discover TrustVault
      </a>
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen bg-[#F3EFE5] text-[#252B27]">
      <nav className="flex items-center justify-between border-b border-[#DCD7CA] px-6 py-5 md:px-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#24483B] text-[#F3EFE5]">
            <ShieldIcon />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-bold tracking-tight">TrustVault</h1>
            <p className="text-[9px] uppercase tracking-[0.25em] text-[#887D6D]">The Private Archive</p>
          </div>
        </div>
        <div className="hidden items-center gap-8 text-sm text-[#706E63] md:flex">
          <a href="#features" className="hover:text-[#24483B]">Our approach</a>
          <a href="#archive" className="hover:text-[#24483B]">Your archive</a>
          <span className="flex items-center gap-2 rounded-full border border-[#C9C5B8] px-4 py-2">
            <span className="h-2 w-2 rounded-full bg-[#65866B]" />
            Privacy first
          </span>
        </div>
        <Suspense
          fallback={
            <div className="flex items-center gap-2.5 sm:gap-3">
              <Link
                href="/login?mode=signin"
                className="rounded-full border border-[#C9C2B4] px-4 py-2.5 text-sm font-medium text-[#3F4D41] transition hover:bg-[#E9E4D9] sm:px-5"
              >
                Sign in
              </Link>
              <Link
                href="/login?mode=signup"
                className="rounded-full bg-[#24483B] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#18372C] sm:px-5"
              >
                Get started
              </Link>
            </div>
          }
        >
          <NavAuthActions />
        </Suspense>
      </nav>

      <Suspense fallback={null}>
        <UnverifiedNoticeBanner />
      </Suspense>

      <section className="mx-auto grid max-w-7xl gap-14 px-6 py-20 md:grid-cols-[1.15fr_0.85fr] md:px-14 md:py-32 lg:py-36">
        <div className="flex flex-col justify-center">
          <div className="mb-7 flex items-center gap-3">
            <span className="h-px w-10 bg-[#B77950]" />
            <span className="text-xs font-semibold uppercase tracking-[0.28em] text-[#9B6949]">
              Confidentiality, considered
            </span>
          </div>
          <h2 className="max-w-2xl font-serif text-5xl leading-[1.12] tracking-tight md:text-7xl">
            Your documents deserve a <span className="italic text-[#54715A]">private</span> place.
          </h2>
          <p className="mt-8 max-w-lg text-base leading-8 text-[#777367]">
            Share important files with the right people, control what they can do, and keep a clear record of every interaction.
          </p>
          <Suspense
            fallback={
              <div className="mt-9 flex flex-wrap gap-4">
                <Link
                  href="/login?mode=signup"
                  className="rounded-full bg-[#24483B] px-7 py-4 text-sm font-semibold text-white shadow-lg shadow-[#24483B]/10 transition hover:-translate-y-0.5 hover:bg-[#18372C]"
                >
                  Create account ↗
                </Link>
                <a
                  href="#features"
                  className="rounded-full border border-[#C9C2B4] px-7 py-4 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9]"
                >
                  Discover TrustVault
                </a>
              </div>
            }
          >
            <HeroAuthCtas />
          </Suspense>
          <div className="mt-16 flex items-center gap-4 border-t border-[#DCD7CA] pt-8">
            <ShieldIcon />
            <p className="text-xs leading-5 text-[#777367]">
              PRIVATE BY DEFAULT<br />
              <span className="font-semibold text-[#24483B]">Your files. Your permissions. Your control.</span>
            </p>
          </div>
        </div>

        <div id="archive" className="relative flex scroll-mt-10 items-center justify-center">
          <div className="absolute h-72 w-72 rounded-full bg-[#DCE2D3] blur-3xl md:h-96 md:w-96" />
          <div className="relative w-full max-w-md rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-6 shadow-2xl shadow-[#554A37]/10 md:p-8">
            <div className="flex items-center justify-between border-b border-[#E7E0D3] pb-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#9B6949]">A glimpse inside</p>
                <h3 className="mt-1 font-serif text-2xl">The Archive</h3>
              </div>
              <div className="rounded-full bg-[#E5EBDD] p-3 text-[#416448]">
                <ShieldIcon />
              </div>
            </div>
            <div className="my-6 flex items-end justify-between">
              <div>
                <p className="text-sm text-[#8A8579]">Your collection</p>
                <p className="font-serif text-5xl">03 <span className="text-lg text-[#A69D8E]">files</span></p>
              </div>
              <span className="rounded-full bg-[#E5EBDD] px-3 py-2 text-xs font-medium text-[#416448]">All protected</span>
            </div>
            <div className="space-y-3">
              {documents.map((doc) => (
                <div key={doc.name} className="flex items-center gap-3 rounded-2xl border border-[#EAE4D8] bg-white/70 p-4">
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${doc.color}`}>
                    <span className="text-xs font-bold text-[#514B3E]">{doc.type}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{doc.name}</p>
                    <p className="mt-1 text-xs text-[#999184]">{doc.date}</p>
                  </div>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider ${doc.access === "Private" ? "text-[#54715A]" : "text-[#A36D49]"}`}>
                    {doc.access}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#E7E0D3] pt-5 text-xs text-[#8A8579]">
              <span>Access is intentional.</span>
              <span className="font-semibold text-[#54715A]">Always.</span>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="border-t border-[#DCD7CA] bg-[#EAE6DA] px-6 py-24 md:px-14 md:py-32">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#9B6949]">The principles</p>
          <h2 className="mt-3 font-serif text-4xl">Privacy is not an afterthought.</h2>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {[
              { number: "01", title: "Private by nature", text: "Documents begin with their owner. No one else gets access without permission." },
              { number: "02", title: "Permission with purpose", text: "Choose who can view and who can download. Access should be deliberate." },
              { number: "03", title: "A record that remains", text: "Security activity belongs in an accountable, tamper-evident audit trail." },
            ].map((item) => (
              <article key={item.number} className="rounded-2xl border border-[#D6D0C2] bg-[#F6F2E9] p-8 md:p-9">
                <p className="font-serif text-3xl italic text-[#B77950]">{item.number}</p>
                <h3 className="mt-6 font-serif text-2xl">{item.title}</h3>
                <p className="mt-3 text-sm leading-7 text-[#777367]">{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-3 bg-[#24483B] px-6 py-10 text-[#F3EFE5] md:flex-row md:items-center md:px-14 md:py-12">
        <p className="font-serif text-xl">TrustVault<span className="text-[#C68B61]">.</span></p>
        <p className="text-xs text-[#C8D0C5]">A considered approach to confidential document sharing.</p>
        <p className="text-xs text-[#C8D0C5]">Private by default · Trust by design</p>
      </footer>
    </main>
  );
}

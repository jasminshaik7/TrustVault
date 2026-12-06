import Link from "next/link";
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

type ArchiveNavProps = {
  email: string;
  active: "dashboard" | "documents" | "shared";
};

export function ArchiveNav({ email, active }: ArchiveNavProps) {
  const linkClass = (isActive: boolean) =>
    `rounded-full px-4 py-2 text-xs font-semibold transition sm:text-sm ${
      isActive
        ? "bg-[#24483B] text-white"
        : "text-[#706E63] hover:bg-[#EAE6DA] hover:text-[#24483B]"
    }`;

  return (
    <header className="border-b border-[#DCD7CA] bg-[#F3EFE5]">
      <div className="flex items-center justify-between px-6 py-5 md:px-14">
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

        <nav
          aria-label="Archive navigation"
          className="hidden items-center gap-1.5 md:flex"
        >
          <Link href="/dashboard" className={linkClass(active === "dashboard")}>
            Dashboard
          </Link>
          <Link href="/documents" className={linkClass(active === "documents")}>
            My Documents
          </Link>
          <Link href="/shared" className={linkClass(active === "shared")}>
            Shared With Me
          </Link>
          <Link href="/documents#audit-log" className={linkClass(false)}>
            Audit Log
          </Link>
        </nav>

        <AccountMenu email={email} isVerified={true} />
      </div>

      <nav
        aria-label="Mobile archive navigation"
        className="flex items-center gap-1.5 overflow-x-auto border-t border-[#E1DACB] px-6 py-2.5 md:hidden"
      >
        <Link href="/dashboard" className={linkClass(active === "dashboard")}>
          Dashboard
        </Link>
        <Link href="/documents" className={linkClass(active === "documents")}>
          My Documents
        </Link>
        <Link href="/shared" className={linkClass(active === "shared")}>
          Shared With Me
        </Link>
        <Link href="/documents#audit-log" className={linkClass(false)}>
          Audit Log
        </Link>
      </nav>
    </header>
  );
}

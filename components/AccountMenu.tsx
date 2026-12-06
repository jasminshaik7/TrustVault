"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ToastProvider";

type AccountMenuProps = {
  email: string;
  isVerified: boolean;
};

function getInitials(email: string): string {
  const localPart = email.split("@")[0] ?? "";
  const parts = localPart.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return localPart.slice(0, 2).toUpperCase() || "TV";
}

export function AccountMenu({ email, isVerified }: AccountMenuProps) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const { showToast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const initials = useMemo(() => getInitials(email), [email]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        showToast({
          type: "error",
          title: "Sign out failed",
          description: error.message,
        });
        return;
      }

      setIsOpen(false);
      showToast({
        type: "success",
        title: "Logout successful",
        description: "Your TrustVault session has been closed.",
      });

      if (pathname.startsWith("/dashboard")) {
        router.push("/login?logged_out=1");
      } else {
        router.refresh();
      }
    } catch {
      showToast({
        type: "error",
        title: "Sign out failed",
        description: "Please try again.",
      });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="flex items-center gap-2.5 rounded-full border border-[#C9C2B4] bg-[#FAF8F1] py-1.5 pr-3.5 pl-1.5 text-sm font-medium text-[#252B27] transition hover:border-[#24483B]/40 hover:bg-[#EAE6DA]"
      >
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold tracking-wide ${
            isVerified
              ? "bg-[#24483B] text-[#F3EFE5]"
              : "bg-[#B77950] text-white"
          }`}
        >
          {initials}
        </span>
        <span className="hidden max-w-[140px] truncate text-xs font-semibold sm:inline">
          {email.split("@")[0]}
        </span>
        <span
          className={`h-2 w-2 rounded-full ${
            isVerified ? "bg-[#65866B]" : "bg-[#B77950]"
          }`}
          title={isVerified ? "Email verified" : "Verification required"}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-[#DCD7CA] bg-[#FAF8F1] p-4 shadow-2xl shadow-[#252B27]/15"
        >
          <div className="border-b border-[#E7E0D3] pb-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
                Account
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  isVerified
                    ? "bg-[#E5EBDD] text-[#24483B]"
                    : "bg-[#F6EDE3] text-[#9B6949]"
                }`}
              >
                {isVerified ? "Verified" : "Unverified"}
              </span>
            </div>
            <p className="mt-1.5 truncate text-sm font-semibold text-[#252B27]">
              {email}
            </p>
          </div>

          {!isVerified ? (
            <div className="mt-3 rounded-xl border border-[#B77950]/40 bg-[#F6EDE3] p-3 text-xs leading-5 text-[#6E4528]">
              <p className="font-semibold">Email verification required</p>
              <p className="mt-0.5">
                Confirm your email address to unlock your document dashboard.
              </p>
              <Link
                href="/login?verification_required=1"
                onClick={() => setIsOpen(false)}
                className="mt-2 inline-block font-semibold text-[#24483B] underline underline-offset-4"
              >
                Resend verification link →
              </Link>
            </div>
          ) : (
            <div className="mt-3 space-y-1">
              <Link
                href="/dashboard"
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[#252B27] transition hover:bg-[#EAE6DA]"
              >
                <span>Document dashboard</span>
                <span className="text-xs text-[#54715A]">↗</span>
              </Link>
              <Link
                href="/documents"
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[#252B27] transition hover:bg-[#EAE6DA]"
              >
                <span>My Documents</span>
                <span className="text-xs text-[#54715A]">↗</span>
              </Link>
              <Link
                href="/shared"
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[#252B27] transition hover:bg-[#EAE6DA]"
              >
                <span>Shared With Me</span>
                <span className="text-xs text-[#54715A]">↗</span>
              </Link>
            </div>
          )}

          <div className="mt-3 border-t border-[#E7E0D3] pt-3">
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#7A2E1B] transition hover:bg-[#FBF0EC] disabled:opacity-60"
            >
              <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

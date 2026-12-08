"use client";

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ToastProvider";

type AuthMode = "signin" | "signup";

type StatusMessage = {
  type: "error" | "success" | "info";
  text: string;
};

type AuthUserState = {
  email: string;
  isVerified: boolean;
};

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

function SpinnerIcon() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4Z"
      />
    </svg>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const { showToast } = useToast();

  const handledUrlEventRef = useRef<string | null>(null);

  const requestedMode = searchParams.get("mode");
  const mode: AuthMode = requestedMode === "signup" ? "signup" : "signin";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUserState | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<
    string | null
  >(null);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  // Handle one-time URL flags and confirmation callbacks without blocking session checks.
  useEffect(() => {
    let isMounted = true;

    async function handleUrlFlags() {
      const url = new URL(window.location.href);
      const params = url.searchParams;
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));

      const verified = params.get("verified") === "1";
      const verificationRequired = params.get("verification_required") === "1";
      const sessionExpired = params.get("session_expired") === "1";
      const loggedOut = params.get("logged_out") === "1";
      const authError =
        params.get("auth_error") ||
        params.get("error_description") ||
        hashParams.get("error_description");
      const code = params.get("code");

      const eventSignature = JSON.stringify({
        verified,
        verificationRequired,
        sessionExpired,
        loggedOut,
        authError,
        code,
      });

      const hasOneTimeFlag = Boolean(
        verified ||
          verificationRequired ||
          sessionExpired ||
          loggedOut ||
          authError ||
          code
      );

      if (!hasOneTimeFlag || handledUrlEventRef.current === eventSignature) {
        return;
      }
      handledUrlEventRef.current = eventSignature;

      const cleanUrl =
        requestedMode === "signup" || requestedMode === "signin"
          ? `/login?mode=${requestedMode}`
          : "/login";
      window.history.replaceState({}, "", cleanUrl);

      if (code) {
        const { error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);

        if (!isMounted) return;

        if (!exchangeError) {
          setStatus({
            type: "success",
            text: "Email verified. Your TrustVault session is now active.",
          });
          showToast({
            type: "success",
            title: "Email verified",
            description: "Your account is confirmed and ready to use.",
          });
          router.refresh();
        } else {
          const {
            data: { user: existingUser },
          } = await supabase.auth.getUser();

          if (!isMounted) return;

          if (existingUser?.email_confirmed_at) {
            setStatus({
              type: "success",
              text: "Email verified. Your TrustVault session is now active.",
            });
          } else {
            setStatus({
              type: "error",
              text: "Could not complete email confirmation. Please sign in or request a new verification link.",
            });
          }
        }
      } else if (verified) {
        setStatus({
          type: "success",
          text: "Email verified. Your TrustVault session is now active.",
        });
        showToast({
          type: "success",
          title: "Email verified",
          description: "Your email address has been confirmed.",
        });
        router.refresh();
      } else if (authError) {
        setStatus({
          type: "error",
          text: authError,
        });
      } else if (verificationRequired) {
        setStatus({
          type: "info",
          text: "Email verification is required before accessing protected document pages.",
        });
        showToast({
          type: "warning",
          title: "Verification required",
          description: "Please confirm your email address to continue.",
        });
      } else if (sessionExpired) {
        setStatus({
          type: "info",
          text: "Your session has expired. Please sign in again.",
        });
        showToast({
          type: "warning",
          title: "Session expired",
          description: "Please sign in again to access your archive.",
        });
      } else if (loggedOut) {
        setStatus({
          type: "info",
          text: "You have been signed out securely.",
        });
        showToast({
          type: "info",
          title: "Logout successful",
          description: "Your session has been closed.",
        });
      }
    }

    handleUrlFlags();

    return () => {
      isMounted = false;
    };
  }, [requestedMode, router, showToast, supabase]);

  // Always check current session on mount (safe under React 19 Strict Mode).
  useEffect(() => {
    let isMounted = true;

    async function loadCurrentUser() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!isMounted) return;

        if (user) {
          const isVerified = Boolean(user.email_confirmed_at);
          setAuthUser({
            email: user.email ?? "",
            isVerified,
          });
          if (!isVerified && user.email) {
            setPendingConfirmationEmail(user.email);
          }
        } else {
          setAuthUser(null);
        }
      } catch {
        if (isMounted) {
          setAuthUser(null);
        }
      } finally {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    }

    loadCurrentUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;

      if (event === "SIGNED_IN" && session?.user) {
        const isVerified = Boolean(session.user.email_confirmed_at);
        setAuthUser({
          email: session.user.email ?? "",
          isVerified,
        });
        if (!isVerified && session.user.email) {
          setPendingConfirmationEmail(session.user.email);
        }
      } else if (event === "SIGNED_OUT") {
        setAuthUser(null);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  function switchMode(nextMode: AuthMode) {
    if (isLoading) return;
    setStatus(null);
    setConfirmPassword("");
    setPendingConfirmationEmail(null);
    router.replace(`/login?mode=${nextMode}`, { scroll: false });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setStatus({ type: "error", text: "Please enter your email address." });
      return;
    }

    if (!password) {
      setStatus({ type: "error", text: "Please enter your password." });
      return;
    }

    if (mode === "signup") {
      if (password.length < 6) {
        setStatus({
          type: "error",
          text: "Password must be at least 6 characters long.",
        });
        return;
      }

      if (password !== confirmPassword) {
        setStatus({
          type: "error",
          text: "Passwords do not match. Please re-enter them.",
        });
        return;
      }
    }

    setIsLoading(true);

    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes("email not confirmed")) {
            setPendingConfirmationEmail(trimmedEmail);
            setStatus({
              type: "info",
              text: "Your email is not verified yet. Please check your inbox or resend the verification email below.",
            });
            showToast({
              type: "warning",
              title: "Verification required",
              description: "Confirm your email before signing in.",
            });
          } else if (
            msg.includes("invalid login credentials") ||
            msg.includes("invalid credentials")
          ) {
            setStatus({
              type: "error",
              text: "Invalid email or password. Please check your credentials and try again.",
            });
            showToast({
              type: "error",
              title: "Invalid credentials",
              description: "The email or password you entered is incorrect.",
            });
          } else {
            setStatus({ type: "error", text: error.message });
            showToast({
              type: "error",
              title: "Sign in failed",
              description: error.message,
            });
          }
          return;
        }

        if (data.user) {
          const isVerified = Boolean(data.user.email_confirmed_at);
          setAuthUser({
            email: data.user.email ?? trimmedEmail,
            isVerified,
          });

          if (!isVerified) {
            setPendingConfirmationEmail(data.user.email ?? trimmedEmail);
            setStatus({
              type: "info",
              text: "Please verify your email address before accessing your document archive.",
            });
            showToast({
              type: "warning",
              title: "Verification required",
              description: "Please confirm your email address.",
            });
            return;
          }

          setStatus({
            type: "success",
            text: "Login successful. Redirecting to your archive...",
          });
          showToast({
            type: "success",
            title: "Login successful",
            description: `Signed in as ${data.user.email ?? trimmedEmail}.`,
          });
          // Best-effort server-verified login audit (server derives actor from session).
          void fetch("/api/audit/login", { method: "POST" }).catch(() => {});
          router.refresh();
          router.push("/dashboard");
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/login`,
          },
        });

        if (error) {
          setStatus({ type: "error", text: error.message });
          showToast({
            type: "error",
            title: "Registration failed",
            description: error.message,
          });
          return;
        }

        if (
          data.user &&
          data.user.identities &&
          data.user.identities.length === 0
        ) {
          setStatus({
            type: "info",
            text: "An account with this email may already exist. Try signing in instead.",
          });
          return;
        }

        if (data.user && !data.session) {
          setPendingConfirmationEmail(trimmedEmail);
          setPassword("");
          setConfirmPassword("");
          setStatus({
            type: "success",
            text: `Account created! We sent a verification link to ${trimmedEmail}. Please verify your email before accessing the archive.`,
          });
          showToast({
            type: "success",
            title: "Registration successful",
            description: "Your TrustVault account has been created.",
          });
          showToast({
            type: "info",
            title: "Verification email sent",
            description: `Check ${trimmedEmail} for your confirmation link.`,
          });
          return;
        }

        if (data.session && data.user) {
          const isVerified = Boolean(data.user.email_confirmed_at);
          setAuthUser({
            email: data.user.email ?? trimmedEmail,
            isVerified,
          });
          showToast({
            type: "success",
            title: "Registration successful",
            description: "Your TrustVault account is ready.",
          });
          router.refresh();
          router.push(
            isVerified ? "/dashboard" : "/login?verification_required=1"
          );
        }
      }
    } catch {
      setStatus({
        type: "error",
        text: "An unexpected error occurred. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResendConfirmation() {
    if (!pendingConfirmationEmail || isResending) return;

    setIsResending(true);
    setStatus(null);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: pendingConfirmationEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/login`,
        },
      });

      if (error) {
        setStatus({ type: "error", text: error.message });
        showToast({
          type: "error",
          title: "Could not resend email",
          description: error.message,
        });
      } else {
        setStatus({
          type: "success",
          text: `Verification email sent to ${pendingConfirmationEmail}. Please check your inbox and spam folder.`,
        });
        showToast({
          type: "success",
          title: "Verification email sent",
          description: `Sent a new confirmation link to ${pendingConfirmationEmail}.`,
        });
      }
    } catch {
      setStatus({
        type: "error",
        text: "Unable to resend verification email right now. Please try again.",
      });
    } finally {
      setIsResending(false);
    }
  }

  async function handleSignOut() {
    setIsLoading(true);
    setStatus(null);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setStatus({ type: "error", text: error.message });
      } else {
        setAuthUser(null);
        setPendingConfirmationEmail(null);
        setStatus({
          type: "info",
          text: "You have been signed out securely.",
        });
        showToast({
          type: "success",
          title: "Logout successful",
          description: "You have been signed out of TrustVault.",
        });
        router.refresh();
      }
    } catch {
      setStatus({
        type: "error",
        text: "Could not sign out. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const statusStyles: Record<StatusMessage["type"], string> = {
    error: "border-[#C26D53] bg-[#FBF0EC] text-[#7A2E1B]",
    success: "border-[#65866B] bg-[#E5EBDD] text-[#24483B]",
    info: "border-[#B77950] bg-[#F6EDE3] text-[#6E4528]",
  };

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

        <Link
          href="/"
          className="rounded-full border border-[#C9C2B4] px-5 py-2.5 text-sm font-medium text-[#3F4D41] transition hover:bg-[#E9E4D9]"
        >
          ← Back to home
        </Link>
      </nav>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-16 md:grid-cols-[1fr_1.05fr] md:px-14 md:py-24 lg:py-28">
        <div className="flex flex-col justify-center">
          <div className="mb-6 flex items-center gap-3">
            <span className="h-px w-10 bg-[#B77950]" />
            <span className="text-xs font-semibold uppercase tracking-[0.28em] text-[#9B6949]">
              Member Access
            </span>
          </div>

          <h1 className="font-serif text-4xl leading-[1.15] tracking-tight md:text-5xl">
            Enter your <span className="italic text-[#54715A]">private</span>{" "}
            archive.
          </h1>

          <p className="mt-5 max-w-md text-base leading-7 text-[#777367]">
            Sign in with your verified credentials or create a new TrustVault
            account to manage confidential documents and permissions.
          </p>

          <div className="mt-10 space-y-4 border-t border-[#DCD7CA] pt-6 text-sm text-[#777367]">
            <div className="flex items-start gap-3">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#24483B]" />
              <p>
                <span className="font-semibold text-[#252B27]">
                  Verified identity:
                </span>{" "}
                New accounts require email verification before accessing the
                archive.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#B77950]" />
              <p>
                <span className="font-semibold text-[#252B27]">
                  Server-enforced sessions:
                </span>{" "}
                Authentication is backed by Supabase with secure cookie
                handling.
              </p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center justify-center">
          <div className="absolute h-64 w-64 rounded-full bg-[#DCE2D3] blur-3xl md:h-80 md:w-80" />

          <div className="relative w-full max-w-md rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-6 shadow-2xl shadow-[#554A37]/10 md:p-8">
            {isCheckingSession ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E5EBDD] text-[#24483B]">
                  <SpinnerIcon />
                </div>
                <p className="mt-4 text-sm text-[#777367]">
                  Checking your session...
                </p>
              </div>
            ) : authUser && !authUser.isVerified ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-[#E7E0D3] pb-5">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#9B6949]">
                      Action Required
                    </p>
                    <h2 className="mt-1 font-serif text-2xl">
                      Verify your email
                    </h2>
                  </div>
                  <span className="rounded-full bg-[#F6EDE3] px-3 py-1.5 text-xs font-medium text-[#9B6949]">
                    Unverified
                  </span>
                </div>

                {status && (
                  <div
                    role="alert"
                    className={`rounded-2xl border px-4 py-3 text-sm leading-6 ${statusStyles[status.type]}`}
                  >
                    {status.text}
                  </div>
                )}

                <div className="rounded-2xl border border-[#EAE4D8] bg-white/70 p-4">
                  <p className="text-xs uppercase tracking-wider text-[#8A8579]">
                    Pending Verification
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#252B27]">
                    {authUser.email}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-[#777367]">
                    Unverified accounts cannot open protected document pages.
                    Click the confirmation link in your email to unlock access.
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={isResending || !pendingConfirmationEmail}
                    className="flex items-center justify-center gap-2 rounded-full bg-[#24483B] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#18372C] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isResending ? (
                      <>
                        <SpinnerIcon />
                        Sending verification email...
                      </>
                    ) : (
                      "Resend verification email"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isLoading}
                    className="flex items-center justify-center gap-2 rounded-full border border-[#C9C2B4] px-6 py-3.5 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <SpinnerIcon />
                        Signing out...
                      </>
                    ) : (
                      "Sign out"
                    )}
                  </button>
                </div>
              </div>
            ) : authUser && authUser.isVerified ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-[#E7E0D3] pb-5">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#9B6949]">
                      Active Session
                    </p>
                    <h2 className="mt-1 font-serif text-2xl">Welcome back</h2>
                  </div>
                  <span className="rounded-full bg-[#E5EBDD] px-3 py-1.5 text-xs font-medium text-[#416448]">
                    Verified
                  </span>
                </div>

                {status && (
                  <div
                    role="alert"
                    className={`rounded-2xl border px-4 py-3 text-sm leading-6 ${statusStyles[status.type]}`}
                  >
                    {status.text}
                  </div>
                )}

                <div className="rounded-2xl border border-[#EAE4D8] bg-white/70 p-4">
                  <p className="text-xs uppercase tracking-wider text-[#8A8579]">
                    Authenticated Account
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#252B27]">
                    {authUser.email}
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  <Link
                    href="/dashboard"
                    className="flex items-center justify-center rounded-full bg-[#24483B] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#18372C]"
                  >
                    Open Document Dashboard ↗
                  </Link>
                  <Link
                    href="/"
                    className="flex items-center justify-center rounded-full border border-[#C9C2B4] px-6 py-3.5 text-sm font-semibold text-[#3F4D41] transition hover:bg-[#E9E4D9]"
                  >
                    Return to Home
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isLoading}
                    className="flex items-center justify-center gap-2 rounded-full border border-[#C9C2B4] px-6 py-3.5 text-sm font-semibold text-[#7A2E1B] transition hover:bg-[#FBF0EC] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <SpinnerIcon />
                        Signing out...
                      </>
                    ) : (
                      "Sign out"
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between border-b border-[#E7E0D3] pb-5">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#9B6949]">
                      {mode === "signin" ? "Welcome Back" : "New Archive"}
                    </p>
                    <h2 className="mt-1 font-serif text-2xl">
                      {mode === "signin" ? "Sign in" : "Create account"}
                    </h2>
                  </div>
                  <div className="rounded-full bg-[#E5EBDD] p-3 text-[#416448]">
                    <ShieldIcon />
                  </div>
                </div>

                <div
                  className="mt-5 grid grid-cols-2 rounded-full border border-[#E1DACB] bg-[#F3EFE5] p-1"
                  role="tablist"
                  aria-label="Authentication mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "signin"}
                    onClick={() => switchMode("signin")}
                    disabled={isLoading}
                    className={`rounded-full py-2 text-xs font-semibold tracking-wide transition ${
                      mode === "signin"
                        ? "bg-[#24483B] text-white shadow-sm"
                        : "text-[#706E63] hover:text-[#252B27]"
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "signup"}
                    onClick={() => switchMode("signup")}
                    disabled={isLoading}
                    className={`rounded-full py-2 text-xs font-semibold tracking-wide transition ${
                      mode === "signup"
                        ? "bg-[#24483B] text-white shadow-sm"
                        : "text-[#706E63] hover:text-[#252B27]"
                    }`}
                  >
                    Create account
                  </button>
                </div>

                {status && (
                  <div
                    role="alert"
                    className={`mt-5 rounded-2xl border px-4 py-3 text-sm leading-6 ${statusStyles[status.type]}`}
                  >
                    <p>{status.text}</p>
                    {pendingConfirmationEmail && (
                      <button
                        type="button"
                        onClick={handleResendConfirmation}
                        disabled={isResending}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-60"
                      >
                        {isResending ? (
                          <>
                            <SpinnerIcon />
                            Resending verification email...
                          </>
                        ) : (
                          "Resend verification email"
                        )}
                      </button>
                    )}
                  </div>
                )}

                <form
                  onSubmit={handleSubmit}
                  className="mt-6 space-y-4"
                  noValidate
                >
                  <div>
                    <label
                      htmlFor="email"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
                    >
                      Email address
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={isLoading}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-4 py-3 text-sm text-[#252B27] placeholder-[#A69D8E] outline-none transition focus:border-[#24483B] focus:ring-2 focus:ring-[#24483B]/15 disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="password"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="text-xs font-medium text-[#9B6949] hover:text-[#24483B]"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        mode === "signin" ? "current-password" : "new-password"
                      }
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isLoading}
                      placeholder={
                        mode === "signup"
                          ? "At least 6 characters"
                          : "Enter your password"
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-4 py-3 text-sm text-[#252B27] placeholder-[#A69D8E] outline-none transition focus:border-[#24483B] focus:ring-2 focus:ring-[#24483B]/15 disabled:opacity-60"
                    />
                  </div>

                  {mode === "signup" && (
                    <div>
                      <label
                        htmlFor="confirmPassword"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
                      >
                        Confirm password
                      </label>
                      <input
                        id="confirmPassword"
                        name="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        disabled={isLoading}
                        placeholder="Re-enter your password"
                        className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-4 py-3 text-sm text-[#252B27] placeholder-[#A69D8E] outline-none transition focus:border-[#24483B] focus:ring-2 focus:ring-[#24483B]/15 disabled:opacity-60"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#24483B] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#24483B]/10 transition hover:bg-[#18372C] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isLoading ? (
                      <>
                        <SpinnerIcon />
                        {mode === "signin"
                          ? "Signing in..."
                          : "Creating account..."}
                      </>
                    ) : mode === "signin" ? (
                      "Sign in to TrustVault"
                    ) : (
                      "Create TrustVault account"
                    )}
                  </button>
                </form>

                <div className="mt-6 flex items-center justify-between border-t border-[#E7E0D3] pt-5 text-xs text-[#8A8579]">
                  <span>
                    {mode === "signin"
                      ? "New to TrustVault?"
                      : "Already registered?"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      switchMode(mode === "signin" ? "signup" : "signin")
                    }
                    disabled={isLoading}
                    className="font-semibold text-[#54715A] hover:text-[#24483B]"
                  >
                    {mode === "signin" ? "Create an account" : "Sign in instead"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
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

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F3EFE5] text-sm text-[#777367]">
          Loading authentication...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

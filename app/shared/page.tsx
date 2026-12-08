import { Suspense } from "react";
import { requireVerifiedUser } from "@/lib/auth";
import { ArchiveNav } from "@/components/ArchiveNav";
import { SharedWithMeClient } from "@/components/SharedWithMeClient";

async function SharedPageContent() {
  const user = await requireVerifiedUser();

  return (
    <div className="flex min-h-screen flex-col bg-[#F3EFE5] text-[#252B27]">
      <ArchiveNav email={user.email ?? ""} active="shared" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14 md:px-14 md:py-20">
        <SharedWithMeClient />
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

export default function SharedPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F3EFE5] text-sm text-[#777367]">
          Verifying archive session...
        </div>
      }
    >
      <SharedPageContent />
    </Suspense>
  );
}

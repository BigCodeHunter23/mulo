import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "One more link" };

/**
 * Where the first of the two email-change links lands. With secure email
 * change on, Supabase emails both the current and the new address, and the
 * change only happens once both links are followed; the first one confirms
 * without signing anybody in, so it isn't an expired link.
 */
export default function EmailChangeHalfwayPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-12">
      <div className="flex flex-col gap-7 text-center">
        <div>
          <h1 className="display text-3xl text-text">One more link</h1>
          <p className="mt-2 text-sm text-text-secondary">
            That address is confirmed. We sent a link to your other address too: open it to finish
            moving your account. Until then, you log in with your old address.
          </p>
        </div>
        <Link
          href="/"
          className="text-sm text-text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
        >
          Back to MULO
        </Link>
      </div>
    </main>
  );
}

import type { Metadata } from 'next';
import { site } from '@content/site';

/**
 * The venue-advance checkout: a guest arrives from the Lessgo app (in the
 * phone's browser) to pay a booking's advance through Cashfree, and comes
 * back to /done. No site navigation, sign-in, analytics or consent banner
 * here, and a CSP that only lets Cashfree's checkout in (proxy.ts).
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

// The nonce-based CSP needs every request rendered on its own.
export const dynamic = 'force-dynamic';

export default function PayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex w-full max-w-md items-center gap-2.5 px-5 pt-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={site.logo} alt="" width={32} height={32} className="h-8 w-8 object-contain" />
        <span className="font-display text-xl font-extrabold tracking-tight text-ink">
          Less<span className="text-gradient">go</span>
        </span>
      </header>
      <main id="content" className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-8">
        {children}
      </main>
    </div>
  );
}

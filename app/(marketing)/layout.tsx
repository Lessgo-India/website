import type { Metadata } from 'next';
import { IOS_APP_STORE_ID } from '@web/lib/config';
import { PageViewTracker } from '@ui/PageViewTracker';
import { SiteFooter } from '@ui/SiteFooter';
import { SiteHeader } from '@ui/SiteHeader';

// Safari's Smart App Banner on the public site only; admin and partner portals
// are separate tools and must not advertise the consumer app.
export const metadata: Metadata = {
  itunes: { appId: IOS_APP_STORE_ID },
};

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageViewTracker />
      <SiteHeader />
      <main id="content">{children}</main>
      <SiteFooter />
    </>
  );
}

/**
 * Removing an outlet, in words: what GET /api/partner/outlets/:id/removal
 * says will happen, what DELETE did, and where to go to clear a blocker
 * (blockers carry the offers service's own message).
 *
 * Self-contained (type-only imports) so the node test runner can load it —
 * see outletRemoval.test.mjs.
 */
import type { OutletRemovalBlocker, OutletRemovalCheck, OutletRemovalResult } from './types';

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** "“A”", "“A” and “B”", "“A”, “B” and “C”". */
function quoted(names: readonly string[]): string {
  const items = names.map((name) => `“${name}”`);
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** What removing the outlet will do; shown only when there are no blockers. */
export function removalConsequences(check: OutletRemovalCheck): string[] {
  const lines: string[] = [];
  if (check.upcomingBookings > 0) {
    lines.push(
      `${count(check.upcomingBookings, 'upcoming booking', 'upcoming bookings')} will be cancelled and the ${
        check.upcomingBookings === 1 ? 'guest' : 'guests'
      } told. Online advances are refunded automatically.`,
    );
    if (check.upiAdvancesToRefund > 0) {
      lines.push(
        `You’ll need to refund ${count(check.upiAdvancesToRefund, 'UPI advance', 'UPI advances')} yourself — ${
          check.upiAdvancesToRefund === 1 ? 'it shows' : 'they show'
        } as “Refund due” under Venue bookings.`,
      );
    }
  } else {
    lines.push('No upcoming bookings are affected.');
  }
  if (check.campaigns.length > 0) {
    lines.push(
      `It’s taken off ${quoted(check.campaigns.map((campaign) => campaign.headline))}, which ${
        check.campaigns.length === 1 ? 'keeps' : 'keep'
      } running at your other outlets.`,
    );
  }
  lines.push('Groups can’t pick or book it any more. Past bookings and redemptions stay in your reports.');
  return lines;
}

/** Where to clear a blocker: Team for counter staff, or the campaigns that run only here. */
export function blockerLinks(
  blocker: OutletRemovalBlocker,
  campaignHeadlines: Readonly<Record<string, string>> = {},
): { href: string; label: string }[] {
  if (blocker.code === 'staff_assigned') return [{ href: '/partner/settings#team', label: 'Go to Team' }];
  return blocker.campaignIds.map((id) => ({
    href: `/partner/campaigns/${encodeURIComponent(id)}`,
    label: campaignHeadlines[id] ? `Open “${campaignHeadlines[id]}”` : 'Open the campaign',
  }));
}

/** After DELETE: what happened, and whether Venue bookings needs a look (refunds to make, bookings left over). */
export function removalResultSummary(result: OutletRemovalResult): { lines: string[]; needsVenueBookings: boolean } {
  const lines = [`“${result.outlet.name}” is removed.`];
  if (result.cancelledBookings > 0) {
    lines.push(
      `${count(result.cancelledBookings, 'upcoming booking was', 'upcoming bookings were')} cancelled and the ${
        result.cancelledBookings === 1 ? 'guest' : 'guests'
      } told.`,
    );
  }
  if (result.upiAdvancesToRefund > 0) {
    lines.push(
      `Refund ${count(result.upiAdvancesToRefund, 'UPI advance', 'UPI advances')} yourself — ${
        result.upiAdvancesToRefund === 1 ? 'it shows' : 'they show'
      } as “Refund due” under Venue bookings.`,
    );
  }
  if (result.needsAttention.length > 0) {
    lines.push(
      `We couldn’t cancel ${result.needsAttention.join(', ')} — cancel ${result.needsAttention.length === 1 ? 'it' : 'them'} under Venue bookings.`,
    );
  }
  return { lines, needsVenueBookings: result.upiAdvancesToRefund > 0 || result.needsAttention.length > 0 };
}

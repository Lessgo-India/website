'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CalendarDays, Inbox, Loader2, Lock, MapPin, MessagesSquare, RotateCcw, Send, Users } from 'lucide-react';
import { PARTNER_PORTAL_CONFIG } from '@web/lib/partner/config';
import { formatDateTime, formatDayLabel, formatRelative } from '@web/lib/partner/format';
import { getVenueQuery, listVenueQueries, replyToVenueQuery, setVenueQueryStatus } from '@web/lib/partner/partnerApi';
import type { PartnerVenueQuery, VenueQueryStatus } from '@web/lib/partner/types';
import { QUERY_TOPIC_LABELS } from '@web/lib/partner/venueCatalog';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  Card,
  DemoTag,
  EmptyState,
  ErrorNote,
  hintClass,
  inputClass,
  LoadingBlock,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
  SegmentedControl,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';

type Filter = 'all' | VenueQueryStatus;

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'answered', label: 'Answered' },
  { value: 'closed', label: 'Closed' },
];

const STATUS_STYLE: Record<VenueQueryStatus, { label: string; className: string }> = {
  open: { label: 'Waiting for you', className: 'bg-warn-tint text-warn' },
  answered: { label: 'Answered', className: 'bg-ok-tint text-ok' },
  closed: { label: 'Closed', className: 'bg-surface-2 text-ink-muted' },
};

const MAX_REPLY = 1000;

function QueryStatusBadge({ status }: { status: VenueQueryStatus }) {
  const style = STATUS_STYLE[status];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.className}`}>{style.label}</span>;
}

/**
 * Questions groups send from the Partner page in the app, and the replies.
 * `linkedQueryId`: ?query=<id> from a notification — opened even when the
 * filter hides it (the thread loads by id).
 */
export default function PartnerQueries({ linkedQueryId = null }: { linkedQueryId?: string | null }) {
  const session = useSignedInPartner();
  const router = useRouter();
  const pathname = usePathname();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(linkedQueryId);
  const [linked, setLinked] = useState(linkedQueryId);
  if (linkedQueryId !== linked) {
    // Another notification for this page: open its thread.
    setLinked(linkedQueryId);
    if (linkedQueryId) setSelectedId(linkedQueryId);
  }
  const list = usePartnerQuery(
    () => listVenueQueries(session, filter === 'all' ? [] : [filter]),
    `${session.partner.id}:queries:${filter}`,
  );
  const queries = list.data ?? [];
  const unread = queries.filter((query) => query.unread).length;
  const selected = queries.find((query) => query.id === selectedId) ?? null;

  function patch(updated: PartnerVenueQuery) {
    list.setData((current) => (current ? current.map((query) => (query.id === updated.id ? updated : query)) : current));
  }

  function select(queryId: string | null) {
    setSelectedId(queryId);
    // Leaving the linked thread drops ?query=, so the same notification opens it again.
    if (linkedQueryId && queryId !== linkedQueryId) router.replace(pathname, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title="Queries"
        description="Questions groups ask from your Partner page — availability, prices, packages. Replies reach them in the app."
        actions={PARTNER_PORTAL_CONFIG.useDummyData ? <DemoTag /> : undefined}
      />
      {list.error ? (
        <div className="mb-4">
          <ErrorNote message={list.error} onRetry={list.reload} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className={selectedId ? 'hidden lg:block' : undefined}>
          <Card
            title={unread ? `Inbox · ${unread} unread` : 'Inbox'}
            action={<SegmentedControl label="Show" options={FILTERS} value={filter} onChange={setFilter} />}
          >
            {list.loading && !list.data ? (
              <LoadingBlock />
            ) : queries.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title={filter === 'all' ? 'No queries yet' : 'Nothing here'}
                body={
                  filter === 'all'
                    ? 'When a group asks something from your Partner page, it lands here.'
                    : 'No queries with this status.'
                }
              />
            ) : (
              <ul className="-mx-2 divide-y divide-line">
                {queries.map((query) => {
                  const active = query.id === selectedId;
                  return (
                    <li key={query.id}>
                      <button
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => select(query.id)}
                        className={`flex w-full gap-3 rounded-md px-2 py-3 text-left transition-colors ${active ? 'bg-surface-2' : 'hover:bg-surface-2'}`}
                      >
                        <span
                          className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${query.unread ? 'bg-vibes' : 'bg-transparent'}`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className={`truncate text-ink ${query.unread ? 'font-bold' : 'font-semibold'}`}>
                              {query.holderDisplayName}
                              {query.unread ? <span className="sr-only"> (unread)</span> : null}
                            </span>
                            <time dateTime={query.lastMessageAt} className="flex-none text-xs text-ink-muted">
                              {formatRelative(query.lastMessageAt)}
                            </time>
                          </span>
                          <span className="block truncate text-sm text-ink">{query.subject}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">{QUERY_TOPIC_LABELS[query.topic]}</span>
                            <QueryStatusBadge status={query.status} />
                            {query.outletName ? <span className="truncate">{query.outletName}</span> : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className={selectedId ? undefined : 'hidden lg:block'}>
          {selectedId ? (
            <QueryThread
              key={selectedId}
              queryId={selectedId}
              initial={selected}
              onChange={patch}
              onBack={() => select(null)}
            />
          ) : (
            <EmptyState icon={MessagesSquare} title="Pick a query" body="Open a query to read the conversation and reply." />
          )}
        </div>
      </div>
    </>
  );
}

function QueryThread({
  queryId,
  initial,
  onChange,
  onBack,
}: {
  queryId: string;
  initial: PartnerVenueQuery | null;
  onChange: (query: PartnerVenueQuery) => void;
  onBack: () => void;
}) {
  const session = useSignedInPartner();
  // Opening a query marks it read; the inbox row is updated with the result.
  const detail = usePartnerQuery(async () => {
    const opened = await getVenueQuery(session, queryId);
    onChange(opened);
    return opened;
  }, `${queryId}:thread`);
  const [latest, setLatest] = useState<PartnerVenueQuery | null>(null);
  const query = latest ?? detail.data ?? initial;
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<'reply' | 'status' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const messageCount = query?.messages.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messageCount]);

  function apply(updated: PartnerVenueQuery) {
    setLatest(updated);
    onChange(updated);
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = reply.trim();
    if (!text) {
      setError('Write a reply first.');
      return;
    }
    if (text.length > MAX_REPLY) {
      setError('Keep the reply to 1,000 characters.');
      return;
    }
    setBusy('reply');
    setError(null);
    try {
      apply(await replyToVenueQuery(session, queryId, text));
      setReply('');
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function changeStatus(status: 'open' | 'closed') {
    setBusy('status');
    setError(null);
    try {
      apply(await setVenueQueryStatus(session, queryId, status));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!query) {
    return detail.error ? <ErrorNote message={detail.error} onRetry={detail.reload} /> : <LoadingBlock />;
  }
  const closed = query.status === 'closed';

  return (
    <section aria-labelledby="query-subject" className="rounded-lg border border-line bg-surface shadow-soft">
      <header className="border-b border-line p-5">
        <button type="button" onClick={onBack} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink lg:hidden">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All queries
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="query-subject" className="font-display text-lg font-bold text-ink">
              {query.subject}
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              {query.holderDisplayName} · {QUERY_TOPIC_LABELS[query.topic]}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <QueryStatusBadge status={query.status} />
            <button
              type="button"
              onClick={() => void changeStatus(closed ? 'open' : 'closed')}
              disabled={busy !== null}
              className={secondaryButtonClass}
            >
              {busy === 'status' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : closed ? (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
              {closed ? 'Reopen' : 'Close'}
            </button>
          </div>
        </div>
        {query.outletName || query.preferredDate || query.partySize ? (
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
            {query.outletName ? (
              <div className="flex items-center gap-1.5">
                <dt>
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Outlet</span>
                </dt>
                <dd>{query.outletName}</dd>
              </div>
            ) : null}
            {query.preferredDate ? (
              <div className="flex items-center gap-1.5">
                <dt>
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Preferred date</span>
                </dt>
                <dd>{formatDayLabel(query.preferredDate)}</dd>
              </div>
            ) : null}
            {query.partySize ? (
              <div className="flex items-center gap-1.5">
                <dt>
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Group size</span>
                </dt>
                <dd>
                  {query.partySize} guest{query.partySize === 1 ? '' : 's'}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </header>

      <ol aria-label="Messages" className="max-h-[28rem] space-y-3 overflow-y-auto p-5">
        {query.messages.map((message, index) => {
          const mine = message.from === 'partner';
          return (
            <li
              key={message.id}
              ref={index === query.messages.length - 1 ? endRef : undefined}
              className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm ${
                  mine ? 'rounded-br-sm bg-profile-tint text-ink' : 'rounded-bl-sm bg-surface-2 text-ink'
                }`}
              >
                <p className="sr-only">{mine ? 'You' : query.holderDisplayName} wrote:</p>
                <p className="whitespace-pre-line break-words">{message.text}</p>
                <p className="mt-1 text-right text-[11px] text-ink-muted">
                  <time dateTime={message.at} title={formatDateTime(message.at)}>
                    {formatRelative(message.at)}
                  </time>
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="border-t border-line p-5">
        {closed ? (
          <p className="text-sm text-ink-muted">This query is closed. Reopen it to reply.</p>
        ) : (
          <form onSubmit={(event) => void send(event)} className="space-y-2">
            <label htmlFor="query-reply" className="text-sm font-semibold text-ink">
              Reply to {query.holderDisplayName}
            </label>
            <textarea
              id="query-reply"
              rows={3}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void send();
              }}
              aria-describedby="query-reply-hint"
              className={`${inputClass} py-2.5`}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="query-reply-hint" className={hintClass}>
                They get it in the Lessgo app. {reply.trim().length}/{MAX_REPLY.toLocaleString('en-IN')} · Ctrl/⌘ + Enter to send
              </p>
              <button type="submit" disabled={busy !== null || !reply.trim()} className={primaryButtonClass}>
                {busy === 'reply' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                Send reply
              </button>
            </div>
          </form>
        )}
        {error ? (
          <div className="mt-3" aria-live="polite">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

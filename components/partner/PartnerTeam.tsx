'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowRightLeft, Eye, EyeOff, KeyRound, Loader2, MailCheck, MailX, UserCheck, UserPlus, UserX, X } from 'lucide-react';
import { PARTNER_PORTAL_CONFIG, PARTNER_SUPPORT_EMAIL } from '@web/lib/partner/config';
import { formatDateTime, formatRelative } from '@web/lib/partner/format';
import {
  baseUserId,
  buildInviteMessage,
  formatIndianMobile,
  isValidEmail,
  isValidIndianMobile,
  uniqueUserId,
} from '@web/lib/partner/onboarding';
import { addTeamLogin, listPartnerOutlets, listPartnerTeam, resetTeamPassword, updateTeamLogin } from '@web/lib/partner/partnerApi';
import { can } from '@web/lib/partner/rules';
import type { IssuedCredential, PartnerLogin, PartnerOutlet, PartnerRole, TeamLoginInput } from '@web/lib/partner/types';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  Card,
  ConfirmDialog,
  CopyButton,
  DemoTag,
  ErrorNote,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  SuccessNote,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';

export const ROLE_LABEL: Record<PartnerRole, string> = { owner: 'Owner', manager: 'Manager', cashier: 'Counter staff' };

const smallButtonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';

/** A temporary password to show once, with who it's for. */
interface Issued {
  credential: IssuedCredential;
  name: string;
  title: string;
}

/**
 * Settings → Team: everyone who can sign in. Owners add managers and counter
 * staff (a temporary password shown once and emailed), turn logins off and
 * on, move counter staff between outlets and reset passwords; managers see
 * the list. Owner logins — and your own — are left to Lessgo and to Change
 * password.
 */
export default function TeamCard() {
  const session = useSignedInPartner();
  const { partner, user } = session;
  const canManage = can(user.role, 'team.write');
  const inStore = partner.channels.includes('in_store');
  const team = usePartnerQuery(() => listPartnerTeam(session), `${partner.id}:team`);
  const outlets = usePartnerQuery(
    () => (inStore && can(user.role, 'outlets') ? listPartnerOutlets(session) : Promise.resolve([] as PartnerOutlet[])),
    `${partner.id}:team-outlets`,
  );
  const openOutlets = useMemo(() => (outlets.data ?? []).filter((outlet) => outlet.status === 'active'), [outlets.data]);
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [turningOff, setTurningOff] = useState<PartnerLogin | null>(null);
  const [resetting, setResetting] = useState<PartnerLogin | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function replace(login: PartnerLogin) {
    team.setData((current) => (current ? current.map((member) => (member.userId === login.userId ? login : member)) : current));
  }

  async function run(userId: string, action: () => Promise<string>) {
    setBusy(userId);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
      setTurningOff(null);
      setResetting(null);
    }
  }

  const outletName = (outletId: string | undefined) =>
    outletId ? ((outlets.data ?? []).find((outlet) => outlet.id === outletId)?.name ?? null) : null;

  return (
    <div id="team" className="scroll-mt-24 xl:col-span-2">
      <Card
        title="Team logins"
        action={
          canManage && !adding ? (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setIssued(null);
                setNotice(null);
              }}
              className={secondaryButtonClass}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add login
            </button>
          ) : undefined
        }
      >
        {issued ? <IssuedCredentialPanel issued={issued} brandName={partner.brandName} onDone={() => setIssued(null)} /> : null}

        {adding ? (
          <AddLoginForm
            members={team.data ?? []}
            openOutlets={openOutlets}
            outletsLoaded={outlets.data !== null}
            inStore={inStore}
            onCancel={() => setAdding(false)}
            onAdded={(login, credential) => {
              team.setData((current) => (current ? [...current, login] : current));
              team.reload();
              setAdding(false);
              setIssued({ credential, name: login.name, title: `${ROLE_LABEL[login.role]} login added` });
            }}
          />
        ) : null}

        <div aria-live="polite" className="space-y-3">
          {team.error ? <ErrorNote message={team.error} onRetry={team.reload} /> : null}
          {error ? <ErrorNote message={error} /> : null}
          {notice ? <SuccessNote>{notice}</SuccessNote> : null}
        </div>

        <ul className="divide-y divide-line" aria-label="Logins">
          {(team.data ?? []).map((member) => {
            const self = member.userId === user.userId;
            const manageable = canManage && member.role !== 'owner' && !self;
            const place = member.role === 'cashier' ? outletName(member.outletId) : null;
            const outletGone = member.role === 'cashier' && !!member.outletId && outlets.data !== null && place === null;
            return (
              <li key={member.userId} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-ink">{member.name}</span>
                      {self ? <span className="text-xs text-ink-muted">(you)</span> : null}
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                        {ROLE_LABEL[member.role]}
                      </span>
                      <LoginState member={member} />
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      <span className="font-mono">{member.userId}</span>
                      {member.role === 'cashier' ? (
                        outletGone ? (
                          <span className="font-semibold text-warn"> · outlet removed</span>
                        ) : place ? (
                          ` · ${place}`
                        ) : null
                      ) : null}
                      {' · '}
                      {member.email}
                      {member.phone ? ` · ${formatIndianMobile(member.phone)}` : ''}
                    </p>
                  </div>
                  {manageable ? (
                    <div className="flex flex-wrap gap-2">
                      {member.role === 'cashier' && openOutlets.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setMoving(moving === member.userId ? null : member.userId)}
                          disabled={busy !== null}
                          aria-expanded={moving === member.userId}
                          className={smallButtonClass}
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          Move to outlet
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setResetting(member)}
                        disabled={busy !== null || member.status === 'disabled'}
                        title={member.status === 'disabled' ? 'Turn the login on first' : undefined}
                        className={smallButtonClass}
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Reset password
                      </button>
                      {member.status === 'active' ? (
                        <button type="button" onClick={() => setTurningOff(member)} disabled={busy !== null} className={smallButtonClass}>
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          Turn off
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void run(member.userId, async () => {
                              replace(await updateTeamLogin(session, member.userId, { status: 'active' }));
                              return `Turned ${member.name}’s login back on.`;
                            })
                          }
                          disabled={busy !== null}
                          className={smallButtonClass}
                        >
                          {busy === member.userId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Turn on
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
                {moving === member.userId ? (
                  <MoveForm
                    member={member}
                    openOutlets={openOutlets}
                    busy={busy === member.userId}
                    onCancel={() => setMoving(null)}
                    onMove={(outlet) =>
                      void run(member.userId, async () => {
                        replace(await updateTeamLogin(session, member.userId, { outletId: outlet.id }));
                        setMoving(null);
                        return `${member.name} now works at “${outlet.name}”.`;
                      })
                    }
                  />
                ) : null}
              </li>
            );
          })}
        </ul>

        <p className="mt-4 text-xs text-ink-muted">
          {canManage
            ? `Owner logins are managed by Lessgo — email ${PARTNER_SUPPORT_EMAIL} to add or change one. Change your own password under Your login.`
            : 'Only the account owner can add logins or change them.'}
        </p>
      </Card>

      <ConfirmDialog
        open={turningOff !== null}
        title={`Turn off ${turningOff?.name ?? ''}’s login?`}
        body="They’re signed out at once and can’t sign in until you turn the login back on."
        confirmLabel="Turn off"
        destructive
        busy={busy !== null}
        onCancel={() => setTurningOff(null)}
        onConfirm={() => {
          const member = turningOff;
          if (!member) return;
          void run(member.userId, async () => {
            replace(await updateTeamLogin(session, member.userId, { status: 'disabled' }));
            return `Turned off ${member.name}’s login. They’re signed out.`;
          });
        }}
      />
      <ConfirmDialog
        open={resetting !== null}
        title={`Reset ${resetting?.name ?? ''}’s password?`}
        body={`A new temporary password replaces the current one and signs them out everywhere. We email it to ${resetting?.email ?? 'them'} and show it to you once.`}
        confirmLabel="Reset password"
        busy={busy !== null}
        onCancel={() => setResetting(null)}
        onConfirm={() => {
          const member = resetting;
          if (!member) return;
          void run(member.userId, async () => {
            const credential = await resetTeamPassword(session, member.userId);
            setIssued({ credential, name: member.name, title: 'Password reset' });
            team.reload();
            return `Reset ${member.name}’s password.`;
          });
        }}
      />
    </div>
  );
}

function LoginState({ member }: { member: PartnerLogin }) {
  if (member.status === 'disabled') {
    return <span className="rounded-full bg-down-tint px-2 py-0.5 text-[11px] font-semibold text-down">Turned off</span>;
  }
  if (member.mustChangePassword) {
    return (
      <span
        className="rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-semibold text-warn"
        title={member.temporaryExpiresAt ? `Temporary password works until ${formatDateTime(member.temporaryExpiresAt)}` : undefined}
      >
        Invite pending
      </span>
    );
  }
  return (
    <span className="text-xs text-ink-muted">
      {member.lastSignInAt ? `Active ${formatRelative(member.lastSignInAt)}` : 'Never signed in'}
    </span>
  );
}

function MoveForm({
  member,
  openOutlets,
  busy,
  onCancel,
  onMove,
}: {
  member: PartnerLogin;
  openOutlets: readonly PartnerOutlet[];
  busy: boolean;
  onCancel: () => void;
  onMove: (outlet: PartnerOutlet) => void;
}) {
  const choices = openOutlets.filter((outlet) => outlet.id !== member.outletId);
  const [outletId, setOutletId] = useState(choices[0]?.id ?? '');
  const outlet = choices.find((candidate) => candidate.id === outletId);
  const selectId = `move-${member.userId}`;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (outlet) onMove(outlet);
      }}
      className="mt-3 flex flex-wrap items-end gap-3 rounded-md border border-line bg-surface-2 p-3"
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={selectId} className={labelClass}>
          Works at
        </label>
        {choices.length === 0 ? (
          <p className="text-sm text-ink-muted">There’s no other open outlet to move them to.</p>
        ) : (
          <select id={selectId} value={outletId} onChange={(event) => setOutletId(event.target.value)} className={inputClass}>
            {choices.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !outlet} className={primaryButtonClass}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />}
          Move
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddLoginForm({
  members,
  openOutlets,
  outletsLoaded,
  inStore,
  onCancel,
  onAdded,
}: {
  members: readonly PartnerLogin[];
  openOutlets: readonly PartnerOutlet[];
  /** False until the outlet list has arrived. */
  outletsLoaded: boolean;
  inStore: boolean;
  onCancel: () => void;
  onAdded: (login: PartnerLogin, credential: IssuedCredential) => void;
}) {
  const session = useSignedInPartner();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<TeamLoginInput['role']>('manager');
  const [chosenOutletId, setOutletId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The first open outlet until one is picked (the list may arrive after the form opens).
  const outletId = chosenOutletId || openOutlets[0]?.id || '';
  const outlet = role === 'cashier' ? openOutlets.find((candidate) => candidate.id === outletId) : undefined;
  const userIdPreview = uniqueUserId(
    baseUserId(session.partner.handle, role, outlet?.name),
    new Set(members.map((member) => member.userId)),
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Add the person’s name.');
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    if (phone.trim() && !isValidIndianMobile(phone)) return setError('Enter a 10-digit Indian mobile number.');
    if (role === 'cashier' && !outlet) return setError('Pick the outlet this cashier works at.');
    setBusy(true);
    try {
      const { login, credential } = await addTeamLogin(session, {
        name: name.trim(),
        email: email.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        role,
        ...(outlet ? { outletId: outlet.id } : {}),
      });
      onAdded(login, credential);
    } catch (caught) {
      setError((caught as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mb-5 rounded-md border border-line bg-surface-2 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-semibold text-ink">Add a login</h3>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface"
          aria-label="Close"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <fieldset className="mb-4">
        <legend className={labelClass}>Role</legend>
        <div className="flex flex-wrap gap-2">
          {(inStore ? (['manager', 'cashier'] as const) : (['manager'] as const)).map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-start gap-2.5 rounded-md border bg-surface px-3 py-2 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--profile)] ${
                role === option ? 'border-profile' : 'border-line'
              }`}
            >
              <input
                type="radio"
                name="team-role"
                value={option}
                checked={role === option}
                onChange={() => setRole(option)}
                className="mt-1 h-4 w-4 accent-[var(--profile)]"
              />
              <span>
                <span className="block font-semibold text-ink">{ROLE_LABEL[option]}</span>
                <span className="block text-xs text-ink-muted">
                  {option === 'manager'
                    ? 'Runs campaigns, the Partner page, bookings and questions — not outlets, payments or the team.'
                    : 'Redeems coupons and checks bookings in at one outlet.'}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="team-name" className={labelClass}>
            Name
          </label>
          <input id="team-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" className={inputClass} />
        </div>
        <div>
          <label htmlFor="team-email" className={labelClass}>
            Email
          </label>
          <input
            id="team-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="team-email-hint"
            className={inputClass}
          />
          <p id="team-email-hint" className={hintClass}>
            We email their sign-in details here.
          </p>
        </div>
        <div>
          <label htmlFor="team-phone" className={labelClass}>
            Mobile (optional)
          </label>
          <input
            id="team-phone"
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="off"
            placeholder="10-digit mobile"
            className={`${inputClass} font-mono`}
          />
        </div>
        {role === 'cashier' ? (
          <div>
            <label htmlFor="team-outlet" className={labelClass}>
              Works at
            </label>
            {!outletsLoaded ? (
              <p className="text-sm text-ink-muted">Loading outlets…</p>
            ) : openOutlets.length === 0 ? (
              <p className="text-sm text-ink-muted">Add or reopen an outlet first — counter staff work at one.</p>
            ) : (
              <select id="team-outlet" value={outletId} onChange={(event) => setOutletId(event.target.value)} className={inputClass}>
                {openOutlets.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        They’ll sign in as <span className="font-mono font-semibold text-ink">{userIdPreview}</span> with a temporary password you see
        once, and choose their own password the first time.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      ) : null}
      <div className="mt-4 flex gap-3">
        <button type="submit" disabled={busy || (role === 'cashier' && !outletsLoaded)} className={primaryButtonClass}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
          Add login
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Shown once after adding a login or resetting its password: the temporary
 * password can't be fetched again (a lost one is replaced with a reset).
 */
function IssuedCredentialPanel({ issued, brandName, onDone }: { issued: Issued; brandName: string; onDone: () => void }) {
  const { credential } = issued;
  const [showPassword, setShowPassword] = useState(false);
  const expiresLabel = `${formatDateTime(credential.expiresAt)} IST`;
  const invite = buildInviteMessage({
    brandName,
    recipientName: issued.name,
    userId: credential.userId,
    temporaryPassword: credential.temporaryPassword,
    loginUrl: credential.loginUrl,
    expiresLabel,
  });
  const delivered = credential.dispatch.some((item) => item.status === 'queued');

  return (
    <section aria-labelledby="issued-title" className="mb-5 rounded-md border border-profile bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="issued-title" className="font-semibold text-ink">
            {issued.title}
          </h3>
          <p className="text-sm text-ink-muted">For {issued.name}</p>
        </div>
        {PARTNER_PORTAL_CONFIG.useDummyData ? <DemoTag /> : null}
      </div>
      <p className="mt-3 flex gap-2 rounded-md border border-warn bg-warn-tint px-3 py-2 text-sm text-ink">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
        This temporary password is shown only now. If it’s lost, reset the password to get a new one.
      </p>
      <dl className="mt-3 divide-y divide-line rounded-md border border-line text-sm">
        <IssuedRow label="Sign-in page">
          <a href={credential.loginUrl} target="_blank" rel="noreferrer" className="break-all font-mono text-profile hover:underline">
            {credential.loginUrl}
          </a>
          <CopyButton value={credential.loginUrl} srLabel="the sign-in link" />
        </IssuedRow>
        <IssuedRow label="User ID">
          <span className="font-mono font-semibold text-ink">{credential.userId}</span>
          <CopyButton value={credential.userId} srLabel="the user ID" />
        </IssuedRow>
        <IssuedRow label="Temporary password">
          <span className="font-mono font-semibold tracking-wide text-ink" aria-live="polite">
            {showPassword ? credential.temporaryPassword : '••••-••••-••••'}
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-pressed={showPassword}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-2"
            >
              {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              {showPassword ? 'Hide' : 'Show'}
            </button>
            <CopyButton value={credential.temporaryPassword} srLabel="the temporary password" />
          </span>
        </IssuedRow>
        <IssuedRow label="Works until">
          <span className="text-ink">{expiresLabel}</span>
        </IssuedRow>
      </dl>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Delivery">
        {credential.dispatch.length === 0 ? (
          <li className="text-sm text-ink">Nothing was emailed — share the invite yourself.</li>
        ) : (
          credential.dispatch.map((item) => (
            <li
              key={`${item.channel}-${item.to}`}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                item.status === 'queued' ? 'bg-ok-tint text-ok' : 'bg-down-tint text-down'
              }`}
            >
              {item.status === 'queued' ? <MailCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <MailX className="h-3.5 w-3.5" aria-hidden="true" />}
              {item.status === 'queued' ? `Emailed to ${item.to}` : `Email to ${item.to} failed — share the invite yourself`}
            </li>
          ))
        )}
      </ul>
      {PARTNER_PORTAL_CONFIG.useDummyData && delivered ? <p className="mt-2 text-xs text-ink-muted">Demo: nothing leaves this browser.</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <CopyButton value={`${invite.subject}\n\n${invite.body}`} label="Copy invite message" className={secondaryButtonClass} />
        <button type="button" onClick={onDone} className={primaryButtonClass}>
          Done
        </button>
      </div>
    </section>
  );
}

function IssuedRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted sm:w-40 sm:flex-none">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">{children}</dd>
    </div>
  );
}

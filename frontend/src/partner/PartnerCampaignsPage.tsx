import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { listCampaignsV2, type CampaignV2 } from '../api/partner';
import { Badge, Button, Card, EmptyState, ErrorMessage, LoadingState, SectionHeader } from '../components/ui';

export const STATUS_TONE: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'warning',
  ACTIVE: 'success',
  PAUSED: 'accent',
  ENDED: 'neutral',
};

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  IN_REVIEW: 'In review',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  ENDED: 'Ended',
};

export const FORMAT_LABEL: Record<string, string> = {
  FEED_CARD: 'Sponsored feed card',
  MAP_PIN: 'Promoted map pin',
  DISCOVER_HIGHLIGHT: 'Discover highlight',
  NEARBY_PROMO: '"Near you" promotion',
  AI_RECOMMENDATION: 'AI recommendation',
};

const FORMAT_EMOJI: Record<string, string> = {
  FEED_CARD: '📰',
  MAP_PIN: '📍',
  DISCOVER_HIGHLIGHT: '✨',
  NEARBY_PROMO: '📢',
  AI_RECOMMENDATION: '🤖',
};

const SPECIES_EMOJI: Record<string, string> = {
  DOG: '🐶', CAT: '🐱', BIRD: '🐦', RABBIT: '🐰', OTHER: '🐾',
};

function speciesLine(c: CampaignV2): string {
  const species = (c.targetSpecies ?? []).map((sp) => SPECIES_EMOJI[sp] ?? '🐾');
  return species.length > 0 ? species.join(' ') : '🐾';
}

export function formatRange(startsAt?: string, endsAt?: string): string {
  if (!startsAt || !endsAt) return '';
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${fmt(startsAt)} – ${fmt(endsAt)}`;
}

export function budgetUsedPercent(c: CampaignV2): number {
  const budget = c.budgetCredits ?? 0;
  if (budget <= 0) return 0;
  const refunded = c.creditsRefunded ?? 0;
  const spent = Math.max(0, (c.creditsCharged ?? 0) - refunded);
  return Math.min(100, Math.round((spent / budget) * 100));
}

function CampaignCard({ c }: { c: CampaignV2 }) {
  const percent = budgetUsedPercent(c);
  const live = c.status === 'ACTIVE';
  return (
    <Link
      to={`/partner/campaigns/${c.id}`}
      className="group relative flex flex-col overflow-hidden rounded-card bg-white shadow-card transition-all duration-200 hover:-translate-y-1 hover:shadow-lg"
    >
      <div className="relative h-40 overflow-hidden bg-gradient-to-br from-teal-light via-sand to-coral-soft">
        {c.mediaUrl ? (
          <img src={c.mediaUrl} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-5xl opacity-70">{speciesLine(c)}</div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-overlay/60 to-transparent" />
        <div className="absolute right-3 top-3"><Badge tone={STATUS_TONE[c.status ?? ''] ?? 'neutral'}>{statusLabel(c)}</Badge></div>
        <div className="absolute bottom-2.5 left-3 flex gap-1.5">
          {(c.formats ?? []).map((f) => (
            <span key={f} title={FORMAT_LABEL[f] ?? f} className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-sm shadow-card">
              {FORMAT_EMOJI[f] ?? '📣'}
            </span>
          ))}
        </div>
        {live ? (
          <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-pill bg-success px-2.5 py-1 text-caption font-black text-white shadow-card">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
            </span>
            Live
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-5">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-extrabold text-ink group-hover:text-teal-dark">{c.title}</h3>
          <p className="text-caption font-bold text-muted">{formatRange(c.startsAt, c.endsAt)}</p>
        </div>
        <p className="text-body text-muted line-clamp-2">{c.description}</p>
        {c.rejectionReason ? (
          <p className="rounded-2xl bg-coral-soft px-3 py-2 text-label font-bold text-coral">Rejected: {c.rejectionReason}</p>
        ) : null}

        <div className="mt-auto space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between text-caption font-bold">
            <span className="text-muted">Budget used</span>
            <span className="text-ink">{percent}% · {c.budgetCredits} credits</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-pill bg-sand-deep" role="progressbar" aria-label="Budget used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-pill bg-gradient-to-r from-coral to-amber transition-all duration-500" style={{ width: `${Math.max(percent, 2)}%` }} />
          </div>
          <span className="mt-2 flex items-center justify-center gap-1 rounded-pill bg-teal px-4 py-2.5 text-label font-black text-white transition-colors group-hover:bg-teal-dark">
            Manage & metrics <span aria-hidden>→</span>
          </span>
        </div>
      </div>
    </Link>
  );
}

export function statusLabel(c: CampaignV2): string {
  if (c.status === 'DRAFT' && c.rejectionReason) return 'Rejected';
  return STATUS_LABEL[c.status ?? ''] ?? c.status ?? 'Unknown';
}

export function formatList(ids?: string[] | null): string {
  return (ids ?? []).map((f) => FORMAT_LABEL[f] ?? f).join(', ');
}

export function PartnerCampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignV2[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listCampaignsV2()
      .then(setCampaigns)
      .catch((caught) => { setError(caught instanceof ApiError ? caught.message : 'Unable to load campaigns'); setCampaigns([]); });
  }, []);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Campaigns"
        subtitle="Create ads, send them for review and follow their performance inside PetLife."
        action={<Link to="/partner/campaigns/new"><Button>New campaign</Button></Link>}
      />
      <ErrorMessage message={error} />
      {campaigns === null ? <LoadingState label="Loading campaigns…" /> : campaigns.length === 0 ? (
        <Card>
          <EmptyState
            title="No campaigns yet"
            description="Create your first sponsored card, promoted pin or Discover highlight — it goes live after a quick review."
            action={<Link to="/partner/campaigns/new"><Button>Create a campaign</Button></Link>}
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {campaigns.map((c) => <CampaignCard key={c.id} c={c} />)}
        </div>
      )}
    </div>
  );
}

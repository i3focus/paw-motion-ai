import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  endCampaign,
  getCampaign,
  getCampaignMetrics,
  pauseCampaign,
  resumeCampaign,
  submitCampaign,
  approveCampaign,
  updateCampaign,
  type CampaignMetrics,
  type CampaignV2,
} from '../api/partner';
import { Badge, Button, Card, ErrorMessage, LoadingState, SectionHeader, StatCard } from '../components/ui';
import { CampaignForm, draftBaseErrors, draftErrors, draftFromCampaign, draftToUpdate, useMediaUpload, type CampaignDraft } from './PartnerCampaignForm';
import { FORMAT_LABEL, formatList, STATUS_TONE, statusLabel } from './PartnerCampaignsPage';

const EDITABLE = new Set(['DRAFT', 'PAUSED']);

/** Client-side delivery diagnosis from fields the campaign detail already carries — answers
 * "why is my sponsored card not showing?" without any server round-trip or DB access. */
export function deliveryDiagnosis(c: CampaignV2): { serving: boolean; issues: string[] } {
  const issues: string[] = [];
  const now = Date.now();
  if (c.status === 'DRAFT') issues.push('Not submitted — a draft never serves. Submit it for review, then approve it.');
  if (c.status === 'IN_REVIEW') issues.push('Waiting for approval — use "Approve & go live" in the Lifecycle section below.');
  if (c.status === 'PAUSED') issues.push('Delivery is paused — resume it in the Lifecycle section below.');
  if (c.status === 'ENDED') issues.push('This campaign has ended.');
  if (c.startsAt && new Date(c.startsAt).getTime() > now) issues.push(`Scheduled start is in the future (${new Date(c.startsAt).toLocaleString()}).`);
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) issues.push('The end date has already passed.');
  if ((c.formats ?? []).length === 0) issues.push('No ad formats selected — the campaign has nowhere to appear.');
  if (!c.mediaUrl) issues.push('No media uploaded — required before serving.');
  // Legacy free-text species (typed before the canonical selector) match no pet and silently
  // zero the delivery — this is exactly how "PETS EM GERAL" hid a live campaign from every feed.
  const CANONICAL_SPECIES = ['DOG', 'CAT', 'BIRD', 'RABBIT', 'OTHER'];
  const invalidSpecies = (c.targetSpecies ?? []).filter((sp) => !CANONICAL_SPECIES.includes(sp.toUpperCase()));
  if (invalidSpecies.length > 0) {
    issues.push(`Species targeting "${invalidSpecies.join('", "')}" is not a pet species and matches no animal — edit the campaign and use the species chips (or leave empty for all pets).`);
  }
  const serving = c.status === 'ACTIVE' && issues.length === 0;
  return { serving, issues };
}

const SURFACE_HINT: Record<string, string> = {
  FEED_CARD: 'appears in the owners home timeline like a normal post',
  MAP_PIN: 'appears as a promoted pin on the map',
  DISCOVER_HIGHLIGHT: 'appears in the Discover tab',
  NEARBY_PROMO: 'appears in the "near you" sections',
  AI_RECOMMENDATION: 'can be recommended by the AI assistant',
};

export function PartnerCampaignDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [campaign, setCampaign] = useState<CampaignV2 | null>(null);
  const [metrics, setMetrics] = useState<CampaignMetrics | null>(null);
  const [draft, setDraft] = useState<CampaignDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>((location.state as { warning?: string } | null)?.warning ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const updateDraft = (d: CampaignDraft) => { setDraft(d); setDirty(true); };
  const { upload, uploading, uploadError } = useMediaUpload((patch) => setDraft((d) => (d ? { ...d, ...patch } : d)));

  const reload = useCallback(() => {
    getCampaign(id).then((c) => { setCampaign(c); setDraft(draftFromCampaign(c)); })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Unable to load campaign'));
    getCampaignMetrics(id).then(setMetrics).catch(() => setMetrics(null));
  }, [id]);

  useEffect(reload, [reload]);

  useEffect(() => {
    if (params.get('submit') === '1') {
      params.delete('submit');
      setParams(params, { replace: true });
      if (campaign?.status === 'DRAFT') doSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign]);

  async function save(andSubmit: boolean) {
    if (!draft) return;
    const errs = andSubmit ? draftErrors(draft) : draftBaseErrors(draft);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy('save');
    setError(null);
    try {
      const updated = await updateCampaign(id, draftToUpdate(draft, true));
      setCampaign(updated);
      setDraft(draftFromCampaign(updated));
      setDirty(false);
      if (andSubmit) {
        await doSubmit();
      } else {
        setNotice('Saved.');
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to save');
      setNotice(null);
    } finally {
      setBusy(null);
    }
  }

  async function doSubmit() {
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      const updated = await submitCampaign(id);
      setCampaign(updated);
      setDraft(draftFromCampaign(updated));
      setDirty(false);
      setNotice('Submitted — review the final content below and approve it to go live.');
    } catch (caught) {
      setError(caught instanceof ApiError
        ? caught.status === 402 ? `${caught.message} — buy more credits in Credits & Billing.` : caught.message
        : 'Unable to submit');
    } finally {
      setBusy(null);
    }
  }

  async function lifecycle(action: 'pause' | 'resume' | 'end' | 'approve') {
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      const updated = await (action === 'pause' ? pauseCampaign(id)
        : action === 'resume' ? resumeCampaign(id)
        : action === 'approve' ? approveCampaign(id)
        : endCampaign(id));
      setCampaign(updated);
      setDraft(draftFromCampaign(updated));
      if (action === 'end') setNotice('Campaign ended. Remaining budget was refunded.');
      if (action === 'approve') setNotice('Campaign approved and live.');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to update status');
    } finally {
      setBusy(null);
    }
  }

  if (error && !campaign) {
    return <Card><ErrorMessage message={error} /><Link to="/partner/campaigns"><Button variant="ghost" className="mt-4">Back to campaigns</Button></Link></Card>;
  }
  if (!campaign || !draft) return <LoadingState label="Loading campaign…" />;

  const editable = EDITABLE.has(campaign.status ?? '');
  const m = metrics;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={campaign.title ?? 'Campaign'}
        subtitle={`${formatList(campaign.formats)} · ${new Date(campaign.startsAt ?? '').toLocaleDateString()} → ${new Date(campaign.endsAt ?? '').toLocaleDateString()}`}
        action={<Badge tone={STATUS_TONE[campaign.status ?? ''] ?? 'neutral'}>{statusLabel(campaign)}</Badge>}
      />
      {campaign.rejectionReason ? (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-body text-danger">
          Rejected by review: {campaign.rejectionReason} — fix the issues and resubmit.
        </p>
      ) : null}
      {notice ? <p className="rounded-2xl bg-success-soft px-4 py-3 text-body text-success">{notice}</p> : null}
      <ErrorMessage message={error ?? uploadError} />

      {(() => {
        const diagnosis = deliveryDiagnosis(campaign);
        return diagnosis.serving ? (
          <div className="rounded-2xl bg-success-soft px-4 py-3 text-body text-success">
            <p className="font-extrabold">Serving now</p>
            <p className="mt-0.5 text-label">{(campaign.formats ?? []).map((f) => `${FORMAT_LABEL[f] ?? f} — ${SURFACE_HINT[f] ?? 'custom surface'}`).join(' · ')}. Owners nearby whose pets match the targeting will see it; a campaign never appears as the first card nor twice in a row.</p>
          </div>
        ) : (
          <div className="rounded-2xl bg-amber-soft px-4 py-3 text-body text-amber-ink">
            <p className="font-extrabold">Not serving{diagnosis.issues.length > 0 ? ` — ${diagnosis.issues.length} reason${diagnosis.issues.length > 1 ? 's' : ''}` : ''}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-label">
              {diagnosis.issues.map((issue) => <li key={issue}>{issue}</li>)}
            </ul>
          </div>
        );
      })()}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Impressions" value={m?.impressions ?? '—'} hint="times the ad was shown" />
        <StatCard label="Clicks" value={m?.clicks ?? '—'} hint={m ? `CTR ${((m.clickThroughRate ?? 0) * 100).toFixed(1)}%` : undefined} />
        <StatCard label="Bookings" value={m?.bookings ?? '—'} hint={m ? `${((m.bookingRate ?? 0) * 100).toFixed(1)}% of impressions` : undefined} />
        <StatCard label="Credits spent" value={m?.creditsSpent ?? '—'} hint={m?.costPerBooking != null ? `${m.costPerBooking.toFixed(1)} per booking` : m?.costPerClick != null ? `${m.costPerClick.toFixed(1)} per click` : undefined} />
      </div>

      <Card title={editable ? 'Edit campaign' : 'Campaign details'} description={editable ? 'Changes are allowed while the campaign is a draft or paused.' : 'A campaign in review, active or ended cannot be edited — pause an active campaign to change details.'}>
        {!editable && campaign.status === 'ACTIVE' ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-body text-amber-ink">
            <p className="max-w-md"><strong>Editing is locked while live.</strong> Pause delivery, save your changes, then resume — content changes go through review once more, so finish with "Approve & go live".</p>
            <Button variant="secondary" onClick={() => lifecycle('pause')} disabled={busy !== null}>
              {busy === 'pause' ? 'Pausing…' : 'Pause to edit'}
            </Button>
          </div>
        ) : null}
        {editable && campaign.status === 'PAUSED' ? (
          <p className="mb-4 rounded-2xl bg-amber-soft px-4 py-3 text-body text-amber-ink">
            <strong>Editable while paused.</strong> After saving, resume delivery — if the content changed, the campaign goes through review again and needs "Approve & go live" to serve.
          </p>
        ) : null}
        <fieldset disabled={!editable || busy !== null} className="disabled:opacity-70">
          <CampaignForm draft={draft} onChange={updateDraft} errors={errors} onMedia={upload} uploading={uploading} />
        </fieldset>
        {editable ? (
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => save(false)} disabled={busy !== null || uploading}>{busy === 'save' ? 'Saving…' : 'Save changes'}</Button>
            {campaign.status === 'DRAFT' ? (
              <Button variant="secondary" onClick={() => save(true)} disabled={busy !== null || uploading}>{busy === 'submit' ? 'Submitting…' : 'Save & submit for review'}</Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card title="Lifecycle" description="Review, delivery and budget controls.">
        <div className="flex flex-wrap items-center gap-3">
          {campaign.status === 'DRAFT' ? (
            <Button onClick={() => { if (dirty && !confirm('Submit discards unsaved edits — save them first using "Save & submit for review". Continue anyway?')) return; void doSubmit(); }} disabled={busy !== null}>
              {busy === 'submit' ? 'Submitting…' : 'Submit for review'}
            </Button>
          ) : null}
          {campaign.status === 'IN_REVIEW' ? (
            <Button onClick={() => lifecycle('approve')} disabled={busy !== null}>
              {busy === 'approve' ? 'Approving…' : 'Approve & go live'}
            </Button>
          ) : null}
          {campaign.status === 'ACTIVE' ? <Button variant="secondary" onClick={() => lifecycle('pause')} disabled={busy !== null}>Pause delivery</Button> : null}
          {campaign.status === 'PAUSED' ? <Button variant="secondary" onClick={() => lifecycle('resume')} disabled={busy !== null}>Resume delivery</Button> : null}
          {campaign.status !== 'ENDED' ? (
            <Button variant="ghost" onClick={() => { if (confirm('End this campaign? Unused budget is refunded.')) lifecycle('end'); }} disabled={busy !== null}>End campaign</Button>
          ) : (
            <p className="text-body text-muted">Ended{campaign.endReason ? ` · ${campaign.endReason.toLowerCase().replace('_', ' ')}` : ''} · {campaign.creditsRefunded} credits refunded</p>
          )}
          <Link to="/partner/campaigns" className="ml-auto"><Button variant="ghost">← All campaigns</Button></Link>
        </div>
      </Card>
    </div>
  );
}

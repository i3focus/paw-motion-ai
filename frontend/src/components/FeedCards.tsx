import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactionType } from '@petlife/design-tokens';
import { addComment, deletePost, getComments, react, recordAdEvent, unreact, updatePost, type Comment, type FeedCard, type PostContent } from '../api/petlife';
import { useAuth } from '../auth';
import { Avatar, Badge, BottomSheet, Button, ErrorMessage, Field, ReactionBar, TextArea, TextInput } from './ui';
import { BookingSheet } from './BookingSheet';
import { safeHref } from '../lib/validation';
import { PawIcon } from './petVisuals';

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  if (h < 24 * 7) return `${Math.floor(h / 24)}d ago`;
  // Beyond a week the absolute date is what makes the timeline ordering readable.
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function FeedHeader({ card }: { card: FeedCard }) {
  const a = card.author;
  if (!a) return null;
  const name = a.petName ?? a.ownerName ?? 'PetLife friend';
  const meta = [a.petSpecies && a.petName ? a.petSpecies : null, a.neighborhood ?? (a.ownerName !== name ? a.ownerName : null)].filter(Boolean).join(' · ');
  const when = timeAgo(card.publishedAt);
  const inner = (
    <div className="flex items-center gap-3">
      <Avatar name={name} imageUrl={a.petAvatarUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-extrabold text-ink">{name}</p>
        <p className="truncate text-caption text-muted">{meta}</p>
      </div>
      {when ? (
        <time dateTime={card.publishedAt ?? undefined} title={card.publishedAt ? new Date(card.publishedAt).toLocaleString() : undefined}
          className="shrink-0 text-caption font-bold text-muted">{when}</time>
      ) : null}
    </div>
  );
  return a.petId ? <Link to={`/app/pets/${a.petId}`} className="block">{inner}</Link> : inner;
}

function SponsoredFeedHeader({ card }: { card: FeedCard }) {
  const s = card.sponsored;
  if (!s) return null;
  const name = s.partnerName ?? 'PetLife partner';
  return (
    <div className="flex items-center gap-3">
      <Avatar name={name} imageUrl={s.partnerAvatarUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 truncate font-extrabold text-ink">
          <span className="truncate">{name}</span>
          {s.verified ? <span aria-label="Verified partner" title="Verified partner" className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-teal text-[10px] font-black text-white">✓</span> : null}
        </p>
        <p className="truncate text-caption font-bold text-muted">Sponsored</p>
      </div>
    </div>
  );
}

function MiniRoute() {
  return (
    <svg viewBox="0 0 200 80" aria-hidden="true" className="h-20 w-full rounded-lg bg-teal-light">
      <path d="M14 62 C 40 20, 70 74, 100 44 S 160 18, 186 40" fill="none" stroke="var(--color-teal)" strokeWidth="3" strokeDasharray="6 5" strokeLinecap="round" />
      <circle cx="14" cy="62" r="5" fill="var(--color-teal)" />
      <circle cx="186" cy="40" r="6" fill="var(--color-coral)" />
    </svg>
  );
}

type CommentNode = { comment: Comment; children: CommentNode[] };

function commentThreads(list: Comment[]): CommentNode[] {
  const nodes = new Map<string, CommentNode>();
  list.forEach((comment) => {
    if (comment.id) nodes.set(comment.id, { comment, children: [] });
  });
  const roots: CommentNode[] = [];
  list.forEach((comment) => {
    const node = (comment.id && nodes.get(comment.id)) || { comment, children: [] };
    const parent = comment.parentCommentId ? nodes.get(comment.parentCommentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

function CommentThread({ node, onReply }: { node: CommentNode; onReply: (comment: Comment) => void }) {
  const c = node.comment;
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 text-body">
        <Avatar name={c.ownerName ?? '?'} imageUrl={c.ownerAvatarUrl} size="sm" className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <p className="break-words"><span className="font-extrabold text-ink">{c.ownerName ?? 'PetLife friend'}</span> <span className="text-muted">{c.body}</span></p>
          <button type="button" onClick={() => onReply(c)} className="mt-1 text-caption font-extrabold text-teal hover:underline">Reply</button>
        </div>
      </div>
      {node.children.length > 0 ? (
        <div className="ml-5 space-y-2 border-l-2 border-line pl-3">
          {node.children.map((child) => <CommentThread key={child.comment.id} node={child} onReply={onReply} />)}
        </div>
      ) : null}
    </div>
  );
}

function EditPostSheet({ open, post, onClose, onSaved }: { open: boolean; post: PostContent; onClose: () => void; onSaved: (post: PostContent) => void }) {
  const [caption, setCaption] = useState(post.caption ?? '');
  const [placeName, setPlaceName] = useState(post.placeName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCaption(post.caption ?? '');
    setPlaceName(post.placeName ?? '');
    setError(null);
    setBusy(false);
  }, [open, post.postId, post.caption, post.placeName]);

  const hasMedia = (post.media ?? []).length > 0;
  const canSave = Boolean(post.postId) && (hasMedia || caption.trim().length > 0);

  async function save() {
    if (!post.postId || !canSave || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updatePost(post.postId, {
        caption: caption.trim(),
        placeName: placeName.trim(),
        mediaIds: (post.media ?? []).flatMap((m) => (m.id ? [m.id] : [])),
        taggedPetIds: post.taggedPetIds ?? [],
      });
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the post');
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} title="Edit post" onClose={onClose} placement="center">
      <div className="space-y-4">
        <Field label="Caption" hint={`${caption.length}/200`}>
          <TextArea rows={4} maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What did your pet do today?" />
        </Field>
        <TextInput label="Place (optional)" maxLength={160} value={placeName} onChange={(e) => setPlaceName(e.target.value)} placeholder="Add a place" />
        <p className="text-caption text-muted">Photos and tagged pets are kept unchanged.</p>
        <ErrorMessage message={error} />
        <div className="flex gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button onClick={save} disabled={!canSave || busy} className="flex-1">{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </div>
    </BottomSheet>
  );
}

export function FeedItemCard({ card, onDeleted }: { card: FeedCard; onDeleted?: (feedItemId: string) => void }) {
  const sponsored = card.type === 'SPONSORED';
  const { owner } = useAuth();
  const [reactions, setReactions] = useState(card.reactions ?? null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [commentCount, setCommentCount] = useState(card.commentCount ?? 0);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [postState, setPostState] = useState(card.post ?? null);
  const [editOpen, setEditOpen] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const adLoggedFor = useRef<string | null>(null);

  useEffect(() => {
    setPostState(card.post ?? null);
  }, [card.post]);

  useEffect(() => {
    const campaignId = card.sponsored?.campaignId;
    if (sponsored && campaignId && adLoggedFor.current !== campaignId) {
      adLoggedFor.current = campaignId;
      recordAdEvent(campaignId, 'IMPRESSION').catch(() => {});
    }
  }, [sponsored, card.sponsored?.campaignId]);

  const counts = useMemo(() => ({
    PAW: reactions?.counts?.PAW ?? 0,
    LAUGH: reactions?.counts?.LAUGH ?? 0,
    HEART: reactions?.counts?.HEART ?? 0,
  }), [reactions]);
  const threads = useMemo(() => commentThreads(comments ?? []), [comments]);

  async function onReact(type: ReactionType) {
    const id = card.id;
    if (!id) return;
    try {
      if (reactions?.viewerReaction === type) setReactions(await unreact(id));
      else setReactions(await react(id, type));
    } catch { /* keep prior state */ }
  }

  async function toggleComments() {
    if (!showComments && comments === null && card.id) {
      const page = await getComments(card.id).catch(() => null);
      setComments(page?.items ?? []);
    }
    setShowComments(!showComments);
  }

  async function submitComment() {
    const body = commentText.trim();
    if (!body || !card.id) return;
    const created = await addComment(card.id, body, replyTo?.id ?? undefined).catch(() => null);
    if (created) {
      setComments((c) => [...(c ?? []), created]);
      setCommentCount((n) => n + 1);
      setCommentText('');
      setReplyTo(null);
    }
  }

  async function removePost() {
    const postId = postState?.postId;
    if (!postId || postBusy || !window.confirm('Delete this post? This cannot be undone.')) return;
    setPostBusy(true);
    setPostError(null);
    try {
      await deletePost(postId);
      setRemoved(true);
      if (card.id) onDeleted?.(card.id);
    } catch (e) {
      setPostError(e instanceof Error ? e.message : 'Could not delete the post');
    } finally {
      setPostBusy(false);
    }
  }

  const s = card.sponsored;
  const act = card.activity;
  const ach = card.achievement;
  const post = postState;
  const ownPost = card.type === 'POST' && Boolean(post?.postId) && card.author?.ownerId === owner?.id;

  if (removed) return null;

  return (
    <article className="pl-card">
      <div className="flex items-start gap-2 px-5 pt-4">
        <div className="min-w-0 flex-1">{sponsored ? <SponsoredFeedHeader card={card} /> : <FeedHeader card={card} />}</div>
        {ownPost ? (
          <div className="flex shrink-0 gap-1 pt-1">
            <button type="button" onClick={() => setEditOpen(true)} className="min-h-9 rounded-pill px-3 text-caption font-extrabold text-teal hover:bg-teal-light">Edit</button>
            <button type="button" onClick={() => void removePost()} disabled={postBusy} className="min-h-9 rounded-pill px-3 text-caption font-extrabold text-danger hover:bg-danger-soft disabled:opacity-50">
              {postBusy ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        ) : null}
      </div>
      {postError ? <div className="px-5 pt-2"><ErrorMessage message={postError} /></div> : null}

      {post?.media && post.media.length > 0 ? (
        <div className={`mx-4 mt-3 grid gap-2 rounded-card border-2 border-line bg-sand/50 p-2 ${post.media.length > 1 ? 'grid-cols-2' : ''}`}>
          {post.media.map((m) => (
            <div key={m.id} className="relative overflow-hidden rounded-card shadow-card">
              <img src={m.url ?? undefined} alt={post.caption ?? 'Post photo'} className="h-64 w-full object-cover" style={{ filter: 'saturate(1.08) contrast(1.03) brightness(1.01)' }} loading="lazy" />
              <img src="/favicon.svg" alt="" aria-hidden className="pointer-events-none absolute bottom-2 right-2 h-7 w-7 opacity-40 drop-shadow" />
            </div>
          ))}
        </div>
      ) : null}
      {sponsored && s?.mediaUrl ? (
        <div className="mx-4 mt-3 rounded-card border-2 border-line bg-sand/50 p-2">
          <div className="overflow-hidden rounded-card shadow-card">
            <img src={s.mediaUrl} alt={s.title ?? 'Sponsored'} className="h-64 w-full object-cover" style={{ filter: 'saturate(1.08) contrast(1.03) brightness(1.01)' }} loading="lazy" />
          </div>
        </div>
      ) : null}

      <div className="space-y-3 px-5 py-4">
        {ach ? (
          <div className="flex items-center gap-4 rounded-lg bg-amber-soft p-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-amber text-2xl text-amber-ink" aria-hidden="true">{ach.emoji ?? '🏅'}</span>
            <div>
              <p className="font-extrabold text-ink">{ach.name ?? 'New badge earned!'}</p>
              <p className="break-words text-body text-muted">{ach.description}</p>
            </div>
          </div>
        ) : null}

        {act ? (
          <div className="space-y-2 rounded-lg bg-sand p-4">
            <div className="flex items-center justify-between">
              <Badge tone="accent">{act.type?.replace('_', ' ') ?? 'Activity'}</Badge>
              <span className="text-caption font-extrabold text-coral-ink">🔥 {timeAgo(act.startedAt)}</span>
            </div>
            <MiniRoute />
            <div className="flex gap-4 text-label font-bold text-teal">
              <span>{Math.round((act.durationSeconds ?? 0) / 60)} min</span>
              {act.distanceMeters ? <span>{(act.distanceMeters / 1000).toFixed(1)} km</span> : null}
            </div>
            {act.notes ? <p className="text-body text-muted">{act.notes}</p> : null}
          </div>
        ) : null}

        {sponsored ? (
          <>
            <p className="break-words text-body font-extrabold text-ink">{s?.title}</p>
            <p className="break-words text-body text-muted">{s?.description}</p>
            {s?.ctaLabel && s?.ctaType === 'BOOKING' && s?.serviceId ? (
              <button type="button"
                onClick={() => { if (s.campaignId) recordAdEvent(s.campaignId, 'CLICK').catch(() => {}); setBookingOpen(true); }}
                className="inline-flex min-h-11 items-center rounded-pill bg-coral px-5 text-label font-black text-coral-ink shadow-coral">
                {s.ctaLabel}
              </button>
            ) : s?.ctaLabel && safeHref(s.ctaUrl) ? (
              <a href={safeHref(s.ctaUrl)!} target="_blank" rel="noreferrer"
                onClick={() => s?.campaignId && recordAdEvent(s.campaignId, 'CLICK').catch(() => {})}
                className="inline-flex min-h-11 items-center rounded-pill bg-coral px-5 text-label font-black text-coral-ink shadow-coral">
                {s.ctaLabel}
              </a>
            ) : null}
          </>
        ) : null}

        {post?.caption ? <p className="break-words text-body text-ink">{post.caption}</p> : null}
        {post?.placeName ? <p className="break-words text-label font-bold text-muted">📍 {post.placeName}</p> : null}

        {!sponsored ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <ReactionBar counts={counts} selected={(reactions?.viewerReaction ?? null) as ReactionType | null} onReact={onReact} />
            <button type="button" onClick={toggleComments} className="min-h-11 rounded-pill px-3 text-label font-extrabold text-teal hover:bg-teal-light">
              {commentCount > 0 ? `${commentCount} comments` : 'Comment'}
            </button>
          </div>
        ) : null}

        {showComments ? (
          <div className="space-y-3 border-t border-line pt-3">
            {threads.map((node) => <CommentThread key={node.comment.id} node={node} onReply={setReplyTo} />)}
            {comments === null ? <p className="text-label text-muted">Loading…</p> : null}
            {replyTo ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-teal-light px-3 py-2 text-caption font-bold text-teal">
                <span className="min-w-0 truncate">Replying to {replyTo.ownerName ?? 'comment'}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="shrink-0 font-extrabold hover:underline">Cancel</button>
              </div>
            ) : null}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void submitComment(); }}>
              <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'} aria-label={replyTo ? 'Write a reply' : 'Write a comment'}
                className="min-h-11 flex-1 rounded-pill border-2 border-line bg-white px-4 text-body text-ink outline-none focus:border-teal" />
              <button type="submit" disabled={!commentText.trim()} className="min-h-11 rounded-pill bg-teal px-4 text-label font-extrabold text-white disabled:opacity-50">Send</button>
            </form>
          </div>
        ) : null}
      </div>
      {s?.ctaType === 'BOOKING' && s?.serviceId ? (
        <BookingSheet
          open={bookingOpen}
          onClose={() => setBookingOpen(false)}
          serviceId={s.serviceId}
          partnerName={s.partnerName}
          campaignId={s.campaignId}
        />
      ) : null}
      {post ? <EditPostSheet open={editOpen} post={post} onClose={() => setEditOpen(false)} onSaved={setPostState} /> : null}
    </article>
  );
}

export function EmptyFeed() {
  return (
    <div className="pl-card-sand flex flex-col items-center p-10 text-center">
      <PawIcon className="h-12 w-12 text-teal" />
      <h2 className="mt-4 text-title">The park is quiet… for now</h2>
      <p className="mt-2 max-w-sm text-body text-muted">Follow other pets in your neighborhood, share a moment, and your feed will fill up with tails, trails and trophies.</p>
    </div>
  );
}

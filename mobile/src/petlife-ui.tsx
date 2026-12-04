import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { ReactionType } from '@petlife/design-tokens';
import { addComment, createBooking, deletePost, getComments, react, recordAdEvent, unreact, updatePost, type Comment, type FeedCard, type PostContent } from './api/petlife';
import { listPets, resolveApiUrl } from './api/client';
import { useAuth } from './auth';
import { themedStyles, colors, fonts, fontSize, radius, shadow } from './theme';
import { safeHttpUrl } from './validation';
import { Badge, Button, ErrorText, Field, Input, ReactionBar } from './components';

export function Avatar({ name, imageUrl, size = 44 }: { name: string; imageUrl?: string | null; size?: number }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase() || 'PL';
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (imageUrl) return <Image source={{ uri: resolveApiUrl(imageUrl) }} style={[style, s.avatarImg]} accessibilityLabel={name} />;
  return <View style={[style, s.avatar]} accessibilityLabel={name}><Text style={[s.avatarText, { fontSize: size * 0.34 }]}>{initials}</Text></View>;
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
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

export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
        <View style={s.sheet}>
          <View style={s.grabber} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close sheet" style={s.sheetX}><Text style={s.sheetXText}>×</Text></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function FeedHeader({ card }: { card: FeedCard }) {
  const router = useRouter();
  const a = card.author;
  if (!a) return null;
  const name = a.petName ?? a.ownerName ?? 'PetLife friend';
  const meta = [a.petSpecies && a.petName ? a.petSpecies : null, a.neighborhood ?? (a.ownerName !== name ? a.ownerName : null)].filter(Boolean).join(' · ');
  const when = timeAgo(card.publishedAt);
  const inner = (
    <View style={s.headRow}>
      <Avatar name={name} imageUrl={a.petAvatarUrl} size={40} />
      <View style={s.headText}>
        <Text style={s.headName} numberOfLines={1}>{name}</Text>
        <Text style={s.headMeta} numberOfLines={1}>{meta}</Text>
      </View>
      {when ? <Text style={s.headWhen} numberOfLines={1} accessibilityLabel={`Posted ${when}`}>{when}</Text> : null}
    </View>
  );
  return a.petId ? <Pressable onPress={() => router.push(`/pet/${a.petId}`)}>{inner}</Pressable> : inner;
}

function SponsoredFeedHeader({ card }: { card: FeedCard }) {
  const sp = card.sponsored;
  if (!sp) return null;
  const name = sp.partnerName ?? 'PetLife partner';
  return (
    <View style={s.headRow}>
      <Avatar name={name} imageUrl={sp.partnerAvatarUrl} size={40} />
      <View style={s.headText}>
        <View style={s.sponsoredNameRow}>
          <Text style={s.headName} numberOfLines={1}>{name}</Text>
          {sp.verified ? <Text style={s.verifiedMark} accessibilityLabel="Verified partner">✓</Text> : null}
        </View>
        <Text style={s.headMeta}>Sponsored</Text>
      </View>
    </View>
  );
}

function MiniRoute() {
  return (
    <View style={s.routeBox}>
      <View style={[s.routeDot, { left: 8, bottom: 12 }]} />
      <View style={[s.routeLine, { transform: [{ rotate: '-14deg' }] }]} />
      <View style={[s.routeDot, s.routeDotEnd, { right: 8, top: 10 }]} />
    </View>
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

function CommentThread({ node, depth, onReply }: { node: CommentNode; depth: number; onReply: (comment: Comment) => void }) {
  const c = node.comment;
  return (
    <View style={depth > 0 ? s.replyThread : undefined}>
      <View style={s.commentRow}>
        <Avatar name={c.ownerName ?? '?'} imageUrl={c.ownerAvatarUrl} size={28} />
        <View style={s.flex1}>
          <Text style={s.commentText}><Text style={s.commentName}>{c.ownerName ?? 'PetLife friend'}</Text> {c.body}</Text>
          <Pressable onPress={() => onReply(c)} accessibilityRole="button" accessibilityLabel={`Reply to ${c.ownerName ?? 'comment'}`} style={s.replyButton}>
            <Text style={s.replyLink}>Reply</Text>
          </Pressable>
        </View>
      </View>
      {node.children.map((child) => <CommentThread key={child.comment.id} node={child} depth={depth + 1} onReply={onReply} />)}
    </View>
  );
}

function EditPostSheet({ visible, post, onClose, onSaved }: { visible: boolean; post: PostContent; onClose: () => void; onSaved: (post: PostContent) => void }) {
  const [caption, setCaption] = useState(post.caption ?? '');
  const [placeName, setPlaceName] = useState(post.placeName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setCaption(post.caption ?? '');
    setPlaceName(post.placeName ?? '');
    setError(null);
    setBusy(false);
  }, [visible, post.postId, post.caption, post.placeName]);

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
    <Sheet visible={visible} title="Edit post" onClose={onClose}>
      <Field label={`Caption  ${caption.length}/200`}>
        <Input value={caption} onChangeText={(v) => setCaption(v.slice(0, 200))} placeholder="What did your pet do today?" multiline style={s.editCaption} />
      </Field>
      <Field label="Place (optional)">
        <Input value={placeName} onChangeText={(v) => setPlaceName(v.slice(0, 160))} placeholder="Add a place" />
      </Field>
      <Text style={s.muted}>Photos and tagged pets are kept unchanged.</Text>
      <View style={s.editGap} />
      <ErrorText message={error} />
      <View style={s.editActions}>
        <View style={s.flex1}><Button label="Cancel" variant="ghost" onPress={onClose} /></View>
        <View style={s.flex1}><Button label={busy ? 'Saving…' : 'Save changes'} disabled={!canSave || busy} onPress={() => void save()} /></View>
      </View>
    </Sheet>
  );
}

export function FeedItemCard({ card, onDeleted }: { card: FeedCard; onDeleted?: (feedItemId: string) => void }) {
  const sponsored = card.type === 'SPONSORED';
  const { owner } = useAuth();
  const [reactions, setReactions] = useState(card.reactions ?? null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [commentCount, setCommentCount] = useState(card.commentCount ?? 0);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [open, setOpen] = useState(false);
  const [postState, setPostState] = useState(card.post ?? null);
  const [editOpen, setEditOpen] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingDone, setBookingDone] = useState(false);
  const [sponsoredError, setSponsoredError] = useState<string | null>(null);
  const adLogged = useRef(false);

  useEffect(() => {
    setPostState(card.post ?? null);
  }, [card.post]);

  useEffect(() => {
    if (sponsored && card.sponsored?.campaignId && !adLogged.current) {
      adLogged.current = true;
      recordAdEvent(card.sponsored.campaignId, 'IMPRESSION').catch(() => {});
    }
  }, [sponsored, card.sponsored?.campaignId]);

  useEffect(() => {
    setReactions(card.reactions ?? null);
    setCommentCount(card.commentCount ?? 0);
  }, [card.reactions, card.commentCount]);

  const counts = useMemo(() => ({
    PAW: reactions?.counts?.PAW ?? 0,
    LAUGH: reactions?.counts?.LAUGH ?? 0,
    HEART: reactions?.counts?.HEART ?? 0,
  }), [reactions]);
  const threads = useMemo(() => commentThreads(comments ?? []), [comments]);

  async function onReact(type: ReactionType) {
    if (!card.id) return;
    try {
      setReactions(reactions?.viewerReaction === type ? await unreact(card.id) : await react(card.id, type));
    } catch { /* keep prior state */ }
  }

  async function toggleComments() {
    if (!open && comments === null && card.id) {
      const page = await getComments(card.id).catch(() => null);
      setComments(page?.items ?? []);
    }
    setOpen(!open);
  }

  const [commentBusy, setCommentBusy] = useState(false);
  async function submitComment() {
    const body = draft.trim();
    if (!body || !card.id || commentBusy) return;
    setCommentBusy(true);
    const created = await addComment(card.id, body, replyTo?.id ?? undefined).catch(() => null);
    if (created) {
      setComments((c) => [...(c ?? []), created]);
      setCommentCount((n) => n + 1);
      setDraft('');
      setReplyTo(null);
    }
    setCommentBusy(false);
  }

  async function removePost() {
    const postId = postState?.postId;
    if (!postId || postBusy) return;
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

  async function openSponsoredAction() {
    if (!sp) return;
    setSponsoredError(null);
    if (sp.campaignId) recordAdEvent(sp.campaignId, 'CLICK').catch(() => {});
    if (sp.ctaType === 'BOOKING' && sp.serviceId) {
      if (bookingBusy || bookingDone) return;
      setBookingBusy(true);
      try {
        const pets = await listPets();
        const petId = pets[0]?.id;
        if (!petId) {
          setSponsoredError('Add a pet first to request this booking.');
          return;
        }
        const startsAt = new Date();
        startsAt.setDate(startsAt.getDate() + 1);
        startsAt.setHours(10, 0, 0, 0);
        await createBooking({ serviceId: sp.serviceId, petId, startsAt: startsAt.toISOString() });
        setBookingDone(true);
      } catch (e) {
        setSponsoredError(e instanceof Error ? e.message : 'Could not request the booking');
      } finally {
        setBookingBusy(false);
      }
      return;
    }
    const href = safeHttpUrl(sp.ctaUrl);
    if (href) Linking.openURL(href).catch(() => setSponsoredError('Could not open the offer link'));
  }

  function confirmRemovePost() {
    if (!postState?.postId || postBusy) return;
    Alert.alert('Delete post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removePost() },
    ]);
  }

  const sp = card.sponsored;
  const act = card.activity;
  const ach = card.achievement;
  const post = postState;
  const ownPost = card.type === 'POST' && Boolean(post?.postId) && card.author?.ownerId === owner?.id;

  if (removed) return null;

  return (
    <View style={s.card}>
      <View style={s.cardPad}>
        <View style={s.headWithActions}>
          <View style={s.flex1}>{sponsored ? <SponsoredFeedHeader card={card} /> : <FeedHeader card={card} />}</View>
          {ownPost ? (
            <View style={s.postActions}>
              <Pressable onPress={() => setEditOpen(true)} accessibilityRole="button" accessibilityLabel="Edit post" style={s.postActionBtn}>
                <Text style={s.postActionText}>Edit</Text>
              </Pressable>
              <Pressable onPress={confirmRemovePost} disabled={postBusy} accessibilityRole="button" accessibilityLabel="Delete post" style={s.postActionBtn}>
                <Text style={s.postDeleteText}>{postBusy ? 'Deleting…' : 'Delete'}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
        <ErrorText message={postError} />
      </View>

      {post?.media && post.media.length > 0 ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {post.media.map((m, i) => <Image key={m.id ?? i} source={{ uri: resolveApiUrl(m.url) }} style={s.media} accessibilityLabel={post.caption ?? 'Post photo'} />)}
        </ScrollView>
      ) : null}
      {sponsored && sp?.mediaUrl ? <Image source={{ uri: resolveApiUrl(sp.mediaUrl) }} style={s.media} accessibilityLabel={sp.title ?? 'Sponsored'} /> : null}

      <View style={s.cardPad}>
        {ach ? (
          <View style={s.achBox}>
            <Text style={s.achEmoji}>{ach.emoji ?? '🏅'}</Text>
            <View style={s.flex1}>
              <Text style={s.achName}>{ach.name ?? 'New badge earned!'}</Text>
              <Text style={s.achDesc}>{ach.description}</Text>
            </View>
          </View>
        ) : null}

        {act ? (
          <View style={s.actBox}>
            <View style={s.rowBetween}>
              <Badge label={act.type?.replace('_', ' ') ?? 'Activity'} tone="accent" />
              <Text style={s.streak}>🔥 {timeAgo(act.startedAt)}</Text>
            </View>
            <MiniRoute />
            <View style={s.actStats}>
              <Text style={s.actStat}>{Math.round((act.durationSeconds ?? 0) / 60)} min</Text>
              {act.distanceMeters ? <Text style={s.actStat}>{(act.distanceMeters / 1000).toFixed(1)} km</Text> : null}
            </View>
            {act.notes ? <Text style={s.actNotes}>{act.notes}</Text> : null}
          </View>
        ) : null}

        {sponsored ? (
          <View>
            <Text style={s.sponsoredTitle}>{sp?.title}</Text>
            <Text style={s.sponsoredDesc}>{sp?.description}</Text>
            {sp?.ctaLabel ? (
              <Pressable style={[s.cta, (bookingBusy || bookingDone) && s.ctaDisabled]} disabled={bookingBusy || bookingDone} onPress={() => { openSponsoredAction().catch(() => {}); }}>
                <Text style={s.ctaText}>{bookingDone ? 'Booking requested ✓' : bookingBusy ? 'Requesting…' : sp.ctaLabel}</Text>
              </Pressable>
            ) : null}
            <ErrorText message={sponsoredError} />
          </View>
        ) : null}

        {post?.caption ? <Text style={s.caption}>{post.caption}</Text> : null}
        {post?.placeName ? <Text style={s.place}>📍 {post.placeName}</Text> : null}

        {!sponsored ? (
          <View style={s.reactionsRow}>
            <ReactionBar counts={counts} selected={(reactions?.viewerReaction ?? null) as ReactionType | null} onReact={onReact} />
            <Pressable onPress={toggleComments} accessibilityRole="button" accessibilityLabel={`${commentCount} comments`} style={s.commentBtn}>
              <Text style={s.commentBtnText}>{commentCount > 0 ? `💬 ${commentCount}` : '💬'}</Text>
            </Pressable>
          </View>
        ) : null}

        {open ? (
          <View style={s.comments}>
            {threads.map((node) => <CommentThread key={node.comment.id} node={node} depth={0} onReply={setReplyTo} />)}
            {comments === null ? <Text style={s.muted}>Loading…</Text> : null}
            {replyTo ? (
              <View style={s.replyingBox}>
                <Text style={s.replyingText} numberOfLines={1}>Replying to {replyTo.ownerName ?? 'comment'}</Text>
                <Pressable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel="Cancel reply"><Text style={s.replyCancel}>Cancel</Text></Pressable>
              </View>
            ) : null}
            <View style={s.commentForm}>
              <Input value={draft} onChangeText={setDraft} placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'} style={s.commentInput} />
              <Button label="Send" variant="secondary" onPress={submitComment} disabled={!draft.trim()} />
            </View>
          </View>
        ) : null}
      </View>
      {post ? <EditPostSheet visible={editOpen} post={post} onClose={() => setEditOpen(false)} onSaved={setPostState} /> : null}
    </View>
  );
}

const s = themedStyles((colors) => StyleSheet.create({
  flex1: { flex: 1 },
  avatar: { backgroundColor: colors.tealLight, alignItems: 'center', justifyContent: 'center' },
  avatarImg: { backgroundColor: colors.sandDeep },
  avatarText: { color: colors.teal, fontFamily: fonts.w900 },
  scrim: { flex: 1, backgroundColor: 'rgba(9, 63, 63, 0.45)' },
  sheetWrap: { justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.cream, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 34, maxHeight: '88%' },
  grabber: { alignSelf: 'center', width: 48, height: 6, borderRadius: 3, backgroundColor: colors.sandDeep, marginBottom: 14 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sheetTitle: { color: colors.tealDark, fontSize: fontSize.title, fontFamily: fonts.w900 },
  sheetX: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  sheetXText: { fontSize: 22, color: colors.teal, fontFamily: fonts.w900, marginTop: -2 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, ...shadow.card, overflow: 'hidden', marginBottom: 14 },
  cardPad: { paddingHorizontal: 16, paddingVertical: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headText: { flex: 1, minWidth: 0 },
  headName: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900 },
  headMeta: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w700, marginTop: 1 },
  headWhen: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w800, flexShrink: 0, marginLeft: 4 },
  media: { width: 340, height: 260, backgroundColor: colors.sand },
  sponsoredNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  verifiedMark: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.teal, color: colors.white, fontSize: 10, lineHeight: 16, textAlign: 'center', fontFamily: fonts.w900, overflow: 'hidden' },
  sponsoredTitle: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900, marginTop: 6 },
  sponsoredDesc: { color: colors.muted, fontSize: fontSize.body, fontFamily: fonts.w600, marginTop: 4 },
  cta: { alignSelf: 'flex-start', backgroundColor: colors.coral, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 10, marginTop: 10, ...shadow.coral },
  ctaText: { color: colors.coralInk, fontSize: fontSize.label, fontFamily: fonts.w900 },
  ctaDisabled: { opacity: 0.65 },
  achBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.amberSoft, borderRadius: radius.md, padding: 14 },
  achEmoji: { fontSize: 30 },
  achName: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900 },
  achDesc: { color: colors.muted, fontSize: fontSize.body, fontFamily: fonts.w600, marginTop: 2 },
  actBox: { backgroundColor: colors.sand, borderRadius: radius.md, padding: 12, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streak: { color: colors.coralInk, fontSize: fontSize.caption, fontFamily: fonts.w900 },
  routeBox: { height: 64, borderRadius: radius.sm, backgroundColor: colors.tealLight, overflow: 'hidden' },
  routeDot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: colors.teal },
  routeDotEnd: { backgroundColor: colors.coral },
  routeLine: { position: 'absolute', left: 20, right: 20, top: 32, height: 3, borderRadius: 2, backgroundColor: colors.teal, opacity: 0.5 },
  actStats: { flexDirection: 'row', gap: 14 },
  actStat: { color: colors.teal, fontSize: fontSize.label, fontFamily: fonts.w800 },
  actNotes: { color: colors.muted, fontSize: fontSize.body, fontFamily: fonts.w600 },
  caption: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w600, marginTop: 10 },
  place: { color: colors.muted, fontSize: fontSize.label, fontFamily: fonts.w800, marginTop: 6 },
  reactionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopColor: colors.line, borderTopWidth: 1, marginTop: 12, paddingTop: 10 },
  commentBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  commentBtnText: { fontSize: fontSize.body },
  comments: { borderTopColor: colors.line, borderTopWidth: 1, marginTop: 8, paddingTop: 10, gap: 10 },
  commentRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  commentText: { color: colors.muted, fontSize: fontSize.body, fontFamily: fonts.w600, flex: 1 },
  commentName: { color: colors.ink, fontFamily: fonts.w900 },
  commentForm: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  commentInput: { flex: 1, marginBottom: 0 },
  replyThread: { marginLeft: 18, borderLeftColor: colors.line, borderLeftWidth: 2, paddingLeft: 10, marginTop: 8, gap: 8 },
  replyButton: { alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' },
  replyLink: { color: colors.teal, fontSize: fontSize.caption, fontFamily: fonts.w900 },
  replyingBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: colors.tealLight, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8 },
  replyingText: { color: colors.teal, fontSize: fontSize.caption, fontFamily: fonts.w800, flex: 1 },
  replyCancel: { color: colors.teal, fontSize: fontSize.caption, fontFamily: fonts.w900 },
  headWithActions: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  postActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  postActionBtn: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 7 },
  postActionText: { color: colors.teal, fontSize: fontSize.caption, fontFamily: fonts.w900 },
  postDeleteText: { color: colors.danger, fontSize: fontSize.caption, fontFamily: fonts.w900 },
  editCaption: { minHeight: 110, textAlignVertical: 'top' },
  editGap: { height: 12 },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  muted: { color: colors.muted, fontSize: fontSize.label, fontFamily: fonts.w700 },
}))

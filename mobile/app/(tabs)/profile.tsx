import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth';
import { createPet, listPets, updateMyLocation, updateProfile } from '../../src/api/client';
import { uploadMedia } from '../../src/api/petlife';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { getNotificationPreferences, getUnreadCount, updateNotificationPreferences, type NotificationPreferences } from '../../src/api/petlife';
import type { Pet } from '../../src/types';
import { Avatar, Sheet } from '../../src/petlife-ui';
import { PetAvatar } from '../../src/petVisuals';
import { PetFormSheet } from '../../src/pet-form';
import { Badge, Button, Card, ErrorText, Field, Input, LoadingState } from '../../src/components';
import { useThemeMode, themedStyles, colors, fonts, fontSize, radius, shadow } from '../../src/theme';

const PREFS: { key: keyof NotificationPreferences; label: string; hint: string }[] = [
  { key: 'healthReminders', label: 'Health reminders', hint: 'Vaccines and vet visits coming due' },
  { key: 'lostPets', label: 'Lost pets nearby', hint: 'Alerts within your area' },
  { key: 'playdates', label: 'Playdates', hint: 'Invites and responses' },
  { key: 'social', label: 'Social', hint: 'Reactions, comments, follows, badges' },
  { key: 'bookings', label: 'Bookings', hint: 'Reservation updates from partners' },
];

export default function ProfileScreen() {
  const { mode, toggle } = useThemeMode();
  const { owner, logout, refreshProfile } = useAuth();
  const router = useRouter();
  const [pets, setPets] = useState<Pet[] | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [unread, setUnread] = useState(0);
  const [sheet, setSheet] = useState<'none' | 'pet' | 'edit'>('none');
  const params = useLocalSearchParams<{ addPet?: string }>();
  useEffect(() => { if (params.addPet === '1') setSheet('pet'); }, [params.addPet]);
  const [name, setName] = useState(owner?.displayName ?? '');
  const [bio, setBio] = useState(owner?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(owner?.avatarUrl ?? '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function shareLocationForMap() {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await updateMyLocation(pos.coords.latitude, pos.coords.longitude);
    } catch {
      // Location sharing is optional — never block pet registration.
    }
  }

  async function pickOwnerPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Photo library access is needed to pick a picture');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false, allowsEditing: true, aspect: [1, 1] });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setPhotoBusy(true);
    setError(null);
    try {
      const media = await uploadMedia(asset);
      setAvatarUrl(media.url ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload the photo');
    } finally {
      setPhotoBusy(false);
    }
  }

  function openEdit() {
    setName(owner?.displayName ?? '');
    setBio(owner?.bio ?? '');
    setAvatarUrl(owner?.avatarUrl ?? '');
    setError(null);
    setSheet('edit');
  }

  useFocusEffect(useCallback(() => {
    listPets().then(setPets).catch(() => setPets([]));
    getUnreadCount().then((c) => setUnread(c.unread)).catch(() => setUnread(0));
  }, []));
  useEffect(() => { getNotificationPreferences().then(setPrefs).catch(() => setPrefs({})); }, []);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Pressable onPress={toggle} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, marginBottom: 12, borderRadius: 16, backgroundColor: colors.sand }}>
        <Text style={{ color: colors.ink, fontFamily: fonts.w800, fontSize: 15 }}>Appearance</Text>
        <Text style={{ fontSize: 18 }}>{mode === 'dark' ? '☀️ Light' : '🌙 Dark'}</Text>
      </Pressable>
      <Card>
        <View style={s.headRow}>
          <Avatar name={owner?.displayName ?? '?'} imageUrl={owner?.avatarUrl} size={64} />
          <View style={s.flex1}>
            <Text style={s.name} accessibilityRole="header">{owner?.displayName}</Text>
            <Text style={s.meta}>{owner?.email}</Text>
          </View>
          <Button label="Edit" variant="outline" onPress={openEdit} />
        </View>
      </Card>

      <Pressable style={s.notifBtn} onPress={() => router.push('/notifications')}>
        <Text style={s.notifText}>🔔 Notifications</Text>
        {unread > 0 ? <Badge label={`${unread} new`} tone="accent" /> : <Text style={s.notifChevron}>›</Text>}
      </Pressable>
      <Pressable style={s.notifBtn} onPress={() => router.push('/discover')}>
        <Text style={s.notifText}>🧭 Discover</Text>
        <Text style={s.notifChevron}>›</Text>
      </Pressable>

      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>My pets</Text>
        <Button label="+ Add" variant="secondary" onPress={() => setSheet('pet')} />
      </View>
      {pets === null ? <LoadingState /> : (
        <View style={s.petGrid}>
          {pets.map((p) => (
            <Pressable key={p.id} style={s.petCard} onPress={() => router.push(`/pet/${p.id}`)}>
              <PetAvatar pet={p} size={56} />
              <Text style={s.petName} numberOfLines={1}>{p.name}</Text>
              <Text style={s.petMeta} numberOfLines={1}>{p.species}{p.breed ? ` · ${p.breed}` : ''}</Text>
            </Pressable>
          ))}
          <Pressable style={[s.petCard, s.petAdd]} onPress={() => setSheet('pet')}>
            <Text style={s.petAddIcon}>🐾</Text>
            <Text style={s.petAddText}>Add pet</Text>
          </Pressable>
        </View>
      )}

      <Card title="Notifications">
        {PREFS.map((row) => (
          <View key={row.key} style={s.prefRow}>
            <View style={s.flex1}>
              <Text style={s.prefLabel}>{row.label}</Text>
              <Text style={s.prefHint}>{row.hint}</Text>
            </View>
            <Switch value={Boolean(prefs?.[row.key] ?? true)} disabled={prefs === null} trackColor={{ true: colors.teal, false: colors.sandDeep }} thumbColor={colors.white}
              onValueChange={(v) => {
                const next = { ...(prefs ?? {}), [row.key]: v };
                setPrefs(next);
                updateNotificationPreferences(next).catch(() => {});
              }} />
          </View>
        ))}
      </Card>

      <Button label="Sign out" variant="outline" onPress={logout} />

      <PetFormSheet
        visible={sheet === 'pet'}
        title="Add a pet"
        submitLabel="Add pet"
        locationNotice="Location notice: PETLIFE uses your current position at registration so your pet can appear on the map for nearby owners. Only an approximate area is ever shown — never your exact address. You can skip or withdraw this anytime in your profile."
        onClose={() => setSheet('none')}
        onSubmit={async (input) => {
          await createPet(input);
          void shareLocationForMap();
          setSheet('none');
          await listPets().then(setPets);
        }}
      />

      <Sheet visible={sheet === 'edit'} title="Edit profile" onClose={() => setSheet('none')}>
        <View style={s.gap}>
          <View style={s.photoRow}>
            <Avatar name={owner?.displayName ?? '?'} imageUrl={avatarUrl || null} size={64} />
            <View style={s.flex1}>
              <View style={s.photoActions}>
                <Pressable onPress={() => void pickOwnerPhoto()} disabled={photoBusy} accessibilityRole="button" accessibilityLabel="Change profile photo" style={[s.photoBtn, photoBusy && s.photoBtnOff]}>
                  <Text style={s.photoBtnText}>{photoBusy ? 'Uploading…' : 'Change photo'}</Text>
                </Pressable>
                {avatarUrl ? (
                  <Pressable onPress={() => setAvatarUrl('')} accessibilityRole="button" accessibilityLabel="Remove profile photo" style={s.photoRemove}>
                    <Text style={s.photoRemoveText}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
          <Field label="Display name"><Input value={name} onChangeText={setName} /></Field>
          <Field label="Bio"><Input value={bio} onChangeText={setBio} multiline /></Field>
          <ErrorText message={error} />
          <Button label={busy ? 'Saving…' : 'Save'} disabled={busy || photoBusy} onPress={() => {
            setBusy(true); setError(null);
            updateProfile({ displayName: name.trim() || undefined, bio: bio.trim() || undefined, avatarUrl })
              .then(() => refreshProfile().then(() => setSheet('none')))
              .catch((e) => setError(e instanceof Error ? e.message : 'Could not save'))
              .finally(() => setBusy(false));
          }} />
        </View>
      </Sheet>
    </ScrollView>
  );
}

const s = themedStyles((colors) => StyleSheet.create({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.sand, borderRadius: radius.md, padding: 12 },
  photoActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  photoBtn: { backgroundColor: colors.teal, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9 },
  photoBtnOff: { opacity: 0.5 },
  photoBtnText: { color: colors.white, fontFamily: fonts.w900, fontSize: fontSize.label },
  photoRemove: { paddingHorizontal: 8, paddingVertical: 9 },
  photoRemoveText: { color: colors.danger, fontFamily: fonts.w900, fontSize: fontSize.label },
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 16, paddingBottom: 118, gap: 14 },
  flex1: { flex: 1, minWidth: 0 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { color: colors.tealDark, fontSize: fontSize.title, fontFamily: fonts.w900 },
  meta: { color: colors.muted, fontSize: fontSize.label, fontFamily: fonts.w600 },
  notifBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.white, borderRadius: radius.md, padding: 14, ...shadow.card },
  notifText: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900 },
  notifChevron: { color: colors.muted, fontSize: 20, fontFamily: fonts.w800 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  sectionTitle: { color: colors.tealDark, fontSize: fontSize.title, fontFamily: fonts.w900 },
  petGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  petCard: { width: '47%', backgroundColor: colors.white, borderRadius: radius.card, padding: 14, alignItems: 'center', gap: 6, ...shadow.card },
  petAdd: { backgroundColor: colors.sand, justifyContent: 'center', minHeight: 140 },
  petAddIcon: { fontSize: 28 },
  petAddText: { color: colors.teal, fontFamily: fonts.w900, fontSize: fontSize.label },
  petName: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900, textTransform: 'capitalize' },
  petMeta: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w700, textTransform: 'capitalize' },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomColor: colors.line, borderBottomWidth: 1 },
  prefLabel: { color: colors.ink, fontSize: fontSize.body, fontFamily: fonts.w900 },
  prefHint: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w600 },
  gap: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.line },
  optOn: { borderColor: colors.teal, backgroundColor: colors.tealLight },
  optText: { color: colors.teal, fontFamily: fonts.w800, fontSize: fontSize.label, textTransform: 'capitalize' },
  optTextOn: { color: colors.tealDark },
}))

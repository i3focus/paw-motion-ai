import { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, ErrorText, Field, Input } from './components';
import { Avatar, Sheet } from './petlife-ui';
import { uploadMedia } from './api/petlife';
import { themedStyles, colors, fonts, fontSize, radius } from './theme';
import { isNotFutureDate, isValidDateInput } from './validation';

export type PetFormInput = {
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
  size: string;
  activityPreference?: string;
  avatarUrl?: string;
  bio?: string;
};

type PetFormSheetProps = {
  visible: boolean;
  title: string;
  submitLabel: string;
  initialPet?: Partial<Record<keyof PetFormInput, string | null | undefined>> | null;
  showPhotoPicker?: boolean;
  locationNotice?: string;
  onClose: () => void;
  onSubmit: (input: PetFormInput) => Promise<void>;
};

const speciesOptions = ['dog', 'cat', 'bird', 'rabbit', 'other'];
const sizeOptions = ['small', 'medium', 'large'];

export function PetFormSheet({ visible, title, submitLabel, initialPet, showPhotoPicker = false, locationNotice, onClose, onSubmit }: PetFormSheetProps) {
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('dog');
  const [breed, setBreed] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [size, setSize] = useState('medium');
  const [activityPreference, setActivityPreference] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(initialPet?.name ?? '');
    setSpecies(initialPet?.species ?? 'dog');
    setBreed(initialPet?.breed ?? '');
    setBirthDate(initialPet?.birthDate ?? '');
    setSize(initialPet?.size ?? 'medium');
    setActivityPreference(initialPet?.activityPreference ?? '');
    setBio(initialPet?.bio ?? '');
    setAvatarUrl(initialPet?.avatarUrl ?? '');
    setPhotoBusy(false);
    setBusy(false);
    setError(null);
  }, [visible, initialPet]);

  async function pickPhoto() {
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

  async function save() {
    const trimmedName = name.trim();
    const trimmedBreed = breed.trim();
    const trimmedPreference = activityPreference.trim();
    const birth = birthDate.trim();
    if (trimmedName.length < 2) {
      setError('Pet name must have at least 2 characters');
      return;
    }
    if (trimmedName.length > 80 || trimmedBreed.length > 80 || trimmedPreference.length > 120 || bio.trim().length > 300) {
      setError('One or more fields are too long');
      return;
    }
    if (birth && (!isValidDateInput(birth) || !isNotFutureDate(birth))) {
      setError(isValidDateInput(birth) ? 'Birth date cannot be in the future' : 'Use YYYY-MM-DD for the birth date');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        name: trimmedName,
        species,
        breed: trimmedBreed || undefined,
        birthDate: birth || undefined,
        size,
        activityPreference: trimmedPreference || undefined,
        bio: bio.trim(),
        ...(showPhotoPicker ? { avatarUrl } : {}),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this pet');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <View style={s.gap}>
        {showPhotoPicker ? (
          <View style={s.photoRow}>
            <Avatar name={name || initialPet?.name || '?'} imageUrl={avatarUrl || null} size={64} />
            <View style={s.photoBody}>
              <View style={s.photoActions}>
                <Pressable onPress={() => void pickPhoto()} disabled={photoBusy} accessibilityRole="button" accessibilityLabel="Change pet photo" style={[s.photoBtn, photoBusy && s.disabled]}>
                  <Text style={s.photoBtnText}>{photoBusy ? 'Uploading…' : 'Change photo'}</Text>
                </Pressable>
                {avatarUrl ? (
                  <Pressable onPress={() => setAvatarUrl('')} accessibilityRole="button" accessibilityLabel="Remove pet photo" style={s.removeBtn}>
                    <Text style={s.removeText}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
              <Text style={s.photoHint}>Shown in the circular pet rail and profile.</Text>
            </View>
          </View>
        ) : null}
        <Field label="Name"><Input value={name} onChangeText={setName} maxLength={80} placeholder="Luna" /></Field>
        <Field label="Species">
          <View style={s.chips}>{speciesOptions.map((sp) => (
            <Pressable key={sp} onPress={() => setSpecies(sp)} accessibilityRole="button" accessibilityState={{ selected: species === sp }} style={[s.opt, species === sp && s.optOn]}>
              <Text style={[s.optText, species === sp && s.optTextOn]}>{sp}</Text>
            </Pressable>
          ))}</View>
        </Field>
        <Field label="Breed (optional)"><Input value={breed} onChangeText={setBreed} maxLength={80} placeholder="Golden Retriever" /></Field>
        <Field label="Birth date (optional, YYYY-MM-DD)"><Input value={birthDate} onChangeText={setBirthDate} placeholder="2023-05-10" autoCapitalize="none" keyboardType="numbers-and-punctuation" /></Field>
        <Field label="Size">
          <View style={s.chips}>{sizeOptions.map((sz) => (
            <Pressable key={sz} onPress={() => setSize(sz)} accessibilityRole="button" accessibilityState={{ selected: size === sz }} style={[s.opt, size === sz && s.optOn]}>
              <Text style={[s.optText, size === sz && s.optTextOn]}>{sz}</Text>
            </Pressable>
          ))}</View>
        </Field>
        <Field label="Activity preference (optional)"><Input value={activityPreference} onChangeText={setActivityPreference} maxLength={120} placeholder="Daily walks" /></Field>
        <Field label="Bio (optional)"><Input value={bio} onChangeText={setBio} maxLength={300} placeholder="A curious explorer who loves the park" multiline /></Field>
        {locationNotice ? <Text style={s.locationNotice}>{locationNotice}</Text> : null}
        <ErrorText message={error} />
        <Button label={busy ? 'Saving…' : submitLabel} disabled={busy || photoBusy || name.trim().length < 2} onPress={() => void save()} />
      </View>
    </Sheet>
  );
}

const s = themedStyles((colors) => StyleSheet.create({
  gap: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.line },
  optOn: { borderColor: colors.teal, backgroundColor: colors.tealLight },
  optText: { color: colors.teal, fontFamily: fonts.w800, fontSize: fontSize.label, textTransform: 'capitalize' },
  optTextOn: { color: colors.tealDark },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.sand, borderRadius: radius.md, padding: 12 },
  locationNotice: { backgroundColor: colors.sand, borderRadius: radius.md, padding: 12, color: colors.tealDark, fontFamily: fonts.w600, fontSize: fontSize.caption, lineHeight: 18 },
  photoBody: { flex: 1, minWidth: 0 },
  photoActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  photoBtn: { backgroundColor: colors.teal, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9 },
  photoBtnText: { color: colors.white, fontFamily: fonts.w900, fontSize: fontSize.label },
  removeBtn: { paddingHorizontal: 8, paddingVertical: 9 },
  removeText: { color: colors.danger, fontFamily: fonts.w900, fontSize: fontSize.label },
  photoHint: { color: colors.muted, fontFamily: fonts.w700, fontSize: fontSize.caption, marginTop: 5 },
  disabled: { opacity: 0.5 },
}))

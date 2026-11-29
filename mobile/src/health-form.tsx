import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, ErrorText, Field, Input } from './components';
import { Sheet } from './petlife-ui';
import { themedStyles, colors, fonts, fontSize, radius } from './theme';
import { isNotFutureDate, isValidDateInput } from './validation';

export type HealthRecordInput = {
  type: 'VACCINE' | 'DEWORMING' | 'VET_VISIT' | 'MEDICATION';
  name: string;
  administeredOn?: string;
  dueOn?: string;
  vetName?: string;
  clinicName?: string;
  notes?: string;
};

type HealthRecordSheetProps = {
  visible: boolean;
  title: string;
  submitLabel: string;
  initialRecord?: Partial<Record<keyof HealthRecordInput, string | null | undefined>> | null;
  onClose: () => void;
  onSubmit: (input: HealthRecordInput) => Promise<void>;
};

const typeOptions: { value: HealthRecordInput['type']; label: string }[] = [
  { value: 'VACCINE', label: 'Vaccine' },
  { value: 'DEWORMING', label: 'Deworming' },
  { value: 'VET_VISIT', label: 'Vet visit' },
  { value: 'MEDICATION', label: 'Medication' },
];

export function HealthRecordSheet({ visible, title, submitLabel, initialRecord, onClose, onSubmit }: HealthRecordSheetProps) {
  const [type, setType] = useState<HealthRecordInput['type']>('VACCINE');
  const [name, setName] = useState('');
  const [administeredOn, setAdministeredOn] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [vetName, setVetName] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setType((initialRecord?.type as HealthRecordInput['type']) ?? 'VACCINE');
    setName(initialRecord?.name ?? '');
    setAdministeredOn(initialRecord?.administeredOn ?? '');
    setDueOn(initialRecord?.dueOn ?? '');
    setVetName(initialRecord?.vetName ?? '');
    setClinicName(initialRecord?.clinicName ?? '');
    setNotes(initialRecord?.notes ?? '');
    setBusy(false);
    setError(null);
  }, [visible, initialRecord]);

  async function save() {
    const trimmedName = name.trim();
    const administered = administeredOn.trim();
    const due = dueOn.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setError('Name is required (120 characters or fewer)');
      return;
    }
    if (administered && !isValidDateInput(administered)) {
      setError('Use YYYY-MM-DD for the administered date');
      return;
    }
    if (administered && !isNotFutureDate(administered)) {
      setError('Administered date cannot be in the future');
      return;
    }
    if (due && !isValidDateInput(due)) {
      setError('Use YYYY-MM-DD for the due date');
      return;
    }
    if (!administered && !due) {
      setError('Enter the date administered or a due date');
      return;
    }
    if (vetName.trim().length > 120 || clinicName.trim().length > 160 || notes.trim().length > 500) {
      setError('One or more fields are too long');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        type,
        name: trimmedName,
        administeredOn: administered || undefined,
        dueOn: due || undefined,
        vetName: vetName.trim() || undefined,
        clinicName: clinicName.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this record');
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <View style={s.gap}>
        <Field label="Type">
          <View style={s.chips}>{typeOptions.map((opt) => (
            <Pressable key={opt.value} onPress={() => setType(opt.value)} accessibilityRole="button" accessibilityState={{ selected: type === opt.value }} style={[s.opt, type === opt.value && s.optOn]}>
              <Text style={[s.optText, type === opt.value && s.optTextOn]}>{opt.label}</Text>
            </Pressable>
          ))}</View>
        </Field>
        <Field label="Name"><Input value={name} onChangeText={setName} maxLength={120} placeholder="Rabies vaccine" /></Field>
        <Field label="Administered on (YYYY-MM-DD)"><Input value={administeredOn} onChangeText={setAdministeredOn} placeholder="2025-01-15" autoCapitalize="none" keyboardType="numbers-and-punctuation" /></Field>
        <Field label="Next due date (YYYY-MM-DD)"><Input value={dueOn} onChangeText={setDueOn} placeholder="2026-01-15" autoCapitalize="none" keyboardType="numbers-and-punctuation" /></Field>
        <Field label="Vet (optional)"><Input value={vetName} onChangeText={setVetName} maxLength={120} placeholder="Dr. Smith" /></Field>
        <Field label="Clinic (optional)"><Input value={clinicName} onChangeText={setClinicName} maxLength={160} placeholder="Happy Paws Clinic" /></Field>
        <Field label="Notes (optional)"><Input value={notes} onChangeText={setNotes} maxLength={500} placeholder="Batch number, reactions, instructions…" multiline /></Field>
        <ErrorText message={error} />
        <Button label={busy ? 'Saving…' : submitLabel} disabled={busy || name.trim().length < 2} onPress={() => void save()} />
      </View>
    </Sheet>
  );
}

const s = themedStyles((colors) => StyleSheet.create({
  gap: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.line },
  optOn: { borderColor: colors.teal, backgroundColor: colors.tealLight },
  optText: { color: colors.teal, fontFamily: fonts.w800, fontSize: fontSize.label },
  optTextOn: { color: colors.tealDark },
}))

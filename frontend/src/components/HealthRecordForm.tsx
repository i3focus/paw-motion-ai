import { useState, type FormEvent } from 'react';
import { currentDateInputValue, isNotFutureDate, isValidDateInput } from '../lib/validation';
import { Button, DateInput, ErrorMessage, SelectInput, TextArea, TextInput } from './ui';

export type HealthRecordFormInput = {
  type: 'VACCINE' | 'DEWORMING' | 'VET_VISIT' | 'MEDICATION';
  name: string;
  administeredOn?: string;
  dueOn?: string;
  vetName?: string;
  clinicName?: string;
  notes?: string;
};

const typeOptions: { value: HealthRecordFormInput['type']; label: string }[] = [
  { value: 'VACCINE', label: 'Vaccine' },
  { value: 'DEWORMING', label: 'Deworming' },
  { value: 'VET_VISIT', label: 'Vet visit' },
  { value: 'MEDICATION', label: 'Medication' },
];

export type HealthRecordDraft = {
  name: string;
  administeredOn: string;
  dueOn: string;
  vetName: string;
  clinicName: string;
  notes: string;
};

export function healthRecordErrors(draft: HealthRecordDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = draft.name.trim();
  if (!trimmedName) {
    errors.name = 'Name is required';
  } else if (trimmedName.length > 120) {
    errors.name = 'Name must be 120 characters or fewer';
  }
  if (draft.administeredOn && (!isValidDateInput(draft.administeredOn) || !isNotFutureDate(draft.administeredOn))) {
    errors.administeredOn = 'Date administered must be valid and not in the future';
  }
  if (draft.dueOn && !isValidDateInput(draft.dueOn)) {
    errors.dueOn = 'Due date must be a valid date';
  }
  if (!draft.administeredOn && !draft.dueOn) {
    errors.administeredOn = 'Enter the date administered or a due date';
  }
  if (draft.vetName.trim().length > 120) {
    errors.vetName = 'Vet name must be 120 characters or fewer';
  }
  if (draft.clinicName.trim().length > 160) {
    errors.clinicName = 'Clinic name must be 160 characters or fewer';
  }
  if (draft.notes.trim().length > 500) {
    errors.notes = 'Notes must be 500 characters or fewer';
  }
  return errors;
}

type HealthRecordFormProps = {
  initialRecord?: Partial<HealthRecordFormInput> | null;
  submitLabel: string;
  submitting: boolean;
  error?: string | null;
  onSubmit: (input: HealthRecordFormInput) => Promise<void> | void;
  onCancel?: () => void;
};

export function HealthRecordForm({ initialRecord, submitLabel, submitting, error, onSubmit, onCancel }: HealthRecordFormProps) {
  const [type, setType] = useState<HealthRecordFormInput['type']>(initialRecord?.type ?? 'VACCINE');
  const [name, setName] = useState(initialRecord?.name ?? '');
  const [administeredOn, setAdministeredOn] = useState(initialRecord?.administeredOn ?? '');
  const [dueOn, setDueOn] = useState(initialRecord?.dueOn ?? '');
  const [vetName, setVetName] = useState(initialRecord?.vetName ?? '');
  const [clinicName, setClinicName] = useState(initialRecord?.clinicName ?? '');
  const [notes, setNotes] = useState(initialRecord?.notes ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = healthRecordErrors({ name, administeredOn, dueOn, vetName, clinicName, notes });
    const trimmedName = name.trim();

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    await onSubmit({
      type,
      name: trimmedName,
      administeredOn: administeredOn || undefined,
      dueOn: dueOn || undefined,
      vetName: vetName.trim() || undefined,
      clinicName: clinicName.trim() || undefined,
      notes: notes.trim() || undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <SelectInput label="Type" required value={type} onChange={(event) => setType(event.target.value as HealthRecordFormInput['type'])}>
        {typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </SelectInput>
      <TextInput
        label="Name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={fieldErrors.name}
        maxLength={120}
        placeholder="Rabies vaccine"
      />
      <div className="grid grid-cols-2 gap-3">
        <DateInput
          label="Administered on"
          value={administeredOn}
          onChange={(event) => setAdministeredOn(event.target.value)}
          error={fieldErrors.administeredOn}
          max={currentDateInputValue()}
        />
        <DateInput
          label="Next due date"
          value={dueOn}
          onChange={(event) => setDueOn(event.target.value)}
          error={fieldErrors.dueOn}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextInput
          label="Vet"
          value={vetName}
          onChange={(event) => setVetName(event.target.value)}
          error={fieldErrors.vetName}
          maxLength={120}
          placeholder="Dr. Smith"
        />
        <TextInput
          label="Clinic"
          value={clinicName}
          onChange={(event) => setClinicName(event.target.value)}
          error={fieldErrors.clinicName}
          maxLength={160}
          placeholder="Happy Paws Clinic"
        />
      </div>
      <TextArea
        label="Notes"
        rows={2}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={fieldErrors.notes}
        maxLength={500}
        placeholder="Batch number, reactions, instructions…"
      />
      <ErrorMessage message={error} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        {onCancel ? <Button type="button" variant="secondary" onClick={onCancel} className="sm:flex-1">Cancel</Button> : null}
        <Button type="submit" disabled={submitting} className="sm:flex-1">{submitting ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  );
}

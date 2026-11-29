import { describe, expect, it } from 'vitest';
import { healthRecordErrors, type HealthRecordDraft } from './HealthRecordForm';

function validDraft(overrides: Partial<HealthRecordDraft> = {}): HealthRecordDraft {
  return {
    name: 'Rabies vaccine',
    administeredOn: '2025-01-10',
    dueOn: '2026-01-10',
    vetName: 'Dr. Smith',
    clinicName: 'Happy Paws',
    notes: '',
    ...overrides,
  };
}

describe('healthRecordErrors', () => {
  it('accepts a complete vaccination record', () => {
    expect(healthRecordErrors(validDraft())).toEqual({});
  });

  it('requires a name', () => {
    expect(healthRecordErrors(validDraft({ name: '  ' })).name).toBeTruthy();
  });

  it('requires at least one of administeredOn or dueOn', () => {
    const errors = healthRecordErrors(validDraft({ administeredOn: '', dueOn: '' }));
    expect(errors.administeredOn).toBeTruthy();
    expect(healthRecordErrors(validDraft({ dueOn: '' })).administeredOn).toBeUndefined();
    expect(healthRecordErrors(validDraft({ administeredOn: '' })).administeredOn).toBeUndefined();
  });

  it('rejects a future administeredOn date', () => {
    expect(healthRecordErrors(validDraft({ administeredOn: '2999-01-01' })).administeredOn).toBeTruthy();
  });

  it('accepts a future dueOn date', () => {
    expect(healthRecordErrors(validDraft({ dueOn: '2999-01-01' })).dueOn).toBeUndefined();
  });

  it('rejects invalid dates and oversized fields', () => {
    expect(healthRecordErrors(validDraft({ dueOn: '10/01/2026' })).dueOn).toBeTruthy();
    expect(healthRecordErrors(validDraft({ notes: 'x'.repeat(501) })).notes).toBeTruthy();
    expect(healthRecordErrors(validDraft({ clinicName: 'x'.repeat(161) })).clinicName).toBeTruthy();
    expect(healthRecordErrors(validDraft({ vetName: 'x'.repeat(121) })).vetName).toBeTruthy();
  });
});

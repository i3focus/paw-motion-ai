import { describe, expect, it } from 'vitest';
import { budgetUsedPercent, formatRange } from './PartnerCampaignsPage';
import type { CampaignV2 } from '../api/partner';

describe('budgetUsedPercent', () => {
  it('is zero when there is no budget', () => {
    expect(budgetUsedPercent({ budgetCredits: 0, creditsCharged: 100 } as CampaignV2)).toBe(0);
    expect(budgetUsedPercent({} as CampaignV2)).toBe(0);
  });

  it('reflects charged minus refunded against the budget', () => {
    expect(budgetUsedPercent({ budgetCredits: 500, creditsCharged: 250 } as CampaignV2)).toBe(50);
    // Refunds (e.g. after ending a campaign) free the budget again.
    expect(budgetUsedPercent({ budgetCredits: 500, creditsCharged: 400, creditsRefunded: 150 } as CampaignV2)).toBe(50);
  });

  it('caps at 100 even if charging overshoots', () => {
    expect(budgetUsedPercent({ budgetCredits: 100, creditsCharged: 260 } as CampaignV2)).toBe(100);
  });
});

describe('formatRange', () => {
  it('renders a compact day-month range', () => {
    const range = formatRange('2026-12-01T10:00:00Z', '2026-12-15T10:00:00Z');
    expect(range).toContain('–');
    expect(range.length).toBeLessThan(30);
  });

  it('is empty when either end is missing', () => {
    expect(formatRange(undefined, '2026-12-15T10:00:00Z')).toBe('');
    expect(formatRange('2026-12-01T10:00:00Z', undefined)).toBe('');
  });
});

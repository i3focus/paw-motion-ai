import { describe, expect, it } from 'vitest';
import { isPartnerHost } from './host';

describe('isPartnerHost', () => {
  it('recognizes production and local partner subdomains', () => {
    expect(isPartnerHost('partner.i3pet.com.br')).toBe(true);
    expect(isPartnerHost('partner.localhost')).toBe(true);
    expect(isPartnerHost('partner.localhost:5173')).toBe(true);
  });

  it('keeps owner and unrelated hosts on the owner landing page', () => {
    expect(isPartnerHost('i3pet.com.br')).toBe(false);
    expect(isPartnerHost('www.i3pet.com.br')).toBe(false);
    expect(isPartnerHost('localhost')).toBe(false);
    expect(isPartnerHost('notpartner.example.com')).toBe(false);
  });
});

export function isPartnerHost(hostname: string = window.location.hostname): boolean {
  const host = hostname.split(':')[0].toLowerCase();
  return host === 'partner.localhost' || host.startsWith('partner.');
}

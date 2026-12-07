export function getUserReferralCode(user: { id: string; referralCode?: string }): string {
  if (user.referralCode && user.referralCode.trim()) {
    return user.referralCode.trim().toUpperCase();
  }
  const clean = user.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `KP-${clean.slice(-6) || 'USER'}`;
}

export function getUserReferralLink(user: { id: string; referralCode?: string }): string {
  const code = getUserReferralCode(user);
  if (typeof window === 'undefined') return `/?ref=${encodeURIComponent(code)}`;
  return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
}

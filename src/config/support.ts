const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getSupportEmail(): string | null {
  const configuredEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim();
  if (!configuredEmail || !EMAIL_PATTERN.test(configuredEmail)) {
    return null;
  }
  return configuredEmail;
}

export const SUPPORT_EMAIL = getSupportEmail();

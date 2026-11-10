/**
 * Application Capabilities & Release Feature Gates (Milestone 0 & Workstream B §1)
 *
 * Governs release boundaries and prevents accidental exposure of deferred
 * or unverified Release 2 features (e.g. Dynamic QR, Reservations, Personal Quotas).
 *
 * Release 1: Static QR, standard orders, PayOS VietQR polling.
 * Release 2: Dynamic TOTP QR, reservations, personal quotas.
 */

export interface AppCapabilities {
  RELEASE_2_DYNAMIC_QR: boolean;
  RELEASE_2_RESERVATIONS: boolean;
  RELEASE_2_PERSONAL_QUOTA: boolean;
}

// Default build capabilities: Release 1 active; Release 2 features locked until deployment & verification
export const APP_CAPABILITIES: AppCapabilities = {
  RELEASE_2_DYNAMIC_QR: false,
  RELEASE_2_RESERVATIONS: false,
  RELEASE_2_PERSONAL_QUOTA: false,
};

/**
 * Checks whether Release 2 Dynamic QR capability is enabled and verified.
 */
export function isDynamicQrSupported(): boolean {
  return APP_CAPABILITIES.RELEASE_2_DYNAMIC_QR === true;
}

/**
 * Overrides capability configuration for testing or feature evaluation.
 */
export function setDynamicQrCapability(enabled: boolean): void {
  APP_CAPABILITIES.RELEASE_2_DYNAMIC_QR = enabled;
}

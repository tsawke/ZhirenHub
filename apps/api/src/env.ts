export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.API_PORT ?? 4000),
  host: process.env.API_HOST ?? (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
  devAuthBypass: process.env.DEV_AUTH_BYPASS === "true",
  localStorageDir: process.env.LOCAL_STORAGE_DIR ?? "storage",
  largeFileThresholdMb: Number(process.env.LARGE_FILE_THRESHOLD_MB ?? 20),
  currentFreshmanCohort: process.env.CURRENT_FRESHMAN_COHORT ?? "2026",
  campusEmailHashPepper: process.env.CAMPUS_EMAIL_HASH_PEPPER ?? "zhirenhub-local-email-pepper",
  freshmanPhoneHashPepper:
    process.env.FRESHMAN_PHONE_HASH_PEPPER ??
    process.env.CAMPUS_EMAIL_HASH_PEPPER ??
    "zhirenhub-local-phone-pepper",
  freshmanIdCardHashPepper:
    process.env.FRESHMAN_ID_CARD_HASH_PEPPER ??
    process.env.FRESHMAN_PHONE_HASH_PEPPER ??
    "zhirenhub-local-id-card-pepper",
  adminIdentityHashPepper:
    process.env.ADMIN_IDENTITY_HASH_PEPPER ??
    process.env.CAMPUS_EMAIL_HASH_PEPPER ??
    "zhirenhub-local-admin-identity-pepper",
  otpHashSecret: process.env.OTP_HASH_SECRET ?? "zhirenhub-local-otp-secret",
  adminTotpEncryptionKey:
    process.env.ADMIN_TOTP_ENCRYPTION_KEY ?? "zhirenhub-local-admin-totp-encryption-key",
  tencentSecretId: process.env.ZHIRENHUB_TENCENT_SECRET_ID ?? process.env.TENCENTCLOUD_SECRET_ID ?? "",
  tencentSecretKey: process.env.ZHIRENHUB_TENCENT_SECRET_KEY ?? process.env.TENCENTCLOUD_SECRET_KEY ?? "",
  tencentSesRegion: process.env.TENCENT_SES_REGION ?? "ap-guangzhou",
  tencentSesFrom: process.env.TENCENT_SES_FROM ?? "",
  tencentSesTemplateId: process.env.TENCENT_SES_TEMPLATE_ID ?? "",
  tencentSesSubject: process.env.TENCENT_SES_SUBJECT ?? "致仁Hub 验证码",
};

export function isDevAuthAllowed(): boolean {
  return env.devAuthBypass && env.nodeEnv !== "production";
}

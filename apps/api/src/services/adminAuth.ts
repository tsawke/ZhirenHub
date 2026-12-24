import type { PrismaClient } from "@prisma/client";
import type { AdminIdentityType, AdminPermissionCode } from "@zhiren-hub/contracts";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "node:crypto";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const ADMIN_REAUTH_TTL_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export type AdminSessionContext = {
  sessionId: string;
  accountId: string;
  userId: string;
  username: string;
  displayName: string;
  permissions: AdminPermissionCode[];
  isRoot: boolean;
  expiresAt: Date;
  reauthenticatedAt: Date | null;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeAdminIdentifier(type: AdminIdentityType, value: string): string {
  const normalized = value.trim();
  return type === "CAMPUS_EMAIL" ? normalized.toLocaleLowerCase() : normalized.toLocaleLowerCase();
}

export function adminIdentityProvider(type: AdminIdentityType): string {
  return type === "CAMPUS_EMAIL" ? "ADMIN_CAMPUS_EMAIL_HMAC" : "ADMIN_WECHAT_HMAC";
}

export function hashAdminIdentifier(
  type: AdminIdentityType,
  value: string,
  pepper: string
): string {
  return createHmac("sha256", pepper)
    .update(`${type}:${normalizeAdminIdentifier(type, value)}`)
    .digest("hex");
}

export function maskAdminIdentifier(type: AdminIdentityType, value: string): string {
  const normalized = normalizeAdminIdentifier(type, value);
  if (type === "CAMPUS_EMAIL") {
    const [local, domain] = normalized.split("@");
    return local && domain ? `${local.slice(0, 2)}****${local.slice(-2)}@${domain}` : "校园邮箱";
  }
  if (normalized.length <= 4) return `${normalized.slice(0, 1)}***`;
  return `${normalized.slice(0, 2)}***${normalized.slice(-2)}`;
}

export async function rootAdminAccountId(prisma: PrismaClient): Promise<string | null> {
  const setting = await prisma.systemSetting.findUnique({ where: { key: "admin.rootAccountId" } });
  if (!setting) return null;
  try {
    const parsed = JSON.parse(setting.valueJson) as { accountId?: unknown };
    return typeof parsed.accountId === "string" && parsed.accountId ? parsed.accountId : null;
  } catch {
    return null;
  }
}

export function hashAdminPassword(password: string, salt = randomBytes(16).toString("hex")): string {
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export function verifyAdminPassword(password: string, encoded: string): boolean {
  const [algorithm, salt, expectedHex] = encoded.split("$");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function base32Encode(bytes: Buffer): string {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  let output = "";
  for (let index = 0; index < bits.length; index += 5) {
    output += BASE32_ALPHABET[Number.parseInt(bits.slice(index, index + 5).padEnd(5, "0"), 2)];
  }
  return output;
}

function base32Decode(value: string): Buffer {
  const bits = value
    .replace(/=+$/g, "")
    .toUpperCase()
    .split("")
    .map((character) => BASE32_ALPHABET.indexOf(character).toString(2).padStart(5, "0"))
    .join("");
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCodeAt(secret: string, timestamp: number): string {
  const counter = Math.floor(timestamp / 30_000);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(buffer).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const code =
    (((digest[offset]! & 0x7f) << 24) |
      ((digest[offset + 1]! & 0xff) << 16) |
      ((digest[offset + 2]! & 0xff) << 8) |
      (digest[offset + 3]! & 0xff)) %
    1_000_000;
  return String(code).padStart(6, "0");
}

export function verifyTotpCode(secret: string, code: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  return [-1, 0, 1].some((window) => totpCodeAt(secret, now + window * 30_000) === code);
}

function encryptionKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export function encryptAdminSecret(value: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(
    "."
  );
}

export function decryptAdminSecret(value: string, secret: string): string {
  const [ivRaw, tagRaw, encryptedRaw] = value.split(".");
  if (!ivRaw || !tagRaw || !encryptedRaw) throw new Error("Invalid encrypted admin secret");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), Buffer.from(ivRaw, "base64url"));
  decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedRaw, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

function permissionsFromBindings(bindings: Array<{ role: { permissionsJson: string } }>): AdminPermissionCode[] {
  const values = bindings.flatMap((binding) => {
    try {
      return JSON.parse(binding.role.permissionsJson) as AdminPermissionCode[];
    } catch {
      return [];
    }
  });
  return [...new Set(values)];
}

export async function createAdminSession(
  prisma: PrismaClient,
  account: {
    id: string;
    userId: string;
    username: string;
    user: { displayName: string };
    roleBindings: Array<{ role: { permissionsJson: string } }>;
  },
  metadata: { ip?: string; userAgent?: string }
): Promise<{ token: string; context: AdminSessionContext }> {
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await prisma.adminSession.create({
    data: {
      id: `admin-session-${Date.now()}-${randomBytes(6).toString("hex")}`,
      accountId: account.id,
      tokenHash: sha256(token),
      csrfHash: sha256(csrf),
      ipHash: metadata.ip ? sha256(metadata.ip) : null,
      userAgent: metadata.userAgent?.slice(0, 240),
      reauthenticatedAt: new Date(),
      expiresAt
    }
  });
  const rootAccountId = await rootAdminAccountId(prisma);
  return {
    token,
    context: {
      sessionId: session.id,
      accountId: account.id,
      userId: account.userId,
      username: account.username,
      displayName: account.user.displayName,
      permissions: permissionsFromBindings(account.roleBindings),
      isRoot: rootAccountId === account.id,
      expiresAt,
      reauthenticatedAt: session.reauthenticatedAt
    }
  };
}

export async function resolveAdminSession(
  prisma: PrismaClient,
  token: string | undefined
): Promise<AdminSessionContext | null> {
  if (!token) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      account: {
        include: {
          user: true,
          roleBindings: { include: { role: true } }
        }
      }
    }
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.account.status !== "ACTIVE" ||
    session.account.user.status !== "ACTIVE"
  )
    return null;
  await prisma.adminSession.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() }
  });
  const rootAccountId = await rootAdminAccountId(prisma);
  return {
    sessionId: session.id,
    accountId: session.accountId,
    userId: session.account.userId,
    username: session.account.username,
    displayName: session.account.user.displayName,
    permissions: permissionsFromBindings(session.account.roleBindings),
    isRoot: rootAccountId === session.accountId,
    expiresAt: session.expiresAt,
    reauthenticatedAt: session.reauthenticatedAt
  };
}

async function recordFailedAdminVerification(
  prisma: PrismaClient,
  account: { id: string; failedAttempts: number }
): Promise<void> {
  const attempts = account.failedAttempts + 1;
  await prisma.adminAccount.update({
    where: { id: account.id },
    data: {
      failedAttempts: attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts,
      lockedUntil: attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null
    }
  });
}

export async function authenticateAdmin(
  prisma: PrismaClient,
  credentials: { username: string; password: string; totpCode: string },
  encryptionSecret: string,
  metadata: { ip?: string; userAgent?: string },
  identityPepper?: string
): Promise<{ token: string; context: AdminSessionContext } | null> {
  const loginIdentifier = credentials.username.trim().toLocaleLowerCase();
  let account = await prisma.adminAccount.findUnique({
    where: { username: loginIdentifier },
    include: { user: true, roleBindings: { include: { role: true } } }
  });
  if (!account && identityPepper) {
    const identityType: AdminIdentityType | null = /^\d{8}@mail\.sustech\.edu\.cn$/u.test(loginIdentifier)
      ? "CAMPUS_EMAIL"
      : /^[a-z][a-z0-9_-]{5,31}$/iu.test(loginIdentifier)
        ? "WECHAT"
        : null;
    if (identityType) {
      const identity = await prisma.authIdentity.findUnique({
        where: {
          provider_providerUserId: {
            provider: adminIdentityProvider(identityType),
            providerUserId: hashAdminIdentifier(identityType, loginIdentifier, identityPepper)
          }
        }
      });
      if (identity) {
        account = await prisma.adminAccount.findUnique({
          where: { userId: identity.userId },
          include: { user: true, roleBindings: { include: { role: true } } }
        });
      }
    }
  }
  if (!account || account.status !== "ACTIVE") return null;
  if (account.lockedUntil && account.lockedUntil > new Date()) return null;
  const passwordValid = verifyAdminPassword(credentials.password, account.passwordHash);
  const totpSecret = account.totpSecretEncrypted
    ? decryptAdminSecret(account.totpSecretEncrypted, encryptionSecret)
    : null;
  const totpValid = Boolean(totpSecret && verifyTotpCode(totpSecret, credentials.totpCode));
  if (!passwordValid || !totpValid) {
    await recordFailedAdminVerification(prisma, account);
    return null;
  }
  await prisma.adminAccount.update({
    where: { id: account.id },
    data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }
  });
  return createAdminSession(prisma, account, metadata);
}

export function adminSessionHasRecentReauthentication(
  session: AdminSessionContext,
  now = Date.now()
): boolean {
  return Boolean(
    session.reauthenticatedAt &&
      now - session.reauthenticatedAt.getTime() <= ADMIN_REAUTH_TTL_MS
  );
}

export async function reauthenticateAdminSession(
  prisma: PrismaClient,
  sessionId: string,
  credentials: { password: string; totpCode: string },
  encryptionSecret: string
): Promise<Date | null> {
  const session = await prisma.adminSession.findUnique({
    where: { id: sessionId },
    include: { account: true }
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.account.status !== "ACTIVE" ||
    (session.account.lockedUntil && session.account.lockedUntil > new Date())
  )
    return null;

  const passwordValid = verifyAdminPassword(credentials.password, session.account.passwordHash);
  const totpSecret = session.account.totpSecretEncrypted
    ? decryptAdminSecret(session.account.totpSecretEncrypted, encryptionSecret)
    : null;
  const totpValid = Boolean(totpSecret && verifyTotpCode(totpSecret, credentials.totpCode));
  if (!passwordValid || !totpValid) {
    await recordFailedAdminVerification(prisma, session.account);
    return null;
  }

  const reauthenticatedAt = new Date();
  await prisma.$transaction([
    prisma.adminSession.update({
      where: { id: session.id },
      data: { reauthenticatedAt }
    }),
    prisma.adminAccount.update({
      where: { id: session.accountId },
      data: { failedAttempts: 0, lockedUntil: null }
    })
  ]);
  return new Date(reauthenticatedAt.getTime() + ADMIN_REAUTH_TTL_MS);
}

export async function revokeAdminSession(prisma: PrismaClient, sessionId: string): Promise<void> {
  await prisma.adminSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export function adminTotpUri(username: string, secret: string): string {
  const issuer = "ZhirenHub";
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${username}`)}?secret=${secret}&issuer=${issuer}&digits=6&period=30`;
}

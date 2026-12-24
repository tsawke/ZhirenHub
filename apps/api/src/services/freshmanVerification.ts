import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export function normalizeCampusEmail(email: string): string {
  return email.trim().toLocaleLowerCase();
}

export function hashCampusEmail(email: string, pepper: string): string {
  return createHmac("sha256", pepper).update(normalizeCampusEmail(email)).digest("hex");
}

export function maskCampusEmail(email: string): string {
  const [local = "", domain = ""] = normalizeCampusEmail(email).split("@");
  return `${local.slice(0, 2)}******@${domain}`;
}

export function normalizeStudentName(name: string): string {
  return name.normalize("NFKC").replace(/[•·]/gu, "·").replace(/\s+/gu, "").trim();
}

export function normalizeMainlandPhone(phone: string): string {
  const compact = phone.normalize("NFKC").replace(/[\s()-]/gu, "");
  return compact.startsWith("+86") ? compact.slice(3) : compact;
}

export function hashPhone(phone: string, pepper: string): string {
  return createHmac("sha256", pepper)
    .update(`PHONE:${normalizeMainlandPhone(phone)}`)
    .digest("hex");
}

export function maskPhone(phone: string): string {
  const normalized = normalizeMainlandPhone(phone);
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

export function normalizeMainlandIdCard(idCardNumber: string): string {
  return idCardNumber.normalize("NFKC").replace(/\s+/gu, "").toUpperCase();
}

export function hashIdCard(idCardNumber: string, pepper: string): string {
  return createHmac("sha256", pepper)
    .update(`ID_CARD:${normalizeMainlandIdCard(idCardNumber)}`)
    .digest("hex");
}

export function maskIdCard(idCardNumber: string): string {
  const normalized = normalizeMainlandIdCard(idCardNumber);
  return `${normalized.slice(0, 3)}***********${normalized.slice(-4)}`;
}

export function hashQualificationCode(code: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`ADMIN_QUALIFICATION:${code.trim().toUpperCase()}`)
    .digest("hex");
}

const FRESHMAN_ACTIVATION_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeFreshmanActivationCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]/gu, "");
}

export function generateFreshmanActivationCode(): string {
  let compact = "ZH26";
  for (let index = 0; index < 12; index += 1) {
    compact += FRESHMAN_ACTIVATION_ALPHABET[randomInt(0, FRESHMAN_ACTIVATION_ALPHABET.length)];
  }
  return compact.match(/.{1,4}/gu)?.join("-") ?? compact;
}

export function hashFreshmanActivationCode(code: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`FRESHMAN_ACTIVATION:${normalizeFreshmanActivationCode(code)}`)
    .digest("hex");
}

export function generateOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtp(challengeId: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`${challengeId}:${code}`).digest("hex");
}

export function verifyOtp(challengeId: string, code: string, expectedHash: string, secret: string): boolean {
  const actual = Buffer.from(hashOtp(challengeId, code, secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export type OtpMailDelivery = { mode: "TEST" | "TENCENT_SES"; testCode?: string };

export interface OtpMailProvider {
  sendCode(email: string, code: string): Promise<OtpMailDelivery>;
}

export class TestOtpMailProvider implements OtpMailProvider {
  async sendCode(_email: string, code: string): Promise<OtpMailDelivery> {
    return { mode: "TEST", testCode: code };
  }
}

type TencentSesConfig = {
  secretId: string;
  secretKey: string;
  region: string;
  from: string;
  templateId: string;
  subject: string;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

export class TencentSesOtpMailProvider implements OtpMailProvider {
  constructor(private readonly config: TencentSesConfig) {}

  async sendCode(email: string, code: string): Promise<OtpMailDelivery> {
    const service = "ses";
    const host = "ses.tencentcloudapi.com";
    const action = "SendEmail";
    const version = "2020-10-02";
    const timestamp = Math.floor(Date.now() / 1000);
    const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
    const payload = JSON.stringify({
      FromEmailAddress: this.config.from,
      Destination: [email],
      Subject: this.config.subject,
      Template: {
        TemplateID: Number(this.config.templateId),
        TemplateData: JSON.stringify({ code, minutes: 10 })
      }
    });
    const canonicalHeaders =
      [
        "content-type:application/json; charset=utf-8",
        `host:${host}`,
        `x-tc-action:${action.toLocaleLowerCase()}`
      ].join("\n") + "\n";
    const signedHeaders = "content-type;host;x-tc-action";
    const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedHeaders, sha256(payload)].join("\n");
    const credentialScope = `${date}/${service}/tc3_request`;
    const stringToSign = ["TC3-HMAC-SHA256", timestamp, credentialScope, sha256(canonicalRequest)].join("\n");
    const secretDate = hmac(`TC3${this.config.secretKey}`, date);
    const secretService = hmac(secretDate, service);
    const secretSigning = hmac(secretService, "tc3_request");
    const signature = createHmac("sha256", secretSigning).update(stringToSign).digest("hex");
    const authorization = `TC3-HMAC-SHA256 Credential=${this.config.secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const response = await fetch(`https://${host}`, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json; charset=utf-8",
        Host: host,
        "X-TC-Action": action,
        "X-TC-Region": this.config.region,
        "X-TC-Timestamp": String(timestamp),
        "X-TC-Version": version
      },
      body: payload
    });
    const result = (await response.json()) as { Response?: { Error?: { Code?: string; Message?: string } } };
    if (!response.ok || result.Response?.Error) {
      throw new Error(`TENCENT_SES_SEND_FAILED:${result.Response?.Error?.Code ?? response.status}`);
    }
    return { mode: "TENCENT_SES" };
  }
}

export function createOtpMailProvider(config: {
  production: boolean;
  secretId: string;
  secretKey: string;
  region: string;
  from: string;
  templateId: string;
  subject: string;
}): OtpMailProvider | null {
  if (!config.production) return new TestOtpMailProvider();
  if (!config.secretId || !config.secretKey || !config.from || !config.templateId) return null;
  return new TencentSesOtpMailProvider(config);
}

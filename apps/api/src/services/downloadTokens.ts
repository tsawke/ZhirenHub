import crypto from "node:crypto";

export type DownloadTokenPayload = {
  fileId: string;
  userId: string;
  expiresAt: number;
};

export class DownloadTokenService {
  private readonly tokens = new Map<string, DownloadTokenPayload>();

  create(fileId: string, userId: string, ttlMs = 5 * 60 * 1000): string {
    const token = crypto.randomBytes(24).toString("base64url");
    this.tokens.set(token, { fileId, userId, expiresAt: Date.now() + ttlMs });
    return token;
  }

  consume(token: string): DownloadTokenPayload | null {
    const payload = this.tokens.get(token);
    if (!payload) return null;
    this.tokens.delete(token);
    if (payload.expiresAt < Date.now()) return null;
    return payload;
  }
}

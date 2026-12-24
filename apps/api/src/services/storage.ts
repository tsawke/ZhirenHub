import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { validateSafeFileName } from "@zhiren-hub/contracts";
import { env } from "../env";
import { badRequest } from "../errors";

export type StorageUploadInput = {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  organizationId?: string | null;
};

export type StorageUploadResult = {
  provider: string;
  storageKey: string;
  safeName: string;
  checksum: string;
  size: number;
};

export interface StorageProvider {
  upload(input: StorageUploadInput): Promise<StorageUploadResult>;
  createUploadSession(input: {
    filename: string;
    size: number;
  }): Promise<{ provider: string; sessionId: string }>;
  completeUpload(sessionId: string): Promise<{ provider: string; storageKey: string }>;
  getDownloadUrl(storageKey: string): Promise<{ provider: string; url: string; expiresInSeconds: number }>;
  delete(storageKey: string): Promise<void>;
  stat(storageKey: string): Promise<{ exists: boolean; size?: number }>;
  healthCheck(): Promise<{ provider: string; ok: boolean; message: string }>;
}

export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly rootDir = env.localStorageDir) {}

  async upload(input: StorageUploadInput): Promise<StorageUploadResult> {
    const validation = validateSafeFileName(input.originalName);
    if (!validation.ok) throw badRequest("文件名不安全", { reason: validation.reason });
    await fs.mkdir(this.rootDir, { recursive: true });
    const checksum = crypto.createHash("sha256").update(input.buffer).digest("hex");
    const storageKey = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}-${validation.safeName}`;
    await fs.writeFile(path.join(this.rootDir, storageKey), input.buffer);
    return {
      provider: "LOCAL",
      storageKey,
      safeName: validation.safeName,
      checksum,
      size: input.buffer.byteLength
    };
  }

  async createUploadSession(input: { filename: string; size: number }) {
    return { provider: "LOCAL", sessionId: `local-${input.size}-${input.filename}` };
  }

  async completeUpload(sessionId: string) {
    return { provider: "LOCAL", storageKey: sessionId };
  }

  async getDownloadUrl(storageKey: string) {
    return {
      provider: "LOCAL",
      url: `/api/v1/files/download/local/${encodeURIComponent(storageKey)}`,
      expiresInSeconds: 300
    };
  }

  async delete(storageKey: string) {
    await fs.rm(path.join(this.rootDir, storageKey), { force: true });
  }

  async stat(storageKey: string) {
    try {
      const result = await fs.stat(path.join(this.rootDir, storageKey));
      return { exists: true, size: result.size };
    } catch {
      return { exists: false };
    }
  }

  async read(storageKey: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(path.join(this.rootDir, storageKey));
    } catch {
      return null;
    }
  }

  async healthCheck() {
    await fs.mkdir(this.rootDir, { recursive: true });
    return { provider: "LOCAL", ok: true, message: "本地开发存储可用" };
  }
}

export class NasGatewayProviderStub implements StorageProvider {
  async upload(input: StorageUploadInput): Promise<StorageUploadResult> {
    const validation = validateSafeFileName(input.originalName);
    if (!validation.ok) throw badRequest("文件名不安全", { reason: validation.reason });
    const checksum = crypto.createHash("sha256").update(input.buffer).digest("hex");
    return {
      provider: "NAS_GATEWAY_STUB",
      storageKey: `nas-stub/${checksum.slice(0, 16)}/${validation.safeName}`,
      safeName: validation.safeName,
      checksum,
      size: input.buffer.byteLength
    };
  }

  async createUploadSession(input: { filename: string; size: number }) {
    return { provider: "NAS_GATEWAY_STUB", sessionId: `nas-stub-session-${input.size}-${input.filename}` };
  }

  async completeUpload(sessionId: string) {
    return { provider: "NAS_GATEWAY_STUB", storageKey: sessionId.replace("nas-stub-session-", "nas-stub/") };
  }

  async getDownloadUrl(storageKey: string) {
    return {
      provider: "NAS_GATEWAY_STUB",
      url: `/api/v1/files/download-token-only/${encodeURIComponent(storageKey)}`,
      expiresInSeconds: 300
    };
  }

  async delete(): Promise<void> {}

  async stat() {
    return { exists: true, size: undefined };
  }

  async healthCheck() {
    return {
      provider: "NAS_GATEWAY_STUB",
      ok: true,
      message: "NAS Gateway Stub 在线。真实接入需要校园网内网网关，不包含任何真实 NAS 地址或凭证。"
    };
  }
}

export class CloudStorageProviderStub extends NasGatewayProviderStub {
  override async healthCheck() {
    return {
      provider: "CLOUD_STORAGE_STUB",
      ok: true,
      message: "CloudBase/对象存储 Stub 在线，等待真实云环境配置。"
    };
  }
}

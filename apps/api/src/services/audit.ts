import type { PrismaClient } from "@prisma/client";
import { redactForLog } from "@zhiren-hub/contracts";
import { json } from "../json";

export async function audit(
  prisma: PrismaClient,
  input: {
    actorId?: string | null;
    action: string;
    targetType: string;
    targetId: string;
    metadata?: Record<string, unknown>;
  }
) {
  await prisma.auditLog.create({
    data: {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      metadataJson: json(redactForLog(input.metadata ?? {}))
    }
  });
}

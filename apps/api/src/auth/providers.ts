import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedActor } from "@zhiren-hub/contracts";
import { isDevAuthAllowed } from "../env";
import { unauthorized } from "../errors";

export type LoginResult = {
  token: string;
  actor: AuthenticatedActor;
};

export interface AuthProvider {
  login(input: { personaId?: string; userId?: string }): Promise<LoginResult>;
  resolveToken(token?: string): Promise<AuthenticatedActor | null>;
}

export class MockAuthProvider implements AuthProvider {
  constructor(private readonly prisma: PrismaClient) {}

  async login(input: { personaId?: string; userId?: string }): Promise<LoginResult> {
    if (!isDevAuthAllowed()) {
      throw new Error("AUTH_NOT_CONFIGURED");
    }
    const user = await this.prisma.user.findFirst({
      where: input.userId ? { id: input.userId } : { demoLabel: input.personaId ?? "ordinary-student-1" }
    });
    if (!user) throw unauthorized("Demo 身份不存在");
    const actor = await buildActor(this.prisma, user.id);
    return {
      token: `dev:${user.id}`,
      actor
    };
  }

  async resolveToken(token?: string): Promise<AuthenticatedActor | null> {
    if (!isDevAuthAllowed() || !token?.startsWith("dev:")) return null;
    const userId = token.slice("dev:".length);
    return buildActor(this.prisma, userId);
  }
}

export class WeChatAuthProviderStub implements AuthProvider {
  async login(): Promise<LoginResult> {
    throw new Error("WeChatAuthProviderStub requires wx.login and backend code exchange configuration.");
  }

  async resolveToken(): Promise<AuthenticatedActor | null> {
    return null;
  }
}

export class CampusIdentityProviderStub {
  async bindCampusIdentity(): Promise<{ status: "NOT_CONFIGURED"; message: string }> {
    return {
      status: "NOT_CONFIGURED",
      message: "校园统一身份认证尚未配置，Prototype 仅保留接口。"
    };
  }
}

export async function buildActor(prisma: PrismaClient, userId: string): Promise<AuthenticatedActor> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      memberships: {
        where: { deletedAt: null },
        select: { organizationId: true, departmentId: true, role: true }
      }
    }
  });
  if (!user || user.status !== "ACTIVE") throw unauthorized("用户不可用");
  return {
    id: user.id,
    displayName: user.displayName,
    platformRole: user.role as AuthenticatedActor["platformRole"],
    memberships: user.memberships.map((membership) => ({
      organizationId: membership.organizationId,
      departmentId: membership.departmentId,
      role: membership.role as AuthenticatedActor["memberships"][number]["role"]
    }))
  };
}

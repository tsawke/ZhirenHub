import type { PrismaClient } from "@prisma/client";

export interface NotificationProvider {
  notify(input: {
    userId: string;
    type: string;
    title: string;
    body: string;
    linkType?: string;
    linkId?: string;
  }): Promise<void>;
}

export class InAppNotificationProvider implements NotificationProvider {
  constructor(private readonly prisma: PrismaClient) {}

  async notify(input: {
    userId: string;
    type: string;
    title: string;
    body: string;
    linkType?: string;
    linkId?: string;
  }): Promise<void> {
    await this.prisma.notification.create({
      data: {
        id: `notification-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        ...input
      }
    });
  }
}

export class WeChatSubscribeMessageProviderStub implements NotificationProvider {
  async notify(): Promise<void> {
    // Stub only. The prototype must not send real WeChat subscription messages.
  }
}

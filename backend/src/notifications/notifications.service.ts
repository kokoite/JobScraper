import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GetNotificationHistoryQueryDto } from './dto/get-notification-history-query.dto';

@Injectable()
export class NotificationsService {
  private readonly defaultPageSize = 20;

  constructor(private readonly prisma: PrismaService) {}

  async getHistory(userId: string, query: GetNotificationHistoryQueryDto) {
    const limit = query.limit ?? this.defaultPageSize;
    const where: Prisma.NotificationLogWhereInput = {
      userId,
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const items = await this.prisma.notificationLog.findMany({
      where,
      include: { job: true },
      orderBy: [{ createdAt: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = items.length > limit;
    const pageItems = hasMore ? items.slice(0, limit) : items;

    return {
      data: pageItems,
      nextCursor: hasMore ? pageItems[pageItems.length - 1].id : null,
    };
  }
}

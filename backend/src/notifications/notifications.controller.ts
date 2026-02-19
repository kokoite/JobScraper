import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUserId } from '../common/current-user-id.decorator';
import { GetNotificationHistoryQueryDto } from './dto/get-notification-history-query.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('history')
  getHistory(
    @CurrentUserId() userId: string,
    @Query() query: GetNotificationHistoryQueryDto,
  ) {
    return this.notificationsService.getHistory(userId, query);
  }
}

import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';

export const CurrentUserId = createParamDecorator(
  (_: unknown, context: ExecutionContext): string => {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const userIdHeader = request.headers['x-user-id'];

    if (
      !userIdHeader ||
      Array.isArray(userIdHeader) ||
      userIdHeader.trim().length === 0
    ) {
      throw new BadRequestException('x-user-id header is required');
    }

    return userIdHeader;
  },
);

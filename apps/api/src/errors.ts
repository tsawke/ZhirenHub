import type { FastifyReply } from "fastify";
import type { ApiErrorCode } from "@zhiren-hub/contracts";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

export function sendError(reply: FastifyReply, error: HttpError) {
  return reply.status(error.statusCode).send({
    error: {
      code: error.code,
      message: error.message,
      details: error.details
    }
  });
}

export function notFound(message = "资源不存在") {
  return new HttpError(404, "NOT_FOUND", message);
}

export function unauthorized(message = "请先登录") {
  return new HttpError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "你没有执行此操作的权限") {
  return new HttpError(403, "FORBIDDEN", message);
}

export function badRequest(message = "请求参数不正确", details: Record<string, unknown> = {}) {
  return new HttpError(400, "BAD_REQUEST", message, details);
}

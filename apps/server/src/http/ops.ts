// The operator's tools: reading reports and acting on them. See deploy/ops.sh.
import { timingSafeEqual } from 'node:crypto';
import { suspendBody } from '@hexhold/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Lifecycle } from '../accounts/lifecycle';
import type { Chat } from '../chat/chat';
import type { Support } from '../support/support';
import { HttpError } from './errors';

export interface OpsServices {
  token: string;
  /** The header the public proxy adds. A request carrying it came from outside, and is turned away. */
  publicHeader: string | undefined;
  support: Support;
  lifecycle: Lifecycle;
  chat: Chat;
}

export function registerOps(app: FastifyInstance, services: OpsServices) {
  const { support, lifecycle, chat, publicHeader } = services;
  const expected = Buffer.from(`Bearer ${services.token}`);
  const allowed = (request: FastifyRequest) => {
    if ((publicHeader && request.headers[publicHeader]) || request.headers['x-forwarded-for']) return false;
    const given = Buffer.from(request.headers.authorization ?? '');
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  // To anyone else these addresses do not exist.
  app.addHook('onRequest', async (request) => {
    if (!allowed(request)) throw new HttpError(404, 'Not found.');
  });

  const number = (value: string) => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'Not found.');
    return id;
  };

  app.get('/inbox', async () => ({
    support: await support.open(),
    chatReports: await lifecycle.reportedMessages(),
    playerReports: await lifecycle.reportedPlayers(),
  }));
  app.post<{ Params: { id: string } }>('/support/:id/close', async (request, reply) => {
    await support.close(number(request.params.id));
    reply.code(204);
  });
  app.post<{ Params: { id: string } }>('/messages/:id/remove', async (request, reply) => {
    await chat.removeByOperator(number(request.params.id));
    reply.code(204);
  });
  app.post<{ Params: { gameId: string } }>('/players/:gameId/suspend', async (request, reply) => {
    const parsed = suspendBody.safeParse(request.body);
    if (!parsed.success) throw new HttpError(400, 'Give a short reason.');
    await lifecycle.suspend(request.params.gameId, parsed.data.reason);
    reply.code(204);
  });
  app.post<{ Params: { gameId: string } }>('/players/:gameId/restore', async (request, reply) => {
    await lifecycle.restore(request.params.gameId);
    reply.code(204);
  });
  app.delete<{ Params: { gameId: string } }>('/players/:gameId', async (request, reply) => {
    await lifecycle.eraseByGameId(request.params.gameId);
    reply.code(204);
  });
}

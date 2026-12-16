import type { FastifyReply } from "fastify";

function logRequest(endpoint: string, ip: string, tid: string) {
  const now = new Date();
  console.log(`REQ-${tid}:${endpoint};${ip};${now.toISOString()}`);
}

function logResponse(endpoint: string, reply: FastifyReply, tid: string) {
  const now = new Date();
  console.log(
    `RES-${tid}:${endpoint};status-${reply.statusCode},elapsedTime-${reply.elapsedTime}`,
  );
}

export { logRequest, logResponse };

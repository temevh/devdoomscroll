import type { FastifyReply } from "fastify";
import fs from "fs";

function logRequest(endpoint: string, ip: string, tid: string, time: string) {
  const log = `REQ-${tid}:${endpoint};${ip};${time}`;
  console.log(log);
  const fileName = time.split("T")[0]?.toString() + "-REQ-log.txt";
  fs.appendFileSync(fileName, log);
}

function logResponse(
  endpoint: string,
  reply: FastifyReply,
  tid: string,
  time: string,
) {
  const log = `RES-${tid}:${endpoint};status-${reply.statusCode},elapsedTime-${reply.elapsedTime}`;
  console.log(log);
  const fileName = time.split("T")[0]?.toString() + "-RES-log.txt";
  fs.appendFileSync(fileName, log);
}

export { logRequest, logResponse };

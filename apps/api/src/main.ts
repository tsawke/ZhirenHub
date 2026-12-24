import { buildApp } from "./app";
import { env } from "./env";

const app = await buildApp();

try {
  await app.listen({ port: env.port, host: env.host });
  app.log.info(`ZhirenHub API listening on http://localhost:${env.port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

import Fastify from "fastify";

const app = Fastify();
app.get("/api/health", () => ({ ok: true }));
await app.listen({ port: 8787 });

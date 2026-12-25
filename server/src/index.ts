import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { createApp } from "./app";

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`TripLedger server running on http://localhost:${env.port}`);
});

async function shutdown() {
  console.log("Shutting down TripLedger server...");
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

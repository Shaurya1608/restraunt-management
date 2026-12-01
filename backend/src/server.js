import http from "http";
import { env } from "./config/environment.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { closeRedis } from "./config/redis.js";
import { createApp } from "./app.js";
import { initSocketServer, getIO } from "./realtime/socket.js";

async function startServer() {
  await connectDatabase();
  const app = createApp();
  const httpServer = http.createServer(app);
  await initSocketServer(httpServer);

  httpServer.listen(env.port, () => {
    console.log(
      `[Backend] Modular Monolith API + Socket.IO listening on http://localhost:${env.port}`
    );
    console.log(
      `[Backend] Modes -> Redis: ${env.hasRedis ? "Connected" : "In-Memory"} | Storage: ${
        env.hasCloudinary ? "Cloudinary" : "Local /uploads"
      } | Payments: ${env.hasRazorpay ? "Razorpay" : "Sandbox Simulator"}`
    );
  });

  const shutdown = async (signal) => {
    console.log(`[Backend] ${signal} received, shutting down gracefully...`);
    const io = getIO();
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    }
    await new Promise((resolve) => httpServer.close(resolve));
    await Promise.all([disconnectDatabase(), closeRedis()]);
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((err) => {
  console.error("[Backend] Failed to start server:", err);
  process.exit(1);
});

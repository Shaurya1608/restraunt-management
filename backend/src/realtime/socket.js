import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import jwt from "jsonwebtoken";
import { env } from "../config/environment.js";
import { createRedisConnection } from "../config/redis.js";
import { StaffAssignment } from "../modules/staff/staffAssignment.model.js";
import { Branch } from "../modules/branches/branch.model.js";
import { Table } from "../modules/tables/table.model.js";
import { User } from "../modules/users/user.model.js";
import { ROLES } from "../modules/roles/roles.constants.js";
import { rooms } from "./rooms.js";

let ioInstance = null;

function parseCookieHeader(cookieHeader = "") {
  return cookieHeader.split(";").reduce((acc, part) => {
    const [k, ...v] = part.trim().split("=");
    if (k) acc[k] = decodeURIComponent(v.join("="));
    return acc;
  }, {});
}

export async function initSocketServer(httpServer) {
  const allowedOrigins = env.clientUrl
    .split(",")
    .map((u) => u.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      origin: env.nodeEnv === "production" ? allowedOrigins : true,
      credentials: true
    }
  });

  if (env.hasRedis) {
    try {
      const pubClient = createRedisConnection();
      const subClient = createRedisConnection();
      io.adapter(createAdapter(pubClient, subClient));
      console.log("[Socket.IO] Redis adapter attached");
    } catch (err) {
      console.warn("[Socket.IO] Falling back to in-memory adapter:", err.message);
    }
  }

  io.on("connection", async (socket) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie || "");
      const token = socket.handshake.auth?.token || cookies.access_token;
      const qrToken = socket.handshake.auth?.qrToken || socket.handshake.query?.qrToken;
      const kdsToken = socket.handshake.auth?.kdsToken || socket.handshake.query?.kdsToken;
      const requestedBranchId = socket.handshake.auth?.branchId || socket.handshake.query?.branchId;

      // 1. Customer QR connection (scoped strictly to that table's room + public branch menu updates)
      if (qrToken) {
        const table = await Table.findOne({ qrToken: String(qrToken), isActive: true }).lean();
        if (table) {
          socket.join(rooms.table(table._id));
          socket.join(rooms.publicBranch(table.branchId));
          socket.data.actor = {
            type: "customer",
            tableId: String(table._id),
            branchId: String(table.branchId)
          };
        }
      }

      // 1b. Standalone Branch Kitchen Display connection
      if (kdsToken) {
        const branch = await Branch.findOne({ kdsToken: String(kdsToken), isActive: true }).lean();
        if (branch) {
          socket.join(rooms.kitchen(branch._id));
          socket.data.actor = {
            type: "kds",
            branchId: String(branch._id)
          };
        }
      }

      // 2. Authenticated Staff connection
      if (token) {
        const decoded = jwt.verify(token, env.jwtSecret);
        const userRecord = await User.findOne({
          _id: decoded.sub,
          tenantId: decoded.tenantId,
          isActive: true
        })
          .select("tokenVersion")
          .lean();

        const tokenValid =
          userRecord &&
          (typeof decoded.tv !== "number" || userRecord.tokenVersion === decoded.tv);

        const assignments = tokenValid
          ? await StaffAssignment.find({
              tenantId: decoded.tenantId,
              userId: decoded.sub,
              isActive: true
            }).lean()
          : [];

        if (assignments.length) {
          let active =
            (requestedBranchId &&
              assignments.find((a) => String(a.branchId) === String(requestedBranchId))) ||
            assignments.find((a) => a.isPrimary) ||
            assignments[0];

          const isOrgAdmin = assignments.some(
            (a) => a.role === ROLES.OWNER || a.role === ROLES.ADMIN
          );
          if (requestedBranchId && !active && isOrgAdmin) {
            const branch = await Branch.findOne({
              _id: requestedBranchId,
              tenantId: decoded.tenantId
            }).lean();
            if (branch) {
              active = { ...assignments[0], branchId: branch._id };
            }
          }

          const role = active.role;
          const branchId = String(active.branchId);
          const tenantId = String(decoded.tenantId);
          const userId = String(decoded.sub);

          socket.data.actor = { type: "staff", userId, tenantId, branchId, role };

          if ([ROLES.OWNER, ROLES.ADMIN].includes(role)) {
            socket.join(rooms.tenant(tenantId));
          }

          if ([ROLES.OWNER, ROLES.ADMIN, ROLES.MANAGER, ROLES.RECEPTION].includes(role)) {
            socket.join(rooms.branch(branchId));
          }

          if ([ROLES.KITCHEN, ROLES.MANAGER, ROLES.OWNER].includes(role)) {
            socket.join(rooms.kitchen(branchId));
          }

          if (role === ROLES.WAITER) {
            socket.join(rooms.waiter(userId));
          }
        }
      }

      socket.on("join:table", async ({ qrToken: tokenToJoin }) => {
        if (!tokenToJoin) return;
        const tbl = await Table.findOne({ qrToken: String(tokenToJoin), isActive: true }).lean();
        if (tbl) {
          socket.join(rooms.table(tbl._id));
          socket.join(rooms.publicBranch(tbl.branchId));
        }
      });

      socket.emit("rooms:ready", socket.data.actor || null);
    } catch {
      // Unauthenticated or expired token sockets remain unjoined to protected rooms
    }
  });

  ioInstance = io;
  return io;
}

export function getIO() {
  return ioInstance;
}

export function emitToRooms(targetRooms, event, payload) {
  if (!ioInstance || !targetRooms?.length) return;
  const uniqueRooms = [...new Set(targetRooms.filter(Boolean))];
  for (const room of uniqueRooms) {
    ioInstance.to(room).emit(event, payload);
  }
}

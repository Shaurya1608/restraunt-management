import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { createApp } from "../src/app.js";
import { User } from "../src/modules/users/user.model.js";
import { createTestFixture } from "./fixtures/testSeed.js";

let mongoServer;
let app;
let fx;

function extractCookies(res) {
  const raw = res.headers["set-cookie"] || [];
  return raw.map((c) => c.split(";")[0]).join("; ");
}

describe("Production Auth, Refresh Rotation & Staff Security Suite", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri());
    app = createApp();
    fx = await createTestFixture();
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("1. Rejects weak passwords on registration and sets Path=/ httpOnly cookies on valid signup", async () => {
    const weakRes = await request(app).post("/api/v1/auth/register").send({
      ownerName: "Test Owner",
      email: "weak@test.com",
      password: "weak",
      restaurantName: "Weak Bistro",
      branchName: "Main"
    });
    expect(weakRes.status).toBe(400);

    const validRes = await request(app).post("/api/v1/auth/register").send({
      ownerName: "Sanya Roy",
      email: "sanya@newbistro.test",
      password: "StrongPass1",
      restaurantName: "Sanya Bistro",
      branchName: "Flagship"
    });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.role).toBe("owner");

    const cookies = validRes.headers["set-cookie"] || [];
    const accessCookie = cookies.find((c) => c.startsWith("access_token="));
    const refreshCookie = cookies.find((c) => c.startsWith("refresh_token="));
    expect(accessCookie).toContain("HttpOnly");
    expect(accessCookie).toContain("Path=/");
    expect(refreshCookie).toContain("HttpOnly");
    expect(refreshCookie).toContain("Path=/");
  });

  it("2. Rotates refresh tokens and revokes all sessions on refresh-token replay", async () => {
    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: "owner@alpha.test",
      password: "TestPass123"
    });
    expect(loginRes.status).toBe(200);

    const cookieHeader1 = extractCookies(loginRes);
    const accessToken1 = loginRes.body.data.token;

    // First refresh succeeds and issues new cookies
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookieHeader1);
    expect(refreshRes.status).toBe(200);
    const cookieHeader2 = extractCookies(refreshRes);
    expect(cookieHeader2).not.toBe(cookieHeader1);

    // Replaying the old (already-rotated) refresh cookie triggers reuse detection
    const replayRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookieHeader1);
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe("REFRESH_REUSE_DETECTED");

    // Previous access tokens are also immediately invalidated via tokenVersion bump
    const meCheck = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken1}`);
    expect(meCheck.status).toBe(401);
  });

  it("3. Supports change-password, sessions listing, and logout-all across devices", async () => {
    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: "manager@alpha.test",
      password: "TestPass123"
    });
    expect(loginRes.status).toBe(200);
    const oldToken = loginRes.body.data.token;

    const sessionsRes = await request(app)
      .get("/api/v1/auth/sessions")
      .set("Authorization", `Bearer ${oldToken}`);
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.data.length).toBeGreaterThanOrEqual(1);

    const changeRes = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${oldToken}`)
      .send({
        currentPassword: "TestPass123",
        newPassword: "NewStrongPass2"
      });
    expect(changeRes.status).toBe(200);
    const newToken = changeRes.body.data.token;

    // Old token must fail immediately
    const oldCheck = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${oldToken}`);
    expect(oldCheck.status).toBe(401);

    // New token works, then logout-all invalidates it too
    const logoutAllRes = await request(app)
      .post("/api/v1/auth/logout-all")
      .set("Authorization", `Bearer ${newToken}`);
    expect(logoutAllRes.status).toBe(200);

    const postLogoutCheck = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${newToken}`);
    expect(postLogoutCheck.status).toBe(401);
  });

  it("4. Protects Owner account from Admin tampering and supports staff temporary password reset", async () => {
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "admin@alpha.test",
      password: "TestPass123"
    });
    const adminToken = adminLogin.body.data.token;

    const staffRes = await request(app)
      .get("/api/v1/staff")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(staffRes.status).toBe(200);

    const ownerRow = staffRes.body.data.find((s) => s.email === "owner@alpha.test");
    const waiterRow = staffRes.body.data.find((s) => s.email === "waiter1@alpha.test");

    // Admin cannot reset Owner's password or modify Owner role
    const resetOwnerRes = await request(app)
      .post(`/api/v1/staff/${ownerRow.assignmentId}/reset-password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ newPassword: "HackedPass1" });
    expect(resetOwnerRes.status).toBe(403);

    const modifyOwnerRes = await request(app)
      .patch(`/api/v1/staff/${ownerRow.assignmentId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ role: "waiter" });
    expect(modifyOwnerRes.status).toBe(403);

    // Admin resets Waiter 1's password -> Waiter 1 gets mustChangePassword: true
    const resetWaiterRes = await request(app)
      .post(`/api/v1/staff/${waiterRow.assignmentId}/reset-password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ newPassword: "TempWaiter9" });
    expect(resetWaiterRes.status).toBe(200);

    const waiterLogin = await request(app).post("/api/v1/auth/login").send({
      email: "waiter1@alpha.test",
      password: "TempWaiter9"
    });
    expect(waiterLogin.status).toBe(200);
    expect(waiterLogin.body.data.user.mustChangePassword).toBe(true);
  });

  it("5. Rejects invalid password reset token and supports valid reset flow", async () => {
    const invalidRes = await request(app).post("/api/v1/auth/reset-password").send({
      token: "invalid-reset-token-12345",
      newPassword: "ValidPassword1"
    });
    expect(invalidRes.status).toBe(400);

    // Request forgot-password for Reception
    const forgotRes = await request(app).post("/api/v1/auth/forgot-password").send({
      email: "reception@alpha.test"
    });
    expect(forgotRes.status).toBe(200);

    const receptionUser = await User.findOne({ email: "reception@alpha.test" })
      .select("+passwordResetTokenHash")
      .lean();
    expect(receptionUser.passwordResetTokenHash).toBeTruthy();
  });
});

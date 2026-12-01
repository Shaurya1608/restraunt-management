# TableOS — Multi-Tenant Restaurant Management SaaS

A modular-monolith backend (`backend/`) and unified role-based Next.js frontend (`restaurant-platform/`) supporting Owners, Admins, Managers, Receptionists, Waiters, Kitchen Staff, and QR Table Guests in real time.

## Production Security & Architecture Highlights
- **Central Modular Monolith Backend (`backend/`)**: Node.js + Express + MongoDB/Mongoose + Socket.IO + Zod validation + BullMQ/Upstash Redis.
- **`httpOnly` Cookie Auth + Refresh Rotation**: Short-lived JWT access tokens (`15m`) + rotating hashed `RefreshSession` cookies (`7d`), `tokenVersion` revocation on password reset or staff suspension, and sliding-window rate limiting.
- **Strict Multi-Tenancy & RBAC**: Every operational record carries `tenantId`, `restaurantId`, and `branchId` enforced server-side from the authenticated session (`tenantContext.js`) or verified table `qrToken`.
- **Same-Origin Next.js API Proxy**: `restaurant-platform/next.config.mjs` proxies `/api/v1/*` and `/uploads/*` to the backend so `httpOnly` session cookies and Next.js `middleware.js` route protection work seamlessly.

## Quick Start

```powershell
# 1. Install dependencies
npm run install:all

# 2. (Optional) Reset database to a clean slate
npm run db:reset

# 3. Start Backend (port 5000) and Frontend (port 3000)
npm run dev
```

## Onboarding
1. Open `http://localhost:3000/login?mode=register` to register your restaurant and Owner account.
2. Sign in to `/admin` to create branches, provision staff accounts (`admin`, `manager`, `reception`, `waiter`, `kitchen`), build your menu, and generate printable table QR codes.

## Deployment (Render Backend + Vercel Frontend)

### 1. Backend on Render
- **Root Directory**: `backend` (or import [render.yaml](render.yaml))
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/v1/health`
- **Environment Variables**:
  - `NODE_ENV=production`
  - `MONGODB_URI=<your MongoDB Atlas connection string>`
  - `JWT_SECRET=<random 32+ char secret>`
  - `CLIENT_URL=https://<your-app>.vercel.app` (supports comma-separated URLs)
  - Optional: `REDIS_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`

### 2. Frontend on Vercel
- **Root Directory**: `restaurant-platform`
- **Framework Preset**: Next.js
- **Environment Variables**:
  - `BACKEND_ORIGIN=https://<your-render-service>.onrender.com`
  - `NEXT_PUBLIC_SOCKET_URL=https://<your-render-service>.onrender.com`
  - Leave `NEXT_PUBLIC_API_URL` unset (defaults to `/api/v1` so Next.js rewrites keep `httpOnly` auth cookies first-party).

import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || "development",
  isTest: process.env.NODE_ENV === "test" || Boolean(process.env.VITEST),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/restaurant_saas",
  jwtSecret: process.env.JWT_SECRET || "dev-restaurant-saas-jwt-secret-key-2026",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  redisUrl: process.env.REDIS_URL || "",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || ""
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || ""
  },
  get hasRedis() {
    return Boolean(this.redisUrl) && !this.isTest;
  },
  get hasCloudinary() {
    return Boolean(this.cloudinary.cloudName && this.cloudinary.apiKey && this.cloudinary.apiSecret);
  },
  get hasRazorpay() {
    return Boolean(this.razorpay.keyId && this.razorpay.keySecret);
  }
};

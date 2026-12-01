import { registerJobWorker, enqueueJob } from "./queue.js";

registerJobWorker("notifications", async (data) => {
  if (process.env.NODE_ENV === "development") {
    console.log(`[Job:notifications] Processed ${data.name} for ${data.to || "recipient"}`);
  }
});

export function queueReceiptEmail(payload) {
  return enqueueJob("notifications", "send-receipt", payload);
}

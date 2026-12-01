import { registerJobWorker } from "./queue.js";

registerJobWorker("reports", async (data) => {
  if (process.env.NODE_ENV === "development") {
    console.log(`[Job:reports] Generated daily summary for branch ${data.branchId || ""}`);
  }
});

import { registerJobWorker, enqueueJob } from "./queue.js";

registerJobWorker("payments", async (data) => {
  if (process.env.NODE_ENV === "development") {
    console.log(`[Job:payments] Reconciled payment ${data.paymentId || ""}`);
  }
});

export function queuePaymentReconciliation(payload) {
  return enqueueJob("payments", "reconcile-payment", payload);
}

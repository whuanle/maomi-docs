export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production"
      && process.env.NEXT_PHASE !== "phase-production-build" && process.env.INDEXNOW_INTERVAL_SECONDS) {
    const { startIndexNow } = await import("./lib/indexnow-publisher");
    startIndexNow();
  }
}

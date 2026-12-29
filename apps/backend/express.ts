import { app } from "./app.ts";

const configuredPort = process.env["PORT"] || process.env["port"] || "9000";
const port = Number(configuredPort);

const server = app.listen(port, "0.0.0.0", (error) => {
  if (error) {
    console.error(`Failed to start server on port ${port}:`, error);
    process.exit(1);
  }
  console.log(`Server running on port ${port}`);
});

const shutdown = (signal: NodeJS.Signals): void => {
  console.log(`${signal} received. Shutting down gracefully.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 20_000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

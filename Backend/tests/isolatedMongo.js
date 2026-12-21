import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import mongoose from "mongoose";

export async function isolatedMongo(t) {
  if (spawnSync("mongod", ["--version"], { windowsHide: true }).error?.code === "ENOENT") {
    return t.skip("mongod is not installed");
  }
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  await once(server, "close");
  const dir = await mkdtemp(join(tmpdir(), "shreeji-catalog-"));
  const db = spawn("mongod", [
    "--dbpath", dir, "--bind_ip", "127.0.0.1", "--port", String(port),
    "--wiredTigerCacheSizeGB", "0.25",
  ], { windowsHide: true });
  const exited = once(db, "exit");
  t.after(async () => {
    await mongoose.disconnect();
    if (db.exitCode === null) db.kill();
    await exited;
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local mongod startup timed out")), 30000);
    db.stdout.on("data", chunk => {
      if (chunk.toString().includes("Waiting for connections")) {
        clearTimeout(timer);
        resolve();
      }
    });
    db.once("exit", code => {
      clearTimeout(timer);
      reject(new Error("Local mongod exited: " + code));
    });
  });
  await mongoose.connect("mongodb://127.0.0.1:" + port + "/isolated");
  return true;
}

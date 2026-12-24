import net from "node:net";

const ports = process.argv.slice(2).map(Number).filter(Boolean);
const timeoutMs = Number(process.env.WAIT_FOR_PORTS_TIMEOUT_MS ?? 120_000);
const startedAt = Date.now();

function canConnect(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(1000);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

while (Date.now() - startedAt < timeoutMs) {
  const results = await Promise.all(ports.map(canConnect));
  if (results.every(Boolean)) {
    console.log(`Ports ready: ${ports.join(", ")}`);
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

console.error(`Timed out waiting for ports: ${ports.join(", ")}`);
process.exit(1);

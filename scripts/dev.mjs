import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const apps = [
  { name: "api", dir: "backend", color: "\x1b[36m" },
  { name: "web", dir: "frontend", color: "\x1b[35m" },
];

const children = apps.map(({ name, dir, color }) => {
  const child = spawn(npm, ["run", "dev"], { cwd: dir, shell: process.platform === "win32" });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on("data", (data) => {
      for (const line of data.toString().split(/\r?\n/)) if (line) out.write(prefix + line + "\n");
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${prefix}exited with code ${code}`);
    shutdown();
  });
  return child;
});

function shutdown() {
  for (const child of children) if (!child.killed) child.kill();
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

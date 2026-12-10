// Uploads dist/ to Vercel production. The first try often fails with
// "Not authorized" and a second one goes through, so try up to 3 times.
const { spawnSync } = require("child_process");
const path = require("path");

const TRIES = 3;
for (let i = 1; i <= TRIES; i++) {
  const r = spawnSync("vercel --prod --scope ezbz3", {
    cwd: path.join(__dirname, "..", "dist"),
    shell: true,
    stdio: "inherit",
  });
  if (r.status === 0) process.exit(0);
  if (i < TRIES) console.log(`\n[vercel-deploy] Try ${i} failed, trying again...\n`);
}
console.error(`[vercel-deploy] Deploy failed ${TRIES} times.`);
process.exit(1);

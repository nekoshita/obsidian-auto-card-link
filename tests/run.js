import { execFileSync } from "child_process";
import { rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import esbuild from "esbuild";

const outfile = join(tmpdir(), `auto-card-link-tests-${process.pid}.cjs`);

try {
  await esbuild.build({
    entryPoints: ["tests/metadata_providers.test.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile,
  });
  execFileSync(process.execPath, [outfile], { stdio: "inherit" });
} finally {
  rmSync(outfile, { force: true });
}

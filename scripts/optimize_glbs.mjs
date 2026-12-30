import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const MODELS_DIR = path.join(ROOT, "public", "models");
const BACKUP_DIR = "C:\\Users\\yyx\\.gemini\\antigravity\\brain\\0b53a91e-a5d3-4fd9-a818-ec9f172ef368\\scratch\\glb_backup";

const env = {
  ...process.env,
  HTTP_PROXY: process.env.HTTP_PROXY || "http://127.0.0.1:7890",
  HTTPS_PROXY: process.env.HTTPS_PROXY || "http://127.0.0.1:7890",
};

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const sp = path.join(src, ent.name);
    const dp = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(sp, dp);
    else fs.copyFileSync(sp, dp);
  }
}

function listGlbs(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) listGlbs(p, out);
    else if (ent.name.toLowerCase().endsWith(".glb")) out.push(p);
  }
  return out;
}

if (!fs.existsSync(BACKUP_DIR)) {
  console.log("Backing up original GLBs ->", BACKUP_DIR);
  copyDir(MODELS_DIR, BACKUP_DIR);
} else {
  console.log("Backup already exists at", BACKUP_DIR);
}

const files = listGlbs(MODELS_DIR).sort();
let totalBefore = 0;
let totalAfter = 0;

for (const file of files) {
  const rel = path.relative(MODELS_DIR, file);
  const backupFile = path.join(BACKUP_DIR, rel);
  const srcFile = fs.existsSync(backupFile) ? backupFile : file;
  const origSize = fs.statSync(srcFile).size;
  totalBefore += origSize;

  const isPed = rel.toLowerCase().includes("pedestrians");
  const isHoodie = rel.toLowerCase().includes("streetwear_hoodie");
  const texSize = isPed && !isHoodie ? "512" : "1024";
  const tmpOut = file + ".opt.glb";

  try {
    const q = (s) => `"${s}"`;
    execFileSync(
      process.platform === "win32" ? "npx.cmd" : "npx",
      [
        "--yes",
        "@gltf-transform/cli",
        "optimize",
        q(srcFile),
        q(tmpOut),
        "--compress",
        "meshopt",
        "--texture-compress",
        "webp",
        "--texture-size",
        texSize,
        "--simplify",
        "false",
        "--join",
        "false",
        "--flatten",
        "false",
        "--palette",
        "false",
      ],
      { env, stdio: "inherit", shell: process.platform === "win32" }
    );
    const newSize = fs.statSync(tmpOut).size;
    if (newSize > 1024 && newSize < origSize) {
      fs.renameSync(tmpOut, file);
      totalAfter += newSize;
      console.log(
        `[OPT] ${rel}: ${(origSize / 1048576).toFixed(2)} MB -> ${(newSize / 1048576).toFixed(2)} MB (-${(100 * (1 - newSize / origSize)).toFixed(1)}%)`
      );
    } else {
      fs.rmSync(tmpOut, { force: true });
      fs.copyFileSync(srcFile, file);
      totalAfter += origSize;
      console.log(`[KEEP] ${rel}: kept original (${(origSize / 1048576).toFixed(2)} MB)`);
    }
  } catch (err) {
    fs.rmSync(tmpOut, { force: true });
    fs.copyFileSync(srcFile, file);
    totalAfter += origSize;
    console.warn(`[RESTORE] ${rel}: failed (${err.message})`);
  }
}

console.log(
  `TOTAL GLBs: ${(totalBefore / 1048576).toFixed(2)} MB -> ${(totalAfter / 1048576).toFixed(2)} MB (-${(100 * (1 - totalAfter / totalBefore)).toFixed(1)}%)`
);

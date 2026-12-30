import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const MESH_OPT_DIR = path.join(ROOT, "tools", "nyc-mesh-opt");
const MESH_OPT_EXE = path.join(MESH_OPT_DIR, "target", "release", "nyc-mesh-opt.exe");
const DESKTOP_DIR = path.join(ROOT, "desktop");
const DESKTOP_EXE = path.join(DESKTOP_DIR, "target", "release", "NYC_Zombie_Crisis.exe");
const OUT_DIR = path.resolve(ROOT, "..", "NYC_Zombie_Crisis_EXE");
const OUT_RES_DIR = path.join(OUT_DIR, "resources");

const env = {
  ...process.env,
  HTTP_PROXY: process.env.HTTP_PROXY || "http://127.0.0.1:7890",
  HTTPS_PROXY: process.env.HTTPS_PROXY || "http://127.0.0.1:7890",
};

function dirSize(dir) {
  let sum = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) sum += dirSize(p);
    else sum += fs.statSync(p).size;
  }
  return sum;
}

console.log("[1/4] Building web bundle (npm run build)...");
execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
  cwd: ROOT,
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (!fs.existsSync(MESH_OPT_EXE)) {
  console.log("[2/4] Building nyc-mesh-opt release binary...");
  execFileSync("cargo", ["build", "--release"], { cwd: MESH_OPT_DIR, env, stdio: "inherit" });
} else {
  console.log("[2/4] Using existing nyc-mesh-opt.exe");
}

console.log("[3/4] Packing pre-compressed gzip resources ->", OUT_RES_DIR);
fs.mkdirSync(OUT_DIR, { recursive: true });
execFileSync(MESH_OPT_EXE, ["pack-gz", DIST_DIR, OUT_RES_DIR], { stdio: "inherit" });

console.log("[4/4] Building native Rust WebView2 launcher (NYC_Zombie_Crisis.exe)...");
execFileSync("cargo", ["build", "--release"], { cwd: DESKTOP_DIR, env, stdio: "inherit" });

const dstExe = path.join(OUT_DIR, "NYC_Zombie_Crisis.exe");
fs.copyFileSync(DESKTOP_EXE, dstExe);

const readme = `纽约丧尸危机 1:1 曼哈顿 — 独立桌面版 (NYC_Zombie_Crisis.exe)
================================================================

启动方式：
  双击 NYC_Zombie_Crisis.exe 即可直接进入游戏（请保持本目录下的 resources 文件夹与 exe 同级）。

运行环境：
  - Windows 10 / 11 (x64)
  - Microsoft Edge WebView2 Runtime（Win10/11 默认自带）
  - 内置多线程 gzip 静态资源服务（仅监听 127.0.0.1 随机端口，无需联网）
  - 已写入 NVIDIA Optimus / AMD 高性能独显导出符号，并附带 D3D11 硬件加速启动参数

常用操作：
  - 指挥官：1-3 选机动小队，F1-F3 接管第一人称单兵，右下角运-20 空投补给/装甲车/M1 坦克/炮艇，Space 暂停
  - 第一人称单兵：Q 无线电报敌，J 绿色空投烟雾，L 战术手电，E 进出地铁/搜刮箱/交互，F 登车/路障，V 切 FPS/TPS，T 返回指挥官
  - 第一人称坦克：WASD 驾驶碾压，左键 120mm 主炮，右键同轴机枪，C 切视角，F 下车
`;
fs.writeFileSync(path.join(OUT_DIR, "启动说明.txt"), readme, "utf8");

const distMB = dirSize(DIST_DIR) / 1048576;
const pkgMB = dirSize(OUT_DIR) / 1048576;
const exeMB = fs.statSync(dstExe).size / 1048576;
console.log(
  `DONE! dist=${distMB.toFixed(2)} MB -> NYC_Zombie_Crisis_EXE=${pkgMB.toFixed(2)} MB (exe=${exeMB.toFixed(2)} MB, -${(100 * (1 - pkgMB / distMB)).toFixed(1)}%)`
);
console.log("OUTPUT:", OUT_DIR);

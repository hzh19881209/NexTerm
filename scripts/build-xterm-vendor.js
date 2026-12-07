// 生成前端文件 public/vendor/xterm.js（使用官方标准 @xterm/xterm 产物）。
//
// 背景说明：
// 此前曾对 xterm 源码打过自定义补丁（补丁 1 将备用缓冲区构造参数 hasScrollback
// 改为 true，补丁 3 在 alt→normal 切换时把备用屏滚出的行 push 到主缓冲区）：
//   1) 将 alt.hasScrollback 改为 true 破坏了 xterm.js 原生 Alternate Scroll Mode
//      （Terminal.ts 中 `if (!this.buffer.hasScrollback)` 将滚轮转为方向键发送给
//      未开启鼠标上报的 vim/less/man 等备用屏程序），导致进入 vim 后鼠标滚轮失效；
//   2) 补丁 3 的 _nextermFlushAltText 在退出 vim（DECRST 1049）时把备用屏滚出
//      的行直接 push 到主缓冲区末尾并递增 ybase/ydisp，既在主屏左下角残留 vim 内容，
//      又使紧随其后的 restoreCursor（savedY - ybase）光标位置错位。
//
// 因此现统一使用本地依赖 node_modules/@xterm/xterm/lib/xterm.js 官方原版产物，
// 与服务端 @xterm/headless 保持完全一致的标准 VT100/xterm 备用缓冲区语义：
//   - 开启鼠标上报的 TUI（如 Codex、vim mouse=a）：由 xterm 转发鼠标滚轮事件；
//   - 未开启鼠标上报的备用屏程序（如默认 vim/vi/less/man）：由 xterm 自动转方向键；
//   - 退出备用屏（CSI ? 1049 l）：干净恢复进入前的主屏幕与光标，无任何内容残留。

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'node_modules', '@xterm', 'xterm', 'lib', 'xterm.js');
const vendor = path.join(root, 'public', 'vendor');
const outJs = path.join(vendor, 'xterm.js');

function fail(message) {
  console.error(`[build-xterm-vendor] ${message}`);
  process.exit(1);
}

if (!fs.existsSync(source)) {
  fail('未找到 node_modules/@xterm/xterm/lib/xterm.js，请先执行 npm install');
}

fs.mkdirSync(vendor, { recursive: true });
fs.copyFileSync(source, outJs);

const size = fs.statSync(outJs).size;
if (size < 50000) {
  fail(`生成的 public/vendor/xterm.js 异常（${size} 字节）`);
}

console.log(`[build-xterm-vendor] 已生成 ${path.relative(root, outJs)}（${size} 字节，官方标准 @xterm/xterm）`);

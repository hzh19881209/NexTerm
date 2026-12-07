// 校验 public/vendor/xterm.js 完整、语法正确且不含会破坏 vim/TUI 的旧补丁。
// 用法：node scripts/check-xterm-patch.js
// 校验项：
//   1. 备用缓冲区保持官方 hasScrollback=false（保证 vim/less/man 等未开启鼠标上报的
//      备用屏程序可通过 Alternate Scroll Mode 接收滚轮方向键）；
//   2. 包含原生 !this.buffer.hasScrollback 备用屏滚轮转方向键逻辑；
//   3. 不含已废弃的 _nextermFlushAltText / _nextermAccumAltLine（避免退出 vim 后
//      主屏左下角残留内容并破坏 restoreCursor）；
//   4. 不含已废弃的 wheel-local 补丁（避免 Codex 滚轮异常）；
//   5. 产物语法可正常解析。
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'public', 'vendor', 'xterm.js');
if (!fs.existsSync(file)) {
  console.error('[check-xterm-patch] 未找到 public/vendor/xterm.js（应由 build-xterm-vendor.js 生成）');
  process.exit(1);
}
const code = fs.readFileSync(file, 'utf8');
let ok = true;

// 1. 禁止把 alt buffer 的 hasScrollback 改成 true（否则破坏 vim/less/man 滚轮）。
const hasStandardAltBuffer = /this\._alt\s*=\s*new\s+[\w$.]+\(\s*(?:false|!1)\s*,\s*this\._optionsService\s*,\s*this\._bufferService\s*\)/.test(code);
const hasPatchedAltBuffer = /this\._alt\s*=\s*new\s+[\w$.]+\(\s*(?:true|!0)\s*,\s*this\._optionsService\s*,\s*this\._bufferService\s*\)/.test(code)
  || code.includes('nexterm-alt-scrollback');
if (!hasStandardAltBuffer || hasPatchedAltBuffer) {
  console.error('[check-xterm-patch] 检测到非标准备用缓冲区（alt hasScrollback 必须保持 false，否则 vim/less 鼠标滚轮失效）');
  ok = false;
}

// 2. 确认包含原生备用屏滚轮转方向键逻辑。
if (!code.includes('!this.buffer.hasScrollback')) {
  console.error('[check-xterm-patch] 未找到原生 Alternate Scroll Mode（!this.buffer.hasScrollback）逻辑');
  ok = false;
}

// 3. 禁止旧补丁 3（alt→normal 刷入主屏），否则退出 vim 左下角残留内容且光标错位。
if (code.includes('_nextermAccumAltLine') || code.includes('_nextermFlushAltText')) {
  console.error('[check-xterm-patch] 检测到已废弃的 alt-history 补丁（_nextermFlushAltText），会导致退出 vim 后主屏左下角残留内容');
  ok = false;
}

// 4. 禁止旧 wheel-local 补丁。
const buggyWheelPatch = 'this.element && this.element.classList.contains("enable-mouse-events") && this._bufferService.buffer.type === "alternate"';
if (code.includes(buggyWheelPatch) || code.includes('nexterm-wheel-local')) {
  console.error('[check-xterm-patch] 检测到已废弃的 wheel-local 补丁；TUI 的滚轮必须交回终端处理');
  ok = false;
}

// 5. 语法校验。
if (ok) {
  try {
    new Function(code);
  } catch (error) {
    console.error(`[check-xterm-patch] xterm.js 语法解析失败：${error.message}`);
    ok = false;
  }
}

if (!ok) process.exit(1);
console.log('[check-xterm-patch] xterm.js 校验通过（标准 alt buffer + Alternate Scroll Mode + 无主屏残留补丁）');

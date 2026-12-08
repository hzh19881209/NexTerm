const { Terminal } = require('@xterm/headless');
const { SerializeAddon } = require('@xterm/addon-serialize');
const { Unicode11Addon } = require('@xterm/addon-unicode11');

// Keep the resolved screen, not the sequence of redraws that produced it.
const SCROLLBACK = 1000;

class TerminalScreen {
  constructor(cols, rows) {
    // SSH streams come from a real PTY (kernel ONLCR handles cooked-mode LF).
    // convertEol MUST stay false so raw-mode TUIs (e.g. agy) that emit bare LF
    // followed by CSI D/C keep their exact cursor column instead of snapping to col 0.
    this.terminal = new Terminal({ cols, rows, scrollback:SCROLLBACK, convertEol:false, allowProposedApi:true });
    this.serializer = new SerializeAddon();
    this.unicode11 = new Unicode11Addon();
    this.terminal.loadAddon(this.serializer);
    this.terminal.loadAddon(this.unicode11);
    this.terminal.unicode.activeVersion = '11';
    this.seq = 0;
    this.disposed = false;
  }

  write(data, onParsed) {
    if (this.disposed) return;
    this.terminal.write(data, () => {
      if (!this.disposed) onParsed(++this.seq);
    });
  }

  // xterm parses asynchronously. Queue control operations behind earlier
  // writes so a snapshot and its sequence number always describe the same frame.
  flush(callback) {
    if (this.disposed) return;
    this.terminal.write('', () => { if (!this.disposed) callback(); });
  }

  resize(cols, rows) {
    this.flush(() => this.terminal.resize(cols, rows));
  }

  serializeExtraModes() {
    let modes = '';
    const core = this.terminal?._core;
    const encoding = core?.coreMouseService?.activeEncoding;
    // @xterm/addon-serialize restores mouse tracking protocol (?9/?1000/?1002/?1003)
    // but omits mouse encoding (?1006 SGR / ?1016 SGR_PIXELS). Without ?1006h,
    // a snapshot restore (RIS \x1bc + frame) resets xterm back to DEFAULT encoding,
    // which emits via onBinary instead of onData and breaks Codex/TUI mouse selection.
    if (encoding === 'SGR') modes += '\x1b[?1006h';
    else if (encoding === 'SGR_PIXELS') modes += '\x1b[?1016h';
    if (core?.coreService?.isCursorHidden) modes += '\x1b[?25l';
    return modes;
  }

  snapshot(callback) {
    this.flush(() => {
      const serialized = this.serializer.serialize({ scrollback:SCROLLBACK }) + this.serializeExtraModes();
      callback({
        seq:this.seq, cols:this.terminal.cols, rows:this.terminal.rows,
        data:Buffer.from(serialized).toString('base64')
      });
    });
  }

  dispose() {
    this.disposed = true;
    this.terminal.dispose();
  }
}

module.exports = { TerminalScreen, SCROLLBACK };

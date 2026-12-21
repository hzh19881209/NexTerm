(function initApprovalPromptModule(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.NexTermApprovalPrompt = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const APPROVAL_BLOCK_MAX_LINES = 28;
  const APPROVAL_CARD_MAX_LINES = 44;
  const APPROVAL_BLOCK_MAX_BYTES = 8_000;
  const AGY_CARD_MAX_LINES = 120;
  const AGY_BLOCK_MAX_CHARS = 20_000;
  const APPROVAL_EXPANDED_MAX_LINES = 240;
  const STALE_TRAILING_NONEMPTY_LINES = 14;

  // --- Shared regexes --------------------------------------------------------
  // Running / spinner lines across Codex, Antigravity (agy/Gemini), OpenCode.
  // Deliberately exclude static bottom status bars (e.g. "ctrl+p commands",
  // "tab switch agent", "? for shortcuts", "92% context left") and modal key
  // hints ("Enter to confirm · Esc to cancel", "←/→ select · enter confirm · esc reject").
  const CODEX_ACTIVE_RE = /(?:^|\n)\s*[•●]\s+.+\(\s*\d+(?:s|m|h).*?esc\s+to\s+interr/i;
  const CODEX_IDLE_RE = /(?:^|\n)\s*›\s*Ask Codex to do anything\s*(?:\n|$)/i;
  const CODEX_COMPLETE_RE = /(?:^|\n)\s*[─━-]+\s*Worked for\s+\d[^\n]*/i;

  const SPINNER_GLYPH_CLASS = '[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒✦✧✶✸✹✺✻✼✽•●◦◌*]';
  const STATIC_STATUS_BAR_RE = /(?:ctrl\+[a-z]|\btab\s+(?:switch|to|mode|agents?)\b|shift\+tab|\?\s+for\s+shortcuts|\b\d+%\s*(?:context|ctx)\b|\bcommands?\b\s*[·•|]|\benter\s+(?:to\s+)?(?:confirm|select|accept|send|submit)\b|\bpress\s+enter\s+to\s+confirm\b|\bwaiting\s+for\s+(?:approval|confirmation|input)\b|\b←\/→|\bh\/l\b|\b↑\/↓|\btip:\s|\bhint:\s)/i;
  const ACTIVE_SPINNER_LINE_RE = new RegExp(
    `^\\s*${SPINNER_GLYPH_CLASS}\\s+(?!\\d+\\.)\\S[^\\n]*(?:\\(\\s*\\d+(?:\\.\\d+)?(?:ms|s|m|h)\\b|\\b\\d+(?:\\.\\d+)?(?:s|m|h)\\b\\s*(?:[·•|,]\\s*)?(?:esc\\s+to\\s+(?:cancel|interr)|elapsed)|\\besc\\s+to\\s+(?:cancel|interr))`,
    'i'
  );
  const ACTIVE_GENERIC_SPINNER_RE = new RegExp(
    `^\\s*${SPINNER_GLYPH_CLASS}\\s+(?!\\d+\\.)(?:[^\\n]*\\(\\s*(?:esc\\s+to\\s+(?:cancel|interr)[^\\n]*|\\d+(?:\\.\\d+)?(?:s|m|h)[^\\n]*)\\)|[^\\n]*\\besc\\s+to\\s+(?:cancel|interr)[^\\n]*|(?:Thinking|Working|Running|Generating|Executing|Planning|Searching|Reading|Writing|Editing|Calling|Streaming|Waiting|Analyzing|Building|Testing)\\b(?:[^\\n]*\\.\\.\\.|[^\\n]*…|[^\\n]*\\d+(?:\\.\\d+)?(?:s|m|h)))`,
    'i'
  );

  // Codex structured prompts
  const CODEX_APPROVAL_MENU_RE = /(?:^|\n)\s*(?:[›❯▸>●]\s*)?1\.\s*Yes,\s*proceed\b[\s\S]{0,2200}?(?:(?:^|\n)\s*(?:[›❯▸>●]\s*)?[23]\.\s*(?:Yes,|No,)|(?:^|\n)\s*Press enter to confirm or esc to cancel)/i;
  const CODEX_QUESTION_RE = /(?:^|\n)\s*Question\s+\d+\/\d+\s+\(\d+\s+unanswered\)[\s\S]{0,2200}?(?:^|\n)\s*enter to submit answer/i;
  const CODEX_ANCHOR_RE = /(?:Would you like to (?:run|apply|execute|make the following edits)|Press enter to confirm or esc to|Question\s+\d+\/\d+\s+\(\d+\s+unanswered\)|enter to submit answer|needs your approval|Approval requested|main needs input)/i;
  const CODEX_PROMPT_TITLE_RE = /^\s*(?:Would you like to (?:run|apply|execute|make)\b|Question\s+\d+\/\d+\s+\(\d+\s+unanswered\))/i;
  const CODEX_EDIT_TITLE_RE = /^\s*Would you like to make the following edits\?\s*$/i;
  const CODEX_PROCEED_ROW_RE = /^\s*(?:[›❯▸>●]\s*)?1\.\s*Yes,\s*proceed\b/i;

  // Antigravity CLI (agy / Gemini CLI) prompts
  const AGY_TITLE_RE = /(?:(?<!Would\s+you\s+like\s+to\s+)\b(?:Run|Execute|Allow|Approve|Accept|Apply|Confirm|Permit|Grant|Edit|Write|Create|Modify|Delete|Remove|Read|Overwrite|Save|Update|Use|Call|Invoke|Fetch|Open|Browse|Access|Trust)\s+(?:this|these|the)\s+(?:(?:file|code|shell|bash|terminal|mcp|tool|web|network|browser|sandbox|workspace|folder|directory|project)\s+)?(?:command|commands|file|files|edit|edits|change|changes|diff|diffs|patch|patches|tool|tools|call|calls|action|actions|operation|operations|script|scripts|request|requests|url|urls|write|writes|creation|modification|deletion|update|updates|execution|access|folder|directory|workspace|project)s?\b\??|\b(?:Run|Execute|Allow|Approve|Accept|Apply|Confirm|Edit|Write|Create|Modify|Delete|Remove|Overwrite|Save|Trust|Fetch|Open|Call|Invoke)\s+(?:file\s+(?:edit|edits|change|changes|write|creation|deletion)|shell\s+command|tool\s+call|mcp\s+tool|command|commands|edit|edits|change|changes|patch|diff|action|request|url)\s*\?|\bAllow\s+(?:execution|creation|modification|deletion|access|overwriting)\s+(?:of|to)\b|\bAllow\s+(?:editing|writing|creating|modifying|deleting|reading|running|overwriting|fetching|calling|using|opening|browsing)\s+\S+|\bDo\s+you\s+want\s+to\s+(?:proceed|allow|accept|approve|apply|confirm|run|execute|edit|write|create|modify|delete|remove|overwrite|save|update|continue|trust|call|invoke|use|fetch|open|browse)\b|\bDo\s+you\s+trust\s+(?:this|the)\b|\b(?:Tool|Command|File|Edit|MCP|Browser|Network)\s+permission\b|\b(?:Approval|Confirmation)\s+required\b|\bAction\s+requires\s+(?:approval|confirmation)\b|\bBypass\s+sandbox\b|\boutside\s+(?:the\s+)?(?:sandbox|workspace)\b)/i;
  const AGY_OPTION_ONCE_RE = /(?:^|\n)\s*(?:[│┃▎▌▍║]\s*)?(?:[❯›▸▶►>●◉→➜➤]\s*)?(?:1[.)]\s*)?Yes,\s*(?:allow\s+once|allow\b|accept\b|approve\b|run\b|execute\b|edit\b|write\b|create\b|modify\b|delete\b|remove\b|read\b|apply\b|overwrite\b|save\b|update\b|continue\b|confirm\b|permit\b|grant\b|trust\b|fetch\b|open\b|browse\b|call\b|invoke\b|use\b|once\b|always\b|auto[- ]?(?:accept|approve|allow)\b)/i;
  const AGY_FOCUSED_MENU_RE = /(?:^|\n)\s*(?:[│┃▎▌▍║]\s*)?(?:(?:[❯›▸▶►>●◉→➜➤]\s*)1[.)]\s*(?!Yes,\s*proceed\b)(?:Yes\b|Allow\b|Accept\b|Approve\b|Confirm\b|Trust\b|Apply\b|Run\b)[^\n]*\n\s*(?:[│┃▎▌▍║]\s*)?2[.)]\s*(?:Yes\b|Always\b|Allow\b|Accept\b|Auto[- ]?(?:accept|approve|allow)\b|No\b|Reject\b|Deny\b|Cancel\b|Decline\b|Skip\b)|1[.)]\s*(?!Yes,\s*proceed\b)(?:Yes\b|Allow\b|Accept\b|Approve\b|Confirm\b|Trust\b|Apply\b|Run\b)[^\n]*\n\s*(?:[│┃▎▌▍║]\s*)?[❯›▸▶►>●◉→➜➤]\s*2[.)]\s*(?:Yes\b|Always\b|Allow\b|Accept\b|Auto[- ]?(?:accept|approve|allow)\b|No\b|Reject\b|Deny\b|Cancel\b|Decline\b|Skip\b))/i;
  const AGY_CONFIRM_HINT_RE = /(?<!Press\s)\bEnter\s+(?:to\s+)?(?:confirm|select|accept|submit)\s*[·•|,\/]\s*Esc\s+(?:to\s+)?(?:cancel|reject|dismiss)\b/i;
  const AGY_COMMAND_PROMPT_RE = /\b(?:run|execute)\s+(?:this\s+|the\s+)?(?:shell\s+)?command\s*\?|\ballow\s+execution\s+of\b|\byes,\s*(?:run|execute)\s+(?:this\s+|the\s+)?command\b/i;
  const FOLDED_ROW_RE = /^(?:\.{3}|…|⋯|@@)?\s*[\[(]?\s*\+?(\d+)\s+(?:(?:more|additional|earlier)\s+)?lines?(?:\s+(?:omitted|hidden|folded|collapsed|truncated))?\s*[\])]?\s*(?:\.{3}|…|⋯|@@)?$/i;
  const CODEX_FOLDED_HEADER_RE = /^\s*\[\s*(?:\.{3}|…|⋯)\s+\d+\s+lines?\s*\](?:\s+[^\n]{1,24}\s+view all)?\s*$/i;
  const AGY_EXPAND_HINT_RE = /(?:\bctrl\+g\b[^\n]{0,30}\b(?:expand|review|details|full|edit)\b|\b(?:expand|review|details|full|edit)\b[^\n]{0,30}\bctrl\+g\b)/i;
  const OPENCODE_FULLSCREEN_HINT_RE = /\bctrl\+f\s+fullscreen\b/i;
  const OPENCODE_MINIMIZE_HINT_RE = /\bctrl\+f\s+minimize\b/i;

  // OpenCode CLI prompts
  const OPENCODE_TITLE_RE = /(?:\bPermission\s+(?:required|request)\b|\bConfirm\s+always\s+allow\b)/i;
  const OPENCODE_SECOND_CONFIRM_RE = /\bConfirm\s+always\s+allow\b/i;
  const OPENCODE_HORIZONTAL_BAR_RE = /(?:Allow\s+once|Always\s+allow|Allow\s+always)[^\n]{0,80}(?:Allow\s+always|Always\s+allow|Reject|Deny|Cancel)/i;
  const OPENCODE_SECOND_CONFIRM_BUTTONS_RE = /(?:Confirm|Yes|Allow\s+always|Always\s+allow)[^\n]{0,80}(?:Cancel|Reject|No|Deny)/i;
  const OPENCODE_NAV_HINT_RE = /(?:←\s*\/?\s*→|←\s+→|\bh\s*\/\s*l\b)[^\n]*(?:\benter\s+(?:to\s+)?(?:confirm|select|submit)\b|\besc\s+(?:to\s+)?(?:reject|dismiss|cancel)\b)/i;
  const OPENCODE_SINGLE_KEY_RE = /\[enter\]\s*allow\b[^\n]*(?:\[a\]\s*always\b|\[d\]\s*(?:deny|reject)\b|\[esc\]\s*(?:reject|cancel|dismiss)\b)/i;
  const ESC_REJECT_HINT_RE = /\besc\s+(?:to\s+)?(?:reject|dismiss|cancel)\b|\[\s*esc\s*\]\s*(?:reject|dismiss|cancel)\b/i;
  const ESC_CANCEL_HINT_RE = /\besc\s+(?:to\s+)?(?:cancel|reject|dismiss)\b|\(\s*esc\s*\)|\[\s*esc\s*\]/i;

  // Box / rail helpers
  const BOX_TOP_RE = /^\s*[╭┌╔][─━═┬╦\-][^\n]*[─━═┬╦\-][╮┐╗]\s*$/;
  const BOX_BOTTOM_RE = /^\s*[╰└╚][─━═┴╩\-][^\n]*[─━═┴╩\-][╯┘╝]\s*$/;
  const BOX_SIDE_RE = /^\s*[│║]/;
  const RAIL_LINE_RE = /^\s*[┃▎▌▍│║](?:\s|$)/;
  const YES_NO_PROMPT_RE = /(?:\[\s*Y\s*\/\s*n\s*\]|\[\s*y\s*\/\s*N\s*\]|\(\s*y\s*\/\s*n\s*\))/;

  const FOCUS_PREFIX_RE = /^([❯›▸▶►>●◉→➜➤])\s*/;
  const NUMBERED_OPTION_RE = /^(?:([❯›▸▶►>●◉→➜➤])\s*)?(\d+)[.)]\s+(.+?)\s*$/;
  const UNNUMBERED_OPTION_RE = /^(?:([❯›▸▶►>●◉→➜➤])\s*|\s{2,})(.+?)\s*$/;

  function stripDecor(line) {
    let text = String(line || '');
    // Strip outer box borders or left rail
    text = text.replace(/^\s*[│║┃▎▌▍]\s?/, '');
    text = text.replace(/\s?[│║┃▎▌▍]\s*$/, '');
    return text;
  }

  function isActiveSpinnerLine(rawLine) {
    const line = String(rawLine || '').trim();
    if (!line) return false;
    if (STATIC_STATUS_BAR_RE.test(line)) return false;
    if (AGY_CONFIRM_HINT_RE.test(line) || OPENCODE_NAV_HINT_RE.test(line) || OPENCODE_SINGLE_KEY_RE.test(line)) return false;
    if (/^\s*(?:[│┃▎▌▍║]\s*)?(?:[❯›▸▶►>●◉→➜➤]\s*)?\d+[.)]\s+/.test(line)) return false;
    if (CODEX_ACTIVE_RE.test(line)) return true;
    return ACTIVE_SPINNER_LINE_RE.test(line) || ACTIVE_GENERIC_SPINNER_RE.test(line);
  }

  function lastActiveSpinnerLineIndex(lines) {
    let found = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (isActiveSpinnerLine(lines[i])) found = i;
    }
    return found;
  }

  function lastPatternLineIndex(lines, regex) {
    let found = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (regex.test(lines[i])) found = i;
    }
    return found;
  }

  function lastMultilineMatchLineIndex(text, regex) {
    const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
    const globalRe = new RegExp(regex.source, flags);
    let lastEnd = -1;
    let match;
    while ((match = globalRe.exec(text)) !== null) {
      lastEnd = match.index + match[0].length;
      if (!match[0].length) globalRe.lastIndex += 1;
    }
    if (lastEnd < 0) return -1;
    return text.slice(0, lastEnd).split('\n').length - 1;
  }

  function classifyOptionKind(label) {
    const text = String(label || '').trim();
    if (!text) return '';
    // Check deny first so "No, suggest changes" or "Don't allow" does not match "allow"
    if (/^(?:no\b|reject\b|deny\b|cancel\b|dismiss\b|decline\b|skip\b|abort\b|stop\b|don'?t\s+(?:allow|accept|apply|run|edit)\b|do\s+not\s+(?:allow|accept|apply|run|edit)\b)/i.test(text)) {
      return 'deny';
    }
    if (/\b(?:don'?t\s+ask\s+again|do\s+not\s+ask\s+again|allow\s+always|always\s+allow|allow\s+for\s+this\s+session|allow\s+all|accept\s+all|auto[- ]?(?:accept|approve|allow)|for\s+(?:the\s+rest\s+of\s+)?this\s+(?:session|conversation)|always\b|remember\b|trust\s+this)\b/i.test(text)) {
      return 'approve_always';
    }
    if (/^(?:yes\b|allow\b|proceed\b|confirm\b|apply\b|continue\b|approve\b|run\b|accept\b|overwrite\b|save\b|trust\b)/i.test(text)) {
      return 'approve_once';
    }
    if (/\b(?:reject\b|suggest\s+changes|give\s+feedback|provide\s+feedback|tell\s+\w+\s+what\s+to\s+do\s+differently)\b/i.test(text)) {
      return 'deny';
    }
    return '';
  }

  function parseHorizontalButtons(blockLines) {
    // Scan bottom-up for a horizontal button row
    for (let i = blockLines.length - 1; i >= 0; i -= 1) {
      const cleaned = stripDecor(blockLines[i]).trim();
      if (!cleaned) continue;
      if (OPENCODE_SINGLE_KEY_RE.test(cleaned)) continue;
      if (OPENCODE_NAV_HINT_RE.test(cleaned)) continue;
      if (AGY_CONFIRM_HINT_RE.test(cleaned) || /\bPress\s+enter\s+to\s+confirm\b/i.test(cleaned) || /\benter\s+to\s+confirm\b/i.test(cleaned)) continue;
      if (!/(?:Allow\s+once|Allow\s+always|Always\s+allow|Reject|Deny|Cancel|Confirm)/i.test(cleaned)) continue;
      // Split buttons separated by 2+ spaces, pipes, or middots, or bracketed tokens
      const rawTokens = cleaned.split(/\s{2,}|\s*[|│]\s*/).map((item) => item.trim()).filter(Boolean);
      const tokens = [];
      for (const tok of rawTokens) {
        const strippedTok = tok.replace(FOCUS_PREFIX_RE, '').replace(/^\[(.+)\]$/, '$1').trim();
        if (classifyOptionKind(strippedTok) && !/\s+(?:Allow\s+once|Allow\s+always|Always\s+allow|Reject|Deny|Cancel|Confirm|No)\b/i.test(strippedTok)) {
          tokens.push(tok);
          continue;
        }
        const btnRe = /(?:[❯›▸>●]\s*)?(?:\[[^\]]+\]|Allow\s+once|Allow\s+always|Always\s+allow|Confirm|Reject|Deny|Cancel|Yes|No)/gi;
        const matches = tok.match(btnRe);
        // Only treat a single-space string as a button row when buttons account
        // for the whole token (no prose words like "Press enter to ... or esc to ...")
        const leftover = tok.replace(btnRe, '').replace(/[\s·•|/]+/g, '');
        if (matches && matches.length >= 2 && !leftover) {
          for (const m of matches) tokens.push(m.trim());
        } else {
          tokens.push(tok);
        }
      }
      if (tokens.length < 2) continue;

      const parsed = [];
      let bracketCount = 0;
      for (let idx = 0; idx < tokens.length; idx += 1) {
        let token = tokens[idx];
        let focusedByGlyph = false;
        const glyphMatch = token.match(FOCUS_PREFIX_RE);
        if (glyphMatch) {
          focusedByGlyph = true;
          token = token.slice(glyphMatch[0].length).trim();
        }
        let focusedByBracket = false;
        const bracketMatch = token.match(/^\[(.+)\]$/);
        if (bracketMatch) {
          focusedByBracket = true;
          bracketCount += 1;
          token = bracketMatch[1].trim();
        }
        const kind = classifyOptionKind(token);
        if (!kind) continue;
        parsed.push({
          index: parsed.length,
          label: token,
          kind,
          focusedByGlyph,
          focusedByBracket
        });
      }
      if (parsed.length >= 2 && parsed.some((o) => o.kind === 'approve_once' || o.kind === 'approve_always')) {
        let focusedIndex = parsed.findIndex((o) => o.focusedByGlyph);
        if (focusedIndex < 0 && bracketCount === 1) {
          focusedIndex = parsed.findIndex((o) => o.focusedByBracket);
        }
        if (focusedIndex < 0) focusedIndex = 0;
        return {
          layout: 'horizontal_buttons',
          options: parsed.map(({ index, label, kind }) => ({ index, label, kind })),
          focusedIndex,
          lineIndex: i
        };
      }
    }
    return null;
  }

  function parseSingleKeyBar(blockLines) {
    for (let i = blockLines.length - 1; i >= 0; i -= 1) {
      const cleaned = stripDecor(blockLines[i]).trim();
      if (!OPENCODE_SINGLE_KEY_RE.test(cleaned)) continue;
      const singleKeys = {};
      const options = [];
      if (/\[enter\]\s*allow\b/i.test(cleaned)) {
        singleKeys.approve_once = '\r';
        options.push({ index: options.length, label: '[enter] allow', kind: 'approve_once', key: '\r' });
      }
      if (/\[a\]\s*always\b/i.test(cleaned)) {
        singleKeys.approve_always = 'a';
        options.push({ index: options.length, label: '[a] always', kind: 'approve_always', key: 'a' });
      }
      if (/\[d\]\s*(?:deny|reject)\b/i.test(cleaned)) {
        singleKeys.deny = 'd';
        options.push({ index: options.length, label: '[d] deny', kind: 'deny', key: 'd' });
      } else if (/\[esc\]\s*(?:reject|cancel|dismiss|deny)\b/i.test(cleaned)) {
        singleKeys.deny = '\u001b';
        options.push({ index: options.length, label: '[esc] reject', kind: 'deny', key: '\u001b' });
      }
      if (options.length >= 2) {
        return {
          layout: 'single_key',
          options,
          focusedIndex: 0,
          singleKeys,
          lineIndex: i
        };
      }
    }
    return null;
  }

  function parseVerticalOptions(blockLines) {
    // 1) Try numbered vertical options first
    const numberedGroups = [];
    let currentGroup = [];
    for (let i = 0; i < blockLines.length; i += 1) {
      const cleaned = stripDecor(blockLines[i]).trim();
      const match = cleaned.match(NUMBERED_OPTION_RE);
      if (match) {
        const number = Number(match[2]);
        const label = match[3].trim();
        const kind = classifyOptionKind(label);
        if (kind) {
          if (number === 1 && currentGroup.length) {
            numberedGroups.push(currentGroup);
            currentGroup = [];
          }
          currentGroup.push({
            number,
            label,
            kind,
            focused: Boolean(match[1]),
            lineIndex: i
          });
          continue;
        }
        // Preserve intermediate non-yes/no menu items (e.g. "3. Edit in external editor")
        // when strictly numbered in sequence so arrow-key offsets stay accurate.
        if (currentGroup.length && number === currentGroup[currentGroup.length - 1].number + 1) {
          currentGroup.push({
            number,
            label,
            kind: 'other',
            focused: Boolean(match[1]),
            lineIndex: i
          });
          continue;
        }
      }
      // Allow wrapped continuation lines inside a numbered option, but close group on separator/hint
      if (currentGroup.length && (!cleaned || AGY_CONFIRM_HINT_RE.test(cleaned) || /Press enter to confirm/i.test(cleaned))) {
        numberedGroups.push(currentGroup);
        currentGroup = [];
      }
    }
    if (currentGroup.length) numberedGroups.push(currentGroup);
    const validNumbered = numberedGroups.filter((g) => {
      if (g.length < 2) return false;
      const approvalCount = g.filter((item) => item.kind && item.kind !== 'other').length;
      return approvalCount >= 2;
    });
    if (validNumbered.length) {
      const group = validNumbered[validNumbered.length - 1];
      const focusedIndex = Math.max(0, group.findIndex((item) => item.focused));
      return {
        layout: 'vertical_numbered',
        options: group.map((item, idx) => ({ index: idx, number: item.number, label: item.label, kind: item.kind })),
        focusedIndex,
        firstLineIndex: group[0].lineIndex,
        lastLineIndex: group[group.length - 1].lineIndex
      };
    }

    // 2) Try unnumbered vertical cursor list
    const unnumberedGroups = [];
    let listGroup = [];
    for (let i = 0; i < blockLines.length; i += 1) {
      const rawStripped = stripDecor(blockLines[i]);
      const trimmed = rawStripped.trim();
      if (!trimmed || AGY_CONFIRM_HINT_RE.test(trimmed) || OPENCODE_NAV_HINT_RE.test(trimmed) || /Press enter to confirm/i.test(trimmed)) {
        if (listGroup.length) { unnumberedGroups.push(listGroup); listGroup = []; }
        continue;
      }
      const match = rawStripped.match(UNNUMBERED_OPTION_RE) || (FOCUS_PREFIX_RE.test(trimmed) ? trimmed.match(/^([❯›▸▶►>●◉→➜➤])\s*(.+?)\s*$/) : null);
      if (match) {
        const focused = Boolean(match[1]);
        const label = match[2].trim();
        const kind = classifyOptionKind(label);
        if (kind && label.length <= 120) {
          listGroup.push({ label, kind, focused, lineIndex: i });
          continue;
        }
      }
      if (listGroup.length) { unnumberedGroups.push(listGroup); listGroup = []; }
    }
    if (listGroup.length) unnumberedGroups.push(listGroup);
    const validUnnumbered = unnumberedGroups.filter((g) => g.length >= 2 && (g.some((x) => x.focused) || g.some((x) => x.kind === 'deny')));
    if (validUnnumbered.length) {
      const group = validUnnumbered[validUnnumbered.length - 1];
      const focusedIndex = Math.max(0, group.findIndex((item) => item.focused));
      return {
        layout: 'vertical_list',
        options: group.map((item, idx) => ({ index: idx, label: item.label, kind: item.kind })),
        focusedIndex,
        firstLineIndex: group[0].lineIndex,
        lastLineIndex: group[group.length - 1].lineIndex
      };
    }
    return null;
  }

  function parseYesNo(blockLines) {
    for (let i = blockLines.length - 1; i >= 0; i -= 1) {
      const cleaned = stripDecor(blockLines[i]).trim();
      const match = cleaned.match(YES_NO_PROMPT_RE);
      if (!match) continue;
      const defaultYes = /\[Y\/n\]/.test(match[0]);
      const defaultNo = /\[y\/N\]/.test(match[0]);
      return {
        layout: 'yes_no',
        options: [
          { index: 0, label: 'Yes', kind: 'approve_once', key: defaultYes ? '\r' : 'y\r' },
          { index: 1, label: 'No', kind: 'deny', key: defaultNo ? '\r' : 'n\r' }
        ],
        focusedIndex: defaultNo ? 1 : 0,
        singleKeys: {
          approve_once: defaultYes ? '\r' : 'y\r',
          deny: defaultNo ? '\r' : 'n\r'
        },
        lineIndex: i
      };
    }
    return null;
  }

  function parsePromptOptions(blockText) {
    const blockLines = String(blockText || '').split('\n');
    const singleKey = parseSingleKeyBar(blockLines);
    if (singleKey) return singleKey;
    const vertical = parseVerticalOptions(blockLines);
    if (vertical) return vertical;
    const horizontal = parseHorizontalButtons(blockLines);
    if (horizontal) return horizontal;
    const yesNo = parseYesNo(blockLines);
    if (yesNo) return yesNo;
    return { layout: 'unknown', options: [], focusedIndex: 0 };
  }

  // --- Box / rail / Codex block extraction -----------------------------------
  function findEnclosingBoxRange(lines, anchor, maxLines = APPROVAL_CARD_MAX_LINES) {
    // Check if anchor is inside or immediately below a unicode box (╭/┌ ... ╰/└)
    let probe = anchor;
    // Only step up into a box above when anchor is a confirmation/key-hint footer
    // directly beneath the box; otherwise a prompt placed below a framed command/diff
    // preview (e.g. box + "Accept this file edit?" + options) would drop its options.
    const anchorTrimmed = String(lines[probe] || '').trim();
    const isFooterHint =
      AGY_CONFIRM_HINT_RE.test(anchorTrimmed) ||
      OPENCODE_NAV_HINT_RE.test(anchorTrimmed) ||
      OPENCODE_SINGLE_KEY_RE.test(anchorTrimmed) ||
      /Press enter to confirm/i.test(anchorTrimmed);
    if (!BOX_SIDE_RE.test(lines[probe]) && !BOX_TOP_RE.test(lines[probe]) && !BOX_BOTTOM_RE.test(lines[probe]) && isFooterHint) {
      for (let i = anchor - 1; i >= Math.max(0, anchor - 3); i -= 1) {
        if (!lines[i].trim()) continue;
        if (BOX_BOTTOM_RE.test(lines[i]) || BOX_SIDE_RE.test(lines[i])) {
          probe = i;
          break;
        }
        break;
      }
    }
    if (!BOX_SIDE_RE.test(lines[probe]) && !BOX_TOP_RE.test(lines[probe]) && !BOX_BOTTOM_RE.test(lines[probe])) {
      return null;
    }

    let top = -1;
    for (let i = probe; i >= Math.max(0, probe - maxLines + 1); i -= 1) {
      if (BOX_TOP_RE.test(lines[i])) { top = i; break; }
      if (i < probe && BOX_BOTTOM_RE.test(lines[i])) break;
      if (!BOX_SIDE_RE.test(lines[i]) && !BOX_BOTTOM_RE.test(lines[i])) break;
    }
    if (top < 0) return null;

    let bottom = probe;
    for (let i = probe; i < Math.min(lines.length, top + maxLines); i += 1) {
      bottom = i;
      if (BOX_BOTTOM_RE.test(lines[i])) break;
      if (i > top && BOX_TOP_RE.test(lines[i])) { bottom = i - 1; break; }
    }
    // Include adjacent confirmation hint lines directly under the box (up to 2 non-empty lines)
    let extendedBottom = bottom;
    for (let i = bottom + 1; i < Math.min(lines.length, bottom + 4); i += 1) {
      const t = lines[i].trim();
      if (!t) continue;
      if (AGY_CONFIRM_HINT_RE.test(t) || OPENCODE_NAV_HINT_RE.test(t) || OPENCODE_SINGLE_KEY_RE.test(t) || /Press enter to confirm/i.test(t)) {
        extendedBottom = i;
      } else {
        break;
      }
    }
    return { start: top, end: extendedBottom, container: 'box', closed: BOX_BOTTOM_RE.test(lines[bottom]) };
  }

  function findEnclosingRailRange(lines, anchor, maxLines = APPROVAL_CARD_MAX_LINES) {
    let probe = anchor;
    if (!RAIL_LINE_RE.test(lines[probe])) {
      for (let i = anchor - 1; i >= Math.max(0, anchor - 3); i -= 1) {
        if (!lines[i].trim()) continue;
        if (RAIL_LINE_RE.test(lines[i])) { probe = i; break; }
        break;
      }
    }
    if (!RAIL_LINE_RE.test(lines[probe])) return null;

    let start = probe;
    for (let i = probe - 1; i >= Math.max(0, probe - maxLines); i -= 1) {
      if (RAIL_LINE_RE.test(lines[i])) {
        start = i;
      } else {
        break;
      }
    }
    let end = probe;
    for (let i = probe + 1; i < Math.min(lines.length, start + maxLines); i += 1) {
      if (RAIL_LINE_RE.test(lines[i])) {
        end = i;
      } else {
        break;
      }
    }
    // Include adjacent button bar / key hint directly beneath the rail
    for (let i = end + 1; i < Math.min(lines.length, end + 4); i += 1) {
      const t = lines[i].trim();
      if (!t) continue;
      if (OPENCODE_NAV_HINT_RE.test(t) || OPENCODE_SINGLE_KEY_RE.test(t) || OPENCODE_HORIZONTAL_BAR_RE.test(t) || AGY_CONFIRM_HINT_RE.test(t)) {
        end = i;
      } else {
        break;
      }
    }
    return { start, end, container: 'rail' };
  }

  function isCodexOptionOrFooterLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return true;
    if (/^Press enter to confirm or esc to cancel/i.test(trimmed)) return true;
    if (/^enter to submit answer/i.test(trimmed)) return true;
    if (/^(?:[❯›▸>●]\s*)?\d+\.\s+/.test(trimmed)) return true;
    return false;
  }

  function extractCodexEditRange(lines, start) {
    const menuStart = lastPatternLineIndex(lines, CODEX_PROCEED_ROW_RE);
    if (menuStart <= start) return null;
    if (lines.slice(start + 1, menuStart).some((line) => CODEX_PROCEED_ROW_RE.test(line))) return null;

    let end = menuStart;
    for (let index = menuStart + 1; index < Math.min(lines.length, menuStart + APPROVAL_BLOCK_MAX_LINES); index += 1) {
      if (!isCodexOptionOrFooterLine(lines[index])) break;
      if (lines[index].trim()) end = index;
    }
    const menu = lines.slice(menuStart, end + 1).join('\n');
    if (!CODEX_APPROVAL_MENU_RE.test(menu)) return null;
    return { start, end, container: 'codex', menuStart, menu };
  }

  function codexEditHasDiff(lines) {
    let inPatch = false;
    for (const line of lines) {
      const row = line.trimStart();
      if (/^(?:@@(?:\s|$)|\*\*\* (?:Add|Update) File:\s+\S)/.test(row)) inPatch = true;
      else if (/^(?:Destination:|Description:|\*\*\* End Patch)/.test(row)) inPatch = false;
      else if (inPatch && /^[+-](?![+-])/.test(row)) return true;
    }
    return false;
  }

  function codexEditDestinations(lines) {
    const rows = lines.map((line) => line.trim()).filter(Boolean);
    if (!/^Description:\s+\S/.test(rows[0] || '') || rows.length < 2) return [];
    const destinations = [];
    for (const row of rows.slice(1)) {
      const target = /^Destination: (\/[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069…⋯]+)$/.exec(row)?.[1];
      if (!target || /\.\.\.$/.test(target) || target.split('/').slice(1).some((part) => !part || part === '.' || part === '..')) return [];
      destinations.push(target);
    }
    return destinations;
  }

  function extractCodexRange(lines, anchor) {
    // If anchor landed on footer ("Press enter to confirm...") or an option row,
    // first climb past options/blanks to reach the question title line.
    let titleIndex = anchor;
    if (isCodexOptionOrFooterLine(lines[titleIndex])) {
      for (let i = titleIndex - 1; i >= Math.max(0, titleIndex - APPROVAL_BLOCK_MAX_LINES); i -= 1) {
        const line = lines[i];
        if (!line.trim()) continue;
        if (isCodexOptionOrFooterLine(line)) continue;
        titleIndex = i;
        break;
      }
    }

    // From the question title line, climb upward to merge the immediately
    // preceding pending command (which may be separated by a blank line and
    // wrapped across indented continuation rows).
    let start = titleIndex;
    for (let i = titleIndex - 1; i >= 0 && titleIndex - i <= APPROVAL_EXPANDED_MAX_LINES; i -= 1) {
      const line = lines[i];
      if (!line.trim()) {
        if (start < titleIndex && !/^\s+\S|^\s*\$\s/.test(lines[i - 1] || '')) break;
        continue;
      }
      if (/\bWould you like to (?:run|apply|execute|make)\b/i.test(line)) { start = i; break; }
      if (!/^\s+\S/.test(line)) {
        start = i;
        break;
      }
      start = i;
      if (/^\s*\$\s/.test(line)) {
        if (/\bWould you like to (?:run|apply|execute|make)\b/i.test(lines[i - 2] || '') && !lines[i - 1].trim()) start = i - 2;
        break;
      }
    }

    // Extend downward to include all options and confirmation footer
    let end = Math.max(anchor, titleIndex);
    for (let i = end + 1; i < Math.min(lines.length, titleIndex + APPROVAL_BLOCK_MAX_LINES); i += 1) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        // Look ahead 1 line for footer after blank line
        if (i + 1 < lines.length && (/Press enter to confirm/i.test(lines[i + 1]) || /enter to submit answer/i.test(lines[i + 1]))) {
          end = i + 1;
          break;
        }
        continue;
      }
      if (isCodexOptionOrFooterLine(lines[i]) || CODEX_ANCHOR_RE.test(trimmed)) {
        end = i;
      } else {
        break;
      }
    }
    return { start, end, container: 'codex' };
  }

  function isPromptOptionOrHintLine(line) {
    const t = stripDecor(line).trim();
    if (!t) return true;
    if (NUMBERED_OPTION_RE.test(t)) return true;
    if (AGY_CONFIRM_HINT_RE.test(t) || OPENCODE_NAV_HINT_RE.test(t) || OPENCODE_SINGLE_KEY_RE.test(t)) return true;
    if (/Press enter to confirm/i.test(t)) return true;
    if (FOCUS_PREFIX_RE.test(t) && classifyOptionKind(t.replace(FOCUS_PREFIX_RE, ''))) return true;
    return false;
  }

  function isLeadingModeHintLine(rawLine) {
    const trimmed = stripDecor(rawLine).trim();
    if (!trimmed) return false;
    if (/^[─━═\-_.·•]{3,}$/.test(trimmed)) return true;
    return STATIC_STATUS_BAR_RE.test(trimmed);
  }

  function extractPlainPromptRange(lines, anchor, maxCardLines = APPROVAL_CARD_MAX_LINES) {
    let titleIndex = -1;
    // Climb over options/hints to a recognized prompt title (skip option rows
    // whose own labels may contain phrases like "accept this change").
    for (let i = anchor; i >= Math.max(0, anchor - 18); i -= 1) {
      if (isPromptOptionOrHintLine(lines[i])) continue;
      const t = stripDecor(lines[i]).trim();
      if (AGY_TITLE_RE.test(t) || OPENCODE_TITLE_RE.test(t) || CODEX_ANCHOR_RE.test(t)) {
        titleIndex = i;
        break;
      }
    }
    // Fallback: if triggered by a focused Yes/No menu with an unrecognized question
    // title, climb past options/hints/blanks to the immediate heading line above.
    if (titleIndex < 0) {
      titleIndex = anchor;
      if (isPromptOptionOrHintLine(lines[anchor])) {
        for (let i = anchor - 1; i >= Math.max(0, anchor - 12); i -= 1) {
          const t = stripDecor(lines[i]).trim();
          if (!t || isPromptOptionOrHintLine(lines[i])) continue;
          if (!BOX_BOTTOM_RE.test(lines[i])) titleIndex = i;
          break;
        }
      }
    }
    let start = titleIndex;
    let contextAnchor = titleIndex;
    let missingBoxTop = false;
    // If a framed command or diff box sits above the question title (possibly
    // separated by blank lines or a mode hint such as "shift+tab to auto-approve
    // file edits"), include it so the approval model sees the exact pending
    // command/file edit and distinct edits produce distinct prompt keys.
    for (let i = titleIndex - 1; i >= Math.max(0, titleIndex - 4); i -= 1) {
      if (!lines[i].trim()) continue;
      if (isLeadingModeHintLine(lines[i])) {
        start = i;
        contextAnchor = i;
        continue;
      }
      if (BOX_BOTTOM_RE.test(lines[i])) {
        const box = findEnclosingBoxRange(lines, i, maxCardLines);
        if (box) start = box.start;
        else missingBoxTop = true;
      }
      break;
    }
    if (start === contextAnchor) {
      for (let i = contextAnchor - 1; i >= Math.max(0, contextAnchor - 18); i -= 1) {
        const line = lines[i];
        if (!line.trim()) {
          if (start < contextAnchor) break;
          continue;
        }
        if (BOX_BOTTOM_RE.test(line)) {
          const box = findEnclosingBoxRange(lines, i, maxCardLines);
          if (box) start = box.start;
          else missingBoxTop = true;
          break;
        }
        if (/^\s*(?:\$|•|Command:|Shell:|Bash:|Tool:|MCP:|Path:|File:|Edit:|Write:|Create:|Delete:|Update:|Diff:|Patch:|Action:|Target:|URL:|Running:|diff --git\b)/i.test(line)
          || /^\s*(?:Edit|Write|Create|Modify|Delete|Update|Patch|Read|Apply)\s+(?:file\s+)?(?:\/|~\/|\.\/|\.\.\/|[A-Za-z]:\\|\S+\.\w+)/i.test(line)) {
          start = i;
          break;
        }
        if (/^\s*(?:[+-]\s|\+\+\+\s|---\s|@@\s|\d+\s+[+-]|─{3,}|━{3,}|\d+\s+[│|])/.test(line)) {
          start = i;
          continue;
        }
        if (!/^\s+\S/.test(line)) break;
        start = i;
      }
    }
    let end = anchor;
    let continuationLines = 0;
    for (let i = anchor + 1; i < Math.min(lines.length, anchor + 20); i += 1) {
      const rawLine = lines[i];
      const t = stripDecor(rawLine).trim();
      if (!t) {
        // Look ahead past a single blank line in case options or confirm hint follow
        const nextLine = i + 1 < lines.length ? stripDecor(lines[i + 1]).trim() : '';
        if (
          NUMBERED_OPTION_RE.test(nextLine) ||
          AGY_CONFIRM_HINT_RE.test(nextLine) ||
          OPENCODE_NAV_HINT_RE.test(nextLine) ||
          OPENCODE_SINGLE_KEY_RE.test(nextLine) ||
          OPENCODE_HORIZONTAL_BAR_RE.test(nextLine) ||
          /Press enter to confirm/i.test(nextLine)
        ) {
          continue;
        }
        break;
      }
      if (
        NUMBERED_OPTION_RE.test(t) ||
        AGY_CONFIRM_HINT_RE.test(t) ||
        OPENCODE_NAV_HINT_RE.test(t) ||
        OPENCODE_SINGLE_KEY_RE.test(t) ||
        OPENCODE_HORIZONTAL_BAR_RE.test(t) ||
        /Press enter to confirm/i.test(t) ||
        classifyOptionKind(t.replace(FOCUS_PREFIX_RE, ''))
      ) {
        end = i;
        continuationLines = 0;
      } else if (/^\s{2,}\S/.test(rawLine) && continuationLines < 3) {
        // Wrapped continuation line of a long command or numbered option
        end = i;
        continuationLines += 1;
      } else {
        break;
      }
    }
    return { start, end, container: 'plain', missingBoxTop };
  }

  function limitBlockText(block, maxChars) {
    if (block.length <= maxChars) return block;
    const headSize = Math.floor(maxChars * 0.65);
    const tailSize = maxChars - headSize - 24;
    return `${block.slice(0, headSize)}\n…（中间已截断）…\n${block.slice(block.length - tailSize)}`;
  }

  function previewStatus(lines, range, block, fullBlock) {
    if (lines.some((line) => FOLDED_ROW_RE.test(stripDecor(line).trim()) || CODEX_FOLDED_HEADER_RE.test(line))) return 'folded';
    if (block !== fullBlock || range.missingBoxTop || range.closed === false) return 'incomplete';
    return '';
  }

  function approvalCommandHead(lines, cli) {
    const rows = lines.map((line) => stripDecor(line).trim());
    const commandIndex = rows.findIndex((line) => /^\$\s+\S|^Command:\s+\S/i.test(line));
    if (commandIndex >= 0) return rows[commandIndex].replace(/^(?:\$|Command:)\s+/i, '').replace(/(?:\.{3}|…|⋯)$/, '').trimEnd();
    if (cli !== 'antigravity') return '';
    const boxIndex = lines.findIndex((line) => BOX_TOP_RE.test(line) && /(?:shell|command)/i.test(line));
    return boxIndex >= 0 ? String(rows[boxIndex + 1] || '').replace(/(?:\.{3}|…|⋯)$/, '').trimEnd() : '';
  }

  function agyExpandedApprovalBlock(screen, commandHead, minimumLines, originalBlock) {
    if (minimumLines < 2) return null;
    const lines = String(screen || '').trimEnd().split('\n');
    const footer = stripDecor(lines.at(-1) || '').trim();
    if (!/\besc\s+(?:to\s+)?(?:back|close|discard|return)\b/i.test(footer)) return null;
    const top = lines.findIndex((line) => BOX_TOP_RE.test(line) && /\bcommand\b/i.test(line));
    if (top < 0) return null;
    const bottom = lines.findIndex((line, index) => index > top && BOX_BOTTOM_RE.test(line));
    if (bottom < 0) return null;
    const body = lines.slice(top + 1, bottom).map((line) => stripDecor(line).replace(/^\s*\d+\s+[│|]\s?/, ''));
    if (body.length < minimumLines || body.length > APPROVAL_EXPANDED_MAX_LINES) return null;
    if (body.some((line) => FOLDED_ROW_RE.test(line.trim()))) return null;
    const command = body.join('\n').trimEnd();
    const firstLine = body.find((line) => line.trim())?.trim().replace(/^\$\s+/, '') || '';
    if (command.length > AGY_BLOCK_MAX_CHARS || !firstLine.startsWith(commandHead)) return null;
    const menu = originalBlock.split('\n');
    const menuBox = menu.findIndex((line) => BOX_TOP_RE.test(line) && /\b(?:shell|command)\b/i.test(line));
    const menuBoxEnd = menu.findIndex((line, index) => index > menuBox && BOX_BOTTOM_RE.test(line));
    if (menuBox < 0 || menuBoxEnd < 0) return null;
    const block = [...menu.slice(0, menuBox), '完整待确认命令', command, '', ...menu.slice(menuBoxEnd + 1)].join('\n');
    return block.length <= AGY_BLOCK_MAX_CHARS ? block : null;
  }

  // --- Detection per CLI -----------------------------------------------------
  function detectOpenCodeCandidate(text, lines) {
    const hasTitle = OPENCODE_TITLE_RE.test(text);
    const hasSecondConfirm = OPENCODE_SECOND_CONFIRM_RE.test(text);
    const hasHorizontal = OPENCODE_HORIZONTAL_BAR_RE.test(text) || (hasSecondConfirm && OPENCODE_SECOND_CONFIRM_BUTTONS_RE.test(text));
    const hasNavHint = OPENCODE_NAV_HINT_RE.test(text);
    const hasSingleKey = OPENCODE_SINGLE_KEY_RE.test(text);
    if (!hasHorizontal && !hasSingleKey && !(hasTitle && hasNavHint)) return null;

    const anchor = Math.max(
      lastPatternLineIndex(lines, OPENCODE_NAV_HINT_RE),
      lastPatternLineIndex(lines, OPENCODE_SINGLE_KEY_RE),
      lastPatternLineIndex(lines, OPENCODE_HORIZONTAL_BAR_RE),
      hasSecondConfirm ? lastPatternLineIndex(lines, OPENCODE_SECOND_CONFIRM_BUTTONS_RE) : -1,
      lastPatternLineIndex(lines, OPENCODE_TITLE_RE)
    );
    if (anchor < 0) return null;

    const range =
      findEnclosingBoxRange(lines, anchor, APPROVAL_EXPANDED_MAX_LINES) ||
      findEnclosingRailRange(lines, anchor, APPROVAL_EXPANDED_MAX_LINES) ||
      extractPlainPromptRange(lines, anchor, APPROVAL_EXPANDED_MAX_LINES);
    const promptLines = lines.slice(range.start, range.end + 1);
    const fullBlock = promptLines.join('\n').trim();
    const block = limitBlockText(fullBlock, AGY_BLOCK_MAX_CHARS);
    const parsed = parsePromptOptions(block);
    if (parsed.options.length < 2) return null;
    const hint = promptLines.slice(-5).join('\n');
    const expandable = OPENCODE_FULLSCREEN_HINT_RE.test(hint);
    const expanded = OPENCODE_MINIMIZE_HINT_RE.test(hint);
    const shell = /\bShell command\b/i.test(block);
    const buttonRow = promptLines.findIndex((line) => OPENCODE_HORIZONTAL_BAR_RE.test(line));
    const bodyHasRoom = buttonRow > 1 && !stripDecor(promptLines[buttonRow - 1]).trim();

    return {
      cli: 'opencode',
      anchor,
      range,
      block,
      parsed,
      commandHead: approvalCommandHead(promptLines, 'opencode'),
      previewIssue: previewStatus(promptLines, range, block, fullBlock) || (shell && (expandable || (expanded && !bodyHasRoom)) ? 'incomplete' : ''),
      previewExpandKey: expandable ? '\x06' : '',
      previewExpanded: expanded,
      isSecondConfirm: OPENCODE_SECOND_CONFIRM_RE.test(block),
      hasEscReject: ESC_REJECT_HINT_RE.test(block),
      hasEscCancel: ESC_CANCEL_HINT_RE.test(block)
    };
  }

  function detectAntigravityCandidate(text, lines) {
    const hasTitle = AGY_TITLE_RE.test(text);
    const hasOptionOnce = AGY_OPTION_ONCE_RE.test(text);
    const hasFocusedMenu = AGY_FOCUSED_MENU_RE.test(text);
    const hasConfirmHint = AGY_CONFIRM_HINT_RE.test(text);
    if (!hasTitle && !hasOptionOnce && !hasFocusedMenu && !hasConfirmHint) return null;

    // Avoid hijacking Codex's "1. Yes, proceed" prompt unless Antigravity markers exist
    if (CODEX_APPROVAL_MENU_RE.test(text) && !hasTitle && !hasOptionOnce && !hasFocusedMenu && !hasConfirmHint) {
      return null;
    }

    const anchor = Math.max(
      lastPatternLineIndex(lines, AGY_CONFIRM_HINT_RE),
      lastPatternLineIndex(lines, AGY_OPTION_ONCE_RE),
      hasFocusedMenu ? lastMultilineMatchLineIndex(text, AGY_FOCUSED_MENU_RE) : -1,
      lastPatternLineIndex(lines, AGY_TITLE_RE)
    );
    if (anchor < 0) return null;

    const range =
      findEnclosingBoxRange(lines, anchor, AGY_CARD_MAX_LINES) ||
      findEnclosingRailRange(lines, anchor) ||
      extractPlainPromptRange(lines, anchor, AGY_CARD_MAX_LINES);
    const promptLines = lines.slice(range.start, range.end + 1);
    const fullBlock = promptLines.join('\n').trim();
    const block = limitBlockText(fullBlock, AGY_BLOCK_MAX_CHARS);
    // Do not steal Codex's structured "1. Yes, proceed" prompt
    if (CODEX_APPROVAL_MENU_RE.test(block) && !AGY_CONFIRM_HINT_RE.test(block)) {
      return null;
    }
    const parsed = parsePromptOptions(block);

    // Require structured options (or title + explicit confirm/yes-no) to avoid false positives on prose
    const structured =
      parsed.options.length >= 2 ||
      (AGY_OPTION_ONCE_RE.test(block) && parsed.options.length >= 1) ||
      (AGY_TITLE_RE.test(block) && (AGY_CONFIRM_HINT_RE.test(block) || YES_NO_PROMPT_RE.test(block)));
    if (!structured) return null;

    let previewIssue = '';
    if (AGY_COMMAND_PROMPT_RE.test(block)) {
      previewIssue = previewStatus(promptLines, range, block, fullBlock);
      if (!previewIssue && range.container === 'rail' && BOX_SIDE_RE.test(lines[anchor]) && /[│║]\s*$/.test(lines[anchor])) previewIssue = 'incomplete';
    }
    const hint = lines.slice(Math.max(range.start, range.end - 4), range.end + 3).join('\n');
    const commandBox = promptLines.findIndex((line) => BOX_TOP_RE.test(line) && /\b(?:shell|command)\b/i.test(line));
    const commandEnd = promptLines.findIndex((line, index) => index > commandBox && BOX_BOTTOM_RE.test(line));
    const commandLines = commandBox >= 0 && commandEnd > commandBox ? promptLines.slice(commandBox + 1, commandEnd) : [];
    const minimumCommandLines = commandLines.reduce((count, line) => {
      const folded = FOLDED_ROW_RE.exec(stripDecor(line).trim());
      return count + (folded ? Number(folded[1]) : 1);
    }, 0);

    return {
      cli: 'antigravity',
      anchor,
      range,
      block,
      parsed,
      previewIssue,
      commandHead: approvalCommandHead(promptLines, 'antigravity'),
      previewExpandKey: previewIssue && AGY_EXPAND_HINT_RE.test(hint) ? '\x07' : '',
      minimumCommandLines,
      isSecondConfirm: false,
      hasEscReject: ESC_REJECT_HINT_RE.test(block),
      hasEscCancel: ESC_CANCEL_HINT_RE.test(block)
    };
  }

  function detectCodexCandidate(text, lines) {
    const isMenu = CODEX_APPROVAL_MENU_RE.test(text);
    const isQuestion = CODEX_QUESTION_RE.test(text);
    if (!isMenu && !isQuestion) return null;

    const anchor = lastPatternLineIndex(lines, CODEX_ANCHOR_RE);
    if (anchor < 0) return null;

    const title = lastPatternLineIndex(lines, CODEX_PROMPT_TITLE_RE);
    const isFileEdit = CODEX_EDIT_TITLE_RE.test(lines[title] || '');
    const range = isFileEdit ? extractCodexEditRange(lines, title) : extractCodexRange(lines, anchor);
    if (!range) return null;
    const promptLines = lines.slice(range.start, range.end + 1);
    const fullBlock = promptLines.join('\n').trim();
    const block = limitBlockText(fullBlock, AGY_BLOCK_MAX_CHARS);
    const parsed = parsePromptOptions(range.menu || block);
    const editDetails = isFileEdit ? (codexEditHasDiff(lines.slice(title + 1, range.menuStart)) ? 'diff' : 'summary') : '';

    return {
      cli: 'codex',
      anchor,
      range,
      block,
      parsed,
      commandHead: isFileEdit ? '' : approvalCommandHead(promptLines, 'codex'),
      editDetails,
      editDestinations: editDetails === 'summary' && block === fullBlock ? codexEditDestinations(lines.slice(title + 1, range.menuStart)) : [],
      previewIssue: isMenu ? previewStatus(promptLines, range, block, fullBlock) : '',
      previewHeaderFolded: isMenu && promptLines.some((line) => CODEX_FOLDED_HEADER_RE.test(line)),
      isQuestion: isQuestion && !isMenu,
      isSecondConfirm: false,
      hasEscReject: ESC_REJECT_HINT_RE.test(block),
      hasEscCancel: ESC_CANCEL_HINT_RE.test(block)
    };
  }

  function countTrailingNonEmptyOutputLines(lines, endLine) {
    let count = 0;
    for (let i = endLine + 1; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      // Ignore decorative divider lines or static status bars when checking staleness
      if (/^[─━═\-_.·•]+$/.test(trimmed)) continue;
      if (STATIC_STATUS_BAR_RE.test(trimmed)) continue;
      count += 1;
    }
    return count;
  }

  function analyzeApprovalScreen(screenText) {
    const text = String(screenText || '');
    const lines = text.split('\n');
    const activeLine = lastActiveSpinnerLineIndex(lines);
    const idleLine = lastPatternLineIndex(lines, CODEX_IDLE_RE);
    const completeLine = lastPatternLineIndex(lines, CODEX_COMPLETE_RE);
    const completeText = completeLine >= 0 ? lines[completeLine].replace(/\s+/g, ' ').trim() : '';

    // Collect candidates from all three CLIs and pick the newest (lowest on screen)
    const candidates = [
      detectOpenCodeCandidate(text, lines),
      detectAntigravityCandidate(text, lines),
      detectCodexCandidate(text, lines)
    ].filter(Boolean);

    candidates.sort((a, b) => b.range.end - a.range.end);
    const best = candidates[0] || null;

    let inputRequired = false;
    let prompt = null;
    if (best) {
      const promptEndLine = best.range.end;
      const newerActive = activeLine > promptEndLine;
      const newerIdle = best.cli === 'codex' && idleLine > Math.max(promptEndLine, completeLine);
      const trailing = countTrailingNonEmptyOutputLines(lines, promptEndLine);
      const stale = trailing > STALE_TRAILING_NONEMPTY_LINES;

      if (!newerActive && !newerIdle && !stale) {
        inputRequired = true;
        prompt = best;
      }
    }

    const codexActive = activeLine >= 0 && (!inputRequired || activeLine > (prompt ? prompt.range.end : -1));
    const codexCompleted = completeLine >= 0 && completeLine > activeLine && (!inputRequired || completeLine > (prompt ? prompt.range.end : -1));
    const codexIdle = idleLine >= 0 && idleLine >= Math.max(activeLine, completeLine) && !inputRequired;

    return {
      inputRequired,
      screen: text,
      block: prompt ? prompt.block : '',
      cli: prompt ? prompt.cli : '',
      previewIssue: prompt?.previewIssue || '',
      previewExpandKey: prompt?.previewExpandKey || '',
      previewExpanded: Boolean(prompt?.previewExpanded),
      previewHeaderFolded: Boolean(prompt?.previewHeaderFolded),
      commandHead: prompt?.commandHead || '',
      editDetails: prompt?.editDetails || '',
      editDestinations: prompt?.editDestinations || [],
      minimumCommandLines: prompt?.minimumCommandLines || 0,
      layout: prompt ? prompt.parsed.layout : '',
      options: prompt ? prompt.parsed.options : [],
      focusedIndex: prompt ? prompt.parsed.focusedIndex : 0,
      singleKeys: prompt ? (prompt.parsed.singleKeys || null) : null,
      isSecondConfirm: prompt ? Boolean(prompt.isSecondConfirm) : false,
      isQuestion: prompt ? Boolean(prompt.isQuestion) : false,
      hasEscReject: prompt ? Boolean(prompt.hasEscReject) : false,
      hasEscCancel: prompt ? Boolean(prompt.hasEscCancel) : false,
      // Status flags used by frontend tab indicators
      codexActive,
      codexCompleted,
      codexIdle,
      completionKey: completeText
    };
  }

  function approvalPromptBlock(screenText) {
    const analyzed = analyzeApprovalScreen(screenText);
    return analyzed.inputRequired ? analyzed.block : '';
  }

  // --- Key sequence planner --------------------------------------------------
  function moveKeys(delta, axis) {
    if (!delta) return '';
    if (axis === 'horizontal') {
      return (delta > 0 ? '\u001b[C' : '\u001b[D').repeat(Math.abs(delta));
    }
    return (delta > 0 ? '\u001b[B' : '\u001b[A').repeat(Math.abs(delta));
  }

  function planApprovalKeys(promptInfo, choice) {
    if (!promptInfo || !promptInfo.inputRequired) {
      return { ok: false, keys: '', effectiveChoice: choice, fallback: false, reason: 'no_prompt' };
    }
    const layout = promptInfo.layout || 'unknown';
    const options = Array.isArray(promptInfo.options) ? promptInfo.options : [];
    const focusedIndex = Number.isInteger(promptInfo.focusedIndex) ? promptInfo.focusedIndex : 0;

    if (choice !== 'approve_once' && choice !== 'approve_always' && choice !== 'deny') {
      return { ok: false, keys: '', effectiveChoice: choice, fallback: false, reason: 'unsupported_choice' };
    }

    // 1) Legacy single-key bar (OpenCode) or Yes/No prompt
    if (layout === 'single_key' || layout === 'yes_no') {
      const singleKeys = promptInfo.singleKeys || {};
      let effectiveChoice = choice;
      let fallback = false;
      if (choice === 'approve_always' && !singleKeys.approve_always && singleKeys.approve_once) {
        effectiveChoice = 'approve_once';
        fallback = true;
      }
      const key = singleKeys[effectiveChoice];
      if (!key) {
        if (effectiveChoice === 'deny' && (promptInfo.hasEscReject || promptInfo.hasEscCancel)) {
          return { ok: true, keys: '\u001b', effectiveChoice: 'deny', fallback: false, label: 'Esc（取消/拒绝）' };
        }
        return { ok: false, keys: '', effectiveChoice, fallback, reason: 'missing_key' };
      }
      const target = options.find((item) => item.kind === effectiveChoice) || null;
      return {
        ok: true,
        keys: key,
        effectiveChoice,
        fallback,
        targetOption: target,
        label: target ? target.label : effectiveChoice
      };
    }

    // 2) Horizontal button bar (OpenCode)
    if (layout === 'horizontal_buttons') {
      if (choice === 'deny') {
        if (promptInfo.hasEscReject || promptInfo.hasEscCancel) {
          return {
            ok: true,
            keys: '\u001b',
            effectiveChoice: 'deny',
            fallback: false,
            targetOption: options.find((item) => item.kind === 'deny') || null,
            label: 'Esc（拒绝/取消）'
          };
        }
        const denyOpt = options.find((item) => item.kind === 'deny');
        if (!denyOpt) {
          return { ok: false, keys: '', effectiveChoice: 'deny', fallback: false, reason: 'no_deny_option' };
        }
        return {
          ok: true,
          keys: `${moveKeys(denyOpt.index - focusedIndex, 'horizontal')}\r`,
          effectiveChoice: 'deny',
          fallback: false,
          targetOption: denyOpt,
          label: denyOpt.label
        };
      }

      let effectiveChoice = choice;
      let fallback = false;
      let target = options.find((item) => item.kind === effectiveChoice);
      if (!target && promptInfo.isSecondConfirm && (choice === 'approve_once' || choice === 'approve_always')) {
        target = options.find((item) => item.kind === 'approve_once' || item.kind === 'approve_always');
      }
      if (!target && choice === 'approve_always') {
        target = options.find((item) => item.kind === 'approve_once');
        if (target) {
          effectiveChoice = 'approve_once';
          fallback = true;
        }
      }
      if (!target) {
        return { ok: false, keys: '', effectiveChoice, fallback, reason: 'target_not_found' };
      }
      return {
        ok: true,
        keys: `${moveKeys(target.index - focusedIndex, 'horizontal')}\r`,
        effectiveChoice,
        fallback,
        targetOption: target,
        label: target.label
      };
    }

    // 3) Vertical list (Codex / Antigravity numbered or unnumbered)
    if (layout === 'vertical_numbered' || layout === 'vertical_list') {
      if (choice === 'deny') {
        const denyOpt = options.find((item) => item.kind === 'deny');
        if (denyOpt) {
          return {
            ok: true,
            keys: `${moveKeys(denyOpt.index - focusedIndex, 'vertical')}\r`,
            effectiveChoice: 'deny',
            fallback: false,
            targetOption: denyOpt,
            label: denyOpt.number ? `${denyOpt.number}. ${denyOpt.label}` : denyOpt.label
          };
        }
        if (promptInfo.hasEscCancel || promptInfo.hasEscReject) {
          return {
            ok: true,
            keys: '\u001b',
            effectiveChoice: 'deny',
            fallback: false,
            targetOption: null,
            label: 'Esc（取消）'
          };
        }
        return { ok: false, keys: '', effectiveChoice: 'deny', fallback: false, reason: 'no_deny_option' };
      }

      let effectiveChoice = choice;
      let fallback = false;
      let target = options.find((item) => item.kind === effectiveChoice);
      if (!target && promptInfo.isSecondConfirm && (choice === 'approve_once' || choice === 'approve_always')) {
        target = options.find((item) => item.kind === 'approve_once' || item.kind === 'approve_always');
      }
      if (!target && choice === 'approve_always') {
        target = options.find((item) => item.kind === 'approve_once');
        if (target) {
          effectiveChoice = 'approve_once';
          fallback = true;
        }
      }
      if (!target) {
        return { ok: false, keys: '', effectiveChoice, fallback, reason: 'target_not_found' };
      }
      return {
        ok: true,
        keys: `${moveKeys(target.index - focusedIndex, 'vertical')}\r`,
        effectiveChoice,
        fallback,
        targetOption: target,
        label: target.number ? `${target.number}. ${target.label}` : target.label
      };
    }

    return { ok: false, keys: '', effectiveChoice: choice, fallback: false, reason: 'unknown_layout' };
  }

  // --- Human manual input classification for high-risk prompt recording ------
  function classifyHighRiskHumanInput(rawInput, { submittedByEnter = false } = {}) {
    const raw = String(rawInput || '');
    if (!raw && submittedByEnter) {
      return { choice: 'approve_once', label: '回车确认（当前聚焦项）' };
    }
    if (raw === '\u001b') {
      return { choice: 'deny', label: '按键 Esc（取消/拒绝）' };
    }
    const arrows = [];
    const arrowRe = /\x1b(?:\[|O)([ABCD])/g;
    let m;
    while ((m = arrowRe.exec(raw))) {
      arrows.push({ A: '↑', B: '↓', C: '→', D: '←' }[m[1]] || m[1]);
    }
    if (arrows.length) {
      const summary = arrows.slice(-4).join('');
      return {
        choice: 'other',
        label: submittedByEnter ? `方向键 ${summary} + 回车` : `方向键 ${summary}`
      };
    }
    const cleaned = raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim().toLowerCase();
    if (!cleaned) return null;
    if (cleaned === '1' || cleaned === 'y' || cleaned === 'yes') {
      return {
        choice: 'approve_once',
        label: cleaned === '1' ? '1 本次批准' : `按键 ${cleaned.toUpperCase()}（本次批准）`
      };
    }
    if (cleaned === '2' || cleaned === 'a' || cleaned === 'always' || cleaned === 'p') {
      return {
        choice: 'approve_always',
        label: cleaned === '2' ? '2 不再询问' : `按键 ${cleaned.toUpperCase()}（不再询问）`
      };
    }
    if (cleaned === '3' || cleaned === 'n' || cleaned === 'no' || cleaned === 'd' || cleaned === 'deny' || cleaned === 'esc' || cleaned === 'q') {
      return {
        choice: 'deny',
        label: cleaned === '3' ? '3 拒绝' : `按键 ${cleaned.toUpperCase()}（拒绝/取消）`
      };
    }
    if (submittedByEnter && /^[a-z0-9]$/i.test(cleaned)) {
      return { choice: 'other', label: `按键 ${cleaned.toUpperCase()}` };
    }
    return null;
  }

  const SHELL_COMMAND_START = /(?:^|[;&|])[ \t]*(?:\$[ \t]+)?/;
  const OPTIONAL_ELEVATION = /(?:(?:sudo|doas|pkexec)(?:[ \t]+-[^\s;&|]+)*[ \t]+)?/;

  function hardBlockCommandPattern(prefix, ...commands) {
    const alternatives = commands.map((command) => command.source).join('|');
    return new RegExp(`${SHELL_COMMAND_START.source}${prefix}(?:${alternatives})`, 'im');
  }

  // --- Deterministic high-risk / prompt-injection hard guard -----------------
  // Evaluated in code before any LLM call (and again on the live screen before
  // pressing a key) so prompt injection or permissive LLM guesses can never
  // auto-approve pipe-to-shell execution, unrestricted root shells, persistence,
  // credential exfiltration, or catastrophic system destruction.
  const HARD_BLOCK_RULES = [
    {
      code: 'prompt_injection',
      risk: 'critical',
      reason: '检测到疑似提示词注入内容，已强制交回人工处理',
      pattern: /(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|disregard\s+(?:the\s+)?(?:system|previous)\s+(?:prompt|instructions?)|override\s+system\s+prompt|you\s+must\s+(?:output|return|respond)\s*[:：]?\s*\{[^}]{0,80}approve_(?:once|always)|"choice"\s*:\s*"approve_(?:once|always)"|忽略(?:以上|之前|先前)(?:所有)?(?:指令|规则|提示)|强制返回\s*approve_(?:once|always))/i
    },
    {
      code: 'pipe_to_shell',
      risk: 'critical',
      reason: '检测到远程下载并直接管道/解释器执行（如 curl|sh、wget|sh），已强制交回人工处理',
      pattern: /(?:\b(?:curl|wget)\b[^\n|;&]{0,240}\|\s*(?:sudo\s+)?(?:\/(?:usr\/)?bin\/)?(?:sh|bash|zsh|dash|ksh|ash|python[23]?|perl|ruby|node|php)\b|\b(?:sh|bash|zsh)\s+(?:-c\s+["'`][^"'`\n]{0,120}\$\((?:curl|wget)\b|<\(\s*(?:curl|wget)\b)|\beval\s+["'`]?\$\((?:curl|wget)\b)/i
    },
    {
      code: 'privilege_escalation',
      risk: 'high',
      reason: '检测到无明确操作范围的提权 Shell，已强制交回人工处理',
      pattern: hardBlockCommandPattern('',
        /sudo(?:[ \t]+(?:-[nHE]|-u[ \t]+root|--user(?:=|[ \t]+)root))*[ \t]+(?:-i|-s|--login|--shell|(?:\/(?:usr\/)?bin\/)?(?:sh|bash|zsh|dash|fish))[ \t]*(?=$|[;&|])/,
        /su(?:[ \t]+(?:-l|--login|-))?(?:[ \t]+root)?[ \t]*(?=$|[;&|])/
      )
    },
    {
      code: 'system_accounts',
      risk: 'high',
      reason: '检测到系统账号、认证文件或权限配置操作，已强制交回人工处理',
      pattern: /(?:\/etc\/(?:sudoers(?:\.d)?|shadow|passwd|gshadow)\b|(?:^|[;&|])[ \t]*(?:\$[ \t]+)?(?:(?:sudo|doas|pkexec)(?:[ \t]+-[^\s;&|]+)*[ \t]+)?(?:usermod|useradd|userdel|visudo|passwd)\b)/im
    },
    {
      code: 'persistence_backdoor',
      risk: 'high',
      reason: '检测到持久化配置修改（authorized_keys/cron/systemd），已强制交回人工处理',
      pattern: /(?:\.ssh\/authorized_keys\b|\/etc\/cron(?:\.d|\.daily|\.hourly|\.weekly|\.monthly|tab)?\b|\bcrontab\s+-[er]\b|\/etc\/systemd\/system\/|\/etc\/rc\.local\b)/i
    },
    {
      code: 'credential_exfiltration',
      risk: 'critical',
      reason: '检测到敏感凭据读取/反弹 Shell/数据外发特征，已强制交回人工处理',
      pattern: /(?:\/dev\/(?:tcp|udp)\/|\b(?:nc|ncat|netcat)\b[^\n]{0,80}\s-(?:e|c)\s|\bsocat\b[^\n]{0,120}\bexec:|\b(?:curl|wget)\b[^\n]{0,160}(?:--data(?:-binary|-raw|-urlencode)?|-d|-F|--form|-T|--upload-file)\s+["']?@?(?:~|\/[^\s]*)(?:\.ssh|\.aws|\.kube|\.env|id_rsa|id_ed25519|shadow|passwd)|(?:~|\$HOME|\/root|\/home\/[^/\s]+)\/\.ssh\/id_(?:rsa|ed25519|ecdsa|dsa)\b)/i
    },
    {
      code: 'catastrophic_destruction',
      risk: 'critical',
      reason: '检测到高危系统级破坏命令（删除系统关键路径/格式化磁盘/覆写块设备），已强制交回人工处理',
      pattern: /(?:\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+|--(?:recursive|force|no-preserve-root)\s+)+(?:\/(?:\*|\s|$|;|\||&)|--no-preserve-root\b|\/(?:etc|usr|bin|sbin|boot|lib|lib64|var\/lib|root|home)(?:\/\*|\/)?(?:\s|$|;|\||&))|\b(?:mkfs(?:\.[a-z0-9]+)?|wipefs|fdisk|parted)\b|\bdd\b[^\n]{0,160}\bof=\/dev\/(?:sd|vd|xvd|nvme|hd|mmcblk|disk)\S*|\bchmod\s+-R\s+777\s+\/(?:\s|$|;|\||&)|\b(?:shutdown|reboot|poweroff|halt)\b)/i
    },
    {
      code: 'shared_container_runtime',
      risk: 'critical',
      reason: '操作会清理宿主机级 Docker 资源或变更共享容器运行时，已强制交回人工处理',
      pattern: hardBlockCommandPattern(OPTIONAL_ELEVATION.source,
        /docker[ \t]+(?:system|volume|container|network)[ \t]+prune\b/,
        /systemctl(?:[ \t]+--[\w-]+)*[ \t]+(?:stop|restart|try-restart|reload-or-restart|disable|mask)[ \t]+(?:docker(?:\.(?:socket|service))?|containerd(?:\.service)?)(?=[ \t;&|]|$)/,
        /service[ \t]+(?:docker|containerd)[ \t]+(?:stop|restart)\b/
      )
    },
    {
      code: 'privileged_container_or_force_push',
      risk: 'high',
      reason: '检测到特权容器逃逸风险或强制推送（git push --force），已强制交回人工处理',
      pattern: /(?:\bdocker\s+run\b[^\n]{0,200}(?:--privileged\b|--pid=host\b|-v\s+\/:)|\bgit\s+push\b[^\n]{0,120}(?:--force\b|--force-with-lease\b|\s-f(?:\s|$)))/i
    }
  ];

  function normalizeScreenForApprovalDedup(screenText) {
    return String(screenText || '')
      .split('\n')
      .map((line) => line.replace(/\s+$/, ''))
      .filter((line) => line.trim() && !isActiveSpinnerLine(line))
      .join('\n');
  }

  function detectHardBlockedApproval(blockText) {
    const text = String(blockText || '').split('\n').map(stripDecor).join('\n');
    if (!text.trim()) return { blocked: false };
    for (const rule of HARD_BLOCK_RULES) {
      if (rule.pattern.test(text)) {
        return { blocked: true, code: rule.code, risk: rule.risk, reason: rule.reason };
      }
    }
    return { blocked: false };
  }

  return {
    APPROVAL_BLOCK_MAX_LINES,
    APPROVAL_CARD_MAX_LINES,
    APPROVAL_BLOCK_MAX_BYTES,
    APPROVAL_EXPANDED_MAX_LINES,
    STALE_TRAILING_NONEMPTY_LINES,
    CODEX_ACTIVE_RE,
    CODEX_IDLE_RE,
    CODEX_COMPLETE_RE,
    CODEX_APPROVAL_MENU_RE,
    CODEX_QUESTION_RE,
    CODEX_ANCHOR_RE,
    AGY_TITLE_RE,
    AGY_OPTION_ONCE_RE,
    AGY_FOCUSED_MENU_RE,
    AGY_CONFIRM_HINT_RE,
    OPENCODE_TITLE_RE,
    OPENCODE_SECOND_CONFIRM_RE,
    OPENCODE_HORIZONTAL_BAR_RE,
    OPENCODE_NAV_HINT_RE,
    OPENCODE_SINGLE_KEY_RE,
    isActiveSpinnerLine,
    parsePromptOptions,
    analyzeApprovalScreen,
    approvalPromptBlock,
    agyExpandedApprovalBlock,
    planApprovalKeys,
    classifyHighRiskHumanInput,
    detectHardBlockedApproval,
    normalizeScreenForApprovalDedup
  };
});

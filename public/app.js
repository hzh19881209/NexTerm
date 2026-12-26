(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const app = $('#app');
  const SESSION_STORAGE_KEY = 'nexterm_open_sessions';
  const LEGACY_SESSION_STORAGE_KEY = 'termhub_open_sessions';
  const TOKEN_STORAGE_KEY = 'nexterm_token';
  const LEGACY_TOKEN_STORAGE_KEY = 'termhub_token';
  const SIDEBAR_STORAGE_KEY = 'nexterm_sidebar_collapsed';
  const SERVER_GROUPS_STORAGE_KEY = 'nexterm_collapsed_server_groups';
  const MOBILE_FONT_STORAGE_KEY = 'nexterm_mobile_terminal_font_size';
  const SFTP_SORT_STORAGE_KEY = 'nexterm_sftp_sort';
  const SFTP_HIDDEN_STORAGE_KEY = 'nexterm_sftp_show_hidden';
  const SFTP_LAYOUT_STORAGE_KEY = 'nexterm_sftp_layout';
  const SFTP_SPLIT_WIDTH_STORAGE_KEY = 'nexterm_sftp_split_width';
  const SFTP_NAME_COLLATOR = typeof Intl !== 'undefined' && typeof Intl.Collator === 'function' ? new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' }) : null;
  const loadSftpPrefs = () => {
    let sort = { key: 'name', dir: 'asc' };
    try {
      const parsed = JSON.parse(localStorage.getItem(SFTP_SORT_STORAGE_KEY) || '{}');
      if (['name', 'size', 'modifyTime'].includes(parsed.key) && ['asc', 'desc'].includes(parsed.dir)) sort = parsed;
    } catch { /* ignore */ }
    const showHidden = localStorage.getItem(SFTP_HIDDEN_STORAGE_KEY) !== '0';
    const layout = localStorage.getItem(SFTP_LAYOUT_STORAGE_KEY) === 'split' ? 'split' : 'full';
    const rawWidth = Number(localStorage.getItem(SFTP_SPLIT_WIDTH_STORAGE_KEY) || 520);
    const splitWidth = Number.isFinite(rawWidth) ? Math.max(340, Math.min(960, Math.round(rawWidth))) : 520;
    return { sort, showHidden, layout, splitWidth };
  };
  const sftpPrefs = loadSftpPrefs();
  const saveSftpPrefs = () => {
    try {
      localStorage.setItem(SFTP_SORT_STORAGE_KEY, JSON.stringify(sftpPrefs.sort));
      localStorage.setItem(SFTP_HIDDEN_STORAGE_KEY, sftpPrefs.showHidden ? '1' : '0');
      localStorage.setItem(SFTP_LAYOUT_STORAGE_KEY, sftpPrefs.layout);
      localStorage.setItem(SFTP_SPLIT_WIDTH_STORAGE_KEY, String(sftpPrefs.splitWidth));
    } catch { /* ignore */ }
  };
  const MOBILE_LAYOUT_QUERY = '(max-width: 760px), ((pointer: coarse) and (max-height: 520px))';
  const isMobileLayout = () => (typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_LAYOUT_QUERY).matches : innerWidth <= 760);
  const CWD_POLL_MS = 1800;
  const SYSTEM_STATUS_POLL_MS = 15000;
  const SERVER_STATUS_POLL_MS = 15000;
  const TERMINAL_SAFE_COLUMNS = 2;
  // Codex changes the activity label while a turn is running (for example
  // "Working" or "Checking files"), but its status line consistently keeps
  // the timer and "esc to interrupt" hint.  Match the stable TUI structure,
  // not individual activity words or transient redraw frames.
  const CODEX_ACTIVE_PATTERN = /(?:^|\n)\s*[•●]\s+.+\(\s*\d+(?:s|m|h).*?esc\s+to\s+interr/i;
  const CODEX_IDLE_PATTERN = /(?:^|\n)\s*›\s*Ask Codex to do anything\s*(?:\n|$)/i;
  const CODEX_COMPLETE_PATTERN = /(?:^|\n)\s*[─━-]+\s*Worked for\s+\d[^\n]*/i;
  // Match only Codex's structured approval/question UI. Ordinary logs may
  // contain generic words such as "等待确认" without waiting for user input.
  const CODEX_APPROVAL_MENU_PATTERN = /(?:^|\n)\s*(?:›\s*)?1\.\s*Yes,\s*proceed\b[\s\S]{0,2000}?(?:(?:^|\n)\s*(?:›\s*)?[23]\.\s*(?:Yes,|No,)|(?:^|\n)\s*Press enter to confirm or esc to cancel)/i;
  const CODEX_QUESTION_PATTERN = /(?:^|\n)\s*Question\s+\d+\/\d+\s+\(\d+\s+unanswered\)[\s\S]{0,2000}?(?:^|\n)\s*enter to submit answer/i;
  const INPUT_REQUIRED_PATTERN = /(?:Would you like to (?:run|apply|execute)|Press enter to confirm or esc to|Question\s+\d+\/\d+\s+\(\d+\s+unanswered\)|enter to submit answer|needs your approval|Approval requested|main needs input)/i;
  const FONT_STACKS = { system: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', modern: '"Segoe UI", Inter, Roboto, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', monospace: '"SFMono-Regular", Consolas, "Liberation Mono", monospace' };
  const ICONS = { sftp:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h6l2 2h9v9.5a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2Z"/><path d="M8 14h8m-3-3 3 3-3 3"/></svg>', reconnect:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5"/><path d="M18.2 17.2A8 8 0 1 1 20 12"/></svg>',
  desktop:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M9 20h6m-3-3.5V20"/></svg>',
    about:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M12 10.6v6"/><path d="M12 7.3h.01"/></svg>',
    evolution:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.2c0 3.7 10 3.7 10 7.8s-10 4.1-10 7.8"/><path d="M17 4.2c0 3.7-10 3.7-10 7.8s10 4.1 10 7.8"/><path d="M8.6 6.8h6.8M9.4 12h5.2M8.6 17.2h6.8"/></svg>',
    approval:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 3 6.2 13.2h5.8L10.8 21l7.4-10.2h-5.8L13.6 3Z"/></svg>',
    security:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.4 5.2 6.2v5.4c0 4.7 2.9 7.8 6.8 9 3.9-1.2 6.8-4.3 6.8-9V6.2L12 3.4Z"/><path d="m9.2 12.1 2 2 3.8-4"/></svg>',
    password:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.6" cy="12" r="3.6"/><path d="M12.2 12H20M17 12v2.8M19.8 12v2"/></svg>',
    camera:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 8.5h3l1.6-2h5.8l1.6 2h3a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-8a1.5 1.5 0 0 1 1.5-1.5Z"/><circle cx="12" cy="13.5" r="3.2"/></svg>',
    chevronDown:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg>',
    chevronRight:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6.5 5.5 5.5-5.5 5.5"/></svg>',
    settings:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.02 13.7A8.2 8.2 0 0 1 20.02 10.3L18.26 10.67A6.4 6.4 0 0 1 17.37 8.51L18.88 7.53A8.2 8.2 0 0 1 16.47 5.12L15.49 6.63A6.4 6.4 0 0 1 13.33 5.74L13.7 3.98A8.2 8.2 0 0 1 10.3 3.98L10.67 5.74A6.4 6.4 0 0 1 8.51 6.63L7.53 5.12A8.2 8.2 0 0 1 5.12 7.53L6.63 8.51A6.4 6.4 0 0 1 5.74 10.67L3.98 10.3A8.2 8.2 0 0 1 3.98 13.7L5.74 13.33A6.4 6.4 0 0 1 6.63 15.49L5.12 16.47A8.2 8.2 0 0 1 7.53 18.88L8.51 17.37A6.4 6.4 0 0 1 10.67 18.26L10.3 20.02A8.2 8.2 0 0 1 13.7 20.02L13.33 18.26A6.4 6.4 0 0 1 15.49 17.37L16.47 18.88A8.2 8.2 0 0 1 18.88 16.47A8.2 8.2 0 0 1 20.02 13.7Z"/><circle cx="12" cy="12" r="2.8"/></svg>',
    logout:'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4.5h3.2a1.8 1.8 0 0 1 1.8 1.8v11.4a1.8 1.8 0 0 1-1.8 1.8h-3.2"/><path d="M10 8.5 6 12l4 3.5"/><path d="M6.4 12h8.4"/></svg>' };
  const SERVER_OS_OPTIONS = [
    { value:'', label:'自动识别（根据名称）' },
    { value:'windows', label:'Windows' },
    { value:'almalinux', label:'AlmaLinux' },
    { value:'centos', label:'CentOS' },
    { value:'ubuntu', label:'Ubuntu' },
    { value:'debian', label:'Debian' },
    { value:'rocky', label:'Rocky Linux' },
    { value:'rhel', label:'Red Hat Enterprise Linux' },
    { value:'fedora', label:'Fedora' },
    { value:'arch', label:'Arch Linux' },
    { value:'opensuse', label:'openSUSE' },
    { value:'alpine', label:'Alpine Linux' },
    { value:'kali', label:'Kali Linux' },
    { value:'oracle', label:'Oracle Linux' },
    { value:'linux', label:'其他 Linux' },
    { value:'macos', label:'macOS' },
    { value:'freebsd', label:'FreeBSD' },
    { value:'solaris', label:'Solaris' },
    { value:'aix', label:'AIX' },
    { value:'esxi', label:'VMware ESXi' },
    { value:'unknown', label:'其他 / 未知' }
  ];
  const SERVER_OS_LABELS = Object.fromEntries(SERVER_OS_OPTIONS.filter((item) => item.value).map((item) => [item.value, item.label]));
  const SERVER_OS_ALIASES = [
    ['windows', /(?:^|[^a-z])(windows|win(?:dows)?(?:server)?|win(?:10|11|7|8)|微软)(?:[^a-z]|$)/i],
    ['almalinux', /(?:^|[^a-z])(alma(?:linux)?|阿尔玛)(?:[^a-z]|$)/i],
    ['centos', /(?:^|[^a-z])cent\s*os(?:[^a-z]|$)/i],
    ['rocky', /(?:^|[^a-z])rocky(?:\s*linux)?(?:[^a-z]|$)/i],
    ['ubuntu', /(?:^|[^a-z])(?:ubuntu|乌班图)(?:[^a-z]|$)/i],
    ['debian', /(?:^|[^a-z])(?:debian|戴班)(?:[^a-z]|$)/i],
    ['rhel', /(?:^|[^a-z])(?:rhel|red\s*hat|红帽)(?:[^a-z]|$)/i],
    ['fedora', /(?:^|[^a-z])fedora(?:[^a-z]|$)/i],
    ['arch', /(?:^|[^a-z])arch(?:\s*linux)?(?:[^a-z]|$)/i],
    ['opensuse', /(?:^|[^a-z])(?:open\s*suse|sles|suse)(?:[^a-z]|$)/i],
    ['alpine', /(?:^|[^a-z])alpine(?:\s+linux)?(?:[^a-z]|$)/i],
    ['kali', /(?:^|[^a-z])kali(?:\s+linux)?(?:[^a-z]|$)/i],
    ['oracle', /(?:^|[^a-z])oracle\s+linux(?:[^a-z]|$)/i],
    ['freebsd', /(?:^|[^a-z])freebsd(?:[^a-z]|$)/i],
    ['solaris', /(?:^|[^a-z])solaris(?:[^a-z]|$)/i],
    ['aix', /(?:^|[^a-z])aix(?:[^a-z]|$)/i],
    ['esxi', /(?:^|[^a-z])(?:esxi|vmware)(?:[^a-z]|$)/i],
    ['macos', /(?:^|[^a-z])(?:macos|mac\s*os|os\s*x|darwin)(?:[^a-z]|$)/i],
    ['linux', /(?:^|[^a-z])(?:linux|Linux系统)(?:[^a-z]|$)/i]
  ];
  const SERVER_OS_ICONS = {
    windows:'<path d="M3 5.2 10.8 4.1v7.2H3V5.2Zm9.2-1.3L21 2.8v8.5h-8.8V3.9ZM3 12.8h7.8V20L3 18.8v-6Zm9.2 0H21v8.4l-8.8-1.2v-7.2Z"/>',
    almalinux:'<circle cx="12" cy="12" r="8.6"/><path class="server-os-cutout" d="m7.2 17.1 4.8-10.3 4.8 10.3h-2.2l-1-2.4h-3.3l-1 2.4H7.2Zm3.8-4.1h1.6l-.8-2-.8 2Z"/>',
    centos:'<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 5.1v3.1h-3v3H5.8A6.3 6.3 0 0 1 12 5.1Zm6.2 6.1h-3v-3h-3V5.1a6.3 6.3 0 0 1 6 6.1ZM12 18.9v-3.1h3v-3h3.2a6.3 6.3 0 0 1-6.2 6.1Zm-6.2-6.1h3v3h3v3.1a6.3 6.3 0 0 1-6-6.1Z"/>',
    ubuntu:'<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.1"/><circle cx="12" cy="4.4" r="1.5"/><circle cx="5.4" cy="16.1" r="1.5"/><circle cx="18.6" cy="16.1" r="1.5"/><path d="m12 9.8 0-3.9M10.2 13l-3.5 2M13.8 13l3.5 2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
    debian:'<path d="M17.4 6.2c-2.2-2.1-5.9-2-7.9.2-1.5 1.7-1.5 4.1-.2 5.8 1.1 1.4 3.2 1.9 4.8.9 1.5-.9 1.8-2.8.8-4.1-.8-1-2.2-1.3-3.2-.6-.8.6-.9 1.7-.3 2.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.2 18.7c3.9 1.3 8.2-.8 9.5-4.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    rocky:'<path d="m3.2 19.3 5.7-8.1 2.1 2.6 2.9-5.2 6.9 10.7H3.2Z"/><path d="m8.9 11.2 2.1 2.6 2.9-5.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
    rhel:'<path d="m12 2.8 7.8 4.5v9.4L12 21.2l-7.8-4.5V7.3L12 2.8Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.3 16V8h3.2c2.1 0 3.2 1 3.2 2.5 0 1.1-.6 1.9-1.6 2.3l2.1 3.2h-2.2l-1.8-2.8h-.9V16H8.3Zm2-6.3v1.8h1c.9 0 1.3-.3 1.3-.9 0-.6-.4-.9-1.3-.9h-1Z"/>',
    fedora:'<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 17V7h7v2H11v2h4v2h-4v4H9Z"/>',
    arch:'<path d="m12 3 8.3 18h-3.1l-1.5-3.5H8.2L6.7 21H3.6L12 3Zm-2.9 12h4.8L12 9.4 9.1 15Z"/>',
    opensuse:'<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 15.8c1.1 1 2.4 1.5 4 1.5 2.7 0 4.1-1.2 4.1-2.8 0-1.7-1.5-2.3-3.9-2.8-2.1-.4-3-.8-3-1.8 0-.8.8-1.4 2.2-1.4 1.2 0 2.3.4 3.3 1.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    alpine:'<path d="m3 19.5 5.6-8 2.6 3.1 2.4-4.1 6.4 9H3Z"/><path d="M8.6 11.5 5.8 7l-2.1 3.5M13.8 10.5l2-3.2 2.5 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    kali:'<path d="M12 3.2 19.8 8v8L12 20.8 4.2 16V8L12 3.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8.4 15.8 3.6-7.6 3.6 7.6h-2l-.7-1.8h-1.8l-.7 1.8h-2Z"/>',
    oracle:'<path d="M6.3 5.2h7.1a6.8 6.8 0 1 1 0 13.6H6.3a6.8 6.8 0 1 1 0-13.6Zm.5 3a3.8 3.8 0 1 0 0 7.6h6.1a3.8 3.8 0 1 0 0-7.6H6.8Z"/>',
    linux:'<path d="M12 3.3c-3.2 0-4.5 3.2-4.5 6.7 0 1.7-.8 3.2-2.1 4.5-.9.9-.3 2.2 1 2.2h1.3c.4 1.9 1.9 3.2 4.3 3.2s3.9-1.3 4.3-3.2h1.3c1.3 0 1.9-1.3 1-2.2-1.3-1.3-2.1-2.8-2.1-4.5 0-3.5-1.3-6.7-4.5-6.7Z"/><circle cx="9.8" cy="10.2" r=".8" class="server-os-cutout"/><circle cx="14.2" cy="10.2" r=".8" class="server-os-cutout"/><path d="M10 13.3c1.3 1 2.7 1 4 0" fill="none" stroke="currentColor" stroke-width="1.2"/>',
    macos:'<path d="M15.8 6.1c.8-1 1.3-2.2 1.2-3.4-1.2.1-2.5.8-3.3 1.8-.7.8-1.3 2.1-1.1 3.3 1.2.1 2.4-.6 3.2-1.7ZM19.5 13.1c0-2.5 2-3.7 2.1-3.8-1.1-1.6-2.8-1.8-3.4-1.8-1.5-.2-2.9.9-3.6.9-.8 0-1.9-.9-3.1-.9-1.6 0-3.1 1-3.9 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3.1 2.4 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.1-1.2 2.9-2.4.9-1.4 1.3-2.8 1.3-2.9-.1 0-3-.9-3-3.7Z" transform="translate(-1 -1.8) scale(.9)"/>',
    freebsd:'<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.2 15.7c1.1-3.6 2.8-5.4 4.8-5.4s3.7 1.8 4.8 5.4c-1.6-.8-3.2-1.1-4.8-1.1s-3.2.3-4.8 1.1Z"/><circle cx="10.2" cy="11.5" r=".7" class="server-os-cutout"/><circle cx="13.8" cy="11.5" r=".7" class="server-os-cutout"/>',
    solaris:'<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 15.7c2.5-4.4 5-6.9 10-7.4-2 2.5-3.7 5-4.2 8.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    aix:'<path d="M12 3.2 20.2 20H3.8L12 3.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8.4 16 3.6-7.6 3.6 7.6h-2l-.7-1.8h-1.8l-.7 1.8h-2Z"/>',
    esxi:'<path d="M4 5.2h16v13.6H4z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 9h8M8 12h5M8 15h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    unknown:'<rect x="4" y="4" width="16" height="6" rx="1.8"/><rect x="4" y="14" width="16" height="6" rx="1.8"/><path d="M8 7h.01M8 17h.01M12 7h5M12 17h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'
  };
  function normalizeServerOs(value) {
    const normalized = String(value || '').trim().toLowerCase();
    const aliases = { win:'windows', win10:'windows', win11:'windows', 'windows server':'windows', alma:'almalinux', 'alma linux':'almalinux', 'red hat':'rhel', redhat:'rhel', rocky:'rocky', rockylinux:'rocky', 'rocky linux':'rocky', suse:'opensuse', opensuse:'opensuse', 'open suse':'opensuse', 'mac os':'macos', 'os x':'macos' };
    const candidate = aliases[normalized] || normalized;
    return Object.prototype.hasOwnProperty.call(SERVER_OS_ICONS, candidate) ? candidate : '';
  }
  function detectServerOs(server) {
    const explicit = normalizeServerOs(server?.os || server?.operatingSystem || server?.platform);
    if (explicit) return explicit;
    const haystack = `${server?.name || ''} ${server?.host || ''}`;
    return SERVER_OS_ALIASES.find(([, pattern]) => pattern.test(haystack))?.[0] || 'unknown';
  }
  function serverOsLabel(server) { return SERVER_OS_LABELS[detectServerOs(server)] || '其他 / 未知'; }
  function serverOsIcon(server) { const os = detectServerOs(server); return `<svg class="server-os-svg os-${os}" viewBox="0 0 24 24" aria-hidden="true">${SERVER_OS_ICONS[os] || SERVER_OS_ICONS.unknown}</svg>`; }
  const brandMark = (className = '') => `<span class="brand-mark${className ? ` ${className}` : ''}" aria-hidden="true"><span class="nx-logo-frame"><span class="nx-logo-sheen"></span></span><span class="nx-logo-aura"></span><span class="nx-logo-stage"><span class="nx-logo-orbit"></span><span class="nx-cube nx-cube-outer"><i class="nx-face nx-f-front"></i><i class="nx-face nx-f-back"></i><i class="nx-face nx-f-right"></i><i class="nx-face nx-f-left"></i><i class="nx-face nx-f-top"></i><i class="nx-face nx-f-bottom"></i><span class="nx-cube nx-cube-inner"><i class="nx-core-face nx-f-front"></i><i class="nx-core-face nx-f-back"></i><i class="nx-core-face nx-f-right"></i><i class="nx-core-face nx-f-left"></i><i class="nx-core-face nx-f-top"></i><i class="nx-core-face nx-f-bottom"></i></span></span></span></span>`;
  localStorage.removeItem(TOKEN_STORAGE_KEY); localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  const state = { csrfToken:'', user:null, previousLogin:null, servers:[], serverStatuses:new Map(), serverStatusTimer:null, serverStatusRefreshing:false, tabs:new Map(), activeTab:null, sidebarOpen:false, sidebarCollapsed:localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1', cwdPollTimer:null, systemStatusTimer:null, systemStatus:null, collapsedServerGroups:new Set(), takenOverTabs:new Set(), evolutionSummary:{ pending:0, fixed:0, total:0, fetchedAt:0 }, userMenuOpen:false, userMenuCleanup:null, quickPrefSaveTimer:null };
  try {
    const savedGroups = JSON.parse(localStorage.getItem(SERVER_GROUPS_STORAGE_KEY) || '[]');
    if (Array.isArray(savedGroups)) state.collapsedServerGroups = new Set(savedGroups.map((group) => String(group)));
  } catch { /* ignore malformed local UI preferences */ }
  const api = async (url, options = {}) => {
    const method = String(options.method || 'GET').toUpperCase(); const mutating = !['GET','HEAD','OPTIONS'].includes(method);
    const headers = { ...(options.body !== undefined && !(options.body instanceof FormData) ? { 'Content-Type':'application/json' } : {}), ...(mutating && state.csrfToken ? { 'X-CSRF-Token':state.csrfToken } : {}), ...(options.headers || {}) };
    const response = await fetch(url, { ...options, credentials:'same-origin', headers });
    let body = null; try { body = await response.json(); } catch { /* empty */ }
    if (body?.csrfToken) state.csrfToken = body.csrfToken;
    if (body?.user) state.user = body.user;
    if (!response.ok) {
      const error = new Error(body?.error || (response.status === 401 ? '请重新登录' : '请求失败'));
      error.code = body?.code; error.retryAfter = body?.retryAfter;
      if (response.status === 401 && state.user && !String(url).startsWith('/api/auth/login')) clearClientSession();
      throw error;
    }
    return body;
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]));
  const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  let lastOfflineToastAt = 0;
  const showOfflineToast = () => { const now = Date.now(); if (now - lastOfflineToastAt < 30000) return; lastOfflineToastAt = now; notify('网络已断开，正在等待恢复…', 'error'); };
  const showOnlineToast = () => notify('网络已恢复', 'info');
  const userInitials = () => String(state.user?.username || 'NT').trim().slice(0, 2).toUpperCase();
  const avatarMarkup = () => state.user?.avatar ? `<img src="${escapeHtml(state.user.avatar)}" alt="${escapeHtml(state.user.username)} 的头像" />` : `<span>${escapeHtml(userInitials())}</span>`;
  function effectiveTerminalFontSize() {
    const base = Math.max(11, Math.min(24, Number(state.user?.preferences?.terminalFontSize) || 13));
    if (!isMobileLayout()) return base;
    const saved = Number(localStorage.getItem(MOBILE_FONT_STORAGE_KEY));
    if (Number.isFinite(saved) && saved >= 9 && saved <= 20) return Math.round(saved);
    if (innerWidth <= 360) return Math.min(base, 10);
    if (innerWidth <= 420) return Math.min(base, 11);
    return Math.min(base, 12);
  }
  function adjustMobileTerminalFontSize(delta) {
    const next = Math.max(9, Math.min(20, effectiveTerminalFontSize() + delta));
    localStorage.setItem(MOBILE_FONT_STORAGE_KEY, String(next));
    applyUserPreferences();
    notify(`终端字号 ${next} px`);
  }
  function applyUserPreferences() {
    const preferences = state.user?.preferences || {}; const family = FONT_STACKS[preferences.fontFamily] || FONT_STACKS.system; const terminalFontSize = effectiveTerminalFontSize();
    document.documentElement.style.setProperty('--ui-font-family', family);
    state.tabs.forEach((tab) => {
      if (!tab.terminal) return;
      tab.terminal.options.fontSize = terminalFontSize;
      clearTerminalTextureAtlas(tab);
      if (tab.id === state.activeTab) setTimeout(() => {
        if (!tab.view?.classList.contains('hidden')) {
          scheduleTerminalFit(tab);
          tab.terminal.refresh(0, Math.max(0, tab.terminal.rows - 1)); scrollTerminalToBottom(tab, tab.id === state.activeTab);
        }
      }, 0);
    });
  }
  function serverForeground(color) {
    const value = String(color || '').replace('#', ''); if (!/^[0-9a-f]{6}$/i.test(value)) return '#e7edf5';
    const [r, g, b] = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16)); return ((r * 299 + g * 587 + b * 114) / 1000) > 155 ? '#10202a' : '#ffffff';
  }
  const connectionIcon = (connected, attention = false, color = '', auto = false) => {
    const serverColor = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? String(color) : '';
    const style = serverColor ? ` style="--connection-color:${serverColor}"` : '';
    return `<svg class="connection-icon ${connected ? 'connected' : 'disconnected'}${attention ? ' attention' : ''}${auto ? ' auto' : ''}${serverColor ? ' has-server-color' : ''}"${style} viewBox="0 0 24 24" role="img" aria-label="${auto ? '自动审批已开启（点击关闭）' : '点击开启自动审批'}"><path class="connection-bolt" d="M13.7 2.5 5.4 13.3h6.2l-1.3 8.2 8.3-11h-6.2l1.3-8Z"/>${connected ? '' : '<path class="connection-slash" d="M4.5 4.5 19.5 19.5"/>'}</svg>`;
  };
  const CLIENT_BUILD_TAG = 'nexterm-evolution-63-avatar-menu-ux';
  const NEXTERM_ICON_URL = `/nexterm.svg?v=${CLIENT_BUILD_TAG}`;
  const notify = (message, type = 'info') => {
    const toast = document.createElement('div');
    toast.className = type === 'error' ? 'toast toast-error' : 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.appendChild(toast); setTimeout(() => toast.remove(), 3000);
  };
  function openConfirmDialog({ title, message, detail = '', meta = '', confirmLabel = '确定', cancelLabel = '取消', tone = '' }) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const titleId = `dialog-title-${crypto.randomUUID()}`;
      const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop'; backdrop.dataset.confirmDialog = '';
      const confirmClass = tone === 'danger' ? 'primary confirm-danger-btn' : 'primary';
      backdrop.innerHTML = `<div class="modal confirm-modal ${escapeHtml(tone)}" role="alertdialog" aria-modal="true" aria-labelledby="${escapeHtml(titleId)}"><div class="modal-head"><h3 id="${escapeHtml(titleId)}">${escapeHtml(title)}</h3><button type="button" class="icon-btn" data-dialog-cancel aria-label="关闭">×</button></div><div class="modal-body dialog-body"><p class="dialog-message">${escapeHtml(message)}</p>${meta ? `<div class="dialog-meta">${escapeHtml(meta)}</div>` : ''}${detail ? `<pre class="paste-preview">${escapeHtml(detail)}</pre>` : ''}</div><div class="modal-actions"><button type="button" class="secondary" data-dialog-cancel>${escapeHtml(cancelLabel)}</button><button type="button" class="${confirmClass}" data-dialog-confirm>${escapeHtml(confirmLabel)}</button></div></div>`;
      let settled = false;
      const finish = (confirmed) => {
        if (settled) return;
        settled = true; document.removeEventListener('keydown', onKeyDown, true); backdrop.remove();
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        resolve(confirmed);
      };
      const onKeyDown = (event) => { if (event.key === 'Escape') { event.preventDefault(); finish(false); } };
      backdrop.querySelectorAll('[data-dialog-cancel]').forEach((button) => button.onclick = () => finish(false));
      $('[data-dialog-confirm]', backdrop).onclick = () => finish(true);
      backdrop.onclick = (event) => { if (event.target === backdrop) finish(false); };
      document.addEventListener('keydown', onKeyDown, true); document.body.appendChild(backdrop);
      $('[data-dialog-cancel]', backdrop)?.focus();
    });
  }
  function openInputDialog({ title, message = '', label = '名称', value = '', placeholder = '', confirmLabel = '确定', cancelLabel = '取消', selectStem = false, validate = null }) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const titleId = `input-dialog-${crypto.randomUUID()}`;
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.dataset.inputDialog = '';
      backdrop.innerHTML = `<div class="modal confirm-modal" role="dialog" aria-modal="true" aria-labelledby="${escapeHtml(titleId)}"><div class="modal-head"><h3 id="${escapeHtml(titleId)}">${escapeHtml(title)}</h3><button type="button" class="icon-btn" data-dialog-cancel aria-label="关闭">×</button></div><form data-input-form><div class="modal-body dialog-body">${message ? `<p class="dialog-message">${escapeHtml(message)}</p>` : ''}<div class="field"><label>${escapeHtml(label)}</label><input name="value" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" autocomplete="off" spellcheck="false" required /></div><div class="error" data-dialog-error role="alert"></div></div><div class="modal-actions"><button type="button" class="secondary" data-dialog-cancel>${escapeHtml(cancelLabel)}</button><button type="submit" class="primary">${escapeHtml(confirmLabel)}</button></div></form></div>`;
      const input = $('[name="value"]', backdrop);
      const errorBox = $('[data-dialog-error]', backdrop);
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown, true);
        backdrop.remove();
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        resolve(result);
      };
      const onKeyDown = (event) => {
        const modals = document.querySelectorAll('.modal-backdrop');
        if (modals[modals.length - 1] !== backdrop) return;
        if (event.key === 'Escape') { event.preventDefault(); finish(null); }
      };
      backdrop.querySelectorAll('[data-dialog-cancel]').forEach((button) => { button.onclick = () => finish(null); });
      backdrop.onclick = (event) => { if (event.target === backdrop) finish(null); };
      input.oninput = () => { if (errorBox.textContent) errorBox.textContent = ''; };
      $('[data-input-form]', backdrop).onsubmit = (event) => {
        event.preventDefault();
        const trimmed = String(input.value || '').trim();
        if (!trimmed) { errorBox.textContent = `请输入${label}`; input.focus(); return; }
        if (typeof validate === 'function') {
          const messageText = validate(trimmed);
          if (messageText) { errorBox.textContent = messageText; input.focus(); return; }
        }
        finish(trimmed);
      };
      document.addEventListener('keydown', onKeyDown, true);
      document.body.appendChild(backdrop);
      input.focus();
      if (selectStem && value) {
        const dotIndex = value.lastIndexOf('.');
        if (dotIndex > 0) input.setSelectionRange(0, dotIndex);
        else input.select();
      } else {
        input.select();
      }
    });
  }
  const hasMultipleLines = (value) => /\r\n|\r|\n/.test(String(value || ''));
  function confirmMultilinePaste(value) {
    const normalized = String(value || '').replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    let preview = lines.slice(0, 8).join('\n');
    if (preview.length > 1200) preview = `${preview.slice(0, 1200)}...`;
    if (lines.length > 8) preview += `\n... 其余 ${lines.length - 8} 行未显示`;
    return openConfirmDialog({ title:'粘贴多行内容？', message:'这些内容会直接发送到当前终端。请确认其中没有不希望执行的命令。', meta:`共 ${lines.length} 行 · ${normalized.length} 个字符`, detail:preview, confirmLabel:'确认粘贴', tone:'warning' });
  }
  function pasteIntoTerminal(tab, value) {
    if (tab.restoring) return;
    if (typeof tab.terminal?.paste === 'function') {
      // xterm clears the current selection as part of sending input, so a
      // right-click paste would otherwise erase a selection the user still
      // wanted to keep. Put it back once the paste has been dispatched.
      const position = tab.terminal.getSelectionPosition?.();
      const selected = String(tab.terminal.getSelection?.() || '');
      tab.terminal.paste(value);
      if (position && selected) {
        try { tab.terminal.select(position.start.x - 1, position.start.y - 1, position.end.x - position.start.x + 1); } catch { /* the buffer may have scrolled past the selection */ }
      }
      return;
    }
    if (tab.ws?.readyState === WebSocket.OPEN) tab.ws.send(JSON.stringify({ type:'input', data:btoa(unescape(encodeURIComponent(value))) }));
  }
  const CLIPBOARD_IMAGE_LIMIT = 20 * 1024 * 1024;
  const CLIPBOARD_IMAGE_TYPE = /^image\/(png|jpeg|webp|gif)$/i;
  function clipboardImageExtension(image) {
    const type = String(image?.type || '').toLowerCase();
    if (type === 'image/jpeg') return 'jpg';
    if (type === 'image/webp') return 'webp';
    if (type === 'image/gif') return 'gif';
    return 'png';
  }
  async function readClipboardContent() {
    let image = null;
    let text = '';
    let error = null;
    if (typeof navigator.clipboard?.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((type) => CLIPBOARD_IMAGE_TYPE.test(type));
          if (imageType) { image = await item.getType(imageType); break; }
        }
        if (!image) {
          for (const item of items) {
            if (!item.types.includes('text/plain')) continue;
            text = await (await item.getType('text/plain')).text();
            break;
          }
        }
      } catch (readError) { error = readError; }
    }
    if (!image && !text && typeof navigator.clipboard?.readText === 'function') {
      try { text = await navigator.clipboard.readText(); } catch (readError) { error = error || readError; }
    }
    return { image, text, error };
  }
  async function pasteClipboardImage(tab, image) {
    if (tab.restoring || tab.imagePastePending) return;
    if (!(image instanceof Blob) || !image.size) { notify('剪贴板图片为空', 'error'); return; }
    if (image.size > CLIPBOARD_IMAGE_LIMIT) { notify('剪贴板图片不能超过 20 MB', 'error'); return; }
    if (tab.ws?.readyState !== WebSocket.OPEN) { notify('终端未连接，无法粘贴图片', 'error'); return; }
    tab.imagePastePending = true;
    notify('正在上传剪贴板图片…');
    try {
      const form = new FormData();
      form.append('image', image, `clipboard.${clipboardImageExtension(image)}`);
      const result = await api(`/api/servers/${encodeURIComponent(tab.serverId)}/paste-image`, { method:'POST', body:form });
      if (!result?.path) throw new Error('服务器未返回图片路径');
      if (!state.tabs.has(tab.id)) return;
      // Codex treats a pasted path to an image file as an image attachment.
      pasteIntoTerminal(tab, String(result.path));
      notify('剪贴板图片已发送到终端');
    } catch (error) {
      notify(`图片粘贴失败：${error.message || '上传失败'}`, 'error');
    } finally {
      tab.imagePastePending = false;
    }
  }
  async function pasteClipboardToTerminal(tab) {
    const clipboard = await readClipboardContent();
    if (clipboard.image) { await pasteClipboardImage(tab, clipboard.image); return; }
    if (!clipboard.text) {
      notify(clipboard.error ? '无法读取剪贴板，请检查浏览器的剪贴板权限' : '剪贴板为空或没有可粘贴的图片/文本', 'error');
      return;
    }
    if (hasMultipleLines(clipboard.text) && !(await confirmMultilinePaste(clipboard.text))) return;
    pasteIntoTerminal(tab, clipboard.text);
  }
  function copyText(value, message = '已复制') {
    const text = String(value);
    const previousFocus = document.activeElement;
    // Run the legacy copy command first while the original click/context-menu
    // user gesture is still active. Clipboard API permission can resolve only
    // after that gesture has expired in some browsers and embedded contexts.
    const textarea = document.createElement('textarea');
    textarea.value = text; textarea.setAttribute('readonly', ''); textarea.tabIndex = -1;
    textarea.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;padding:0;border:0;opacity:0';
    document.body.appendChild(textarea);
    let copied = false;
    try { textarea.focus({ preventScroll:true }); textarea.select(); textarea.setSelectionRange(0, text.length); copied = document.execCommand('copy') === true; } catch { /* try the Clipboard API below */ } finally {
      textarea.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll:true });
    }
    if (copied) { notify(message); return Promise.resolve(true); }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      return navigator.clipboard.writeText(text).then(() => { notify(message); return true; }).catch(() => { notify('复制失败，请手动选择并复制', 'error'); return false; });
    } catch {
      notify('复制失败，请手动选择并复制', 'error');
      return Promise.resolve(false);
    }
  }
  async function copyTerminalSelection(tab, value = tab?.terminal?.getSelection?.()) {
    const selection = String(value || '');
    if (!selection) { notify('请先选中终端文本', 'error'); return false; }
    const copied = await copyText(selection, '终端选中内容已复制');
    // Only drop the highlight once the text is really on the clipboard; keeping
    // it on failure lets the user retry without re-selecting.
    if (copied) {
      tab.terminal?.clearSelection?.();
      tab.terminalSelection = '';
      terminalRightClickSnapshot = null;
      terminalSelectionGesture = null;
    }
    return copied;
  }
  const usableTerminalSelection = (value) => { const text = String(value || ''); return text.trim() ? text : ''; };
  function decodeOsc52Clipboard(data) {
    const value = String(data || '');
    const separator = value.indexOf(';');
    if (separator < 0) return '';
    const target = value.slice(0, separator);
    const payload = value.slice(separator + 1);
    if (payload === '?' || !payload || payload.length > 2_000_000) return '';
    if (target && !target.split(':').includes('c')) return '';
    try {
      const binary = atob(payload.replace(/\s+/g, ''));
      return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
    } catch {
      return '';
    }
  }
  function requestTerminalAppCopy(tab) {
    if (tab?.ws?.readyState !== WebSocket.OPEN) { notify('终端未连接，无法复制', 'error'); return false; }
    // Ctrl+Insert is Codex's non-destructive copy shortcut: it copies an
    // existing program-side selection and is a no-op otherwise, unlike Ctrl+C
    // which interrupts when no selection exists. Codex replies with OSC 52.
    tab.ws.send(JSON.stringify({ type:'input', data:btoa('\u001b[2;5~') }));
    return true;
  }
  function watchTerminalSelection(tab) {
    if (!tab?.terminal || tab.terminalSelectionWatched) return;
    tab.terminalSelectionWatched = true;
    tab.terminal.onSelectionChange?.(() => {
      tab.terminalSelection = usableTerminalSelection(tab.terminal?.getSelection?.());
    });
    const handleOsc52 = (data) => {
      const text = decodeOsc52Clipboard(data);
      if (!text) return true;
      terminalSelectionGesture = null;
      queueMicrotask(() => { void copyText(text, '终端选中内容已复制'); });
      return true;
    };
    // The parser API is proposed by xterm; fall back to its core registration
    // method so OSC 52 works without enabling every proposed API globally.
    try { tab.terminal.parser.registerOscHandler(52, handleOsc52); }
    catch { tab.terminal._core?.registerOscHandler?.(52, handleOsc52); }
  }
  let terminalRightClickSnapshot = null;
  let terminalRightClickHandledAt = 0;
  let terminalPointerDrag = null;
  let terminalSelectionGesture = null;
  function terminalUsesMouseReporting(tab) {
    return Boolean(tab?.view?.querySelector('.xterm')?.classList.contains('enable-mouse-events'));
  }
  function hasTerminalSelectionGesture(tab) {
    // Only defer to the program when terminal mouse reporting is active. In a
    // normal shell xterm owns the selection and must remain authoritative.
    return Boolean(terminalUsesMouseReporting(tab) && terminalSelectionGesture && terminalSelectionGesture.tabId === tab.id
      && Date.now() - terminalSelectionGesture.timestamp < 10 * 60 * 1000);
  }
  function readTerminalSelection(tab) {
    // xterm keeps its own selection model, but its contextmenu handler runs
    // before ours and copies the selection into the hidden textarea (calling
    // select() on it). That replaces the document selection, so reading
    // getSelection() at contextmenu time can come back empty even though the
    // user clearly highlighted text. Capture the selection as soon as the
    // right button goes down, before xterm gets a chance to move it.
    // Whitespace-only selections (a stray highlight on an empty line) are not
    // worth copying, so every fallback returns '' for them and the caller
    // treats the click as a plain paste.
    const live = usableTerminalSelection(tab.terminal?.getSelection?.());
    if (live) {
      // Codex and other full-screen programs repaint frequently. Keep the last
      // real selection so a repaint between mouseup and Ctrl/Cmd+C cannot make
      // the copy shortcut incorrectly report that nothing is selected.
      tab.terminalSelection = live;
      return live;
    }
    const snapshot = terminalRightClickSnapshot;
    if (snapshot && snapshot.tabId === tab.id && Date.now() - snapshot.timestamp < 5000) {
      const fromSnapshot = usableTerminalSelection(snapshot.selection);
      if (fromSnapshot) return fromSnapshot;
    }
    // Last resort: the native selection inside the terminal element itself.
    try {
      const native = document.getSelection?.();
      if (native && !native.isCollapsed && native.anchorNode && tab.view?.contains(native.anchorNode)) {
        const fromNative = usableTerminalSelection(native.toString());
        if (fromNative) return fromNative;
      }
    } catch { /* fall through to the empty result below */ }
    const cached = usableTerminalSelection(tab.terminalSelection);
    if (cached) return cached;
    return '';
  }
  async function handleTerminalContextMenu(event) {
    const view = event.target.closest('.session');
    const tab = view ? state.tabs.get(view.dataset.sessionId) : null;
    if (!tab) return;
    // The mousedown handler consumes the native event, so restore terminal
    // focus explicitly for the copy/paste action and subsequent typing.
    tab.terminal?.focus?.();
    const selection = readTerminalSelection(tab);
    // Standard terminal behavior: a right click with a selection copies it,
    // while a right click without a selection pastes the clipboard. Do not
    // turn a deliberate selection into a paste just because the clipboard is
    // non-empty; Ctrl/Cmd+V remains available for pasting over a selection.
    if (selection) { await copyTerminalSelection(tab, selection); return; }
    // Codex and other mouse-aware TUIs paint and track their own selection, so
    // xterm.getSelection() is empty even though the user visibly selected text.
    // A recent drag inside the terminal therefore asks the TUI to copy; Codex
    // returns that text through OSC 52, which watchTerminalSelection handles.
    if (hasTerminalSelectionGesture(tab)) { requestTerminalAppCopy(tab); return; }
    await pasteClipboardToTerminal(tab);
  }
  const SFTP_UI_ICONS = {
    back:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6.5-5.5 5.5 5.5 5.5"/></svg>',
    forward:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6.5 5.5 5.5-5.5 5.5"/></svg>',
    up:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5.5m-5.5 5.5L12 5.5l5.5 5.5"/></svg>',
    cwd:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 14.5h4"/></svg>',
    edit:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8.2 18.1 4 19.3l1.2-4.2L16.5 3.8Z"/></svg>',
    copy:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/></svg>',
    split:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M12 4.5v15"/></svg>',
    full:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M8.5 9.5 6 12l2.5 2.5m7-5L18 12l-2.5 2.5"/></svg>',
    close:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 6.5 11 11m0-11-11 11"/></svg>',
    upload:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5V4.5m-4.5 4.5L12 4.5l4.5 4.5"/><path d="M4.5 15.5v2.5A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5"/></svg>',
    uploadFolder:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h6l2 2h9v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M12 16v-5m-2.5 2.5L12 11l2.5 2.5"/></svg>',
    newFolder:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h6l2 2h9v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M12 11.5v5m-2.5-2.5h5"/></svg>',
    newFile:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h7l4.5 4.5v12.5H6.5a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5Z"/><path d="M13.5 3.5V8H18M12 11.5v5m-2.5-2.5h5"/></svg>',
    refresh:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7.5v4.5h-4.5"/><path d="M18.4 16.5A7.5 7.5 0 1 1 20 12"/></svg>',
    search:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
    eye:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    eyeOff:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 3.5 20.5 20.5"/><path d="M10.5 6.2A9.9 9.9 0 0 1 12 6c6 0 9.5 6 9.5 6a16.5 16.5 0 0 1-3.3 3.9M6.5 8.1A16.5 16.5 0 0 0 2.5 12s3.5 6 9.5 6a9.6 9.6 0 0 0 3.4-.6"/></svg>',
    download:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v11m-4.5-4.5L12 15.5l4.5-4.5"/><path d="M4.5 15.5v2.5A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5"/></svg>',
    trash:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7m-7.5 0 .8 12.2a1.5 1.5 0 0 0 1.5 1.3h5.4a1.5 1.5 0 0 0 1.5-1.3l.8-12.2M10 10.5v5.5m4-5.5v5.5"/></svg>',
    more:'<svg class="sftp-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>'
  };
  // Shared SFTP panel markup + wiring so SSH and Windows(VNC) tabs get the
  // exact same file-management UI. The panel talks to /api/servers/:id/files,
  // which the server routes to a plain SFTP client for Windows hosts.
  function sftpPanelMarkup() {
    return `<div class="sftp-resizer" data-sftp-resizer title="拖动调整文件面板宽度" aria-hidden="true"></div><div class="sftp-toolbar"><div class="sftp-toolbar-nav"><div class="sftp-nav-btns"><button class="sftp-icon-btn" type="button" data-back title="后退 (Alt+←)" aria-label="后退" disabled>${SFTP_UI_ICONS.back}</button><button class="sftp-icon-btn" type="button" data-forward title="前进 (Alt+→)" aria-label="前进" disabled>${SFTP_UI_ICONS.forward}</button><button class="sftp-icon-btn" type="button" data-up title="上一级目录 (Backspace)" aria-label="上一级目录">${SFTP_UI_ICONS.up}</button><button class="sftp-icon-btn sftp-cwd-btn" type="button" data-sync-cwd title="定位到终端当前目录" aria-label="定位到终端当前目录">${SFTP_UI_ICONS.cwd}</button></div><div class="sftp-path-shell" data-path-shell><div class="sftp-breadcrumbs" data-breadcrumbs role="navigation" aria-label="目录路径"></div><input class="path-input" value="/" aria-label="当前路径" spellcheck="false" autocomplete="off" /><div class="sftp-path-tools"><button class="sftp-mini-btn" type="button" data-edit-path title="手动输入路径 (Ctrl+L)" aria-label="手动输入路径">${SFTP_UI_ICONS.edit}</button><button class="sftp-mini-btn" type="button" data-copy-path title="复制当前路径" aria-label="复制当前路径">${SFTP_UI_ICONS.copy}</button></div></div><div class="sftp-win-btns"><button class="sftp-icon-btn sftp-layout-btn" type="button" data-sftp-layout title="切换右侧分栏 / 铺满视图" aria-label="切换布局">${SFTP_UI_ICONS.split}</button><button class="sftp-icon-btn sftp-close-btn" type="button" data-sftp-close title="关闭文件面板 (Esc)" aria-label="关闭文件面板">${SFTP_UI_ICONS.close}<span class="sftp-close-label">关闭</span></button></div></div><div class="sftp-subbar"><div class="sftp-toolbar-actions"><label class="ghost-btn sftp-btn-primary sftp-upload-btn" title="上传文件到当前目录">${SFTP_UI_ICONS.upload}<span>上传</span><input type="file" class="sftp-file-input" data-upload multiple /></label><label class="ghost-btn sftp-upload-btn" data-upload-directory-wrap title="上传整个文件夹（保留目录结构）">${SFTP_UI_ICONS.uploadFolder}<span>上传文件夹</span><input type="file" class="sftp-file-input" data-upload-directory webkitdirectory directory multiple /></label><button class="ghost-btn" type="button" data-mkdir title="新建目录">${SFTP_UI_ICONS.newFolder}<span>新建目录</span></button><button class="ghost-btn" type="button" data-mkfile title="新建文本文件">${SFTP_UI_ICONS.newFile}<span>新建文件</span></button><button class="ghost-btn" type="button" data-refresh title="刷新当前目录">${SFTP_UI_ICONS.refresh}<span>刷新</span></button></div><div class="sftp-toolbar-tools"><div class="sftp-filter-box">${SFTP_UI_ICONS.search}<input class="sftp-filter-input" type="search" data-filter placeholder="筛选当前目录…" aria-label="筛选当前目录" autocomplete="off" spellcheck="false" /><button class="sftp-filter-clear hidden" type="button" data-filter-clear aria-label="清空筛选">×</button></div><button class="ghost-btn sftp-hidden-toggle" type="button" data-toggle-hidden aria-pressed="true" title="显示或隐藏以 . 开头的隐藏文件">${SFTP_UI_ICONS.eye}<span>隐藏项</span></button></div></div></div><div class="sftp-loading-bar" data-sftp-loading aria-hidden="true"></div><div class="sftp-batch-bar hidden" data-batch-bar><span class="sftp-batch-summary" data-batch-summary>已选 0 项</span><div class="sftp-batch-actions"><button class="ghost-btn sftp-batch-btn" type="button" data-batch-download>${SFTP_UI_ICONS.download}<span>下载选中</span></button><button class="ghost-btn sftp-batch-btn danger" type="button" data-batch-delete>${SFTP_UI_ICONS.trash}<span>删除选中</span></button><button class="ghost-btn sftp-batch-btn" type="button" data-batch-clear>取消</button></div></div><div class="upload-status hidden" data-upload-status role="status" aria-live="polite"><div class="upload-meta"><span class="upload-stage-dot" data-upload-dot></span><span data-upload-label>准备上传</span><span class="upload-speed" data-upload-speed></span><span class="upload-percent" data-upload-percent>0%</span><button class="secondary danger" type="button" data-upload-cancel>取消上传</button></div><progress data-upload-progress max="100" value="0"></progress><div class="upload-detail" data-upload-detail></div></div><div class="file-list" data-file-list tabindex="-1"><div class="file-row head" data-file-head><label class="sftp-check-cell" title="全选 / 取消全选"><input type="checkbox" data-select-all aria-label="全选当前可见项" /></label><button class="sftp-sort-btn" type="button" data-sort="name"><span>名称</span><i class="sftp-sort-arrow"></i></button><span class="file-col-perm">权限</span><button class="sftp-sort-btn align-right file-col-size" type="button" data-sort="size"><span>大小</span><i class="sftp-sort-arrow"></i></button><button class="sftp-sort-btn file-col-time" type="button" data-sort="modifyTime"><span>修改时间</span><i class="sftp-sort-arrow"></i></button><span class="file-col-actions">操作</span></div><div data-files></div></div><div class="sftp-footer" data-sftp-footer><span class="sftp-footer-stats" data-sftp-stats>就绪</span><span class="sftp-footer-hint" data-sftp-hint>拖拽文件或文件夹即可上传 · / 搜索 · Esc 关闭</span></div><div class="sftp-drop-overlay hidden" data-drop-overlay aria-hidden="true"><div class="sftp-drop-card">${SFTP_UI_ICONS.upload}<strong>松开鼠标，上传到当前目录</strong><span data-drop-target>/</span><small>支持多文件与整个文件夹（自动保留目录结构）</small></div></div>`;
  }
  function isMobileDirectoryPickerUnsupported() {
    const ua = String(navigator.userAgent || '');
    const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua);
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    return isMobileUa || (isMobileLayout() && coarse);
  }
  async function collectDirectoryPickerFiles(dirHandle, prefix = '') {
    const collected = [];
    const base = prefix ? `${prefix}/${dirHandle.name}` : dirHandle.name;
    for await (const [, handle] of dirHandle.entries()) {
      if (handle.kind === 'file') {
        const file = await handle.getFile();
        collected.push({ file, relativePath: `${base}/${handle.name}` });
      } else if (handle.kind === 'directory') {
        const nested = await collectDirectoryPickerFiles(handle, base);
        collected.push(...nested);
      }
    }
    return collected;
  }
  function readEntryFile(fileEntry) {
    return new Promise((resolve, reject) => fileEntry.file(resolve, reject));
  }
  function readAllDirectoryEntries(dirEntry) {
    return new Promise((resolve, reject) => {
      const reader = dirEntry.createReader();
      const all = [];
      const readNext = () => {
        reader.readEntries((batch) => {
          if (!batch || !batch.length) resolve(all);
          else { all.push(...batch); readNext(); }
        }, reject);
      };
      readNext();
    });
  }
  async function traverseFileSystemEntry(entry, prefix = '') {
    if (!entry) return [];
    if (entry.isFile) {
      try {
        const file = await readEntryFile(entry);
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
        return [{ file, relativePath, isDirectoryItem: Boolean(prefix) }];
      } catch {
        return [];
      }
    }
    if (entry.isDirectory) {
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const children = await readAllDirectoryEntries(entry).catch(() => []);
      const results = [];
      for (const child of children) {
        const nested = await traverseFileSystemEntry(child, nextPrefix);
        results.push(...nested);
      }
      return results;
    }
    return [];
  }
  async function collectDroppedFiles(dataTransfer) {
    const items = [...(dataTransfer?.items || [])];
    // Snapshot webkitGetAsEntry synchronously before any await (browsers clear DataTransferItemList afterwards).
    const entries = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter(Boolean);
    if (entries.length) {
      const collected = [];
      for (const entry of entries) {
        const batch = await traverseFileSystemEntry(entry, '');
        collected.push(...batch);
      }
      if (collected.length) return collected;
    }
    return [...(dataTransfer?.files || [])].map((file) => ({ file, relativePath: file.name, isDirectoryItem: false }));
  }
  function canUseSftpSplit() {
    return !isMobileLayout() && window.innerWidth >= 920;
  }
  function clampSftpSplitWidth(view, rawWidth) {
    const containerWidth = view?.clientWidth || window.innerWidth || 1200;
    const maxWidth = Math.max(340, Math.floor(containerWidth * 0.72));
    return Math.max(340, Math.min(maxWidth, Math.round(Number(rawWidth) || 520)));
  }
  function syncSftpLayout(tab, options = {}) {
    if (!tab?.view) return;
    const view = tab.view;
    const panel = $('.sftp-panel', view);
    if (!panel) return;
    const open = Boolean(tab.sftp);
    const splitAllowed = canUseSftpSplit();
    const isSplit = open && splitAllowed && sftpPrefs.layout === 'split';
    view.classList.toggle('sftp-open', open);
    view.classList.toggle('sftp-split', isSplit);
    if (isSplit) {
      const width = clampSftpSplitWidth(view, sftpPrefs.splitWidth);
      view.style.setProperty('--sftp-split-width', `${width}px`);
    } else {
      view.style.removeProperty('--sftp-split-width');
    }
    const layoutBtn = $('[data-sftp-layout]', panel);
    if (layoutBtn) {
      layoutBtn.classList.toggle('hidden', !splitAllowed);
      layoutBtn.classList.toggle('is-active', sftpPrefs.layout === 'split');
      layoutBtn.innerHTML = sftpPrefs.layout === 'split' ? SFTP_UI_ICONS.full : SFTP_UI_ICONS.split;
      layoutBtn.title = sftpPrefs.layout === 'split' ? '切换为铺满终端视图' : '切换为右侧分栏（边看终端边传文件）';
      layoutBtn.setAttribute('aria-label', layoutBtn.title);
    }
    const cwdBtn = $('[data-sync-cwd]', panel);
    if (cwdBtn) {
      cwdBtn.classList.toggle('hidden', tab.kind !== 'ssh');
      syncSftpCwdIndicator(tab);
    }
    if (options.fit !== false && tab.kind === 'ssh' && tab.terminal) {
      requestAnimationFrame(() => scheduleTerminalFit(tab));
    }
  }
  function syncSftpCwdIndicator(tab) {
    if (!tab?.view || tab.kind !== 'ssh') return;
    const cwdBtn = $('[data-sync-cwd]', tab.view);
    if (!cwdBtn) return;
    const termCwd = tab.currentDirectory ? sftpPath(tab.currentDirectory) : '';
    const panelPath = tab.sftpState?.path ? sftpPath(tab.sftpState.path) : '';
    const differs = Boolean(termCwd && panelPath && termCwd !== panelPath);
    cwdBtn.classList.toggle('has-diff', differs);
    cwdBtn.title = termCwd ? (differs ? `定位到终端当前目录：${termCwd}` : `已在终端当前目录：${termCwd}`) : '定位到终端当前目录';
  }
  function syncAllOpenSftpLayouts() {
    state.tabs.forEach((tab) => {
      if (tab.sftp && tab.view) syncSftpLayout(tab);
    });
  }
  // Wire the SFTP panel inside `view` for `tab`. resolveInitialDir returns a
  // promise for the starting directory (terminal cwd for SSH, "/" for Windows).
  function wireSftpPanel(tab, view, resolveInitialDir, options = {}) {
    const loadingText = options.loadingText || '正在加载目录…';
    const panel = $('.sftp-panel', view);
    const sftpBtn = $('[data-sftp]', view);
    const pathShell = $('[data-path-shell]', panel);
    const pathInput = $('.path-input', panel);
    const filterInput = $('[data-filter]', panel);
    const filterClear = $('[data-filter-clear]', panel);
    const hiddenBtn = $('[data-toggle-hidden]', panel);
    const selectAllInput = $('[data-select-all]', panel);
    const dropOverlay = $('[data-drop-overlay]', panel);
    const dropTarget = $('[data-drop-target]', panel);
    if (!tab.sftpState) {
      tab.sftpState = { path: '/', lastTerminalCwd: '', initialized: false, items: [], visibleItems: [], filter: '', selected: new Set(), anchorName: '', focusIndex: -1, history: [], historyIndex: -1, loadSeq: 0, loading: false, error: '' };
    }
    const syncSftpToggleBtn = () => {
      if (!sftpBtn) return;
      sftpBtn.classList.toggle('active', Boolean(tab.sftp));
      sftpBtn.setAttribute('aria-expanded', String(Boolean(tab.sftp)));
    };
    const syncHiddenToggleBtn = () => {
      if (!hiddenBtn) return;
      hiddenBtn.setAttribute('aria-pressed', String(sftpPrefs.showHidden));
      hiddenBtn.classList.toggle('is-active', sftpPrefs.showHidden);
      hiddenBtn.innerHTML = `${sftpPrefs.showHidden ? SFTP_UI_ICONS.eye : SFTP_UI_ICONS.eyeOff}<span>隐藏项</span>`;
      hiddenBtn.title = sftpPrefs.showHidden ? '当前显示隐藏文件，点击隐藏' : '当前已隐藏点文件，点击显示';
    };
    const setPathEditing = (editing, focus = true) => {
      if (!pathShell || !pathInput) return;
      pathShell.classList.toggle('is-editing', editing);
      if (editing) {
        pathInput.value = tab.sftpState.path || '/';
        if (focus) {
          pathInput.focus();
          pathInput.select();
        }
      } else {
        pathInput.value = tab.sftpState.path || '/';
      }
    };
    const toggleSftp = async (open = !tab.sftp) => {
      tab.sftp = Boolean(open);
      dismissSftpContextMenu();
      panel.classList.toggle('hidden', !tab.sftp);
      syncSftpToggleBtn();
      syncSftpLayout(tab);
      if (!tab.sftp) {
        if (!isMobileLayout() && tab.kind === 'ssh' && tab.terminal) {
          requestAnimationFrame(() => tab.terminal?.focus?.());
        }
        return;
      }
      if (document.activeElement instanceof HTMLElement && !panel.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      syncHiddenToggleBtn();
      syncSftpSortHeaders(panel);
      if (!tab.sftpState.initialized) {
        $('[data-files]', panel).innerHTML = sftpSkeletonMarkup(loadingText);
      }
      const currentDirectory = await resolveInitialDir();
      if (!tab.sftp || !state.tabs.has(tab.id)) return;
      if (currentDirectory === null) return; // caller already rendered a hint
      const resolvedCwd = currentDirectory ? sftpPath(currentDirectory) : '';
      let targetDir = tab.sftpState.path || '/';
      if (!tab.sftpState.initialized) {
        targetDir = resolvedCwd || (tab.currentDirectory ? sftpPath(tab.currentDirectory) : '') || (tab.initialCwd ? sftpPath(tab.initialCwd) : '') || pathInput.value || '/';
        tab.sftpState.lastTerminalCwd = resolvedCwd;
      } else if (resolvedCwd && resolvedCwd !== tab.sftpState.lastTerminalCwd) {
        // Terminal cwd changed since SFTP was last opened: follow the terminal cleanly.
        targetDir = resolvedCwd;
        tab.sftpState.lastTerminalCwd = resolvedCwd;
      }
      loadFiles(tab, targetDir, { pushHistory: !tab.sftpState.initialized || targetDir !== tab.sftpState.path });
    };
    tab.openSftp = () => toggleSftp(true);
    tab.closeSftp = () => toggleSftp(false);
    tab.setSftpPathEditing = setPathEditing;

    // Observe SFTP panel width so split view & tablets adapt column density cleanly.
    try { tab.sftpResizeObserver?.disconnect?.(); } catch { /* ignore */ }
    if (typeof ResizeObserver === 'function') {
      const panelObserver = new ResizeObserver(() => {
        if (!tab.sftp || !panel.offsetWidth) return;
        const w = panel.offsetWidth;
        panel.classList.toggle('sftp-compact', w < 700);
        panel.classList.toggle('sftp-narrow', w < 480);
      });
      panelObserver.observe(panel);
      tab.sftpResizeObserver = panelObserver;
    }

    // Draggable splitter for desktop split-view mode.
    const resizer = $('[data-sftp-resizer]', panel);
    if (resizer) {
      resizer.onpointerdown = (event) => {
        if (event.button !== 0 || !view.classList.contains('sftp-split')) return;
        event.preventDefault();
        resizer.setPointerCapture?.(event.pointerId);
        view.classList.add('sftp-resizing');
        const onMove = (moveEvent) => {
          const rect = view.getBoundingClientRect();
          const width = clampSftpSplitWidth(view, rect.right - moveEvent.clientX);
          sftpPrefs.splitWidth = width;
          view.style.setProperty('--sftp-split-width', `${width}px`);
        };
        const onEnd = () => {
          view.classList.remove('sftp-resizing');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onEnd);
          window.removeEventListener('pointercancel', onEnd);
          saveSftpPrefs();
          if (tab.kind === 'ssh' && tab.terminal) scheduleTerminalFit(tab);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
      };
    }

    const closeBtn = $('[data-sftp-close]', panel);
    if (closeBtn) closeBtn.onclick = (event) => { event.preventDefault(); event.stopPropagation(); toggleSftp(false); };
    if (sftpBtn) sftpBtn.onclick = () => toggleSftp();
    const layoutBtn = $('[data-sftp-layout]', panel);
    if (layoutBtn) {
      layoutBtn.onclick = () => {
        sftpPrefs.layout = sftpPrefs.layout === 'split' ? 'full' : 'split';
        saveSftpPrefs();
        syncAllOpenSftpLayouts();
      };
    }
    const backBtn = $('[data-back]', panel);
    if (backBtn) {
      backBtn.onclick = () => {
        const st = tab.sftpState;
        if (st.historyIndex <= 0) return;
        st.historyIndex -= 1;
        loadFiles(tab, st.history[st.historyIndex], { pushHistory: false });
      };
    }
    const forwardBtn = $('[data-forward]', panel);
    if (forwardBtn) {
      forwardBtn.onclick = () => {
        const st = tab.sftpState;
        if (st.historyIndex < 0 || st.historyIndex >= st.history.length - 1) return;
        st.historyIndex += 1;
        loadFiles(tab, st.history[st.historyIndex], { pushHistory: false });
      };
    }
    const syncCwdBtn = $('[data-sync-cwd]', panel);
    if (syncCwdBtn) {
      syncCwdBtn.onclick = async () => {
        const cwd = await resolveInitialDir();
        if (!tab.sftp || !state.tabs.has(tab.id)) return;
        if (!cwd) { notify('未能获取到终端当前目录', 'error'); return; }
        const normalized = sftpPath(cwd);
        tab.sftpState.lastTerminalCwd = normalized;
        loadFiles(tab, normalized);
      };
    }
    const breadcrumbs = $('[data-breadcrumbs]', panel);
    if (breadcrumbs) {
      breadcrumbs.onclick = (event) => {
        const seg = event.target.closest('[data-crumb-path]');
        if (seg) {
          loadFiles(tab, seg.dataset.crumbPath);
          return;
        }
        // Clicking empty space in the path bar opens direct path editing.
        setPathEditing(true);
      };
    }
    const editPathBtn = $('[data-edit-path]', panel);
    if (editPathBtn) {
      editPathBtn.onclick = (event) => {
        event.stopPropagation();
        const editing = pathShell?.classList.contains('is-editing');
        setPathEditing(!editing);
      };
    }
    const copyPathBtn = $('[data-copy-path]', panel);
    if (copyPathBtn) {
      copyPathBtn.onclick = (event) => {
        event.stopPropagation();
        copyText(tab.sftpState.path || pathInput?.value || '/', '当前目录路径已复制');
      };
    }
    if (pathInput) {
      pathInput.onkeydown = (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          const next = pathInput.value;
          setPathEditing(false, false);
          loadFiles(tab, next);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setPathEditing(false, false);
        }
      };
      pathInput.onblur = () => {
        setTimeout(() => {
          if (document.activeElement !== pathInput) setPathEditing(false, false);
        }, 120);
      };
    }
    $('[data-refresh]', panel).onclick = () => loadFiles(tab, tab.sftpState.path || pathInput.value, { pushHistory: false, preserveSelection: true });
    $('[data-up]', panel).onclick = () => {
      const current = sftpPath(tab.sftpState.path || pathInput.value);
      if (current === '/') return;
      loadFiles(tab, current.split('/').slice(0, -1).join('/') || '/');
    };
    $('[data-mkdir]', panel).onclick = async () => {
      const currentDir = sftpPath(tab.sftpState.path || pathInput.value);
      const name = await openInputDialog({
        title: '新建目录',
        message: `将在 ${currentDir} 下创建新文件夹`,
        label: '目录名称',
        placeholder: '例如：assets 或 backup',
        confirmLabel: '创建目录',
        validate: (val) => {
          if (val === '.' || val === '..' || val.includes('/') || val.includes('\\') || val.includes('\0')) return '目录名称不能包含斜杠或非法字符';
          if (tab.sftpState.items.some((entry) => entry.name === val)) return '当前目录已存在同名文件或文件夹';
          return '';
        }
      });
      if (!name) return;
      try {
        await api(`/api/servers/${tab.serverId}/files/mkdir`, { method: 'POST', body: JSON.stringify({ path: currentDir, name }) });
        notify(`已创建目录 ${name}`);
        loadFiles(tab, currentDir, { pushHistory: false });
      } catch (e) { notify(e.message, 'error'); }
    };
    const mkfileBtn = $('[data-mkfile]', panel);
    if (mkfileBtn) {
      mkfileBtn.onclick = () => openNewFileDialog(tab, sftpPath(tab.sftpState.path || pathInput.value));
    }
    if (filterInput) {
      filterInput.oninput = () => {
        tab.sftpState.filter = filterInput.value;
        filterClear?.classList.toggle('hidden', !filterInput.value);
        renderSftpFiles(tab);
      };
      filterInput.onkeydown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (filterInput.value) {
            filterInput.value = '';
            tab.sftpState.filter = '';
            filterClear?.classList.add('hidden');
            renderSftpFiles(tab);
          } else {
            filterInput.blur();
          }
        }
      };
    }
    if (filterClear) {
      filterClear.onclick = () => {
        if (!filterInput) return;
        filterInput.value = '';
        tab.sftpState.filter = '';
        filterClear.classList.add('hidden');
        renderSftpFiles(tab);
        filterInput.focus();
      };
    }
    if (hiddenBtn) {
      syncHiddenToggleBtn();
      hiddenBtn.onclick = () => {
        sftpPrefs.showHidden = !sftpPrefs.showHidden;
        saveSftpPrefs();
        syncHiddenToggleBtn();
        renderSftpFiles(tab);
      };
    }
    panel.querySelectorAll('[data-sort]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.sort;
        if (sftpPrefs.sort.key === key) sftpPrefs.sort.dir = sftpPrefs.sort.dir === 'asc' ? 'desc' : 'asc';
        else sftpPrefs.sort = { key, dir: key === 'name' ? 'asc' : 'desc' };
        saveSftpPrefs();
        syncSftpSortHeaders(panel);
        renderSftpFiles(tab);
      };
    });
    if (selectAllInput) {
      selectAllInput.onchange = () => {
        const st = tab.sftpState;
        if (selectAllInput.checked) st.visibleItems.forEach((item) => st.selected.add(item.name));
        else st.visibleItems.forEach((item) => st.selected.delete(item.name));
        renderSftpFiles(tab);
      };
    }
    const batchClearBtn = $('[data-batch-clear]', panel);
    if (batchClearBtn) {
      batchClearBtn.onclick = () => {
        tab.sftpState.selected.clear();
        renderSftpFiles(tab);
      };
    }
    const batchDownloadBtn = $('[data-batch-download]', panel);
    if (batchDownloadBtn) {
      batchDownloadBtn.onclick = async () => {
        const st = tab.sftpState;
        const selectedItems = st.items.filter((item) => st.selected.has(item.name));
        const downloadable = selectedItems.filter((item) => item.type !== 'd');
        if (!downloadable.length) { notify('所选项目中没有可直接下载的文件（目录暂不支持直接下载）', 'error'); return; }
        if (downloadable.length < selectedItems.length) {
          notify(`将依次下载 ${downloadable.length} 个文件（已自动跳过 ${selectedItems.length - downloadable.length} 个目录）`);
        }
        batchDownloadBtn.disabled = true;
        try {
          for (let i = 0; i < downloadable.length; i += 1) {
            const item = downloadable[i];
            await downloadFile(tab, sftpPath(`${st.path}/${item.name}`), item.name, null, { silentStart: downloadable.length > 1 });
            if (i < downloadable.length - 1) await new Promise((resolve) => setTimeout(resolve, 260));
          }
          if (downloadable.length > 1) notify(`已发起 ${downloadable.length} 个文件的下载`);
        } finally {
          batchDownloadBtn.disabled = false;
        }
      };
    }
    const batchDeleteBtn = $('[data-batch-delete]', panel);
    if (batchDeleteBtn) {
      batchDeleteBtn.onclick = async () => {
        const st = tab.sftpState;
        const selectedItems = st.items.filter((item) => st.selected.has(item.name));
        if (!selectedItems.length) return;
        await deleteSftpItems(tab, st.path, selectedItems);
      };
    }

    // Drag & drop upload directly onto the SFTP panel (files & nested folders).
    let dragDepth = 0;
    const isFileDrag = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
    const hideDropOverlay = () => {
      dragDepth = 0;
      dropOverlay?.classList.add('hidden');
      panel.classList.remove('is-dragover');
    };
    panel.addEventListener('dragenter', (event) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      dragDepth += 1;
      if (dropTarget) dropTarget.textContent = `目标目录：${tab.sftpState.path || '/'}`;
      dropOverlay?.classList.remove('hidden');
      panel.classList.add('is-dragover');
    });
    panel.addEventListener('dragover', (event) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });
    panel.addEventListener('dragleave', (event) => {
      if (!isFileDrag(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) hideDropOverlay();
    });
    panel.addEventListener('drop', async (event) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      hideDropOverlay();
      const entries = await collectDroppedFiles(event.dataTransfer);
      if (!entries.length) { notify('未检测到可上传的文件（空文件夹可先使用“新建目录”）', 'info'); return; }
      void startUploads(tab, entries, view, null);
    });

    const uploadInput = $('[data-upload]', panel);
    const uploadDirInput = $('[data-upload-directory]', panel);
    const handleUploadSelection = (event) => { const input = event.currentTarget; const files = [...(input.files || [])]; if (!files.length) return; void startUploads(tab, files, view, input); };
    if (uploadInput) uploadInput.onchange = handleUploadSelection;
    if (uploadDirInput) {
      uploadDirInput.onchange = handleUploadSelection;
      uploadDirInput.onclick = async (event) => {
        if (!isMobileDirectoryPickerUnsupported()) return;
        event.preventDefault();
        if (typeof window.showDirectoryPicker === 'function') {
          try {
            const dirHandle = await window.showDirectoryPicker();
            const entries = await collectDirectoryPickerFiles(dirHandle);
            if (!entries.length) { notify('所选文件夹中没有可上传的文件', 'info'); return; }
            void startUploads(tab, entries, view, null);
          } catch (error) {
            if (error?.name !== 'AbortError') notify(error?.message || '无法读取文件夹', 'error');
          }
          return;
        }
        notify('当前手机浏览器不支持直接选择文件夹，已为你打开多文件上传（可多选文件或上传压缩包）', 'info');
        uploadInput?.click();
      };
    }
    const uploadCancelBtn = $('[data-upload-cancel]', panel); if (uploadCancelBtn) uploadCancelBtn.onclick = () => { tab.upload?.currentXhr?.abort(); };
    syncSftpToggleBtn();
    syncSftpLayout(tab, { fit: false });
    return toggleSftp;
  }
  function createTabState(server, options = {}) {
    const kind = options.kind === 'vnc' ? 'vnc' : 'ssh';
    const initialCwd = String(options.initialCwd || options.currentDirectory || '');
    const approvalEnabled = options.approvalEnabled === true;
    const approvalRememberAll = options.approvalRememberAll === true;
    const safeTabId = typeof options.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(options.id) ? options.id : crypto.randomUUID();
    return { id:safeTabId, serverId:server.id, name:String(options.name || server.name), initialCwd, currentDirectory:String(options.currentDirectory || initialCwd), kind, vnc:null, connected:false, ws:null, wsGeneration:0, reconnectBlocked:false, terminal:null, fit:null, unicode11:null, webgl:null, webglContextLossSub:null, webglContextLossCount:0, webglDisabled:false, resizeObserver:null, sftpResizeObserver:null, resizeFrame:null, sftp:false, sftpState:null, upload:null, lastSeq:0, restoring:false, restoreGeneration:0, reconnectTimer:null, reconnectAttempt:0, manualClose:false, needsAttention:false, attentionTimer:null, taskWasWorking:false, lastCompletionKey:'', cwdRequests:new Map(), cwdRequestInFlight:false, approvalStateRequests:new Map(), approvalStateSynced:false, followOutput:true, approvalEnabled:kind === 'ssh' && approvalEnabled, approvalModelId:kind === 'ssh' ? String(options.approvalModelId || '') : '', approvalRememberAll, approvalStatus:'', approvalStatusTimer:null, approvalNotice:'', approvalStopReason:'', approvalStopReasonMessage:'' };
  }
  function persistSessions() {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ activeTab:state.activeTab, tabs:[...state.tabs.values()].map((tab) => ({ id:tab.id, serverId:tab.serverId, name:tab.name, kind:tab.kind === 'vnc' ? 'vnc' : 'ssh', initialCwd:tab.currentDirectory || tab.initialCwd || '', approvalEnabled:tab.approvalEnabled === true, approvalModelId:tab.approvalModelId || '', approvalRememberAll:tab.approvalRememberAll === true })) }));
  }
  function restoreSessionsFromServer(items) {
    for (const item of Array.isArray(items) ? items : []) {
      const server = state.servers.find((entry) => entry.id === item.serverId);
      if (!server || !item.id) continue;
      const directory = String(item.currentDirectory || item.initialCwd || '');
      const existing = state.tabs.get(item.id);
      if (existing) { if (directory) { existing.initialCwd = directory; existing.currentDirectory = directory; } if (item.approvalEnabled) { existing.approvalEnabled = true; existing.approvalModelId = item.approvalModelId || existing.approvalModelId; existing.approvalRememberAll = Boolean(item.approvalRememberAll); } continue; }
      state.tabs.set(item.id, createTabState(server, { id:item.id, kind:item.kind === 'vnc' ? 'vnc' : 'ssh', initialCwd:directory, currentDirectory:directory, approvalEnabled:item.approvalEnabled === true, approvalModelId:item.approvalModelId || '', approvalRememberAll:Boolean(item.approvalRememberAll) }));
    }
  }
  function updateTabNames() {
    const tabs = [...state.tabs.values()];
    const baseCounts = new Map();
    tabs.forEach((tab) => {
      const directory = String(tab.currentDirectory || tab.initialCwd || '');
      const segments = directory.split('/').filter(Boolean);
      if (segments.length) { const base = segments[segments.length - 1]; baseCounts.set(base, (baseCounts.get(base) || 0) + 1); }
    });
    let changed = false;
    tabs.forEach((tab) => {
      const server = state.servers.find((entry) => entry.id === tab.serverId);
      const segments = String(tab.currentDirectory || tab.initialCwd || '').split('/').filter(Boolean);
      if (!segments.length) { if (server && tab.name !== server.name) { tab.name = server.name; changed = true; } return; }
      const base = segments[segments.length - 1];
      const next = (baseCounts.get(base) || 0) > 1 ? segments.join('/') : base;
      if (next && tab.name !== next) { tab.name = next; changed = true; }
    });
    if (changed) { persistSessions(); renderTabs(); }
  }
  async function refreshTabCwd(tab) {
    if (!tab?.connected || tab.cwdRequestInFlight) return tab?.currentDirectory || tab?.initialCwd || '';
    tab.cwdRequestInFlight = true;
    try {
      const directory = await requestTabCwd(tab);
      if (directory && directory !== tab.currentDirectory) { tab.currentDirectory = directory; updateTabNames(); syncSftpCwdIndicator(tab); }
      return directory;
    } finally { tab.cwdRequestInFlight = false; }
  }
  function startCwdPolling() {
    if (state.cwdPollTimer) clearInterval(state.cwdPollTimer);
    state.cwdPollTimer = setInterval(() => state.tabs.forEach((tab) => { if (tab.connected) refreshTabCwd(tab); }), CWD_POLL_MS);
  }
  async function restoreSessions() {
    let saved; try { saved = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || '{}'); } catch { saved = {}; }
    if (!saved.tabs) { try { saved = JSON.parse(localStorage.getItem(LEGACY_SESSION_STORAGE_KEY) || '{}'); } catch { saved = {}; } }
    for (const item of Array.isArray(saved.tabs) ? saved.tabs : []) {
      const server = state.servers.find((entry) => entry.id === item.serverId);
      if (!server || !item.id || state.tabs.has(item.id)) continue;
      state.tabs.set(item.id, createTabState(server, { id:item.id, name:item.name || server.name, initialCwd:item.initialCwd, approvalEnabled:item.approvalEnabled === true, approvalModelId:item.approvalModelId || '', approvalRememberAll:Boolean(item.approvalRememberAll) }));
    }
    try { const remote = await api('/api/ssh-sessions'); restoreSessionsFromServer(remote.sessions); } catch { /* an expired runtime list must not prevent local tabs from opening */ }
    startCwdPolling();
    if (!state.tabs.size) { persistSessions(); return; }
    state.activeTab = state.tabs.has(saved.activeTab) ? saved.activeTab : state.tabs.keys().next().value;
    state.tabs.forEach((tab) => connectTab(tab));
    activateTab(state.activeTab); updateTabNames(); persistSessions();
  }
  function clearClientSession() { if (state.userMenuCleanup) { state.userMenuCleanup(); state.userMenuCleanup = null; } state.userMenuOpen = false; if (state.quickPrefSaveTimer) { clearTimeout(state.quickPrefSaveTimer); state.quickPrefSaveTimer = null; } state.evolutionSummary = { pending:0, fixed:0, total:0, fetchedAt:0 }; state.csrfToken = ''; state.user = null; if (state.cwdPollTimer) clearInterval(state.cwdPollTimer); if (state.systemStatusTimer) clearInterval(state.systemStatusTimer); if (state.serverStatusTimer) clearInterval(state.serverStatusTimer); state.cwdPollTimer = null; state.systemStatusTimer = null; state.serverStatusTimer = null; state.systemStatus = null; state.serverStatuses.clear(); state.serverStatusRefreshing = false; state.takenOverTabs.clear(); document.querySelector('[data-takeover-dialog]')?.remove(); localStorage.removeItem(SESSION_STORAGE_KEY); localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY); state.tabs.forEach((tab) => { tab.manualClose = true; if (tab.kind === 'vnc') disposeVnc(tab); else disposeTerminal(tab); tab.upload?.currentXhr?.abort(); if (tab.attentionTimer) clearTimeout(tab.attentionTimer); if (tab.approvalStatusTimer) clearTimeout(tab.approvalStatusTimer); resolveCwdRequests(tab); tab.ws?.close(); }); state.tabs.clear(); state.activeTab = null; renderLogin(); }
  async function logout() { try { if (state.csrfToken) await api('/api/auth/logout', { method:'POST', body:'{}' }); } catch { /* clear local state even if the session already expired */ } finally { clearClientSession(); } }
  async function requestLogout() {
    if (state.tabs.size > 0) {
      const confirmed = await openConfirmDialog({
        title: '退出当前登录？',
        message: '退出登录会注销当前浏览器会话，并关闭由本会话保持的活跃终端连接。',
        meta: `当前有 ${state.tabs.size} 个打开的终端标签`,
        confirmLabel: '确认退出',
        cancelLabel: '继续工作',
        tone: 'danger'
      });
      if (!confirmed) return;
    }
    await logout();
  }
  function renderLogin() {
    app.innerHTML = `<div class="login-shell"><form class="login-card" id="login-form"><div class="brand">${brandMark('login-brand-mark')}<div><h1>NexTerm</h1><small>Web SSH workspace</small></div></div><div class="field"><label>用户名</label><input name="username" autocomplete="username" autofocus required /></div><div class="field"><label>密码</label><input name="password" type="password" autocomplete="current-password" required /></div><div class="field"><label>动态验证码 <small>已信任的设备可留空</small></label><input name="otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="FreeOTP 生成的 6 位验证码" /></div><label class="remember-device"><input name="rememberDevice" type="checkbox" /><span><strong>记住此设备</strong><small>本次 MFA 验证成功后，30 天内登录无需再次输入动态验证码。</small></span></label><div class="error" id="login-error" role="alert" aria-live="polite"></div><button class="primary" type="submit">登录</button></form></div>`;
    $('#login-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const error = $('#login-error'); const otp = $('#login-form [name="otp"]'); error.textContent = ''; try { const result = await api('/api/auth/login', { method:'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password'), otp: form.get('otp'), rememberDevice: form.get('rememberDevice') === 'on' }) }); state.previousLogin = result.previousLogin || null; if (result.user.mustChangePassword) renderChangePassword(); else await loadWorkspace(); } catch (e) { error.textContent = e.message; if (e.code === 'TOTP_REQUIRED' || e.code === 'TOTP_INVALID') { otp?.focus(); otp?.select(); } } });
  }
  function renderChangePassword() {
    app.innerHTML = `<div class="login-shell"><form class="login-card" id="change-password-form"><div class="brand">${brandMark('login-brand-mark')}<div><h1>设置新密码</h1><small>首次登录需要完成此步骤</small></div></div><p style="color:var(--muted);font-size:13px;line-height:1.6">为了保护你的 NexTerm 管理员账户，请先将初始密码修改为仅你知道的新密码。</p><div class="field"><label>当前密码</label><input name="currentPassword" type="password" autocomplete="current-password" required /></div><div class="field"><label>新密码（至少 12 位）</label><input name="newPassword" type="password" autocomplete="new-password" minlength="12" required /></div><div class="field"><label>确认新密码</label><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></div><div class="error" id="change-password-error"></div><button class="primary" type="submit">保存并进入工作区</button><button class="ghost-btn" id="change-logout" type="button" style="width:100%;margin-top:10px">退出登录</button></form></div>`;
    $('#change-logout').onclick = logout;
    $('#change-password-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const error = $('#change-password-error'); error.textContent = ''; try { await api('/api/auth/change-password', { method:'POST', body: JSON.stringify(Object.fromEntries(form)) }); await loadWorkspace(); } catch (e) { error.textContent = e.message; } });
  }
  function statusPercent(value) { return Math.max(0, Math.min(100, Number(value) || 0)); }
  function renderSystemStatus() {
    const status = state.systemStatus; if (!status) return;
    const hostName = $('[data-host-name]');
    if (hostName) { const value = String(status.name || '部署服务器'); hostName.textContent = value; hostName.title = value; }
    const entries = [['cpu', status.cpu?.usage], ['memory', status.memory?.usage], ['disk', status.disk?.usage]];
    entries.forEach(([name, value]) => {
      const percent = statusPercent(value); const label = $(`[data-host-${name}]`); const bar = $(`[data-host-${name}-bar]`);
      if (label) label.textContent = `${percent.toFixed(0)}%`; if (bar) bar.style.width = `${percent}%`;
    });
    const version = $('[data-host-version]'); if (version) version.textContent = String(status.version || '未知');
    syncUserMenuContent();
  }
  async function refreshSystemStatus() {
    if (isOffline()) return;
    try { state.systemStatus = await api('/api/system/status'); renderSystemStatus(); }
    catch (error) { if (state.user && !isOffline()) notify(error.message || '主机状态读取失败', 'error'); }
  }
  function startSystemStatusPolling() {
    if (state.systemStatusTimer) clearInterval(state.systemStatusTimer);
    refreshSystemStatus(); state.systemStatusTimer = setInterval(refreshSystemStatus, SYSTEM_STATUS_POLL_MS);
  }
  function renderServerStatuses() {
    document.querySelectorAll('[data-server-status]').forEach((container) => {
      const status = state.serverStatuses.get(container.dataset.serverStatus); const available = status?.available === true;
      container.classList.toggle('unavailable', !available);
      container.setAttribute('aria-label', available ? `CPU ${statusPercent(status.cpu).toFixed(0)}%，内存 ${statusPercent(status.memory).toFixed(0)}%，磁盘 ${statusPercent(status.disk).toFixed(0)}%` : '服务器资源状态暂不可用');
      ['cpu','memory','disk'].forEach((metric) => {
        const meter = container.querySelector(`[data-server-metric="${metric}"]`); if (!meter) return;
        const percent = available ? statusPercent(status[metric]) : 0; const label = { cpu:'CPU', memory:'内存', disk:'磁盘' }[metric];
        meter.querySelector('i').style.height = `${percent}%`;
        meter.classList.toggle('is-high', available && percent >= 85);
        meter.title = available ? `${label} ${percent.toFixed(0)}%` : `${label} 状态暂不可用`;
        if (available) meter.setAttribute('aria-valuenow', percent.toFixed(0)); else meter.removeAttribute('aria-valuenow');
      });
    });
  }
  async function refreshServerStatuses() {
    if (state.serverStatusRefreshing || !state.user || isOffline()) return;
    state.serverStatusRefreshing = true;
    try {
      const result = await api('/api/servers/status');
      state.serverStatuses = new Map((Array.isArray(result?.servers) ? result.servers : []).map((status) => [status.id, status]));
      renderServerStatuses();
    } catch { /* individual bars remain unavailable until the next poll */ }
    finally { state.serverStatusRefreshing = false; }
  }
  function startServerStatusPolling() {
    if (state.serverStatusTimer) clearInterval(state.serverStatusTimer);
    refreshServerStatuses(); state.serverStatusTimer = setInterval(refreshServerStatuses, SERVER_STATUS_POLL_MS);
  }
  async function loadWorkspace() { state.servers = await api('/api/servers'); await refreshApprovalModels(); applyUserPreferences(); renderShell(); startSystemStatusPolling(); startServerStatusPolling(); void refreshEvolutionSummary({ force: true }); await restoreSessions(); if (state.previousLogin) { const previous = state.previousLogin; state.previousLogin = null; notify(`上次登录：${previous.at ? new Date(previous.at).toLocaleString() : '首次登录'}${previous.ip ? ` · ${previous.ip}` : ''}`); } }
  function formatCompactLoginTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
    const hm = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (sameDay) return `今天 ${hm}`;
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const isYesterday = date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate();
    if (isYesterday) return `昨天 ${hm}`;
    return `${date.getMonth() + 1}/${date.getDate()} ${hm}`;
  }
  function updateEvolutionSummary(items) {
    const list = Array.isArray(items) ? items : [];
    const pending = list.filter((item) => item?.status === 'pending').length;
    const fixed = list.filter((item) => item?.status === 'fixed').length;
    state.evolutionSummary = { pending, fixed, total: list.length, fetchedAt: Date.now() };
    syncUserMenuContent();
  }
  async function refreshEvolutionSummary({ force = false } = {}) {
    if (!state.user || isOffline()) return;
    if (!force && state.evolutionSummary.fetchedAt && Date.now() - state.evolutionSummary.fetchedAt < 30000) return;
    try {
      const result = await api('/api/evolutions');
      updateEvolutionSummary(result?.items);
    } catch { /* keep cached summary on transient network errors */ }
  }
  function scheduleQuickPreferencesSave() {
    if (state.quickPrefSaveTimer) clearTimeout(state.quickPrefSaveTimer);
    state.quickPrefSaveTimer = setTimeout(async () => {
      state.quickPrefSaveTimer = null;
      if (!state.user || isOffline()) return;
      const prefs = state.user.preferences || {};
      try {
        const result = await api('/api/auth/profile', { method:'PUT', body:JSON.stringify({ preferences:{ ...prefs, fontFamily:prefs.fontFamily || 'system', terminalFontSize:Number(prefs.terminalFontSize || 13) } }) });
        if (result?.user) state.user = result.user;
        syncUserMenuContent();
      } catch (error) { notify(error.message || '偏好保存失败', 'error'); }
    }, 420);
  }
  function adjustQuickTerminalFontSize(delta) {
    if (isMobileLayout()) {
      adjustMobileTerminalFontSize(delta);
      syncUserMenuContent();
      return;
    }
    if (!state.user) return;
    const prefs = state.user.preferences || (state.user.preferences = {});
    const current = Math.max(11, Math.min(24, Number(prefs.terminalFontSize) || 13));
    const next = Math.max(11, Math.min(24, current + delta));
    if (next === current) return;
    prefs.terminalFontSize = next;
    applyUserPreferences();
    syncUserMenuContent();
    scheduleQuickPreferencesSave();
  }
  function setQuickFontFamily(fontFamily) {
    if (!state.user || !Object.prototype.hasOwnProperty.call(FONT_STACKS, fontFamily)) return;
    const prefs = state.user.preferences || (state.user.preferences = {});
    if ((prefs.fontFamily || 'system') === fontFamily) return;
    prefs.fontFamily = fontFamily;
    applyUserPreferences();
    syncUserMenuContent();
    scheduleQuickPreferencesSave();
  }
  function syncUserMenuContent() {
    const user = state.user;
    if (!user) return;
    const offline = isOffline();
    const roleLabel = user.role === 'admin' ? '管理员' : (user.role || '成员');
    const avatarHtml = avatarMarkup();
    const triggerAvatar = $('[data-user-avatar]');
    if (triggerAvatar) triggerAvatar.innerHTML = avatarHtml;
    const menuAvatar = $('[data-menu-avatar]');
    if (menuAvatar) menuAvatar.innerHTML = avatarHtml;
    const nameEl = $('#user-name');
    if (nameEl) nameEl.textContent = user.username || '';
    const triggerDot = $('[data-user-online-dot]');
    if (triggerDot) {
      triggerDot.classList.toggle('is-offline', offline);
      triggerDot.title = offline ? '当前网络已断开' : '在线';
    }
    const triggerSub = $('[data-user-trigger-sub]');
    if (triggerSub) triggerSub.textContent = offline ? '离线' : (user.totpEnabled ? '2FA 已保护' : roleLabel);
    const fixedCount = Number(state.evolutionSummary?.fixed || 0);
    const pendingCount = Number(state.evolutionSummary?.pending || 0);
    const triggerBadge = $('[data-user-trigger-badge]');
    if (triggerBadge) {
      const hasFixed = fixedCount > 0;
      triggerBadge.classList.toggle('hidden', !hasFixed);
      triggerBadge.textContent = hasFixed ? (fixedCount > 9 ? '9+' : String(fixedCount)) : '';
      triggerBadge.title = hasFixed ? `有 ${fixedCount} 条已修复的进化建议待你确认` : '';
    }
    const menu = $('#user-menu');
    if (!menu) return;
    const menuName = $('[data-menu-username]', menu);
    if (menuName) menuName.textContent = user.username || '';
    const menuRole = $('[data-menu-role]', menu);
    if (menuRole) menuRole.textContent = roleLabel;
    const loginMeta = $('[data-menu-login-meta]', menu);
    if (loginMeta) {
      const timeStr = formatCompactLoginTime(user.lastLoginAt);
      const parts = [];
      if (timeStr) parts.push(`登录于 ${timeStr}`);
      if (user.lastLoginIp) parts.push(user.lastLoginIp);
      loginMeta.textContent = parts.length ? parts.join(' · ') : (offline ? '当前处于离线状态' : '当前会话在线');
    }
    const mfaPill = $('[data-menu-2fa-pill]', menu);
    if (mfaPill) {
      mfaPill.classList.toggle('is-safe', Boolean(user.totpEnabled));
      mfaPill.classList.toggle('is-warn', !user.totpEnabled);
      mfaPill.textContent = user.totpEnabled ? '2FA 双因素已启用' : '未启用 2FA · 建议开启';
    }
    const statServers = $('[data-menu-stat-servers]', menu);
    if (statServers) statServers.textContent = String(state.servers.length);
    const statTabs = $('[data-menu-stat-tabs]', menu);
    if (statTabs) statTabs.textContent = String(state.tabs.size);
    const models = Array.isArray(user.approvalModels) ? user.approvalModels : [];
    const enabledModels = models.filter((item) => item.enabled !== false);
    const statModels = $('[data-menu-stat-models]', menu);
    if (statModels) statModels.textContent = String(enabledModels.length);
    const mobileMode = isMobileLayout();
    const fontSize = effectiveTerminalFontSize();
    const fontMin = mobileMode ? 9 : 11;
    const fontMax = mobileMode ? 20 : 24;
    const fontVal = $('[data-menu-font-val]', menu);
    if (fontVal) fontVal.textContent = `${fontSize} px`;
    const fontScope = $('[data-menu-font-scope]', menu);
    if (fontScope) fontScope.textContent = mobileMode ? '移动端实时' : '全局同步';
    const fontDec = $('[data-menu-font-dec]', menu);
    if (fontDec) fontDec.disabled = fontSize <= fontMin;
    const fontInc = $('[data-menu-font-inc]', menu);
    if (fontInc) fontInc.disabled = fontSize >= fontMax;
    const activeFamily = user.preferences?.fontFamily || 'system';
    menu.querySelectorAll('[data-menu-font-family]').forEach((btn) => {
      const selected = btn.dataset.menuFontFamily === activeFamily;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
    const defaultModelId = user.preferences?.approvalDefaultModelId || '';
    const defaultModel = models.find((item) => item.id === defaultModelId && item.enabled !== false) || enabledModels[0] || null;
    const approvalDesc = $('[data-menu-approval-desc]', menu);
    if (approvalDesc) approvalDesc.textContent = defaultModel ? `默认：${maskApprovalSecrets(defaultModel.name)}` : '配置 CLI 自动审批大模型';
    const approvalBadge = $('[data-menu-approval-badge]', menu);
    if (approvalBadge) {
      approvalBadge.classList.toggle('hidden', models.length === 0);
      approvalBadge.textContent = enabledModels.length ? `${enabledModels.length} 可用` : '已停用';
      approvalBadge.className = `user-menu-badge ${enabledModels.length ? 'tone-blue' : 'tone-neutral'}${models.length === 0 ? ' hidden' : ''}`;
    }
    const securityBadge = $('[data-menu-security-badge]', menu);
    if (securityBadge) {
      securityBadge.textContent = user.totpEnabled ? '已保护' : '待强化';
      securityBadge.className = `user-menu-badge ${user.totpEnabled ? 'tone-accent' : 'tone-warn'}`;
    }
    const evolutionBadge = $('[data-menu-evolution-badge]', menu);
    if (evolutionBadge) {
      if (fixedCount > 0) {
        evolutionBadge.textContent = `${fixedCount} 待确认`;
        evolutionBadge.className = 'user-menu-badge tone-warn';
      } else if (pendingCount > 0) {
        evolutionBadge.textContent = `${pendingCount} 待处理`;
        evolutionBadge.className = 'user-menu-badge tone-blue';
      } else {
        evolutionBadge.textContent = '';
        evolutionBadge.className = 'user-menu-badge hidden';
      }
    }
    const versionBadge = $('[data-menu-version-badge]', menu);
    const versionText = String(state.systemStatus?.version || '').trim();
    if (versionBadge) {
      versionBadge.textContent = versionText ? `v${versionText}` : '';
      versionBadge.classList.toggle('hidden', !versionText);
    }
    const logoutDesc = $('[data-menu-logout-desc]', menu);
    if (logoutDesc) logoutDesc.textContent = state.tabs.size > 0 ? `当前有 ${state.tabs.size} 个打开的终端标签` : '注销当前浏览器会话';
  }
  function closeUserMenu({ restoreFocus = false } = {}) {
    const menu = $('#user-menu');
    const menuButton = $('#user-menu-btn');
    const backdrop = $('#user-menu-backdrop');
    if (!menu || !menuButton) return;
    if (!state.userMenuOpen && menu.classList.contains('hidden')) return;
    state.userMenuOpen = false;
    menu.classList.remove('is-open');
    menu.classList.add('hidden');
    backdrop?.classList.add('hidden');
    menuButton.classList.remove('is-open');
    menuButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus && menuButton.isConnected) menuButton.focus();
  }
  function openUserMenu({ focusFirst = false } = {}) {
    const menu = $('#user-menu');
    const menuButton = $('#user-menu-btn');
    const backdrop = $('#user-menu-backdrop');
    if (!menu || !menuButton) return;
    dismissTabContextMenu();
    dismissServerPicker();
    syncUserMenuContent();
    state.userMenuOpen = true;
    menu.classList.remove('hidden');
    backdrop?.classList.remove('hidden');
    menuButton.classList.add('is-open');
    menuButton.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => { if (state.userMenuOpen) menu.classList.add('is-open'); });
    void refreshEvolutionSummary();
    if (focusFirst) {
      const firstItem = menu.querySelector('[role="menuitem"]');
      if (firstItem instanceof HTMLElement) firstItem.focus();
    }
  }
  function renderShell() {
    if (state.userMenuCleanup) { state.userMenuCleanup(); state.userMenuCleanup = null; }
    state.userMenuOpen = false;
    app.innerHTML = `<div class="app-shell ${state.sidebarCollapsed ? 'sidebar-collapsed' : ''}">
      <header class="topbar"><div class="topbar-left"><button class="icon-btn mobile-menu-btn" id="mobile-menu-btn" type="button" title="服务器列表" aria-label="打开服务器列表" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><div class="brand">${brandMark('top-brand-mark')}<div><h1 style="font-size:17px">NexTerm</h1><small style="font-size:11px">Remote dev workspace</small></div></div></div><div class="top-actions"><div class="user-menu-wrap" id="user-menu-wrap"><button class="user-trigger" id="user-menu-btn" type="button" aria-label="打开账户菜单" aria-haspopup="menu" aria-expanded="false" aria-controls="user-menu"><span class="user-trigger-avatar-box"><span class="avatar-button user-trigger-avatar" data-user-avatar>${avatarMarkup()}</span><span class="user-online-dot" data-user-online-dot aria-hidden="true"></span></span><span class="user-trigger-meta"><span class="user-chip" id="user-name">${escapeHtml(state.user?.username || '')}</span><span class="user-trigger-sub" data-user-trigger-sub></span></span><span class="user-trigger-chevron" aria-hidden="true">${ICONS.chevronDown}</span><span class="user-trigger-badge hidden" data-user-trigger-badge aria-hidden="true"></span></button><div class="user-menu-backdrop hidden" id="user-menu-backdrop" aria-hidden="true"></div><div class="user-menu hidden" id="user-menu" role="menu" aria-label="账户与工作区菜单">
        <div class="user-menu-header">
          <button type="button" class="user-menu-avatar-btn" data-user-avatar-edit title="更换或裁剪头像" aria-label="更换或裁剪头像"><span class="user-menu-avatar" data-menu-avatar>${avatarMarkup()}</span><span class="user-menu-avatar-overlay" aria-hidden="true">${ICONS.camera}</span></button>
          <div class="user-menu-identity">
            <div class="user-menu-name-row"><strong data-menu-username>${escapeHtml(state.user?.username || '')}</strong><span class="user-role-pill" data-menu-role>管理员</span></div>
            <div class="user-menu-meta-row" data-menu-login-meta></div>
            <div class="user-menu-pills"><button type="button" class="user-status-pill" data-menu-2fa-pill title="前往安全与密码设置"></button></div>
          </div>
        </div>
        <div class="user-menu-stats" aria-label="当前工作区状态">
          <div class="user-stat-item"><strong data-menu-stat-servers>0</strong><span>服务器</span></div>
          <div class="user-stat-item"><strong data-menu-stat-tabs>0</strong><span>活跃终端</span></div>
          <button type="button" class="user-stat-item user-stat-btn" data-menu-stat-models-btn title="管理自动审批模型"><strong data-menu-stat-models>0</strong><span>审批模型</span></button>
        </div>
        <div class="user-menu-quick" role="group" aria-label="终端与界面快捷设置">
          <div class="user-quick-row"><span class="user-quick-label"><strong>终端字号</strong><small data-menu-font-scope>全局同步</small></span><div class="user-stepper"><button type="button" class="user-step-btn" data-menu-font-dec aria-label="减小终端字号" title="减小终端字号">−</button><span class="user-step-val" data-menu-font-val>13 px</span><button type="button" class="user-step-btn" data-menu-font-inc aria-label="增大终端字号" title="增大终端字号">＋</button></div></div>
          <div class="user-quick-row user-quick-fonts"><span class="user-quick-label"><strong>界面字体</strong></span><div class="user-font-pills" role="group" aria-label="切换全局界面字体"><button type="button" class="user-font-pill" data-menu-font-family="system">系统</button><button type="button" class="user-font-pill" data-menu-font-family="modern">现代</button><button type="button" class="user-font-pill" data-menu-font-family="serif">衬线</button><button type="button" class="user-font-pill" data-menu-font-family="monospace">等宽</button></div></div>
        </div>
        <div class="user-menu-group">
          <button type="button" class="user-menu-item" role="menuitem" data-user-settings><span class="user-menu-item-icon tone-accent">${ICONS.settings}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">个人设置</span><small class="user-menu-item-desc">头像裁剪、字体与外观预览</small></span><span class="user-menu-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button>
          <button type="button" class="user-menu-item" role="menuitem" data-user-approval><span class="user-menu-item-icon tone-blue">${ICONS.approval}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">自动审批模型</span><small class="user-menu-item-desc" data-menu-approval-desc>配置 CLI 自动审批大模型</small></span><span class="user-menu-badge hidden" data-menu-approval-badge></span><span class="user-menu-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button>
          <button type="button" class="user-menu-item" role="menuitem" data-user-security><span class="user-menu-item-icon tone-teal">${ICONS.security}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">安全与密码</span><small class="user-menu-item-desc">修改密码、双因素认证与审计</small></span><span class="user-menu-badge" data-menu-security-badge></span><span class="user-menu-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button>
        </div>
        <div class="user-menu-divider" role="separator"></div>
        <div class="user-menu-group">
          <button type="button" class="user-menu-item" role="menuitem" data-user-evolution><span class="user-menu-item-icon tone-purple">${ICONS.evolution}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">进化反馈</span><small class="user-menu-item-desc">提交建议、缺陷与闭环验证</small></span><span class="user-menu-badge hidden" data-menu-evolution-badge></span><span class="user-menu-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button>
          <button type="button" class="user-menu-item" role="menuitem" data-user-about><span class="user-menu-item-icon tone-muted">${ICONS.about}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">关于 NexTerm</span><small class="user-menu-item-desc">版本信息与部署环境</small></span><span class="user-menu-badge tone-neutral hidden" data-menu-version-badge></span><span class="user-menu-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button>
        </div>
        <div class="user-menu-divider" role="separator"></div>
        <div class="user-menu-group user-menu-footer">
          <button type="button" class="user-menu-item danger" role="menuitem" data-user-logout><span class="user-menu-item-icon tone-danger">${ICONS.logout}</span><span class="user-menu-item-copy"><span class="user-menu-item-title">退出登录</span><small class="user-menu-item-desc" data-menu-logout-desc>注销当前浏览器会话</small></span></button>
        </div>
      </div></div></div></header>
      <div class="workspace"><div class="sidebar-backdrop" id="sidebar-backdrop" aria-hidden="true"></div><button class="icon-btn sidebar-control sidebar-expand" id="expand-sidebar" type="button" title="展开服务器列表" aria-label="展开服务器列表">›</button><aside class="sidebar" id="sidebar">
        <div class="section-head"><span class="sidebar-title"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01M12 7h5M12 17h5"/></svg><span>服务器</span><span class="server-count" id="server-count">${state.servers.length}</span></span><span class="sidebar-head-actions"><button class="icon-btn sidebar-control" id="add-server" title="添加服务器" aria-label="添加服务器">＋</button><button class="icon-btn sidebar-control" id="collapse-sidebar" title="隐藏服务器列表" aria-label="隐藏服务器列表">‹</button></span></div>
        <div class="server-list" id="server-list"></div><div class="empty" id="server-empty">添加你的第一台开发服务器，密码或私钥仅以加密形式保存。</div>
        <div class="host-status" aria-label="当前部署服务器资源使用率"><div class="host-status-title"><span data-host-name>部署服务器</span><span class="host-live-dot" aria-hidden="true"></span></div>${[['cpu','CPU'],['memory','内存'],['disk','磁盘']].map(([key, label]) => `<div class="host-metric"><div><span>${label}</span><strong data-host-${key}>--</strong></div><span class="host-meter"><i data-host-${key}-bar></i></span></div>`).join('')}<div class="host-version"><span>Version: <strong data-host-version>--</strong></span></div></div>
      </aside><main class="main"><div class="tab-strip"><button type="button" class="tab-scroll tab-scroll-left" data-tab-scroll="-1" title="向左查看更多标签" aria-label="向左查看更多标签">‹</button><nav class="tabs" id="tabs" aria-label="终端标签"></nav><button type="button" class="tab-scroll tab-scroll-right" data-tab-scroll="1" title="向右查看更多标签" aria-label="向右查看更多标签">›</button><button type="button" class="tab-add" data-tab-add title="新建 SSH 终端" aria-label="选择服务器并新建 SSH 终端">＋</button></div><section class="content" id="content"><div class="welcome"><div class="welcome-card">${brandMark('welcome-brand-mark')}<h2>随时随地，连接你的开发环境</h2><p>从左侧选择服务器开启终端。会话在服务器端保持，切换标签不会中断 Codex 或 OpenCode。</p><button class="primary" id="welcome-add" style="width:auto">添加服务器</button></div></div></section></main></div>
    </div>`;
    const menuWrap = $('#user-menu-wrap');
    const menuButton = $('#user-menu-btn');
    const menu = $('#user-menu');
    const menuBackdrop = $('#user-menu-backdrop');
    menuButton.onclick = (event) => {
      event.stopPropagation();
      if (state.userMenuOpen) closeUserMenu();
      else openUserMenu();
    };
    menuButton.onkeydown = (event) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        if (!state.userMenuOpen) { event.preventDefault(); openUserMenu({ focusFirst: true }); }
      } else if (event.key === 'Escape' && state.userMenuOpen) {
        event.preventDefault();
        closeUserMenu({ restoreFocus: true });
      }
    };
    menu.onclick = (event) => event.stopPropagation();
    menuBackdrop.onpointerdown = (event) => { event.preventDefault(); event.stopPropagation(); closeUserMenu(); };
    menuBackdrop.onclick = (event) => { event.stopPropagation(); closeUserMenu(); };
    menu.onkeydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeUserMenu({ restoreFocus: true }); return; }
      const items = [...menu.querySelectorAll('[role="menuitem"]')];
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1 + items.length) % items.length].focus(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length].focus(); }
      else if (event.key === 'Home') { event.preventDefault(); items[0].focus(); }
      else if (event.key === 'End') { event.preventDefault(); items[items.length - 1].focus(); }
    };
    const onOutsidePointer = (event) => {
      if (!state.userMenuOpen) return;
      if (event.target instanceof Node && menuWrap.contains(event.target)) return;
      closeUserMenu();
    };
    const onDocumentKey = (event) => {
      if (event.key === 'Escape' && state.userMenuOpen) { event.preventDefault(); closeUserMenu({ restoreFocus: true }); }
    };
    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('keydown', onDocumentKey);
    state.userMenuCleanup = () => {
      document.removeEventListener('pointerdown', onOutsidePointer, true);
      document.removeEventListener('keydown', onDocumentKey);
    };
    $('[data-user-avatar-edit]', menu).onclick = () => { closeUserMenu(); openSettingsModal({ focusSection: 'avatar' }); };
    $('[data-menu-2fa-pill]', menu).onclick = () => { closeUserMenu(); openSecurityModal({ tab: 'mfa' }); };
    $('[data-menu-stat-models-btn]', menu).onclick = () => { closeUserMenu(); openApprovalSettings(); };
    $('[data-menu-font-dec]', menu).onclick = () => adjustQuickTerminalFontSize(-1);
    $('[data-menu-font-inc]', menu).onclick = () => adjustQuickTerminalFontSize(1);
    menu.querySelectorAll('[data-menu-font-family]').forEach((btn) => {
      btn.onclick = () => setQuickFontFamily(btn.dataset.menuFontFamily);
    });
    $('[data-user-about]', menu).onclick = () => { closeUserMenu(); openAboutModal(); };
    $('[data-user-evolution]', menu).onclick = () => { closeUserMenu(); openEvolutionModal(); };
    $('[data-user-settings]', menu).onclick = () => { closeUserMenu(); openSettingsModal(); };
    $('[data-user-approval]', menu).onclick = () => { closeUserMenu(); openApprovalSettings(); };
    $('[data-user-security]', menu).onclick = () => { closeUserMenu(); openSecurityModal({ tab: 'mfa' }); };
    $('[data-user-logout]', menu).onclick = () => { closeUserMenu(); void requestLogout(); };
    syncUserMenuContent();
    $('#collapse-sidebar').onclick = () => setSidebarVisible(false);
    $('#expand-sidebar').onclick = () => setSidebarVisible(true);
    $('#mobile-menu-btn').onclick = () => setSidebarVisible(!state.sidebarOpen);
    $('#sidebar-backdrop').onclick = () => setSidebarVisible(false);
    const sidebarEl = $('#sidebar');
    if (sidebarEl) {
      let swipeStartX = 0; let swipeStartY = 0; let swipeActive = false;
      sidebarEl.addEventListener('touchstart', (event) => {
        if (!isMobileLayout() || !state.sidebarOpen || event.touches.length !== 1) { swipeActive = false; return; }
        swipeStartX = event.touches[0].clientX; swipeStartY = event.touches[0].clientY; swipeActive = true;
      }, { passive:true });
      sidebarEl.addEventListener('touchend', (event) => {
        if (!swipeActive) return;
        swipeActive = false;
        const touch = event.changedTouches?.[0];
        if (!touch) return;
        const dx = touch.clientX - swipeStartX; const dy = touch.clientY - swipeStartY;
        if (dx < -52 && Math.abs(dx) > Math.abs(dy) * 1.25) setSidebarVisible(false);
      }, { passive:true });
    }
    $('#add-server').onclick = () => openServerModal(); $('#welcome-add').onclick = () => openServerModal(); renderServers(); renderTabs(); renderSystemStatus();
  }
  function setSidebarVisible(visible) {
    const shell = $('.app-shell'); const sidebar = $('#sidebar'); if (!shell || !sidebar) return;
    if (isMobileLayout()) {
      state.sidebarOpen = Boolean(visible);
      sidebar.classList.toggle('open', state.sidebarOpen);
      shell.classList.toggle('sidebar-open', state.sidebarOpen);
      $('#mobile-menu-btn')?.setAttribute('aria-expanded', String(state.sidebarOpen));
      return;
    }
    state.sidebarOpen = false;
    sidebar.classList.remove('open');
    shell.classList.remove('sidebar-open');
    state.sidebarCollapsed = !visible; localStorage.setItem(SIDEBAR_STORAGE_KEY, state.sidebarCollapsed ? '1' : '0'); shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  }
  // Keep at most one active WebGL context across all open SSH tabs so multi-tab
  // workspaces never exhaust browser WebGL limits. Inactive tabs release WebGL
  // back to the lightweight DOM renderer, and any WebGL creation failure or
  // context loss automatically falls back to DOM rendering.
  const WEBGL_MAX_CONTEXT_LOSS = 3;
  let webgl2SupportCache = null;
  let webglGloballyUnavailable = false;
  function supportsWebgl2() {
    if (webgl2SupportCache !== null) return webgl2SupportCache;
    if (typeof window === 'undefined' || !window.WebglAddon?.WebglAddon || typeof document === 'undefined') {
      webgl2SupportCache = false;
      return false;
    }
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas?.getContext?.('webgl2');
      if (!gl) { webgl2SupportCache = false; return false; }
      try { gl.getExtension?.('WEBGL_lose_context')?.loseContext?.(); } catch { /* ignore */ }
      webgl2SupportCache = true;
      return true;
    } catch {
      webgl2SupportCache = false;
      return false;
    }
  }
  function clearTerminalTextureAtlas(tab) {
    try {
      if (tab?.webgl?.clearTextureAtlas) tab.webgl.clearTextureAtlas();
      else tab?.terminal?.clearTextureAtlas?.();
    } catch { /* ignore */ }
  }
  function detachTerminalWebgl(tab) {
    if (!tab) return;
    const sub = tab.webglContextLossSub;
    tab.webglContextLossSub = null;
    if (sub) { try { sub.dispose?.(); } catch { /* ignore */ } }
    const addon = tab.webgl;
    tab.webgl = null;
    if (addon) { try { addon.dispose?.(); } catch { /* ignore */ } }
  }
  function attachTerminalWebgl(tab) {
    if (!tab || tab.kind !== 'ssh' || !tab.terminal || !tab.terminal.element) return false;
    if (tab.id !== state.activeTab || tab.view?.classList?.contains('hidden')) return false;
    if (tab.webgl) return true;
    if (webglGloballyUnavailable || tab.webglDisabled) return false;
    if (!supportsWebgl2()) { webglGloballyUnavailable = true; return false; }
    state.tabs.forEach((other) => { if (other !== tab && other.webgl) detachTerminalWebgl(other); });
    try {
      const addon = new window.WebglAddon.WebglAddon();
      const lossSub = typeof addon.onContextLoss === 'function' ? addon.onContextLoss(() => {
        if (tab.webgl !== addon) return;
        tab.webglContextLossCount = Number(tab.webglContextLossCount || 0) + 1;
        detachTerminalWebgl(tab);
        if (tab.webglContextLossCount >= WEBGL_MAX_CONTEXT_LOSS) tab.webglDisabled = true;
        try { tab.terminal?.refresh?.(0, Math.max(0, (tab.terminal.rows || 1) - 1)); } catch { /* ignore */ }
      }) : null;
      tab.terminal.loadAddon(addon);
      tab.webgl = addon;
      tab.webglContextLossSub = lossSub;
      return true;
    } catch {
      tab.webgl = null;
      tab.webglContextLossSub = null;
      tab.webglDisabled = true;
      return false;
    }
  }
  function syncActiveTerminalRenderer(tab) {
    state.tabs.forEach((other) => { if (other !== tab && other.webgl) detachTerminalWebgl(other); });
    return tab ? attachTerminalWebgl(tab) : false;
  }
  function disposeTerminal(tab) {
    if (!tab) return;
    if (tab.resizeFrame) { cancelAnimationFrame(tab.resizeFrame); tab.resizeFrame = null; }
    if (tab.outputInspectTimer) { clearTimeout(tab.outputInspectTimer); tab.outputInspectTimer = null; }
    if (tab.resyncGuardTimer) { clearTimeout(tab.resyncGuardTimer); tab.resyncGuardTimer = null; }
    tab.pendingOutputChunks = [];
    tab.pendingOutputBytes = 0;
    tab.outputWriting = false;
    tab.awaitingSnapshotResync = false;
    try { tab.resizeObserver?.disconnect?.(); } catch { /* ignore */ }
    tab.resizeObserver = null;
    try { tab.sftpResizeObserver?.disconnect?.(); } catch { /* ignore */ }
    tab.sftpResizeObserver = null;
    try { tab.touchScroller?.dispose?.(); } catch { /* ignore */ }
    tab.touchScroller = null;
    detachTerminalWebgl(tab);
    tab.unicode11 = null;
    tab.fit = null;
    const terminal = tab.terminal;
    tab.terminal = null;
    if (terminal) { try { terminal.dispose?.(); } catch { /* ignore */ } }
  }
  function fitTerminal(tab) {
    if (!tab?.terminal || tab.restoring) return;
    const dimensions = tab.fit?.proposeDimensions?.();
    if (!dimensions || !Number.isFinite(dimensions.cols) || !Number.isFinite(dimensions.rows)) { tab.fit?.fit(); return; }
    // FitAddon rounds the available width down, but fractional font metrics,
    // fallback CJK fonts and the scrollbar can still clip a double-width glyph
    // at the edge. Keep a full wide-character cell as a safety gutter so the
    // remote PTY wraps before Chinese text reaches the visible boundary.
    const safeColumns = innerWidth <= 480 ? 1 : TERMINAL_SAFE_COLUMNS;
    const cols = Math.max(2, Math.floor(dimensions.cols) - safeColumns);
    const rows = Math.max(1, Math.floor(dimensions.rows));
    if (tab.terminal.cols !== cols || tab.terminal.rows !== rows) tab.terminal.resize(cols, rows);
  }
  function scheduleTerminalFit(tab) {
    if (!tab?.terminal || tab.resizeFrame) return;
    tab.resizeFrame = requestAnimationFrame(() => {
      tab.resizeFrame = null;
      if (tab.id !== state.activeTab || tab.view?.classList.contains('hidden')) return;
      fitTerminal(tab); sendResize(tab);
    });
  }
  let tabDrag = null;
  let serverDrag = null;
  let serverGroupDrag = null;
  function stopTabDrag() {
    const drag = tabDrag; if (!drag) return;
    clearTimeout(drag.timer);
    try { drag.handle.releasePointerCapture?.(drag.pointerId); } catch { /* pointer already released */ }
    drag.item?.classList.remove('dragging'); drag.list?.classList.remove('tab-dragging');
    tabDrag = null;
  }
  function reorderTabsAtPointer(drag, clientX) {
    const bounds = drag.list.getBoundingClientRect(); const edge = 42;
    if (clientX < bounds.left + edge) drag.list.scrollLeft -= 14;
    else if (clientX > bounds.right - edge) drag.list.scrollLeft += 14;
    const others = [...drag.list.querySelectorAll(':scope > .tab[data-tab]')].filter((item) => item !== drag.item);
    const before = others.find((item) => { const itemBounds = item.getBoundingClientRect(); return clientX < itemBounds.left + itemBounds.width / 2; });
    if (before) drag.list.insertBefore(drag.item, before); else drag.list.appendChild(drag.item);
  }
  function handleTabDragPointerDown(event, handle, list) {
    if (event.button !== undefined && event.button !== 0) return;
    stopTabDrag();
    const item = handle.closest('.tab[data-tab]'); if (!item || state.tabs.size < 2) return;
    const drag = { pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, handle, item, list, dragging:false, timer:null };
    drag.timer = setTimeout(() => {
      if (tabDrag !== drag) return;
      drag.dragging = true; handle._suppressClick = true;
      item.classList.add('dragging'); list.classList.add('tab-dragging');
    }, 280);
    tabDrag = drag;
    try { handle.setPointerCapture?.(event.pointerId); } catch { /* pointer capture unavailable */ }
  }
  function handleTabDragPointerMove(event) {
    const drag = tabDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 8) stopTabDrag();
      return;
    }
    event.preventDefault(); reorderTabsAtPointer(drag, event.clientX);
  }
  function handleTabDragPointerUp(event) {
    const drag = tabDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) { stopTabDrag(); return; }
    event.preventDefault(); drag.handle._suppressClick = true;
    const ids = [...drag.list.querySelectorAll(':scope > .tab[data-tab]')].map((item) => item.dataset.tab);
    const oldIds = [...state.tabs.keys()]; const changed = ids.some((id, index) => oldIds[index] !== id);
    stopTabDrag();
    if (changed) { const current = state.tabs; state.tabs = new Map(ids.map((id) => [id, current.get(id)]).filter(([, tab]) => tab)); persistSessions(); }
  }
  function handleTabDragPointerCancel(event) {
    const drag = tabDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    const wasDragging = drag.dragging; stopTabDrag(); if (wasDragging) renderTabs();
  }
  function stopServerDrag({ restore = false } = {}) {
    const drag = serverDrag; if (!drag) return;
    clearTimeout(drag.timer);
    try { drag.handle.releasePointerCapture?.(drag.pointerId); } catch { /* pointer already released */ }
    drag.item?.classList.remove('dragging'); drag.list?.classList.remove('server-dragging');
    serverDrag = null;
    if (restore && drag.oldOrder) { state.servers = drag.oldOrder; renderServers(); }
  }
  function stopServerGroupDrag({ restore = false } = {}) {
    const drag = serverGroupDrag; if (!drag) return;
    clearTimeout(drag.timer);
    try { drag.handle.releasePointerCapture?.(drag.pointerId); } catch { /* pointer already released */ }
    drag.group?.classList.remove('dragging'); drag.list?.classList.remove('group-dragging');
    serverGroupDrag = null;
    if (restore && drag.oldOrder) { state.servers = drag.oldOrder; renderServers(); }
  }
  async function saveServerOrder(previousOrder) {
    try {
      await api('/api/servers/reorder', { method:'POST', body:JSON.stringify({ ids:state.servers.map((server) => server.id) }) });
    } catch (error) {
      state.servers = previousOrder;
      renderServers();
      notify(error.message || '服务器排序保存失败，已恢复原顺序', 'error');
    }
  }
  function reorderServersAtPointer(drag, clientY) {
    const source = drag.item;
    // Groups are a presentation of the persisted server.group value.  Keep a
    // drag reorder inside its current group so sorting never temporarily (or
    // permanently) separates servers from their group.
    const container = source.parentElement?.classList.contains('server-group-items') ? source.parentElement : drag.list;
    const items = [...container.querySelectorAll(':scope > [data-server]')];
    const others = items.filter((item) => item !== source);
    const before = others.find((item) => { const bounds = item.getBoundingClientRect(); return clientY < bounds.top + bounds.height / 2; });
    if (before) container.insertBefore(source, before); else container.appendChild(source);
    const ids = [...drag.list.querySelectorAll('[data-server]')].map((item) => item.dataset.server);
    const byId = new Map(state.servers.map((server) => [server.id, server]));
    state.servers = ids.map((id) => byId.get(id)).filter(Boolean);
  }
  function reorderServerGroupsAtPointer(drag, clientY) {
    const groups = [...drag.list.querySelectorAll(':scope > .server-group')];
    const others = groups.filter((group) => group !== drag.group);
    const before = others.find((group) => { const bounds = group.getBoundingClientRect(); return clientY < bounds.top + bounds.height / 2; });
    if (before) drag.list.insertBefore(drag.group, before); else drag.list.appendChild(drag.group);
    const ids = [...drag.list.querySelectorAll('[data-server]')].map((item) => item.dataset.server);
    const byId = new Map(state.servers.map((server) => [server.id, server]));
    state.servers = ids.map((id) => byId.get(id)).filter(Boolean);
  }
  function handleServerGroupPointerDown(event, handle, list) {
    if (event.button !== undefined && event.button !== 0) return;
    event.stopPropagation(); stopServerGroupDrag(); stopServerDrag();
    const group = handle.closest('.server-group'); if (!group) return;
    const oldOrder = [...state.servers];
    const drag = { pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, handle, group, list, oldOrder, dragging:false, timer:null };
    drag.timer = setTimeout(() => {
      if (serverGroupDrag !== drag) return;
      drag.dragging = true; handle._suppressClick = true;
      group.classList.add('dragging'); list.classList.add('group-dragging');
    }, 280);
    serverGroupDrag = drag;
    try { handle.setPointerCapture?.(event.pointerId); } catch { /* pointer capture unavailable */ }
  }
  function handleServerGroupPointerMove(event) {
    const drag = serverGroupDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 8) stopServerGroupDrag();
      return;
    }
    event.preventDefault(); reorderServerGroupsAtPointer(drag, event.clientY);
  }
  function handleServerGroupPointerUp(event) {
    const drag = serverGroupDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) { stopServerGroupDrag(); return; }
    event.preventDefault(); drag.handle._suppressClick = true;
    const changed = drag.oldOrder.some((server, index) => state.servers[index]?.id !== server.id);
    stopServerGroupDrag(); if (changed) saveServerOrder(drag.oldOrder);
  }
  function handleServerEditPointerDown(event, handle, list) {
    if (event.button !== undefined && event.button !== 0) return;
    event.stopPropagation();
    stopServerDrag();
    const item = handle.closest('[data-server]'); if (!item) return;
    const id = item.dataset.server;
    const oldOrder = [...state.servers];
    const drag = { id, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, handle, item, list, oldOrder, dragging:false, timer:null };
    drag.timer = setTimeout(() => {
      if (serverDrag !== drag) return;
      drag.dragging = true;
      handle._suppressClick = true;
      item.classList.add('dragging'); list.classList.add('server-dragging');
    }, 280);
    serverDrag = drag;
    try { handle.setPointerCapture?.(event.pointerId); } catch { /* pointer capture unavailable */ }
  }
  function handleServerEditPointerMove(event) {
    const drag = serverDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) {
      const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (distance > 8) stopServerDrag();
      return;
    }
    event.preventDefault(); reorderServersAtPointer(drag, event.clientY);
  }
  function handleServerEditPointerUp(event) {
    const drag = serverDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging) { stopServerDrag(); return; }
    event.preventDefault(); drag.handle._suppressClick = true;
    const changed = drag.oldOrder.some((server, index) => state.servers[index]?.id !== server.id);
    stopServerDrag();
    if (changed) saveServerOrder(drag.oldOrder);
  }
  function renderServers() {
    const list = $('#server-list'); if (!list) return;
    stopServerDrag(); stopServerGroupDrag();
    const groups = new Map();
    state.servers.forEach((server) => {
      const group = String(server.group || '').trim();
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(server);
    });
    const serverMarkup = (server) => {
      const color = /^#[0-9a-f]{6}$/i.test(String(server.color || '')) ? server.color : '';
      const style = color ? ` style="--server-bg:${color};--server-fg:${serverForeground(color)}"` : '';
      const meters = ['cpu','memory','disk'].map((metric) => `<span class="server-resource-meter ${metric}" data-server-metric="${metric}" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></span>`).join('');
      const osLabel = serverOsLabel(server); const osKey = detectServerOs(server);
      const safeId = escapeHtml(server.id);
      return `<button class="server-item ${color ? 'has-color' : ''}" data-server="${safeId}"${style}><span class="server-meta"><span class="server-name">${escapeHtml(server.name)}</span><span class="server-host">${escapeHtml(server.username)}@${escapeHtml(server.host)}:${Number(server.port || 22)}</span></span><span class="server-monitor"><span class="server-resource-bars unavailable" data-server-status="${safeId}">${meters}</span><span class="server-edit server-os-icon" data-edit="${safeId}" data-server-os="${escapeHtml(osKey)}" title="${escapeHtml(osLabel)}；点击编辑；长按后拖动排序" aria-label="${escapeHtml(osLabel)}图标；点击编辑，长按拖动排序">${serverOsIcon(server)}</span></span></button>`;
    };
    list.innerHTML = [...groups.entries()].map(([group, servers]) => {
      const collapsed = state.collapsedServerGroups.has(group);
      const label = group || '未分组';
      return `<section class="server-group" data-group="${escapeHtml(group)}"><button type="button" class="server-group-head" data-group-toggle="${escapeHtml(group)}" aria-expanded="${String(!collapsed)}"><span class="server-group-chevron" aria-hidden="true">${collapsed ? '›' : '⌄'}</span><span class="server-group-name">${escapeHtml(label)}</span><span class="server-group-count" data-group-drag="${escapeHtml(group)}" title="点击折叠；长按后拖动分组" aria-label="${escapeHtml(label)} 分组，共 ${servers.length} 台服务器；长按拖动排序">${servers.length}</span></button><div class="server-group-items${collapsed ? ' hidden' : ''}">${servers.map(serverMarkup).join('')}</div></section>`;
    }).join('');
    const count = $('#server-count'); if (count) count.textContent = String(state.servers.length); $('#server-empty').classList.toggle('hidden', state.servers.length > 0);
    list.querySelectorAll('[data-group-toggle]').forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        const group = button.dataset.groupToggle || '';
        if (state.collapsedServerGroups.has(group)) state.collapsedServerGroups.delete(group); else state.collapsedServerGroups.add(group);
        localStorage.setItem(SERVER_GROUPS_STORAGE_KEY, JSON.stringify([...state.collapsedServerGroups]));
        renderServers();
      };
    });
    list.querySelectorAll('[data-server]').forEach((button) => { button.onclick = (event) => { if (event.target.closest('[data-edit]')) return; openTab(button.dataset.server); if (isMobileLayout()) setSidebarVisible(false); }; });
    list.querySelectorAll('[data-group-drag]').forEach((handle) => {
      handle.onpointerdown = (event) => handleServerGroupPointerDown(event, handle, list);
      handle.onpointermove = handleServerGroupPointerMove;
      handle.onpointerup = handleServerGroupPointerUp;
      handle.onpointercancel = () => stopServerGroupDrag();
      handle.onclick = (event) => {
        event.stopPropagation();
        if (handle._suppressClick) { handle._suppressClick = false; event.preventDefault(); return; }
        handle.closest('[data-group-toggle]')?.click();
      };
    });
    list.querySelectorAll('[data-edit]').forEach((handle) => {
      handle.onpointerdown = (event) => handleServerEditPointerDown(event, handle, list);
      handle.onpointermove = handleServerEditPointerMove;
      handle.onpointerup = handleServerEditPointerUp;
      handle.onpointercancel = () => stopServerDrag();
      handle.onclick = (event) => {
        event.stopPropagation();
        if (handle._suppressClick) { handle._suppressClick = false; event.preventDefault(); return; }
        const server = state.servers.find((item) => item.id === handle.dataset.edit); if (server) openServerModal(server);
      };
    });
    renderServerStatuses();
  }
  function uniqueServerTabName(serverName) {
    const names = new Set([...state.tabs.values()].map((tab) => tab.name));
    if (!names.has(serverName)) return serverName;
    let number = 2; while (names.has(`${serverName} ${number}`)) number += 1;
    return `${serverName} ${number}`;
  }
  function openNewTab(serverId) {
    const server = state.servers.find((item) => item.id === serverId); if (!server) return;
    const kind = server.protocol === 'vnc' ? 'vnc' : 'ssh';
    const tab = createTabState(server, { name:uniqueServerTabName(server.name) + (kind === 'vnc' ? ' · 桌面' : ''), kind, initialCwd:'' });
    state.tabs.set(tab.id, tab); persistSessions(); activateTab(tab.id); connectTab(tab);
  }
  function dismissServerPicker() { document.querySelector('.tab-server-picker')?.remove(); }
  function openServerPicker(button) {
    dismissServerPicker();
    if (!state.servers.length) { notify('请先添加服务器'); return; }
    const menu = document.createElement('div'); menu.className = 'tab-context-menu tab-server-picker'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<div class="tab-server-picker-title">新建 SSH 终端</div>${state.servers.map((server) => { const color = /^#[0-9a-f]{6}$/i.test(String(server.color || '')) ? server.color : '#66e3b4'; return `<button type="button" data-open-server="${escapeHtml(server.id)}" style="--picker-server-color:${color}"><span><i class="server-color-dot"></i>${escapeHtml(server.name)}</span><small>${escapeHtml(server.username)}@${escapeHtml(server.host)}</small></button>`; }).join('')}`;
    document.body.appendChild(menu); const anchor = button.getBoundingClientRect(); const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(anchor.bottom + 6, innerHeight - bounds.height - 8))}px`;
    menu.onclick = (event) => {
      const serverId = event.target.closest('[data-open-server]')?.dataset.openServer; if (!serverId) return;
      dismissServerPicker(); openNewTab(serverId);
    };
  }
  function updateTabOverflowControls() {
    const tabs = $('#tabs'); const strip = tabs?.closest('.tab-strip'); if (!tabs || !strip) return;
    const add = $('[data-tab-add]', strip); const style = getComputedStyle(strip);
    const horizontalPadding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const availableWithoutArrows = Math.max(0, strip.clientWidth - horizontalPadding - Number(add?.offsetWidth || 0));
    const tabsWidth = [...tabs.querySelectorAll(':scope > .tab[data-tab]')].reduce((width, tab) => width + tab.offsetWidth, 0);
    const overflowing = tabsWidth > availableWithoutArrows + 1;
    strip.classList.toggle('has-tab-overflow', overflowing);
    const maxScroll = Math.max(0, tabs.scrollWidth - tabs.clientWidth);
    const left = $('[data-tab-scroll="-1"]', strip); const right = $('[data-tab-scroll="1"]', strip);
    if (left) left.disabled = !overflowing || tabs.scrollLeft <= 1;
    if (right) right.disabled = !overflowing || tabs.scrollLeft >= maxScroll - 1;
  }
  function scrollTabStrip(direction) {
    const tabs = $('#tabs'); if (!tabs) return;
    tabs.scrollBy({ left:direction * Math.max(180, tabs.clientWidth * 0.72), behavior:'smooth' });
  }
  function revealActiveTab() {
    const tabs = $('#tabs'); const active = tabs?.querySelector('.tab.active'); if (!tabs || !active) return;
    const viewport = tabs.getBoundingClientRect(); const bounds = active.getBoundingClientRect();
    if (bounds.left < viewport.left) tabs.scrollLeft -= viewport.left - bounds.left;
    else if (bounds.right > viewport.right) tabs.scrollLeft += bounds.right - viewport.right;
  }
  function renderTabs() {
    const tabs = $('#tabs'); if (!tabs) return; stopTabDrag(); const scrollLeft = tabs.scrollLeft;
    const tabMarkup = [...state.tabs.values()].map((tab) => {
      const server = state.servers.find((item) => item.id === tab.serverId);
      const safeTabId = escapeHtml(tab.id);
      const safeTabName = escapeHtml(tab.name);
      const approvalTitle = tab.approvalEnabled ? '自动审批已开启，点击关闭（长按可拖动排序）' : '点击开启自动审批（长按可拖动排序）';
      return `<div class="tab ${tab.id === state.activeTab ? 'active' : ''}${tab.approvalEnabled ? ' auto-approval' : ''}${tab.taskWasWorking ? ' working' : ''}" data-tab="${safeTabId}" title="${safeTabName}">
        <button type="button" class="tab-drag-handle${tab.approvalEnabled ? ' auto' : ''}" data-tab-drag data-approval-toggle="${safeTabId}" title="${approvalTitle}" aria-label="长按拖动 ${safeTabName} 标签排序" aria-pressed="${tab.approvalEnabled ? 'true' : 'false'}"><span class="tab-working-ring" role="img" title="Codex 正在运行" aria-label="Codex 正在运行"></span>${connectionIcon(tab.connected, tab.needsAttention, server?.color, tab.approvalEnabled)}</button>
        <span class="tab-name">${safeTabName}</span><button type="button" class="close" data-close="${safeTabId}" title="关闭 ${safeTabName}" aria-label="关闭 ${safeTabName}">×</button>
      </div>`;
    }).join('');
    // Codex redraws several times a second. Replacing identical markup during
    // a click swaps the pointerdown target out from under the browser, making
    // tab switching look dead. Only rebuild when a rendered attribute changed.
    if (tabs._renderedTabMarkup === tabMarkup && tabs.childElementCount) {
      tabs.scrollLeft = scrollLeft;
      requestAnimationFrame(updateTabOverflowControls);
      return;
    }
    tabs._renderedTabMarkup = tabMarkup;
    tabs.innerHTML = tabMarkup; tabs.scrollLeft = scrollLeft;
    tabs.querySelectorAll('[data-tab]').forEach((node) => node.onclick = (event) => {
      if (event.target.closest('[data-close]')) return;
      const handle = event.target.closest('[data-tab-drag]');
      if (handle?._suppressClick) { handle._suppressClick = false; event.preventDefault(); return; }
      const clickedTab = state.tabs.get(node.dataset.tab);
      if (handle?.dataset.approvalToggle) {
        event.preventDefault();
        toggleTabApproval(clickedTab); return;
      }
      activateTab(node.dataset.tab);
    });
    tabs.querySelectorAll('[data-tab-drag]').forEach((handle) => { handle.onpointerdown = (event) => handleTabDragPointerDown(event, handle, tabs); handle.onpointermove = handleTabDragPointerMove; handle.onpointerup = handleTabDragPointerUp; handle.onpointercancel = handleTabDragPointerCancel; });
    tabs.querySelectorAll('[data-close]').forEach((node) => node.onclick = (event) => { event.stopPropagation(); closeTab(node.dataset.close); });
    const strip = tabs.closest('.tab-strip'); const add = $('[data-tab-add]', strip);
    if (add) add.onclick = (event) => { event.stopPropagation(); const open = document.querySelector('.tab-server-picker'); if (open) dismissServerPicker(); else openServerPicker(event.currentTarget); };
    strip?.querySelectorAll('[data-tab-scroll]').forEach((button) => { button.onclick = () => scrollTabStrip(Number(button.dataset.tabScroll)); });
    tabs.onscroll = updateTabOverflowControls;
    tabs.onwheel = (event) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || tabs.scrollWidth <= tabs.clientWidth) return;
      event.preventDefault(); tabs.scrollLeft += event.deltaY;
    };
    if (!tabs._overflowObserver && window.ResizeObserver) {
      tabs._overflowObserver = new ResizeObserver(updateTabOverflowControls); tabs._overflowObserver.observe(tabs);
    }
    requestAnimationFrame(updateTabOverflowControls);
  }
  function openTab(serverId) {
    const server = state.servers.find((item) => item.id === serverId); if (!server) return;
    if (server.protocol === 'vnc') { openNewTab(serverId); return; }
    let tab = [...state.tabs.values()].find((item) => item.serverId === serverId);
    if (!tab) { tab = createTabState(server); state.tabs.set(tab.id, tab); persistSessions(); }
    activateTab(tab.id); connectTab(tab);
  }
  function activateTab(tabId) {
    if (!state.tabs.has(tabId)) return;
    state.activeTab = tabId;
    const tab = state.tabs.get(tabId);
    if (tab) {
      tab.needsAttention = false;
      if (tab.attentionTimer) clearTimeout(tab.attentionTimer);
      tab.attentionTimer = null;
      const status = latestCodexStatus(tab);
      if (status.codexActive) { tab.taskWasWorking = true; tab.lastCompletionKey = ''; }
      else if (status.completionKey) tab.lastCompletionKey = status.completionKey;
    }
    updateAttentionTitle();
    persistSessions(); renderTabs();
    requestAnimationFrame(() => requestAnimationFrame(() => { revealActiveTab(); updateTabOverflowControls(); }));
    [...state.tabs.values()].forEach((item) => {
      if (item.id !== tabId && item.webgl) detachTerminalWebgl(item);
      if (item.view) item.view.classList.toggle('hidden', item.id !== tabId);
    });
    syncAllTabStreamVisibility();
    // xterm measures its canvas from the visible DOM.  Two animation frames
    // avoid sending a transient 0x0/1x1 resize to full-screen programs.
    if (tab?.terminal) requestAnimationFrame(() => requestAnimationFrame(() => {
      if (state.activeTab !== tabId || !tab.view || tab.view.classList.contains('hidden')) return;
      syncActiveTerminalRenderer(tab);
      // A forced pin here would erase the scroll position they left behind,
      // and a resize can clamp the viewport back to the bottom on its own.
      // Only re-assert the live tail while the reader is still following it.
      fitTerminal(tab); sendResize(tab);
      tab.terminal.refresh(0, Math.max(0, tab.terminal.rows - 1)); scrollTerminalToBottom(tab, tab.id === state.activeTab);
      if (!isMobileLayout()) tab.terminal.focus();
    }));
  }
  function defaultApprovalModelId() {
    const models = state.user?.approvalModels || [];
    const preferredId = state.user?.preferences?.approvalDefaultModelId || '';
    const preferred = preferredId ? models.find((item) => item.id === preferredId && item.enabled !== false) : null;
    if (preferred) return preferred.id;
    return models.find((item) => item.enabled !== false)?.id || '';
  }
  function approvalModelLabel(modelId) {
    const model = (state.user?.approvalModels || []).find((item) => item.id === modelId);
    return model ? `${model.name} · ${model.model}` : '';
  }
  function tabApprovalModelHint(tab) {
    if (!tab || tab.kind !== 'ssh' || !tab.approvalEnabled) return '';
    if (tab.approvalModelId) {
      const label = approvalModelLabel(tab.approvalModelId);
      return label ? `审批模型：${label}（本标签单独设置）` : '审批模型：未选择';
    }
    const defaultId = defaultApprovalModelId();
    return defaultId ? `审批模型：${approvalModelLabel(defaultId)}（跟随默认）` : '审批模型：未配置';
  }
  function approvalBadgeLabel(tab) {
    if (tab.approvalEnabled) return tab.approvalStatus || (tab.approvalRememberAll ? '自动审批（不再询问）' : '自动审批已开启');
    if (tab.approvalStopReason) return '自动审批已停止';
    return '';
  }
  function setTabApprovalStatus(tab, text, tone = 'info', holdMs = 0) {
    if (!tab) return;
    if (tab.approvalStatusTimer) { clearTimeout(tab.approvalStatusTimer); tab.approvalStatusTimer = null; }
    tab.approvalStatus = text ? String(text) : '';
    tab.approvalTone = tone;
    if (holdMs > 0 && text) tab.approvalStatusTimer = setTimeout(() => { tab.approvalStatusTimer = null; if (tab.approvalStatus === text) { tab.approvalStatus = ''; tab.approvalTone = 'info'; updateApprovalIndicators(); } }, holdMs);
    updateApprovalIndicators();
  }
  function updateApprovalIndicators() {
    renderTabs();
    state.tabs.forEach((tab) => {
      const badge = tab.view ? $('.approval-badge', tab.view) : null;
      if (!badge) return;
      const label = approvalBadgeLabel(tab);
      badge.classList.toggle('hidden', !label);
      badge.textContent = label;
      badge.classList.toggle('working', Boolean(tab.approvalStatus) && tab.approvalTone === 'info');
      badge.classList.toggle('danger', tab.approvalTone === 'error');
      const modelHint = tabApprovalModelHint(tab);
      const actionHint = tab.approvalTone === 'error' ? '高危提示等待处理 · 点击查看审批记录' : '点击查看审批记录';
      badge.title = label ? [label, modelHint, actionHint].filter(Boolean).join(' · ') : '';
    });
  }
  function sendApprovalControl(tab, action, extra = {}) {
    if (!tab?.ws || tab.ws.readyState !== WebSocket.OPEN) return false;
    tab.ws.send(JSON.stringify({ type:'approval', action, ...extra }));
    return true;
  }
  function requestApprovalState(tab, timeoutMs = 1500) {
    const ws = tab?.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve(null);
    const requestId = crypto.randomUUID();
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const onMessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (!message || message.type !== 'approval' || message.action !== 'state') return;
        if (message.requestId && message.requestId !== requestId) return;
        finish(message);
      };
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = null; }
        if (typeof ws.removeEventListener === 'function') ws.removeEventListener('message', onMessage);
        tab.approvalStateRequests?.delete(requestId);
        resolve(value);
      };
      timer = setTimeout(() => finish(null), timeoutMs);
      tab.approvalStateRequests?.set(requestId, { resolve: finish, timer, cleanup: () => finish(null) });
      // Never overwrite ws.onmessage: attach an isolated listener and remove it once settled.
      if (typeof ws.addEventListener === 'function') ws.addEventListener('message', onMessage);
      if (!sendApprovalControl(tab, 'status', { requestId })) finish(null);
    });
  }
  function resolveApprovalStateRequests(tab) {
    tab.approvalStateRequests?.forEach((pending) => {
      if (typeof pending.cleanup === 'function') pending.cleanup();
      else { clearTimeout(pending.timer); pending.resolve(null); }
    });
    tab.approvalStateRequests?.clear();
  }
  async function enableTabApproval(tab, options = {}) {
    if (!tab || !state.tabs.has(tab.id)) return;
    // A reconnect may race with the server's authoritative approval state. If
    // that state has already arrived and says approval is stopped, do not
    // silently restart it just because localStorage still held the old toggle.
    if (options.silent && !options.force && tab.approvalStateSynced) return;
    const models = state.user?.approvalModels || [];
    const enabledModels = models.filter((item) => item.enabled !== false);
    if (!enabledModels.length) {
      tab.approvalEnabled = false; persistSessions(); updateApprovalIndicators();
      if (!options.silent) { notify('请先在「设置 → 自动审批模型」中配置并启用大模型', 'error'); openApprovalSettings(); }
      else setTabApprovalStatus(tab, '未配置审批模型', 'error', 4000);
      return;
    }
    const explicitValid = tab.approvalModelId && enabledModels.some((item) => item.id === tab.approvalModelId) ? tab.approvalModelId : '';
    const effectiveModelId = explicitValid || defaultApprovalModelId();
    if (!effectiveModelId) { tab.approvalEnabled = false; persistSessions(); updateApprovalIndicators(); return; }
    // Preserve explicit choice vs follow-default ('')
    if (tab.approvalModelId && !explicitValid) tab.approvalModelId = '';
    if (!sendApprovalControl(tab, 'enable', { modelId: explicitValid })) {
      if (!options.silent) notify('终端未连接，无法开启自动审批', 'error');
      setTabApprovalStatus(tab, '终端未连接', 'error', 4000);
      return;
    }
    tab.approvalEnabled = true;
    setTabApprovalStatus(tab, `已开启 · ${approvalModelLabel(effectiveModelId)}`, 'info', 4000);
    persistSessions(); updateApprovalIndicators();
    if (!options.silent) notify(`已开启自动审批（${approvalModelLabel(effectiveModelId)}）`);
  }
  function disableTabApproval(tab, options = {}) {
    if (!tab) return;
    sendApprovalControl(tab, 'disable');
    tab.approvalEnabled = false; tab.approvalRememberAll = false;
    tab.highRiskWaiting = null;
    setTabApprovalStatus(tab, '', 'info');
    persistSessions(); updateApprovalIndicators();
    if (!options.silent) notify('已关闭自动审批');
  }
  function toggleTabApproval(tab) {
    if (!tab) return;
    if (tab.approvalEnabled) disableTabApproval(tab); else void enableTabApproval(tab);
  }
  // Pick (or clear) the approval model for one terminal tab.  An explicit
  // choice overrides the account default for this tab only; an empty value
  // restores default-model tracking so later default changes follow the tab.
  function applyTabApprovalModel(tab, modelId) {
    if (!tab) return { ok:false, error:'未找到目标标签' };
    const models = state.user?.approvalModels || [];
    const requested = String(modelId || '').trim();
    let validId = '';
    if (requested) {
      const target = models.find((item) => item.id === requested);
      if (!target) {
        notify('所选审批模型不存在，请刷新后重试', 'error');
        return { ok:false, error:'所选审批模型不存在' };
      }
      if (target.enabled === false) {
        notify(`审批模型「${target.name}」已停用，请先启用`, 'error');
        return { ok:false, error:'审批模型已停用' };
      }
      validId = target.id;
    }
    tab.approvalModelId = validId;
    const effectiveId = validId || defaultApprovalModelId();
    const effectiveLabel = effectiveId ? approvalModelLabel(effectiveId) : '';
    const statusText = validId
      ? `已切换 · ${approvalModelLabel(validId)}`
      : (effectiveLabel ? `已改用默认 · ${effectiveLabel}` : '已改用默认模型');
    const toastText = validId
      ? `本标签审批模型已切换为「${approvalModelLabel(validId)}」`
      : (effectiveLabel ? `本标签已切换为跟随默认（${effectiveLabel}）` : '本标签已切换为跟随默认审批模型');
    if (tab.kind === 'ssh' && tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      sendApprovalControl(tab, 'set_model', { modelId: validId });
    }
    if (tab.approvalEnabled) {
      setTabApprovalStatus(tab, statusText, 'info', 4000);
    } else {
      updateApprovalIndicators();
    }
    persistSessions();
    notify(toastText);
    return { ok:true, modelId:validId, effectiveId, label:effectiveLabel };
  }
  function renderTabApprovalModelOptions(tab, models = state.user?.approvalModels || []) {
    const currentId = String(tab?.approvalModelId || '');
    const defaultId = defaultApprovalModelId();
    const defaultLabel = defaultId ? approvalModelLabel(defaultId) : '自动选择首个已启用模型';
    const followCurrent = currentId === '';
    const followButton = `<button type="button" class="approval-model-option follow-default${followCurrent ? ' current' : ''}" data-model-id="" aria-pressed="${followCurrent ? 'true' : 'false'}"><strong>跟随默认${followCurrent ? '（当前）' : ''}</strong><small>当前默认：${escapeHtml(maskApprovalSecrets(defaultLabel))}</small></button>`;
    const options = models.map((item) => {
      const disabled = item.enabled === false;
      const current = !disabled && item.id === currentId;
      return `<button type="button" class="approval-model-option${disabled ? ' disabled' : ''}${current ? ' current' : ''}" data-model-id="${escapeHtml(item.id)}" aria-pressed="${current ? 'true' : 'false'}" ${disabled ? 'disabled' : ''}><strong>${escapeHtml(item.name)}${current ? '（当前）' : ''}</strong><small>${escapeHtml(maskApprovalSecrets(item.baseUrl))} · ${escapeHtml(maskApprovalSecrets(item.model))}${disabled ? ' · 已停用' : ''}</small></button>`;
    }).join('');
    return `${followButton}${options || '<div class="empty">还没有配置审批模型，请先在「设置 → 自动审批模型」中添加。</div>'}`;
  }
  function openTabApprovalModelPicker(tab, options = {}) {
    if (!tab) return;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal approval-modal"><div class="modal-head"><h3>本标签审批模型</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><p class="settings-note">只影响标签「${escapeHtml(tab.name)}」：切换后立即生效，不会中断当前自动审批；选择「跟随默认」则跟随账户默认审批模型。</p><div data-tab-model-list>${renderTabApprovalModelOptions(tab)}</div></div><div class="modal-actions"><button type="button" class="secondary" data-open-approval-settings>管理模型</button><button type="button" class="secondary" data-close>关闭</button></div></div>`;
    document.body.appendChild(backdrop);
    const listContainer = $('[data-tab-model-list]', backdrop);
    const close = () => backdrop.remove();
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
    backdrop.querySelectorAll('[data-close]').forEach((button) => { button.onclick = close; });
    const manageBtn = $('[data-open-approval-settings]', backdrop);
    if (manageBtn) manageBtn.onclick = () => { close(); openApprovalSettings(); };
    if (listContainer) {
      listContainer.addEventListener('click', (event) => {
        const button = event.target.closest('.approval-model-option');
        if (!button || button.disabled || button.classList.contains('disabled')) return;
        const result = applyTabApprovalModel(tab, button.dataset.modelId || '');
        if (!result.ok) return;
        listContainer.innerHTML = renderTabApprovalModelOptions(tab);
        if (typeof options.onSelected === 'function') options.onSelected(result);
        close();
      });
    }
    if (!(state.user?.approvalModels || []).length) {
      void refreshApprovalModels().then((latest) => {
        if (listContainer && backdrop.isConnected) listContainer.innerHTML = renderTabApprovalModelOptions(tab, latest);
      });
    }
  }
  function rearmTabApproval(tab) {
    if (!tab || tab.kind !== 'ssh') return;
    if (tab.approvalEnabled) return;
    tab.approvalStopReason = ''; tab.approvalStopReasonMessage = '';
    void enableTabApproval(tab, { silent: true, force: true });
  }
  function handleApprovalMessage(tab, message) {
    if (!tab) return;
    const action = message.action;
    if (message.requestId) {
      const pending = tab.approvalStateRequests?.get(message.requestId);
      if (pending) {
        pending.resolve(message);
      }
    }
    if (action === 'state') {
      tab.approvalStateSynced = true;
      tab.approvalEnabled = message.enabled === true;
      if (message.followDefault === true) {
        tab.approvalModelId = '';
      } else if (message.explicitModelId !== undefined) {
        tab.approvalModelId = String(message.explicitModelId || '');
      } else if (message.modelId) {
        tab.approvalModelId = message.modelId;
      }
      tab.approvalRememberAll = Boolean(message.rememberAll);
      const stopReason = String(message.stopReason || '');
      if (tab.approvalEnabled) {
        tab.approvalStopReason = ''; tab.approvalStopReasonMessage = '';
      } else if (stopReason && stopReason !== 'client_disabled' && stopReason !== 'client-disabled') {
        tab.approvalStopReason = stopReason; tab.approvalStopReasonMessage = message.message || '';
      } else if (message.reason && message.reason !== 'client_disabled' && message.reason !== 'client-disabled' && message.reason !== 'model_changed') {
        tab.approvalStopReason = message.reason; tab.approvalStopReasonMessage = message.message || '';
      }
      if (message.reason === 'model_changed') {
        const modelDisplay = message.modelName
          ? (message.model ? `${message.modelName} · ${message.model}` : message.modelName)
          : (tab.approvalModelId ? approvalModelLabel(tab.approvalModelId) : '');
        if (tab.approvalEnabled) {
          setTabApprovalStatus(tab, message.followDefault ? (modelDisplay ? `已改用默认 · ${modelDisplay}` : '已改用默认模型') : (modelDisplay ? `已切换 · ${modelDisplay}` : '审批模型已切换'), 'info', 4000);
        }
      } else {
        setTabApprovalStatus(tab, '', 'info');
      }
      persistSessions(); updateApprovalIndicators();
    } else if (action === 'previewing') {
      setTabApprovalStatus(tab, '正在展开审批内容…', 'info');
    } else if (action === 'evaluating') {
      setTabApprovalStatus(tab, '正在让模型评估…', 'info');
    } else if (action === 'acted') {
      const reason = message.reason ? ` · ${message.reason}` : '';
      setTabApprovalStatus(tab, `已按下 ${message.label}${reason}`, message.choice === 'deny' ? 'error' : 'info', 6000);
      if (message.choice === 'approve_always') tab.approvalRememberAll = true;
    } else if (action === 'need_human') {
      if (message.highRisk === true) {
        // High-risk prompts wait for the human: keep the red warning until the
        // terminal prompt is answered, then record the manual outcome.
        setTabApprovalStatus(tab, `${message.message || '高危提示需要人工处理'}（在终端按 1/2/3、Esc 或方向键+回车后消失）`, 'error', 0);
        tab.highRiskWaiting = { promptKey: message.promptKey || '', reason: message.reason || '', since: Date.now() };
        notify(`${tab.name}：${message.message || '高危提示需要人工处理'}`, 'error');
        markTabAttention(tab, 'input');
      } else {
        setTabApprovalStatus(tab, message.message || '已交回人工处理', 'error', 8000);
        // Only terminal reasons are tracked as the "last stop"; model_error here
        // is a transient retry that the state event will overwrite when it
        // actually gives up after APPROVAL_MAX_ATTEMPTS.
        if (message.reason && message.reason !== 'model_error') { tab.approvalStopReason = message.reason; tab.approvalStopReasonMessage = message.message || ''; updateApprovalIndicators(); }
        notify(`${tab.name}：${message.message || '自动审批已交回人工处理'}`, 'error');
      }
    } else if (action === 'high_risk_resolved') {
      tab.highRiskWaiting = null;
      setTabApprovalStatus(tab, `高危已处理：${message.label || ''}`, message.choice === 'deny' ? 'error' : 'info', 8000);
    } else if (action === 'resolved') {
      if (tab.highRiskWaiting && message.promptKey && message.promptKey !== tab.highRiskWaiting.promptKey) tab.highRiskWaiting = null;
      else if (!tab.highRiskWaiting) setTabApprovalStatus(tab, '提示已消失', 'info', 3000);
      else { tab.highRiskWaiting = null; setTabApprovalStatus(tab, '提示已消失', 'info', 3000); }
    } else if (action === 'error') {
      if (message.reason === 'set_model_failed') {
        // Switching model failed: keep current approvalEnabled intact and only report error.
        setTabApprovalStatus(tab, message.message || '切换审批模型失败', 'error', 5000);
        notify(message.message || '切换审批模型失败', 'error');
        return;
      }
      tab.approvalEnabled = false; persistSessions();
      setTabApprovalStatus(tab, message.message || '自动审批不可用', 'error', 6000);
      notify(message.message || '自动审批不可用', 'error');
    }
  }
  function markTabAttention(tab, reason = 'input') {
    if (!tab || !tab.connected || (tab.id === state.activeTab && !document.hidden) || tab.needsAttention || !state.tabs.has(tab.id)) return;
    tab.needsAttention = true;
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const message = reason === 'complete' ? '任务已完成' : '正在等待确认';
      try { new Notification('NexTerm 需要操作', { body: `${tab.name} 中的 Codex ${message}` }); } catch { /* notifications may be blocked by the browser */ }
    }
    updateAttentionTitle();
    renderTabs();
  }
  // Mirror the live Codex status of every tab into cheap UI signals:
  // the tab-strip "working" ring, the browser tab title, and the animated
  // favicon.  Called on every recognized status transition.
  function syncTabWorkingIndicators() {
    const tabs = $('#tabs'); if (!tabs) return;
    tabs.querySelectorAll('[data-tab]').forEach((node) => {
      const tab = state.tabs.get(node.dataset.tab); if (!tab) return;
      node.classList.toggle('working', Boolean(tab.taskWasWorking));
    });
  }
  function refreshRunningIndicators() {
    syncTabWorkingIndicators();
    renderRunningFavicon(currentRunningIndicators());
  }
  function updateAttentionTitle() { refreshRunningIndicators(); }
  function clearTabAttention(tab) {
    if (!tab?.needsAttention) return;
    tab.needsAttention = false;
    updateAttentionTitle();
    renderTabs();
  }
  // Programmatic follow must never outrank an in-flight user scroll. xterm only
  // marks the buffer as user-scrolled while the viewport sits above the live
  // tail, so that flag is the authoritative "the reader is in control" signal.
  function terminalUserScrolling(tab) {
    try { return tab?.terminal?._core?._bufferService?.isUserScrolling === true; } catch { return false; }
  }
  // Safety net for programs (Codex CLI) that redraw most of the screen while
  // the reader is paging upward: xterm only reports isUserScrolling while the
  // viewport sits above the live tail, so a full-screen repaint of the visible
  // region can silently drop that flag and a follow path may snap the view back
  // down.  A recent explicit wheel/touch scrollback is the stronger signal that
  // the reader is in control; honor it for a short grace window.
  const terminalScrollIntents = new WeakMap();
  function noteTerminalScrollIntent(tab, delta) {
    if (!tab || !Number.isFinite(Number(delta)) || Number(delta) === 0) return;
    const intent = terminalScrollIntents.get(tab) || { time:0, up:0, down:0 };
    intent.time = Date.now();
    if (Number(delta) < 0) intent.up += 1; else intent.down += 1;
    terminalScrollIntents.set(tab, intent);
  }
  function terminalScrollIntentAway(tab) {
    const intent = terminalScrollIntents.get(tab);
    return Boolean(intent) && Date.now() - intent.time < 800 && intent.up > intent.down;
  }
  function terminalAtBottom(tab) {
    const terminal = tab?.terminal; const buffer = terminal?.buffer?.active;
    if (!buffer) return false;
    return Number(buffer.viewportY) >= Number(buffer.baseY);
  }
  // Whether the normal (main) buffer has scrollback above the live viewport.
  // xterm's public buffer only exposes baseY/viewportY (the internal ybase is
  // not on the API surface), so baseY is the total number of lines above the
  // top of the window - i.e. how far up the reader can page.  A full-screen
  // TUI (Codex) runs on the alternate buffer, so this reads the MAIN buffer's
  // accumulated history; baseY stays elevated after the TUI exits, which is
  // exactly when the reader wants to page up.  (An earlier marker-based
  // comparison misread "no history": a marker registered at the bottom
  // reports the absolute first tail line, which always exceeds baseY, so
  // scrolling up was dead.)
  function terminalScrollbackAvailable(tab) {
    const buffer = tab?.terminal?.buffer?.active;
    if (!buffer) return false;
    return Number(buffer.baseY || 0) > 0;
  }
  function scrollTerminalToBottom(tab, force = false) {
    if (!tab?.terminal || (!force && tab.followOutput === false)) return;
    if (terminalUserScrolling(tab) || terminalScrollIntentAway(tab)) return;
    tab.terminal.scrollToBottom?.();
    requestAnimationFrame(() => { if ((force || tab.followOutput !== false) && !terminalUserScrolling(tab) && !terminalScrollIntentAway(tab)) tab.terminal?.scrollToBottom?.(); });
  }
  // A live output frame must only pin the viewport to the tail while the
  // reader is still following it.  Force-fitting the bottom on every frame
  // cancels a wheel scrollback the moment Codex (or any program) keeps
  // printing, which is why history above the prompt could not be read until
  // the session was re-entered.
  function terminalFollowsLiveTail(tab) {
    return Boolean(tab?.terminal) && tab.followOutput !== false && !terminalUserScrolling(tab) && !terminalScrollIntentAway(tab) && terminalAtBottom(tab);
  }
  function refreshTerminalTail(tab) {
    if (!terminalFollowsLiveTail(tab)) return;
    tab.terminal.scrollToBottom?.();
    tab.terminal.refresh(0, Math.max(0, tab.terminal.rows - 1));
  }
  // A programmatic completion/idle hint may re-assert the live tail, but only
  // while the reader is still following it. xterm itself already pins the
  // viewport on each output frame unless the reader scrolled up, so the only
  // case that can stick is a full redraw (snapshot restore / terminal reset)
  // while a new prompt is on its way: force the bottom once on the active
  // tab, but never over an in-flight wheel scrollback.
  function reassertTerminalLiveTail(tab) {
    if (tab.id !== state.activeTab) return;
    if (terminalUserScrolling(tab) || terminalScrollIntentAway(tab)) return;
    // A completion/idle hint repaints most of the screen.  If that repaint
    // happens while the reader is paging upward, the buffer flag can no longer
    // tell us who owns the view; only pin the viewport to the tail when it
    // already sits there, otherwise leave the reader's scroll position alone.
    scrollTerminalToBottom(tab, terminalAtBottom(tab));
  }
  // Observe wheel/touch scrollback on the terminal surface.  We must not
  // preventDefault here: the active shell owns the wheel (xterm sends SGR mouse
  // events to the remote program while it has mouse reporting enabled), so we
  // only listen for the reader's intent and stand down from force-follow for a
  // short window.  A downward flick or any input re-arms the follow behavior.
  function watchTerminalScrollIntent(tab) {
    const target = tab?.view?.querySelector('.terminal');
    if (!target || target.dataset.scrollIntentWatched === '1') return;
    target.dataset.scrollIntentWatched = '1';
    target.addEventListener('wheel', (event) => {
      const delta = Number(event.deltaY) || Number(event.deltaX) || 0;
      noteTerminalScrollIntent(tab, delta);
    }, { passive:true });
    let touchY = null;
    target.addEventListener('touchstart', (event) => { touchY = Number(event.touches?.[0]?.clientY); }, { passive:true });
    target.addEventListener('touchmove', (event) => {
      const current = Number(event.touches?.[0]?.clientY);
      if (Number.isFinite(current) && Number.isFinite(touchY) && current !== touchY) {
        const delta = touchY - current; touchY = current;
        noteTerminalScrollIntent(tab, delta);
      }
    }, { passive:true });
  }
  function terminalViewportText(tab) {
    const terminal = tab?.terminal; const buffer = terminal?.buffer?.active;
    if (!terminal || !buffer) return '';
    // Hidden tabs can report viewportY=0 even while the prompt is at the end
    // of the scrollback.  Inspect the newest lines instead of only the pixels
    // currently visible in the active tab.
    const viewportEnd = buffer.length;
    const viewportStart = Math.max(0, viewportEnd - Math.max(80, Number(terminal.rows || 1) * 4));
    const lines = [];
    for (let index = viewportStart; index < viewportEnd; index += 1) {
      const line = buffer.getLine(index);
      if (!line) continue;
      // xterm stores a visual wrap as a separate buffer line.  Joining wrapped
      // rows makes the Codex status matcher see the same logical line as the
      // user sees, even when a large font leaves only a few columns.
      const text = line.translateToString(true) || '';
      if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
      else lines.push(text);
    }
    return lines.join('\n');
  }
  function terminalTailText(tab) {
    const text = terminalViewportText(tab);
    const limit = Math.max(32, Number(tab?.terminal?.rows || 1) * 2);
    return text.split('\n').slice(-limit).join('\n');
  }
  function latestCodexStatus(tab) {
    if (tab?.streamHidden && tab.remoteCodexStatus) return tab.remoteCodexStatus;
    const text = terminalTailText(tab);
    if (window.NexTermApprovalPrompt && typeof window.NexTermApprovalPrompt.analyzeApprovalScreen === 'function') {
      const analyzed = window.NexTermApprovalPrompt.analyzeApprovalScreen(text);
      return {
        inputRequired: Boolean(analyzed.inputRequired),
        codexActive: Boolean(analyzed.codexActive),
        codexCompleted: Boolean(analyzed.codexCompleted),
        codexIdle: Boolean(analyzed.codexIdle),
        completionKey: analyzed.completionKey || ''
      };
    }
    const lastMatch = (pattern) => {
      const globalPattern = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
      let match; let result = { index:-1, text:'' };
      while ((match = globalPattern.exec(text))) {
        result = { index:match.index, text:match[0] };
        if (!match[0]) globalPattern.lastIndex += 1;
      }
      return result;
    };
    const hasCodexInputPrompt = CODEX_APPROVAL_MENU_PATTERN.test(text) || CODEX_QUESTION_PATTERN.test(text);
    const matches = { input:hasCodexInputPrompt ? lastMatch(INPUT_REQUIRED_PATTERN) : { index:-1, text:'' }, active:lastMatch(CODEX_ACTIVE_PATTERN), complete:lastMatch(CODEX_COMPLETE_PATTERN), idle:lastMatch(CODEX_IDLE_PATTERN) };
    const indexes = Object.fromEntries(Object.entries(matches).map(([name, match]) => [name, match.index]));
    const latest = Math.max(...Object.values(indexes));
    if (latest < 0) return { inputRequired:false, codexActive:false, codexCompleted:false, codexIdle:false, completionKey:'' };
    // Codex prints the idle prompt immediately after "Worked for ...".  Keep
    // that completion visible to the state machine even though idle is the
    // newest recognized line, then deduplicate it with completionKey.
    const completionAfterActive = indexes.complete >= 0 && indexes.complete > indexes.active;
    return {
      inputRequired: indexes.input === latest,
      codexActive: indexes.active === latest,
      codexCompleted: indexes.complete === latest || completionAfterActive,
      codexIdle: indexes.idle === latest,
      completionKey: matches.complete.text.replace(/\s+/g, ' ').trim()
    };
  }
  function applyCodexStatus(tab, status) {
    if (!tab || !status) return;
    const { inputRequired, codexActive, codexCompleted } = status;
    const newCompletion = codexCompleted && status.completionKey && status.completionKey !== tab.lastCompletionKey;
    // Resolve redraw residue by using the newest matching status line.  A
    // stale approval prompt must not keep the icon flashing after Working
    // appears again; conversely, a newer prompt still wins over the spinner.
    if (codexActive && !inputRequired) {
      if (!tab.taskWasWorking) tab.lastCompletionKey = '';
      tab.taskWasWorking = true;
      if (tab.attentionTimer) clearTimeout(tab.attentionTimer);
      tab.attentionTimer = null;
      // A redraw can replace a prompt/finished line with the live Working
      // status.  Clear any attention flag that was set by the older frame.
      clearTabAttention(tab);
      refreshRunningIndicators();
      return;
    }
    const codexReturnedIdle = tab.taskWasWorking && status.codexIdle;
    if (tab.id === state.activeTab && !document.hidden) {
      if (newCompletion) tab.lastCompletionKey = status.completionKey;
      if (inputRequired || newCompletion || codexReturnedIdle) {
        tab.taskWasWorking = false;
        // A finished session that returned to the idle prompt repaints most of
        // the screen.  When the reader owns the view, re-assert the live tail so
        // the new prompt renders immediately instead of waiting for F5.
        // Only a finished session / fresh idle prompt needs the nudge: while the
        // model auto-presses Enter an input prompt also matches this branch, and
        // re-pinning the viewport on every one of those would cancel an in-flight
        // scroll.  xterm already follows the live tail in the normal cases.
        if (newCompletion || codexReturnedIdle) requestAnimationFrame(() => { reassertTerminalLiveTail(tab); });
      }
      clearTabAttention(tab);
      refreshRunningIndicators();
      return;
    }
    if (!inputRequired && !newCompletion && !codexReturnedIdle) return;
    if (tab.attentionTimer) clearTimeout(tab.attentionTimer);
    tab.attentionTimer = setTimeout(() => {
      tab.attentionTimer = null;
      if ((tab.id === state.activeTab && !document.hidden) || !tab.connected) return;
      const latestStatus = latestCodexStatus(tab);
      if (latestStatus.codexActive && !latestStatus.inputRequired) { if (!tab.taskWasWorking) tab.lastCompletionKey = ''; tab.taskWasWorking = true; clearTabAttention(tab); refreshRunningIndicators(); return; }
      const latestInputRequired = latestStatus.inputRequired;
      const latestCompleted = latestStatus.codexCompleted && latestStatus.completionKey && latestStatus.completionKey !== tab.lastCompletionKey;
      const latestReturnedIdle = tab.taskWasWorking && latestStatus.codexIdle;
      if (latestInputRequired || latestCompleted || latestReturnedIdle) { if (latestCompleted) tab.lastCompletionKey = latestStatus.completionKey; tab.taskWasWorking = false; markTabAttention(tab, latestInputRequired ? 'input' : 'complete'); }
      refreshRunningIndicators();
    }, 500);
  }
  function trackTabOutput(tab, replay = false) {
    if (!tab?.terminal) return;
    applyCodexStatus(tab, latestCodexStatus(tab));
  }
  function applyRemoteTabStatus(tab, rawStatus) {
    if (!tab || !rawStatus || typeof rawStatus !== 'object') return;
    const status = {
      inputRequired: Boolean(rawStatus.inputRequired),
      codexActive: Boolean(rawStatus.codexActive),
      codexCompleted: Boolean(rawStatus.codexCompleted),
      codexIdle: Boolean(rawStatus.codexIdle),
      completionKey: String(rawStatus.completionKey || '')
    };
    tab.remoteCodexStatus = status;
    applyCodexStatus(tab, status);
  }
  function resolveCwdRequests(tab, fallback = '') {
    tab.cwdRequests?.forEach((pending) => { clearTimeout(pending.timer); pending.resolve(fallback); });
    tab.cwdRequests?.clear();
    resolveApprovalStateRequests(tab);
  }
  function requestTabCwd(tab) {
    const fallback = tab.currentDirectory || tab.initialCwd || '';
    if (!tab.ws || tab.ws.readyState !== WebSocket.OPEN) return Promise.resolve(fallback);
    const requestId = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => { tab.cwdRequests.delete(requestId); resolve(fallback); }, 3500);
      tab.cwdRequests.set(requestId, { resolve, timer });
      tab.ws.send(JSON.stringify({ type:'cwd', requestId }));
    });
  }
  function uniqueCloneName(sourceName) {
    const base = `${sourceName} 副本`;
    const names = new Set([...state.tabs.values()].map((tab) => tab.name));
    if (!names.has(base)) return base;
    let number = 2; while (names.has(`${base} ${number}`)) number += 1;
    return `${base} ${number}`;
  }
  async function cloneTab(tabId) {
    const source = state.tabs.get(tabId); if (!source) return;
    const server = state.servers.find((item) => item.id === source.serverId); if (!server) return;
    const currentDirectory = await requestTabCwd(source);
    if (!state.tabs.has(tabId)) return;
    const clone = createTabState(server, { name:uniqueCloneName(source.name), initialCwd:currentDirectory });
    state.tabs.set(clone.id, clone); persistSessions(); activateTab(clone.id); connectTab(clone);
  }
  function openTabSftp(tabId) {
    const tab = state.tabs.get(tabId); if (!tab) return;
    activateTab(tabId);
    // The SFTP panel only needs the /files REST API, not a live shell/desktop.
    // For SSH tabs we still connect so the panel can start at the terminal cwd;
    // for Windows(VNC) tabs the view (and thus the panel) may already exist, in
    // which case skip the VNC handshake entirely.
    if (!(tab.kind === 'vnc' && tab.view && tab.openSftp)) connectTab(tab);
    tab.openSftp?.();
  }
  function reconnectTab(tab) {
    if (!tab || !state.tabs.has(tab.id)) return;
    tab.manualClose = false; tab.reconnectBlocked = false;
    if (tab.reconnectTimer) { clearTimeout(tab.reconnectTimer); tab.reconnectTimer = null; }
    tab.reconnectAttempt = 0;
    tab.lastSeq = 0;
    if (tab.kind === 'vnc') disposeVnc(tab);
    // Close the old socket without waiting for its onclose callback: that
    // handler would otherwise schedule another reconnect and race with the
    // fresh connection, so the button looked unresponsive.
    const oldSocket = tab.ws; tab.ws = null; tab.wsGeneration += 1;
    if (oldSocket) {
      if (oldSocket._nextermOnMessage && typeof oldSocket.removeEventListener === 'function') {
        oldSocket.removeEventListener('message', oldSocket._nextermOnMessage);
      }
      oldSocket.onopen = null; oldSocket.onmessage = null; oldSocket.onclose = null; oldSocket.onerror = null;
      try { oldSocket.close(); } catch { /* socket already closed */ }
    }
    connectTab(tab);
  }
  function currentTakenOverTabs() {
    const tabs = [...state.takenOverTabs].map((id) => state.tabs.get(id)).filter((tab) => tab?.reconnectBlocked);
    state.takenOverTabs = new Set(tabs.map((tab) => tab.id)); return tabs;
  }
  function dismissSessionTakeoverDialog() {
    document.querySelector('[data-takeover-dialog]')?.remove(); state.takenOverTabs.clear(); updateAttentionTitle();
  }
  function refreshSessionTakeoverDialog() {
    const affected = currentTakenOverTabs(); const backdrop = document.querySelector('[data-takeover-dialog]');
    if (!affected.length) { backdrop?.remove(); updateAttentionTitle(); return; }
    updateAttentionTitle(); if (!backdrop) return;
    $('[data-takeover-message]', backdrop).textContent = affected.length === 1 ? `“${affected[0].name}” 已在另一台设备或浏览器页面中继续。` : `${affected.length} 个终端会话已在另一台设备或浏览器页面中继续。`;
    $('[data-takeover-list]', backdrop).innerHTML = affected.slice(0, 4).map((tab) => `<span>${escapeHtml(tab.name)}</span>`).join('') + (affected.length > 4 ? `<span>另有 ${affected.length - 4} 个标签</span>` : '');
  }
  function showSessionTakeoverDialog(tab) {
    state.takenOverTabs.add(tab.id);
    let backdrop = document.querySelector('[data-takeover-dialog]');
    if (!backdrop) {
      backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop'; backdrop.dataset.takeoverDialog = '';
      backdrop.innerHTML = '<div class="modal confirm-modal takeover-modal" role="alertdialog" aria-modal="true" aria-labelledby="takeover-dialog-title"><div class="modal-head"><h3 id="takeover-dialog-title">会话已在其他设备继续</h3><button type="button" class="icon-btn" data-takeover-dismiss aria-label="关闭">×</button></div><div class="modal-body dialog-body"><p class="dialog-message" data-takeover-message></p><div class="takeover-session-list" data-takeover-list></div><p class="dialog-note">远端终端和正在运行的命令不会结束，但本页面已停止收发数据。在本设备继续会断开另一台设备上的对应标签。</p></div><div class="modal-actions"><button type="button" class="secondary" data-takeover-dismiss>保持断开</button><button type="button" class="primary" data-takeover-resume>在本设备继续</button></div></div>';
      backdrop.querySelectorAll('[data-takeover-dismiss]').forEach((button) => button.onclick = dismissSessionTakeoverDialog);
      $('[data-takeover-resume]', backdrop).onclick = () => { const affected = currentTakenOverTabs(); dismissSessionTakeoverDialog(); affected.forEach(reconnectTab); };
      document.body.appendChild(backdrop); $('[data-takeover-dismiss]', backdrop)?.focus();
    }
    refreshSessionTakeoverDialog();
  }
  function scheduleReconnect(tab, immediate = false) { if (tab.manualClose || tab.reconnectTimer || !state.tabs.has(tab.id) || isOffline()) return; const delay = immediate ? 0 : Math.min(15000, 1000 * (2 ** Math.min(tab.reconnectAttempt++, 4))); tab.reconnectTimer = setTimeout(() => { tab.reconnectTimer = null; connectTab(tab); }, delay); }
  // Codex CLI prints "Goodbye!" when the user types /exit (or the shell ends with
// exit/EOF). Watch for it so we can clear this tab's approval history and drop
// the reconnect loop.
const CODEX_GOODBYE_PATTERN = /Goodbye!\s*$/i;
let terminalExitDetectedAt = new Map(); // tabId -> timestamp
function detectTerminalExit(tab) {
  if (tab.kind !== 'ssh') return;
  const terminal = tab?.terminal;
  if (!terminal) return;
  try {
    const buffer = terminal.buffer?.active;
    if (!buffer) return;
    const end = buffer.length;
    const start = Math.max(0, end - 8);
    let tail = '';
    for (let i = start; i < end; i += 1) {
      const line = buffer.getLine(i);
      if (!line) continue;
      tail += line.translateToString(true) + '\n';
    }
    if (!CODEX_GOODBYE_PATTERN.test(tail)) return;
    const last = terminalExitDetectedAt.get(tab.id) || 0;
    if (Date.now() - last < 10_000) return;
    terminalExitDetectedAt.set(tab.id, Date.now());
    // Only clear when the user initiated the exit; a server-side crash or
    // network drop will show a reconnect banner and the user can retry.
    if (tab.connected) void clearTabApprovalHistory(tab).then(() => {
      closeTab(tab.id);
    });
  } catch { /* buffer access is best-effort */ }
}
// Empties this tab's approval history on the server side and locally.
// Called when the tab is closed manually or its shell exits.
async function clearTabApprovalHistory(tab) {
  if (tab?.kind !== 'ssh') return;
  // Stop the auto-approval loop so the server does not keep evaluating prompts.
  if (tab.ws && tab.ws.readyState === WebSocket.OPEN && tab.approvalEnabled) {
    try { tab.ws.send(JSON.stringify({ type: 'approval', action: 'disable' })); } catch { /* socket may be closing */ }
  }
  tab.approvalEnabled = false; tab.approvalStatus = ''; tab.approvalTone = 'info';
  tab.approvalStopReason = ''; tab.approvalStopReasonMessage = ''; tab.approvalNotice = '';
  try {
    await api('/api/approval-history/clear', { method: 'POST', body: JSON.stringify({ sessionId: tab.id, sessionName: tab.name || '' }) });
  } catch (e) {
    // Best-effort; the tab may already be gone.
  }
}
function closeTab(tabId) { const tab = state.tabs.get(tabId); if (!tab) return; tab.manualClose = true; dismissSftpContextMenu(); try { tab.sftpResizeObserver?.disconnect?.(); } catch { /* ignore */ } tab.sftpResizeObserver = null; if (tab.kind === 'vnc') disposeVnc(tab); else { void clearTabApprovalHistory(tab); disposeTerminal(tab); } tab.upload?.currentXhr?.abort(); if (tab.reconnectTimer) clearTimeout(tab.reconnectTimer); if (tab.attentionTimer) clearTimeout(tab.attentionTimer); if (tab.approvalStatusTimer) clearTimeout(tab.approvalStatusTimer); resolveCwdRequests(tab); tab.reconnectTimer = null; tab.attentionTimer = null; tab.approvalStatusTimer = null; if (tab.ws && tab.ws.readyState <= WebSocket.OPEN) { tab.ws.send(JSON.stringify({ type:'close' })); tab.ws.close(); } tab.view?.remove(); state.tabs.delete(tabId); state.takenOverTabs.delete(tabId); refreshSessionTakeoverDialog(); const next = state.tabs.keys().next().value; state.activeTab = next || null; persistSessions(); renderTabs(); if (next) activateTab(next); else $('#content').innerHTML = '<div class="welcome"><div class="welcome-card"><h2>选择服务器开始</h2><p>你的会话会显示在这里。</p></div></div>'; renderServers(); }
  const CLIENT_WRITE_BACKLOG_BYTES = 256 * 1024;
  const CLIENT_WRITE_BACKLOG_CHUNKS = 120;
  function isTabStreamHidden(tab) {
    return Boolean(document.hidden || !tab || tab.id !== state.activeTab);
  }
  function terminalWriteBacklogStats(tab) {
    const queuedBytes = Number(tab?.pendingOutputBytes || 0);
    const queuedChunks = Array.isArray(tab?.pendingOutputChunks) ? tab.pendingOutputChunks.length : 0;
    let xtermBytes = 0;
    let xtermChunks = 0;
    try {
      const wb = tab?.terminal?._core?._writeBuffer;
      if (wb) {
        xtermBytes = Math.max(0, Number(wb._pendingData || 0));
        if (Array.isArray(wb._writeBuffer)) {
          xtermChunks = Math.max(0, wb._writeBuffer.length - Number(wb._bufferOffset || 0));
        }
      }
    } catch { /* internal buffer inspection is best-effort */ }
    return {
      bytes: queuedBytes + xtermBytes,
      chunks: queuedChunks + xtermChunks
    };
  }
  function terminalHasWriteBacklog(tab) {
    const stats = terminalWriteBacklogStats(tab);
    return stats.bytes >= CLIENT_WRITE_BACKLOG_BYTES || stats.chunks >= CLIENT_WRITE_BACKLOG_CHUNKS;
  }
  function clearPendingTerminalWrites(tab) {
    if (!tab) return;
    tab.pendingOutputChunks = [];
    tab.pendingOutputBytes = 0;
    tab.outputWriting = false;
    if (tab.outputInspectTimer) { clearTimeout(tab.outputInspectTimer); tab.outputInspectTimer = null; }
    try {
      const wb = tab.terminal?._core?._writeBuffer;
      if (wb && Array.isArray(wb._writeBuffer) && Array.isArray(wb._callbacks)) {
        wb._writeBuffer.length = 0;
        wb._callbacks.length = 0;
        wb._pendingData = 0;
        wb._bufferOffset = 0;
      }
    } catch { /* internal write buffer clear is best-effort */ }
  }
  function encodeBinaryBase64(data) {
    const value = String(data || '');
    let latin1 = '';
    for (let i = 0; i < value.length; i += 1) latin1 += String.fromCharCode(value.charCodeAt(i) & 0xff);
    return btoa(latin1);
  }
  const SGR_MOUSE_REPORT_RE = /^\u001b\[<\d+;\d+;\d+[Mm]$/;
  function isMouseReportInput(data) {
    return typeof data === 'string' && SGR_MOUSE_REPORT_RE.test(data);
  }
  function armResyncGuard(tab) {
    if (!tab) return;
    if (tab.resyncGuardTimer) clearTimeout(tab.resyncGuardTimer);
    tab.resyncGuardTimer = setTimeout(() => {
      tab.resyncGuardTimer = null;
      tab.awaitingSnapshotResync = false;
      if (tab.restoring) {
        tab.restoring = false;
        if (tab.terminal?.element) tab.terminal.element.style.visibility = '';
      }
    }, 5000);
  }
  function requestTabSnapshotResync(tab) {
    if (!tab || tab.kind !== 'ssh' || !tab.connected || !tab.ws || tab.ws.readyState !== WebSocket.OPEN) return;
    const nowMs = Date.now();
    if (tab.awaitingSnapshotResync && nowMs - (tab.lastResyncRequestedAt || 0) < 2000) return;
    tab.lastResyncRequestedAt = nowMs;
    tab.awaitingSnapshotResync = true;
    tab.needsSnapshotResync = false;
    clearPendingTerminalWrites(tab);
    armResyncGuard(tab);
    try { tab.ws.send(JSON.stringify({ type:'resync' })); } catch { /* socket may be closing */ }
  }
  function syncTabStreamVisibility(tab, { forceSnapshot = false } = {}) {
    if (!tab || tab.kind !== 'ssh' || !tab.connected || !tab.ws || tab.ws.readyState !== WebSocket.OPEN) return;
    const hidden = isTabStreamHidden(tab);
    const shouldForce = !hidden && (forceSnapshot || tab.needsSnapshotResync || terminalHasWriteBacklog(tab));
    if (tab.streamHidden === hidden && !shouldForce) return;
    tab.streamHidden = hidden;
    if (hidden) {
      if (tab.pendingOutputChunks?.length) {
        clearPendingTerminalWrites(tab);
        tab.needsSnapshotResync = true;
      }
      try { tab.ws.send(JSON.stringify({ type:'visibility', hidden:true })); } catch { /* socket may be closing */ }
    } else {
      tab.remoteCodexStatus = null;
      tab.needsSnapshotResync = false;
      if (shouldForce) {
        tab.awaitingSnapshotResync = true;
        tab.lastResyncRequestedAt = Date.now();
        clearPendingTerminalWrites(tab);
        armResyncGuard(tab);
      }
      try { tab.ws.send(JSON.stringify({ type:'visibility', hidden:false, forceSnapshot:shouldForce })); } catch { /* socket may be closing */ }
    }
  }
  function syncAllTabStreamVisibility(options = {}) {
    state.tabs.forEach((tab) => {
      if (tab?.kind === 'ssh') syncTabStreamVisibility(tab, options);
    });
  }
  function scheduleTabOutputInspect(tab, isCurrentSocket) {
    if (!tab || tab.outputInspectTimer) return;
    tab.outputInspectTimer = setTimeout(() => {
      tab.outputInspectTimer = null;
      if (!isCurrentSocket() || tab.restoring || tab.manualClose) return;
      trackTabOutput(tab);
      detectTerminalExit(tab);
    }, 120);
  }
  function flushPendingTerminalOutput(tab, isCurrentSocket) {
    if (!tab || !tab.terminal || tab.outputWriting || tab.restoring || tab.awaitingSnapshotResync) return;
    const chunks = tab.pendingOutputChunks;
    if (!chunks || !chunks.length) return;
    let payload;
    if (chunks.length === 1) {
      payload = chunks[0];
    } else {
      payload = new Uint8Array(tab.pendingOutputBytes);
      let offset = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        payload.set(chunks[i], offset);
        offset += chunks[i].length;
      }
    }
    tab.pendingOutputChunks = [];
    tab.pendingOutputBytes = 0;
    tab.outputWriting = true;
    const writeGen = tab.writeGeneration = (tab.writeGeneration || 0) + 1;
    tab.terminal.write(payload, () => {
      if (tab.writeGeneration !== writeGen) return;
      tab.outputWriting = false;
      if (!isCurrentSocket() || tab.restoring || tab.awaitingSnapshotResync || tab.manualClose) return;
      if (tab.pendingOutputChunks?.length) {
        if (terminalHasWriteBacklog(tab)) { requestTabSnapshotResync(tab); return; }
        flushPendingTerminalOutput(tab, isCurrentSocket);
      }
      scheduleTabOutputInspect(tab, isCurrentSocket);
      requestAnimationFrame(() => { refreshTerminalTail(tab); });
    });
  }
  function enqueueTerminalOutput(tab, bytes, isCurrentSocket) {
    if (!tab || !tab.terminal || !bytes?.length) return;
    // 后台/非活跃标签期间到达的在途输出不再塞入 xterm，切回前台时一步快照同步。
    if (tab.streamHidden || isTabStreamHidden(tab)) {
      tab.needsSnapshotResync = true;
      return;
    }
    if (tab.awaitingSnapshotResync) return;
    if (!tab.pendingOutputChunks) { tab.pendingOutputChunks = []; tab.pendingOutputBytes = 0; }
    tab.pendingOutputChunks.push(bytes);
    tab.pendingOutputBytes += bytes.length;
    if (terminalHasWriteBacklog(tab)) {
      requestTabSnapshotResync(tab);
      return;
    }
    flushPendingTerminalOutput(tab, isCurrentSocket);
  }
  function restoreTerminalSnapshot(tab, message, isCurrentSocket) {
    const terminal = tab.terminal; if (!terminal) return;
    const generation = tab.restoreGeneration = (tab.restoreGeneration || 0) + 1;
    tab.restoring = true; tab.lastSeq = Number(message.seq || 0);
    tab.awaitingSnapshotResync = false; tab.needsSnapshotResync = false;
    if (tab.resyncGuardTimer) { clearTimeout(tab.resyncGuardTimer); tab.resyncGuardTimer = null; }
    if (typeof clearPendingTerminalWrites === 'function') clearPendingTerminalWrites(tab);
    if (terminal.element) terminal.element.style.visibility = 'hidden';
    // Parse the reset and the complete frame in one ordered write. A direct
    // reset() could race with writes still queued from the previous connection.
    const data = Uint8Array.from(atob(message.data), (char) => char.charCodeAt(0));
    const frame = new Uint8Array(data.length + 2); frame.set([0x1b, 0x63]); frame.set(data, 2);
    terminal.resize(message.cols, message.rows);
    terminal.write(frame, () => {
      if (!isCurrentSocket() || tab.restoreGeneration !== generation || tab.manualClose) return;
      tab.restoring = false;
      if (tab.id === state.activeTab) { fitTerminal(tab); sendResize(tab); }
      terminal.refresh(0, terminal.rows - 1);
      if (terminal.element) terminal.element.style.visibility = '';
      scrollTerminalToBottom(tab, true); trackTabOutput(tab, true);
      if (typeof flushPendingTerminalOutput === 'function') flushPendingTerminalOutput(tab, isCurrentSocket);
    });
  }
  function connectTab(tab) {
    if (tab.manualClose || tab.reconnectBlocked || (tab.ws && tab.ws.readyState <= WebSocket.OPEN)) return;
    tab.approvalStateSynced = false;
    const server = state.servers.find((item) => item.id === tab.serverId); if (!server) return;
    if (isOffline()) { showOfflineToast(); if (!tab.reconnectTimer) { tab.reconnectAttempt = 0; tab.reconnectTimer = setTimeout(() => { tab.reconnectTimer = null; connectTab(tab); }, 15000); } return; }
    if (tab.kind === 'vnc') { if (!tab.view || !tab.vnc) createTabView(tab); return connectVncTab(tab, server); }
    if (!tab.view) createTabView(tab);
    watchTerminalSelection(tab);
    watchTerminalScrollIntent(tab);
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws'; const ws = new WebSocket(`${protocol}://${location.host}/ws`); const generation = ++tab.wsGeneration; tab.ws = ws;
    const isCurrentSocket = () => tab.ws === ws && tab.wsGeneration === generation;
    ws.onopen = () => { if (!isCurrentSocket()) return ws.close(); tab.reconnectAttempt = 0; if (tab.id === state.activeTab) fitTerminal(tab); const dimensions = tab.terminal ? { cols: tab.terminal.cols, rows: tab.terminal.rows } : {}; ws.send(JSON.stringify({ type:'connect', serverId:tab.serverId, sessionId:tab.id, lastSeq:tab.lastSeq, initialCwd:tab.initialCwd || '', tabName:tab.name || '', tabId:tab.id, ...dimensions })); };
    // xterm follows the live tail on its own while the reader is not scrolling, so forcing the viewport to the bottom on every output frame would cancel an in-flight upward scroll and hide the newest frame (a finished Codex session, a fresh prompt) until the reader hits F5.  Re-assert it next frame, guarded by the user-scroll flag.
    const onWsMessage = (event) => { if (!isCurrentSocket()) return; let message; try { message = JSON.parse(event.data); } catch { return; } if (message.type === 'connected') { if (!message.resumed && tab.lastSeq) tab.lastSeq = 0; tab.reconnectBlocked = false; tab.streamHidden = false; tab.awaitingSnapshotResync = false; tab.needsSnapshotResync = false; tab.remoteCodexStatus = null; clearPendingTerminalWrites(tab); state.takenOverTabs.delete(tab.id); refreshSessionTakeoverDialog(); tab.connected = true; if (!message.resumed) { if (tab.attentionTimer) clearTimeout(tab.attentionTimer); tab.attentionTimer = null; tab.taskWasWorking = false; tab.lastCompletionKey = ''; } tab.reconnectAttempt = 0; renderTabs(); refreshTabCwd(tab); syncTabStreamVisibility(tab); if (tab.approvalEnabled) requestAnimationFrame(() => enableTabApproval(tab, { silent:true })); } else if (message.type === 'snapshot') { restoreTerminalSnapshot(tab, message, isCurrentSocket); } else if (message.type === 'output') { if (message.seq && message.seq <= tab.lastSeq) return; tab.lastSeq = Math.max(tab.lastSeq, Number(message.seq || 0)); const bytes = Uint8Array.from(atob(message.data), (char) => char.charCodeAt(0)); enqueueTerminalOutput(tab, bytes, isCurrentSocket); } else if (message.type === 'status') { applyRemoteTabStatus(tab, message.status); } else if (message.type === 'cwd') { const pending = tab.cwdRequests?.get(message.requestId); if (!pending) return; clearTimeout(pending.timer); tab.cwdRequests.delete(message.requestId); const directory = String(message.path || ''); if (directory.startsWith('/')) { tab.currentDirectory = directory; persistSessions(); updateTabNames(); } pending.resolve(directory || tab.currentDirectory || tab.initialCwd || ''); } else if (message.type === 'approval') { handleApprovalMessage(tab, message); } else if (message.type === 'error') { tab.connected = false; tab.terminal?.write(`\r\n\x1b[31m${message.message}\x1b[0m\r\n`); notify(message.message, 'error'); renderTabs(); } else if (message.type === 'closed') { tab.connected = false; if (message.reason === 'remote-closed') { closeTab(tab.id); return; } renderTabs(); } };
    ws._nextermOnMessage = onWsMessage;
    ws.addEventListener('message', onWsMessage);
    ws.onclose = (event) => { ws.removeEventListener('message', onWsMessage); if (!isCurrentSocket()) return; tab.ws = null; tab.connected = false; tab.restoring = false; tab.streamHidden = false; tab.awaitingSnapshotResync = false; clearPendingTerminalWrites(tab); if (tab.resyncGuardTimer) { clearTimeout(tab.resyncGuardTimer); tab.resyncGuardTimer = null; } if (tab.terminal?.element) tab.terminal.element.style.visibility = ''; resolveCwdRequests(tab, tab.currentDirectory || tab.initialCwd || ''); renderTabs(); if (event.code === 4401) { clearClientSession(); return; } if (event.code === 4000) { tab.reconnectBlocked = true; showSessionTakeoverDialog(tab); return; } if (!tab.manualClose) scheduleReconnect(tab, event.code === 4402); };
    ws.onerror = () => { if (isCurrentSocket() && !tab.manualClose && tab.connected) notify('连接暂时中断，远端会话将保留并自动重连', 'error'); };
  }
  // 惰性桥接通道：让 RFB 构造函数拿到一个"看似合法"的通道对象（属性代理到内部引用），
  // WebSocket onopen 后由 attach() 注入真实通道，noVNC 的 Websock.attach 随即接管。
  const VNC_LAZY_CHANNEL_PROPS = ['send', 'close', 'binaryType', 'onerror', 'onmessage', 'onopen', 'onclose', 'protocol', 'readyState'];
  function createVncLazyChannel(tab) {
    const holder = { ws: null, armed: false };
    const channel = {};
    for (const prop of VNC_LAZY_CHANNEL_PROPS) {
      Object.defineProperty(channel, prop, {
        get: () => {
          if (holder.ws) {
            // send/close 是浏览器品牌化方法，裸返回方法引用后以惰性通道
            // 为 this 调用会抛 Illegal invocation；必须绑定到真实 ws。
            if (prop === 'send' || prop === 'close') return holder.ws[prop].bind(holder.ws);
            return holder.ws[prop];
          }
          if (!holder.armed) {
            // 未就绪：让 new RFB 的 _connect 把通道视作"正在连接"的空占位，
            // 既不 attach 到 Websock（避免 _socketOpen→_fail 进入永久
            // disconnected），也不暴露 closed 状态（避免抛 "already closed"）。
            if (prop === 'readyState') return WebSocket.CONNECTING;
            if (prop === 'send' || prop === 'close') return () => {};
          }
          if (prop === 'readyState') return WebSocket.CONNECTING;
          if (prop === 'send' || prop === 'close') return () => {};
          return null;
        },
        set: (value) => { if (holder.ws) holder.ws[prop] = value; },
        enumerable: true,
        configurable: true
      });
    }
    channel._arm = () => { holder.armed = true; };
    channel.attach = (ws) => { holder.ws = ws; };
    channel.onclose = null;
    channel._forwardClose = (event) => {
      const ws = holder.ws;
      if (!ws || ws.onclose === channel.onclose) return;
      try { channel.onclose?.(event); } catch { /* ignore */ }
    };
    channel._vncLazy = true;
    return channel;
  }
  function disposeVnc(tab) {
    const vnc = tab?.vnc;
    if (!vnc) return;
    tab.vnc = null;
    const rfb = vnc.rfb;
    if (!rfb) return;
    // 先解除惰性通道与 RFB 内部 Websock 的绑定：closeTab / reconnectTab 会
    // 紧随其后关闭 tab.ws，浏览器合成的 close 事件若仍在 noVNC 的 30 秒
    // 断开超时窗口内触发，_socketClose 会抢先执行 _fail 并打印
    // "Disconnection timed out."（实际是本地关闭的合成事件被误判为
    // 服务端断开）。detach 后 _websocket 为空，_sock.close() 不关 ws、
    // 不发 close 事件，disconnect 可即时完成状态机收尾。
    const lazyChannel = tab._lazyChannel;
    if (lazyChannel) tab._lazyChannel = null;
    try {
      const sock = rfb._sock;
      if (sock) {
        sock.off('open'); sock.off('close'); sock.off('message'); sock.off('error');
        sock._websocket = null;
      }
      if (lazyChannel && rfb._rawChannel === lazyChannel) rfb._rawChannel = null;
      rfb._resizeObserver?.disconnect?.();
      rfb._gestures?.detach?.();
      rfb._cursor?.detach?.();
      rfb._keyboard?.ungrab?.();
      // 先走 noVNC 的 disconnect()：状态切到 disconnecting 并启动 _disconnTimer。
      // 但上面已把 sock._websocket 置空，_disconnect 里的 _sock.close() 不再派发
      // close 事件，浏览器合成的 close 又被 _forwardClose 守卫拦截，_socketClose
      // 永远不来，RFB 会卡在 disconnecting 直到 _disconnTimer 触发
      // "Disconnection timed out."（10 秒后）。这里直接补发一次 _socketClose
      // 收尾：立即转到 disconnected（clean 保持 true、不弹误报通知），并清除
      // _disconnTimer，从根上消除该超时日志。
      rfb.disconnect();
      // noVNC 的 H.264 解码器每批最后一帧会交给 Display 渲染队列；
      // 断开后不再扫描队列，残留 VideoFrame 被 GC 回收时浏览器会报
      // "VideoFrame was garbage collected without being closed"。这里在
      // 断开时同时清理解码上下文和渲染队列中的待绘制帧。
      rfb._vncUnpinVideoFrames?.(true);
      rfb._socketClose({ code: 1000 });
    } catch { /* already closed */ }
  }
  function createVncTabView(tab, server) {
    // 注意：不能在这里 disposeVnc。disposeVnc 只调 rfb.disconnect()，
    // 而 _socketClose 只在真实 ws 的 close 事件到达后才解绑 _sock 的
    // close 监听并清空 _rawChannel；提前 dispose 会让旧 RFB 残留
    // _rawChannel 引用，下一轮惰性通道复用时 Websock.attach 校验
    // 属性枚举失败，_websocket 停留在旧惰性对象，flush 触发
    // "Illegal invocation"。视图重建只需替换 DOM，旧 RFB 的 canvas
    // 随旧 view 一起被移除即可。
    const view = document.createElement('div');
    view.className = tab.id === state.activeTab ? 'session session-vnc' : 'session session-vnc hidden';
    view.dataset.sessionId = tab.id;
    view.innerHTML = `<div class="vnc-wrap"><div class="vnc-stage"></div></div><div class="sftp-panel hidden">${sftpPanelMarkup()}</div><div class="session-bar"><span class="session-host-info">${ICONS.desktop}${escapeHtml(server.name)} · Windows 远程桌面</span><span class="grow"></span><button class="ghost-btn session-action" data-sftp title="打开 SFTP 文件传输">${ICONS.sftp}<span>SFTP</span></button><button class="ghost-btn session-action" data-vnc-fs title="全屏"><span>全屏</span></button><button class="ghost-btn session-action" data-vnc-reconnect title="重新连接远程桌面">${ICONS.reconnect}<span>重新连接</span></button></div>`;
    $('#content').appendChild(view);
    tab.view = view;
    const stage = $('.vnc-stage', view);
    // 每一轮都新建惰性通道 + RFB：noVNC 的 'disconnected' 状态不可逆
    // （_updateConnectionState 拒绝从 disconnected 转出），一旦某轮握手失败
    // 进入 disconnected，复用旧对象会让后续所有字节被静默丢弃。
    // 惰性通道构造时未 arm，new RFB 只是把它当占位，不会提前触发 _fail。
    const lazyChannel = createVncLazyChannel(tab);
    tab._lazyChannel = lazyChannel;
    const rfb = new RFB(stage, lazyChannel, { shared: false });
    rfb.scaleViewport = true;
    rfb.resizeSession = false;
    // Windows 端 TightVNC/UltraVNC 可能下发全透明光标（不画光标），
    // 开启 showDotCursor 作为兜底：透明光标时显示一个小圆点，避免鼠标"消失"。
    rfb.showDotCursor = true;
    const vnc = { rfb };
    tab.vnc = vnc;
    const wireEvents = () => {
      rfb.addEventListener('connect', () => { tab.connected = true; renderTabs(); });
      rfb.addEventListener('disconnect', (event) => {
        tab.connected = false;
        renderTabs();
        // 自动重连必须走 reconnectTab 而非 scheduleReconnect：noVNC 的
        // 'disconnected' 状态不可逆，scheduleReconnect 会经 connectTab 复用
        // 已断开的 tab.vnc.rfb，其 _socketOpen 无法把状态转回 connecting，
        // 握手字节被静默丢弃，导致永久 disconnected 并误报
        // "Disconnection timed out."。reconnectTab 先 disposeVnc 清空
        // tab.vnc，connectTab 才会重建全新 RFB 与惰性通道。
        if (!tab.manualClose && tab.reconnectAttempt < 6) reconnectTab(tab);
        const detail = event?.detail || {};
        if (detail.clean || tab.manualClose) return;
        const initState = rfb._rfbInitState || '';
        const scheme = rfb._rfbAuthScheme;
        let message = '远程桌面连接失败';
        if (initState === 'Authentication' && scheme === 16) {
          message = 'VNC 安全协商失败：该 TightVNC 服务端仅支持 DES 等 noVNC 未实现的认证方式。请在 Windows 端 VNC 服务设置中将 Security 改为 "None" 或 "VNCAuth" 后重试。';
        } else if (initState === 'Security' || initState === 'Authentication') {
          message = 'VNC 安全协商失败，请检查 Windows 端 VNC 服务的认证设置。';
        }
        notify(message, 'error');
      });
    };
    wireEvents();
    view.querySelectorAll('[data-vnc-reconnect]').forEach((button) => { button.onclick = () => reconnectTab(tab); });
    view.querySelectorAll('[data-vnc-fs]').forEach((button) => { button.onclick = () => { const target = view.closest('.main') || view; if (document.fullscreenElement) document.exitFullscreen?.(); else target.requestFullscreen?.(); }; });
    // Windows hosts have no SSH terminal, so the SFTP panel starts at the
    // configured Windows root (shown as "/" in the panel).
    const sftpReady = () => {
      if (server.sftpBridgeEnabled) return Promise.resolve('/');
      // No SFTP bridge configured: show a friendly hint instead of a broken
      // directory listing, and keep the panel open so the user can fix config.
      const panel = $('.sftp-panel', view);
      if (panel) { $('[data-files]', panel).innerHTML = '<div class="empty danger">尚未启用 SFTP 文件传输。请在“编辑服务器”里勾选“启用 SFTP 文件传输”，并填写 Windows 上 SFTP 服务的端口、根目录与凭据。</div>'; }
      notify('该 Windows 主机尚未启用 SFTP 文件传输', 'error');
      return Promise.resolve(null);
    };
    wireSftpPanel(tab, view, sftpReady);
    return view;
  }

  let rfbLoadReported = false;
  const reportRfbLoadError = (error) => {
    if (rfbLoadReported) return;
    rfbLoadReported = true;
    console.error('noVNC 模块加载失败:', error || 'unknown');
    const cause = (error && error.message) ? error.message : String(error || '未知错误');
    notify(`远程桌面组件加载失败：${cause}（请刷新页面；若刚发布过新版本，请强制刷新 Ctrl+Shift+R / ⌘+Shift+R，仍未恢复请查看浏览器控制台）`, 'error');
  };
  window.addEventListener('nexterm-rfb-load-failed', (event) => {
    const message = event?.detail?.message || 'RFB 构造函数不可用（模块可能未加载）';
    reportRfbLoadError(new Error(message));
  });
  function ensureRfbReady(tab, server, callback) {
    if (typeof window.RFB === 'function') return callback();
    const start = Date.now();
    const timer = setInterval(() => {
      if (typeof window.RFB === 'function') { clearInterval(timer); callback(); }
      else if (tab.manualClose || !state.tabs.has(tab.id) || Date.now() - start > 10000) { clearInterval(timer); reportRfbLoadError(new Error('noVNC 模块在 10 秒内未就绪（可能被旧版缓存或网络中断阻塞）')); }
    }, 100);
  }
  function connectVncTab(tab, server) {
    ensureRfbReady(tab, server, () => {
    if (!tab.view || !tab.vnc) createTabView(tab);
    const vnc = tab.vnc;
    if (!vnc || !vnc.rfb) return;
    const rfb = vnc.rfb;
    // 清理上一轮未收尾的 WebSocket：它若处于 CLOSING/CLOSED，惰性通道的
    // readyState 会暴露为 closed，导致 new RFB 的 _connect 抛出
    // "Cannot use already closed WebSocket/RTCDataChannel"。
    const staleSocket = tab.ws;
    if (staleSocket) {
      staleSocket.onopen = null; staleSocket.onmessage = null; staleSocket.onclose = null; staleSocket.onerror = null;
      try { staleSocket.close(); } catch { /* already closed */ }
      tab.ws = null;
    }
    const generation = ++tab.wsGeneration;
    const isCurrent = () => tab.wsGeneration === generation && !tab.manualClose;
    const attachSocket = (ws) => {
      if (!isCurrent()) { try { ws.close(); } catch { /* ignore */ } return; }
      const handle = (raw) => {
        if (!isCurrent()) return;
        if (typeof raw !== 'string' || raw.length > 512 * 1024) return;
        let message; try { message = JSON.parse(raw); } catch { return; }
        if (!message || message.type !== 'vnc-data' || typeof message.data !== 'string') return;
        let bytes;
        try { bytes = Uint8Array.from(atob(message.data), (char) => char.charCodeAt(0)); } catch { return; }
        const sock = rfb._sock;
        // 守卫：Websock 未初始化（_sQ 未分配）说明该 RFB 尚未真正接管
        // 通道（惰性通道未 arm 就被访问），直接忽略本帧。
        // 注意：握手期间 noVNC 会持续向发送队列写入协议帧（版本/安全/
        // 认证应答），_sQlen 常态非空，不能作为废弃判据。
        if (!sock || sock.readyState !== 'open' || !sock._sQ) return;
        try {
          // 通过 noVNC 自己的接收入口入队：它会处理队列压缩/扩容并触发
          // message handler。直接递增 _rQlen 会绕过这些逻辑，长时间运行
          // 后接收缓冲区会持续膨胀。
          sock._recvMessage({ data: bytes.buffer });
        } catch (pushError) {
          console.error('[nexterm-vnc] 推入 RFB 字节失败:', pushError);
        }
      };
      ws.binaryType = 'arraybuffer';
      let onWsClose;
      ws.onopen = () => {
        if (!isCurrent()) return;
        tab.reconnectAttempt = 0;
        // 此刻才把真实 ws 注入惰性通道：new RFB 构造时通道尚未 arm，
        // _connect 只是把它当占位、未 attach 到 Websock，因此 RFB 状态仍停在
        // connecting。
        tab._lazyChannel?._arm?.();
        tab._lazyChannel?.attach(ws);
        // 先通知服务端建立 VNC 会话，再推进 RFB 状态机。
        // _socketOpen → _negotiateProtocolVersion 会发客户端版本帧，
        // 若此时服务端尚未建立 VNC 会话，版本帧发到空管道会丢失。
        ws.send(JSON.stringify({ type: 'connect', kind: 'vnc', serverId: tab.serverId, sessionId: tab.id, tabName: tab.name || '' }));
        if (rfb._rfbConnectionState === 'connecting') {
          try { RFB.prototype._socketOpen.call(rfb); }
          catch (openError) { console.error('VNC 通道接管失败:', openError); notify('远程桌面通道初始化失败，请重新连接', 'error'); try { ws.close(); } catch { /* ignore */ } }
        }
      };
      ws.onmessage = (event) => {
        handle(String(event.data));
      };
      onWsClose = (event) => {
        if (!isCurrent()) return;
        tab.connected = false;
        renderTabs();
        if (event.code === 4401) { clearClientSession(); return; }
        if (event.code === 4000) { tab.reconnectBlocked = true; showSessionTakeoverDialog(tab); return; }
        if (!tab.manualClose) scheduleReconnect(tab, event.code === 4402);
      };
      ws.onclose = (event) => {
        tab._lazyChannel?._forwardClose?.(event);
        onWsClose(event);
      };
      ws.onerror = () => { /* onclose handles reconnection */ };
    };
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${protocol}://${location.host}/ws`);
      tab.ws = ws;
      attachSocket(ws);
    });
  }

  function sendResize(tab) { if (!tab.restoring && tab.ws?.readyState === WebSocket.OPEN && tab.terminal) tab.ws.send(JSON.stringify({ type:'resize', cols:tab.terminal.cols, rows:tab.terminal.rows })); }
  // Unified physics-based touch scroll engine for mobile terminals:
  // coalesces high-frequency touchmove events into one scroll update per frame,
  // applies frame-rate-independent inertial deceleration on touchend, and cleanly
  // handles both local scrollback and full-screen alternate-buffer TUIs (Codex/vim/less).
  function createTerminalTouchScroller({ element, getRowHeight, getScrollMode, onScrollLocal, onScrollWheel, onIntent, onDragEnd, nowFn = () => performance.now(), rafFn = (cb) => requestAnimationFrame(cb), cancelRafFn = (id) => cancelAnimationFrame(id) }) {
    const MOVE_THRESHOLD = 6;
    const VELOCITY_WINDOW_MS = 110;
    const MIN_MOMENTUM_VELOCITY = 0.14;
    const STOP_VELOCITY = 0.03;
    const MAX_VELOCITY = 6.5;
    let mode = 'idle'; // 'idle' | 'pending' | 'vertical' | 'horizontal'
    let startX = 0; let startY = 0;
    let lastX = 0; let lastY = 0;
    let lastMoveTime = 0;
    let pendingDelta = 0;
    let pixelRemainder = 0;
    let wheelRemainder = 0;
    let dragFrame = null;
    let momentumFrame = null;
    let momentumVelocity = 0;
    let momentumPrevTime = 0;
    let momentumMode = 'local';
    let samples = [];

    const cancelDragFrame = () => { if (dragFrame !== null) { cancelRafFn(dragFrame); dragFrame = null; } };
    const cancelMomentum = () => { if (momentumFrame !== null) { cancelRafFn(momentumFrame); momentumFrame = null; } momentumVelocity = 0; };

    const applyDelta = (delta, scrollMode) => {
      if (!Number.isFinite(delta) || delta === 0) return true;
      const rowHeight = Math.max(8, Number(getRowHeight()) || 16);
      if (scrollMode === 'local') {
        pixelRemainder += delta;
        const lines = Math.trunc(pixelRemainder / rowHeight);
        if (lines === 0) return onScrollLocal(0, delta) !== false;
        pixelRemainder -= lines * rowHeight;
        const moved = onScrollLocal(lines, delta);
        if (moved === false) { pixelRemainder = 0; return false; }
        return true;
      }
      if (scrollMode === 'wheel') {
        wheelRemainder += delta;
        const step = Math.max(12, rowHeight * 1.3);
        let ticks = 0;
        while (Math.abs(wheelRemainder) >= step && ticks < 8) {
          const dir = wheelRemainder > 0 ? 1 : -1;
          wheelRemainder -= dir * step;
          onScrollWheel(dir, rowHeight, lastX, lastY);
          ticks += 1;
        }
        return true;
      }
      return false;
    };

    const flushPending = () => {
      dragFrame = null;
      if (!pendingDelta) return;
      const delta = pendingDelta;
      pendingDelta = 0;
      const scrollMode = getScrollMode();
      onIntent?.(delta);
      applyDelta(delta, scrollMode);
    };

    const computeVelocity = (now) => {
      while (samples.length > 1 && now - samples[0].t > VELOCITY_WINDOW_MS) samples.shift();
      if (samples.length < 2) return 0;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = Math.max(8, last.t - first.t);
      return Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, (last.y - first.y) / dt));
    };

    const stepMomentum = (timestamp) => {
      momentumFrame = null;
      const now = Number.isFinite(timestamp) ? timestamp : nowFn();
      const dt = Math.min(32, Math.max(4, now - momentumPrevTime));
      momentumPrevTime = now;
      const friction = momentumMode === 'wheel' ? 0.90 : 0.952;
      momentumVelocity *= Math.pow(friction, dt / 16.667);
      if (Math.abs(momentumVelocity) < STOP_VELOCITY) {
        onDragEnd?.(momentumVelocity > 0);
        momentumVelocity = 0;
        return;
      }
      const delta = -momentumVelocity * dt;
      onIntent?.(delta);
      const currentMode = getScrollMode();
      if (currentMode === 'none' || !applyDelta(delta, currentMode)) {
        onDragEnd?.(delta < 0);
        momentumVelocity = 0;
        return;
      }
      momentumFrame = rafFn(stepMomentum);
    };

    const onTouchStart = (event) => {
      cancelMomentum();
      cancelDragFrame();
      pendingDelta = 0;
      if (!event.touches || event.touches.length !== 1) { mode = 'idle'; return; }
      const touch = event.touches[0];
      const now = nowFn();
      startX = lastX = Number(touch.clientX) || 0;
      startY = lastY = Number(touch.clientY) || 0;
      lastMoveTime = now;
      pixelRemainder = 0;
      wheelRemainder = 0;
      samples = [{ y: startY, t: now }];
      mode = 'pending';
    };

    const onTouchMove = (event) => {
      if (mode === 'idle' || mode === 'horizontal') return;
      if (!event.touches || event.touches.length !== 1) { mode = 'idle'; cancelDragFrame(); return; }
      const touch = event.touches[0];
      const x = Number(touch.clientX) || 0;
      const y = Number(touch.clientY) || 0;
      const now = nowFn();

      if (mode === 'pending') {
        event.stopImmediatePropagation();
        const totalDx = x - startX;
        const totalDy = y - startY;
        if (Math.hypot(totalDx, totalDy) < MOVE_THRESHOLD) return;
        if (Math.abs(totalDx) > Math.abs(totalDy) * 1.15) { mode = 'horizontal'; return; }
        mode = 'vertical';
        lastX = x; lastY = y; lastMoveTime = now;
        samples = [{ y: startY, t: samples[0]?.t || now }, { y, t: now }];
        event.preventDefault();
        pendingDelta += -(y - startY);
        if (dragFrame === null) dragFrame = rafFn(flushPending);
        return;
      }

      const stepY = y - lastY;
      lastX = x; lastY = y; lastMoveTime = now;
      event.preventDefault();
      event.stopImmediatePropagation();
      samples.push({ y, t: now });
      while (samples.length > 8 && now - samples[0].t > VELOCITY_WINDOW_MS) samples.shift();
      if (stepY !== 0) {
        pendingDelta += -stepY;
        if (dragFrame === null) dragFrame = rafFn(flushPending);
      }
    };

    const onTouchEnd = () => {
      if (mode !== 'vertical') { mode = 'idle'; cancelDragFrame(); pendingDelta = 0; return; }
      mode = 'idle';
      if (dragFrame !== null) { cancelDragFrame(); flushPending(); }
      const now = nowFn();
      const velocity = (now - lastMoveTime < 90) ? computeVelocity(now) : 0;
      const scrollMode = getScrollMode();
      if (scrollMode !== 'none' && Math.abs(velocity) >= MIN_MOMENTUM_VELOCITY) {
        momentumMode = scrollMode;
        momentumVelocity = velocity;
        momentumPrevTime = now;
        momentumFrame = rafFn(stepMomentum);
      } else {
        onDragEnd?.(velocity > 0);
      }
    };

    element.addEventListener('touchstart', onTouchStart, { capture:true, passive:true });
    element.addEventListener('touchmove', onTouchMove, { capture:true, passive:false });
    element.addEventListener('touchend', onTouchEnd, { capture:true, passive:true });
    element.addEventListener('touchcancel', onTouchEnd, { capture:true, passive:true });

    return {
      cancelMomentum,
      dispose() {
        cancelMomentum();
        cancelDragFrame();
        element.removeEventListener('touchstart', onTouchStart, { capture:true });
        element.removeEventListener('touchmove', onTouchMove, { capture:true });
        element.removeEventListener('touchend', onTouchEnd, { capture:true });
        element.removeEventListener('touchcancel', onTouchEnd, { capture:true });
      }
    };
  }
  function createTabView(tab) {
    const server = state.servers.find((item) => item.id === tab.serverId);
    if (tab.kind === 'vnc') return createVncTabView(tab, server);
    const view = document.createElement('div'); view.className = tab.id === state.activeTab ? 'session' : 'session hidden'; view.dataset.sessionId = tab.id; view.innerHTML = `<div class="terminal-wrap"><div class="terminal"></div><button type="button" class="terminal-scroll-bottom hidden" data-scroll-bottom aria-label="回到底部" title="回到底部">↓ 回到底部</button></div><div class="keybar" role="toolbar" aria-label="快捷按键"><button type="button" data-key="\u001b">ESC</button><button type="button" data-key="\t">TAB</button><button type="button" data-ctrl-toggle aria-pressed="false" title="切换 Ctrl 组合键">CTRL</button><button type="button" data-key="\u0003">^C</button><button type="button" data-key="\u0004">^D</button><span class="keybar-sep" aria-hidden="true"></span><button type="button" data-key="\u001b[A" aria-label="方向上">↑</button><button type="button" data-key="\u001b[B" aria-label="方向下">↓</button><button type="button" data-key="\u001b[D" aria-label="方向左">←</button><button type="button" data-key="\u001b[C" aria-label="方向右">→</button><span class="keybar-sep" aria-hidden="true"></span><button type="button" data-key="/">/</button><button type="button" data-key="-">-</button><button type="button" data-key="|">|</button><button type="button" data-key="~">~</button><button type="button" data-key="\u001b[5~">PgUp</button><button type="button" data-key="\u001b[6~">PgDn</button><span class="keybar-sep" aria-hidden="true"></span><button type="button" data-paste-btn title="粘贴剪贴板">粘贴</button><button type="button" data-font-delta="-1" aria-label="缩小终端字号">A-</button><button type="button" data-font-delta="1" aria-label="放大终端字号">A+</button></div><div class="session-bar"><span class="session-host-info">${escapeHtml(server.host)} · ${escapeHtml(server.username)}</span><span class="approval-badge hidden" role="button" tabindex="0" data-approval-history title="点击查看自动审批记录" aria-label="查看自动审批记录"></span><span class="grow"></span><button class="ghost-btn session-action" type="button" data-sftp title="打开 SFTP 文件管理">${ICONS.sftp}<span>SFTP</span></button><button class="ghost-btn session-action" type="button" data-reconnect title="重新连接 SSH 会话">${ICONS.reconnect}<span>重新连接</span></button></div><div class="sftp-panel hidden">${sftpPanelMarkup()}</div>`;
    $('#content').appendChild(view);
    tab.view = view;
    tab.ctrlArmed = false;
    const terminalElement = $('.terminal', view);
    const scrollBottomBtn = $('[data-scroll-bottom]', view);
    const ctrlToggleBtn = $('[data-ctrl-toggle]', view);
    const setCtrlArmed = (armed) => {
      tab.ctrlArmed = Boolean(armed);
      if (ctrlToggleBtn) {
        ctrlToggleBtn.classList.toggle('keybar-active', tab.ctrlArmed);
        ctrlToggleBtn.setAttribute('aria-pressed', String(tab.ctrlArmed));
      }
    };
    const updateScrollBottomButton = () => {
      if (!scrollBottomBtn || !tab.terminal) return;
      const buffer = tab.terminal.buffer?.active;
      const show = Boolean(buffer && buffer.type === 'normal' && Number(buffer.baseY || 0) > 0 && (Number(buffer.baseY) - Number(buffer.viewportY)) >= 2);
      scrollBottomBtn.classList.toggle('hidden', !show);
    };
    tab.terminal = window.Terminal ? new window.Terminal({ cursorBlink:true, scrollback:10000, allowProposedApi:true, customGlyphs:true, fontSize:effectiveTerminalFontSize(), fontFamily:'"SFMono-Regular",Consolas,"Liberation Mono","Noto Sans Mono CJK SC",monospace', rescaleOverlappingGlyphs:true, rightClickSelectsWord:false, macOptionClickForcesSelection:true, theme:{ background:'#0b1119', foreground:'#d8e4f0', cursor:'#66e3b4', selectionBackground:'#27536a' }, convertEol:false }) : null;
    if (tab.terminal) {
      if (window.Unicode11Addon?.Unicode11Addon) {
        try {
          tab.unicode11 = new window.Unicode11Addon.Unicode11Addon();
          tab.terminal.loadAddon(tab.unicode11);
          tab.terminal.unicode.activeVersion = '11';
        } catch {
          tab.unicode11 = null;
        }
      }
      tab.fit = window.FitAddon ? new window.FitAddon.FitAddon() : null;
      tab.fit && tab.terminal.loadAddon(tab.fit);
      tab.terminal.open(terminalElement);
      tab.terminal.attachCustomKeyEventHandler((event) => {
        watchTerminalScrollIntent(tab);
        if (event.type !== 'keydown') return true;
        const key = String(event.key || '').toLowerCase();
        const modifier = event.ctrlKey || event.metaKey;
        const plainCopy = (event.ctrlKey && event.shiftKey || event.metaKey && !event.ctrlKey) && key === 'c';
        const copySelection = modifier && key === 'c' && !event.shiftKey && !event.altKey && !!String(tab.terminal?.getSelection?.() || '');
        if (plainCopy || copySelection) { event.preventDefault(); event.stopPropagation(); void copyTerminalSelection(tab); return false; }
        if (modifier && key === 'v' && !event.altKey) {
          // Without async clipboard image support, let the native paste event inspect the clipboard data.
          if (typeof navigator.clipboard?.read !== 'function') return true;
          event.preventDefault();
          event.stopPropagation();
          void pasteClipboardToTerminal(tab);
          return false;
        }
        return true;
      });
      if (tab.id === state.activeTab) requestAnimationFrame(() => requestAnimationFrame(() => { if (!view.classList.contains('hidden')) { syncActiveTerminalRenderer(tab); fitTerminal(tab); sendResize(tab); scrollTerminalToBottom(tab, true); } }));
      tab.terminal.onData((rawData) => {
        if (tab.restoring) return;
        const mouseReport = isMouseReportInput(rawData);
        let data = rawData;
        if (!mouseReport && tab.ctrlArmed && typeof data === 'string' && data.length === 1) {
          const code = data.charCodeAt(0);
          if ((code >= 64 && code <= 95) || (code >= 97 && code <= 122)) data = String.fromCharCode(code & 0x1f);
          setCtrlArmed(false);
        }
        if (tab.ws?.readyState === WebSocket.OPEN) tab.ws.send(JSON.stringify({ type:'input', data:btoa(unescape(encodeURIComponent(data))) }));
        if (mouseReport) return;
        tab.followOutput = true;
        if (!terminalAtBottom(tab)) requestAnimationFrame(() => { if (tab.followOutput !== false && !terminalUserScrolling(tab)) { tab.terminal?.scrollToBottom?.(); tab.terminal?.refresh(0, Math.max(0, tab.terminal.rows - 1)); updateScrollBottomButton(); } });
      });
      // Legacy VT200/X10 mouse reporting (DEFAULT encoding without ?1006h) emits
      // raw single-byte sequences via onBinary instead of onData. Forward them
      // without UTF-8 re-encoding so high-column bytes (> 0x7f) stay intact.
      tab.terminal.onBinary?.((rawBinary) => {
        if (tab.restoring || !rawBinary) return;
        if (tab.ws?.readyState === WebSocket.OPEN) tab.ws.send(JSON.stringify({ type:'input', data:encodeBinaryBase64(rawBinary) }));
      });

      // Scrolling the scrollback has to win against the live tail, otherwise the
      // view snaps back down on the next output chunk and upward wheel/touch
      // motion looks completely dead.  That fight is decided here:
      // - xterm only marks the buffer as user-scrolled while the viewport sits
      //   above the live tail, so isUserScrolling is the authoritative signal
      //   that the reader is in control.  Every programmatic follow path checks
      //   it and stands down, which keeps Magic Mouse momentum flicks alive.
      // - The follow flag is re-derived from the live viewport instead of from
      //   wheel-event timing, because macOS momentum phases, coalesced events
      //   and deltaMode differences make delta-based heuristics unreliable.
      // - xterm hard-stops a negative scroll at the top of the scrollback.
      //   Magic Mouse momentum keeps firing after that stop, and the leftover
      //   events clamp the viewport back to the live tail - the "cannot scroll
      //   up on a Magic Mouse" symptom.  A capture listener absorbs momentum
      //   that has no scrollback left to consume and holds the position until
      //   the flick is over, so the next frame cannot drag the view back.
      // The whole block must stay inside the "if (tab.terminal) {" that opens on
      // the appendChild line: a stray brace there silently turned all of this
      // into dead code and upward scrolling looked completely dead again.
      const scrollState = { holdUntil:0, momentumPaused:false, pendingMomentum:0, momentumFrame:null };
      const scrollRowHeight = () => {
        const rendered = Number(tab.terminal?._core?._renderService?.dimensions?.css?.cell?.height);
        if (Number.isFinite(rendered) && rendered > 0) return rendered;
        const rows = Math.max(1, Number(tab.terminal?.rows || 1));
        const height = Number(terminalElement.clientHeight || 0);
        return height > 0 ? Math.max(1, height / rows) : 16;
      };
      const scrollHistoryByPixels = (pixels) => {
        const rowHeight = scrollRowHeight();
        scrollState.wheelRemainder = (scrollState.wheelRemainder || 0) + Number(pixels || 0);
        let lines = Math.trunc(scrollState.wheelRemainder / rowHeight);
        if (!lines) return 0;
        scrollState.wheelRemainder -= lines * rowHeight;
        const page = Math.max(1, Number(tab.terminal?.rows || 1));
        lines = Math.max(-page, Math.min(page, lines));
        tab.terminal?.scrollLines?.(lines);
        tab.followOutput = terminalAtBottom(tab);
        return lines;
      };
      const wheelPixels = (event) => {
        let pixels = Number(event.deltaY) || 0;
        if (event.deltaMode === 1) pixels *= scrollRowHeight();
        else if (event.deltaMode === 2) pixels *= scrollRowHeight() * Math.max(1, Number(tab.terminal?.rows || 1));
        return pixels;
      };
      // Only the normal buffer has reader-owned history.  The alternate buffer
      // belongs to the full-screen TUI: mouse-reporting TUIs (Codex, vim with
      // mouse=a) receive wheel mouse events from xterm, while non-mouse alt
      // apps (default vim, less, man) receive arrow keys via xterm's standard
      // Alternate Scroll Mode (!buffer.hasScrollback).
      const useLocalHistoryScroll = () => tab.terminal?.buffer?.active?.type === 'normal'
        && terminalUsesMouseReporting(tab) && terminalScrollbackAvailable(tab);
      // 切换主/备用缓冲区（例如进入或退出 vim/less/Codex）时强制整屏刷新，
      // 避免 WebGL 或 DOM 渲染层在退回主屏幕后残留旧帧像素。
      tab.terminal.buffer?.onBufferChange?.(() => {
        if (!tab.terminal || tab.restoring) return;
        tab.terminal.refresh(0, Math.max(0, tab.terminal.rows - 1));
        updateScrollBottomButton();
      });

      const scheduleMomentum = () => {
        if (scrollState.momentumFrame) return;
        scrollState.momentumFrame = requestAnimationFrame(() => {
          scrollState.momentumFrame = null;
          if (!scrollState.momentumPaused) { scrollState.pendingMomentum = 0; return; }
          const amount = Math.round(scrollState.pendingMomentum / 6);
          if (amount) { tab.terminal?.scrollLines?.(-amount); scrollState.pendingMomentum -= amount * 6; }
          if (scrollState.pendingMomentum && Number(tab.terminal?.buffer?.active?.baseY || 0) > 0) { scheduleMomentum(); return; }
          // The whole flick cannot be shown: keep the view where it is instead
          // of letting xterm re-clamp it to the tail on the next frame.
          if (scrollState.pendingMomentum && terminalAtBottom(tab)) tab.terminal?.scrollLines?.(-1);
          scrollState.pendingMomentum = 0;
          scrollState.holdUntil = Date.now() + 900;
        });
      };
      const syncTerminalFollowFromViewport = () => {
        updateScrollBottomButton();
        if (Date.now() < scrollState.holdUntil) return;
        const following = terminalAtBottom(tab);
        tab.followOutput = following;
        if (following && !tab.restoring && tab.id === state.activeTab && !terminalUserScrolling(tab)) tab.terminal?.scrollToBottom?.();
      };
      const attachViewportFollow = () => {
        const viewport = terminalElement.querySelector('.xterm-viewport'); if (!viewport || viewport._nextermFollowWired) return;
        viewport._nextermFollowWired = true;
        // xterm's own wheel handler lives on the .xterm element and bubbles up, so
        // a capture-phase listener on the wrapper runs first.  That is the only
        // reliable place to drop followOutput before xterm clamps the viewport
        // back to the live tail.
        viewport.addEventListener('scroll', syncTerminalFollowFromViewport, { passive:true });
        terminalElement.addEventListener('wheel', (event) => {
          if (!event.deltaY || event.ctrlKey) return;
          // A full-screen TUI owns the alternate buffer and its mouse protocol.
          // Let xterm forward the wheel to Codex instead of scrolling an empty
          // alternate-buffer scrollback. This applies in both directions: Codex
          // handles wheel-up and wheel-down itself.
          if (tab.terminal?.buffer?.active?.type === 'alternate') return;
          // Codex keeps mouse reporting enabled in its idle prompt. xterm then
          // forwards the wheel to the TUI instead of scrolling its own buffer,
          // so finished output cannot be read until Codex exits. When the
          // normal screen already has scrollback, the local history wins.
          if (useLocalHistoryScroll()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            noteTerminalScrollIntent(tab, event.deltaY);
            scrollHistoryByPixels(wheelPixels(event));
            return;
          }
          // A full-screen TUI (Codex) with mouse reporting enabled pins the
          // viewport to its live tail, so "already at the bottom" is the TUI's
          // normal idle state and a downward wheel tick means the reader is
          // not paging back into history: do not re-arm follow from it.
          if (event.deltaY > 0 && terminalUsesMouseReporting(tab) && !terminalScrollbackAvailable(tab)) return;
          // Scrolling back down to the live tail re-arms follow; anything else is
          // the reader taking control. macOS momentum keeps firing after the
          // gesture ends, so follow must not be re-derived from delta signs.
          tab.followOutput = event.deltaY > 0 && terminalAtBottom(tab);
          if (event.deltaY < 0 && terminalUsesMouseReporting(tab) && terminalScrollbackAvailable(tab) === false) {
            // No TUI and no main history: absorb.
            scrollState.momentumPaused = true;
            scrollState.pendingMomentum = event.deltaY;
            event.preventDefault();
            event.stopImmediatePropagation();
            scheduleMomentum();
          }
        }, { capture:true, passive:false });
      };
      if (!terminalElement._nextermHistoryTouchWired) {
        terminalElement._nextermHistoryTouchWired = true;
        tab.touchScroller = createTerminalTouchScroller({
          element: terminalElement,
          getRowHeight: scrollRowHeight,
          getScrollMode: () => {
            const activeBuffer = tab.terminal?.buffer?.active;
            if (!activeBuffer) return 'none';
            if (activeBuffer.type === 'alternate') return 'wheel';
            return Number(activeBuffer.baseY || 0) > 0 ? 'local' : 'none';
          },
          onScrollLocal: (lines, delta) => {
            const activeBuffer = tab.terminal?.buffer?.active;
            if (!activeBuffer) return false;
            const beforeY = Number(activeBuffer.viewportY || 0);
            const baseY = Number(activeBuffer.baseY || 0);
            if ((delta < 0 && beforeY <= 0) || (delta > 0 && beforeY >= baseY)) {
              tab.followOutput = terminalAtBottom(tab);
              updateScrollBottomButton();
              return false;
            }
            if (!lines) return true;
            const page = Math.max(1, Number(tab.terminal?.rows || 1));
            const clamped = Math.max(-page, Math.min(page, lines));
            tab.terminal?.scrollLines?.(clamped);
            tab.followOutput = terminalAtBottom(tab);
            updateScrollBottomButton();
            return true;
          },
          onScrollWheel: (dir, rowHeight, clientX, clientY) => {
            const target = terminalElement.querySelector('.xterm-screen') || terminalElement;
            try {
              target.dispatchEvent(new WheelEvent('wheel', { deltaY: dir * rowHeight, deltaMode: 0, bubbles: true, cancelable: true, clientX, clientY }));
            } catch { /* WheelEvent unavailable in non-browser environment */ }
          },
          onIntent: (delta) => { noteTerminalScrollIntent(tab, delta); },
          onDragEnd: () => {
            if (!terminalAtBottom(tab)) scrollState.holdUntil = Date.now() + 350;
            updateScrollBottomButton();
          }
        });
      }
      if (scrollBottomBtn) {
        scrollBottomBtn.onclick = () => {
          tab.touchScroller?.cancelMomentum?.();
          scrollState.holdUntil = 0;
          tab.followOutput = true;
          tab.terminal?.scrollToBottom?.();
          updateScrollBottomButton();
        };
      }
      attachViewportFollow();
      tab.terminal.onScroll(() => { attachViewportFollow(); syncTerminalFollowFromViewport(); });
      new MutationObserver(attachViewportFollow).observe(terminalElement, { childList:true, subtree:true });
      terminalElement.addEventListener('paste', async (event) => {
        const imageFile = [...(event.clipboardData?.files || [])].find((file) => CLIPBOARD_IMAGE_TYPE.test(file.type));
        if (imageFile) {
          event.preventDefault();
          event.stopImmediatePropagation();
          await pasteClipboardImage(tab, imageFile);
          return;
        }
        const text = event.clipboardData?.getData('text/plain') || '';
        if (!hasMultipleLines(text)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (await confirmMultilinePaste(text)) pasteIntoTerminal(tab, text);
      }, true);
      const resizeObserver = new ResizeObserver(() => { if (tab.id !== state.activeTab || view.classList.contains('hidden') || !terminalElement.offsetWidth || !terminalElement.offsetHeight) return; scheduleTerminalFit(tab); });
      resizeObserver.observe(terminalElement);
      terminalElement.parentElement && resizeObserver.observe(terminalElement.parentElement);
      tab.resizeObserver = resizeObserver;
      if (document.fonts?.ready) document.fonts.ready.then(() => { if (tab.id === state.activeTab) { clearTerminalTextureAtlas(tab); scheduleTerminalFit(tab); } });
    }
    view.querySelectorAll('.keybar button').forEach((button) => {
      // Prevent tapping keybar buttons from blurring xterm's hidden textarea,
      // which would cause the mobile virtual keyboard to flicker closed.
      button.addEventListener('mousedown', (event) => event.preventDefault());
    });
    if (ctrlToggleBtn) ctrlToggleBtn.onclick = () => { setCtrlArmed(!tab.ctrlArmed); };
    const pasteBtn = $('[data-paste-btn]', view);
    if (pasteBtn) pasteBtn.onclick = () => { if (!tab.restoring) void pasteClipboardToTerminal(tab); };
    view.querySelectorAll('[data-font-delta]').forEach((button) => {
      button.onclick = () => adjustMobileTerminalFontSize(Number(button.dataset.fontDelta) || 0);
    });
    view.querySelectorAll('[data-key]').forEach((button) => button.onclick = () => {
      if (tab.restoring) return;
      const value = button.dataset.key;
      if (tab.ctrlArmed) setCtrlArmed(false);
      if (tab.ws?.readyState === WebSocket.OPEN) tab.ws.send(JSON.stringify({ type:'input', data:btoa(unescape(encodeURIComponent(value))) }));
    });
    wireSftpPanel(tab, view, () => requestTabCwd(tab), { loadingText: '正在定位终端当前目录…' });
    view.querySelectorAll('[data-approval-history]').forEach((trigger) => {
      trigger.onclick = (event) => { event.stopPropagation(); openApprovalHistoryModal(tab); };
      trigger.onkeydown = (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          openApprovalHistoryModal(tab);
        }
      };
    });
    $('[data-reconnect]', view).onclick = () => reconnectTab(tab);
  }
  function uploadErrorMessage(xhr) {
    try { const body = xhr.responseType === 'json' ? xhr.response : JSON.parse(xhr.responseText || '{}'); return body?.error || '上传失败'; } catch { return '上传失败'; }
  }
  function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    if (seconds < 60) return `剩余 ${Math.max(1, Math.ceil(seconds))} 秒`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.ceil(seconds % 60);
    if (mins < 60) return `剩余 ${mins} 分 ${secs} 秒`;
    return `剩余 ${Math.floor(mins / 60)} 小时 ${mins % 60} 分`;
  }
  function setUploadStatus(view, { label, percent, detail, speed = '', stage = 'uploading', active = true, cancellable = false }) {
    const status = $('[data-upload-status]', view); if (!status) return;
    status.classList.toggle('hidden', !active); if (!active) return;
    status.dataset.stage = stage;
    $('[data-upload-label]', status).textContent = label;
    const speedNode = $('[data-upload-speed]', status);
    if (speedNode) speedNode.textContent = speed || '';
    $('[data-upload-percent]', status).textContent = `${Math.max(0, Math.min(100, percent))}%`;
    $('[data-upload-progress]', status).value = Math.max(0, Math.min(100, percent));
    $('[data-upload-detail]', status).textContent = detail || '';
    const cancel = $('[data-upload-cancel]', status); if (cancel) cancel.disabled = !cancellable;
  }
  function finishUpload(tab, view, input, message, type = 'info') {
    if (view.uploadHideTimer) clearTimeout(view.uploadHideTimer);
    const cancelled = type === 'cancelled';
    const stage = type === 'error' ? 'error' : cancelled ? 'cancelled' : 'done';
    setUploadStatus(view, { label: message, percent: type === 'error' || cancelled ? 0 : 100, speed: '', stage, detail: type === 'error' ? '请检查连接或重试。' : cancelled ? '本次上传未写入完整文件。' : '文件已写入远端目录。' });
    if (input) input.value = '';
    tab.upload = null;
    view.uploadHideTimer = setTimeout(() => setUploadStatus(view, { active: false }), 2800);
    notify(message, type === 'error' ? 'error' : 'info');
  }
  async function uploadSingleTextFile(tab, rootPath, fileName, content) {
    const form = new FormData();
    const file = new File([content], fileName, { type: 'text/plain;charset=utf-8' });
    form.append('file', file);
    form.append('path', sftpPath(rootPath));
    form.append('relativePath', fileName);
    const response = await fetch(`/api/servers/${tab.serverId}/files/upload`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: state.csrfToken ? { 'X-CSRF-Token': state.csrfToken } : {},
      body: form
    });
    if (response.status === 401) { clearClientSession(); throw new Error('登录已过期，请重新登录'); }
    let body = {};
    try { body = await response.json(); } catch { /* empty */ }
    if (!response.ok) throw new Error(body.error || '保存失败');
    return body;
  }
  async function startUploads(tab, files, view, input) {
    if (tab.upload?.active) { notify('已有文件正在上传，请先取消当前上传', 'error'); if (input) input.value = ''; return; }
    if (view.uploadHideTimer) { clearTimeout(view.uploadHideTimer); view.uploadHideTimer = null; }
    const rootPath = sftpPath(tab.sftpState?.path || $('.path-input', view).value);
    const isDirectoryPick = Boolean(input && input.hasAttribute('data-upload-directory'));
    const entries = files.map((item) => {
      const file = item && item.file instanceof File ? item.file : item;
      const presetRelative = item && typeof item.relativePath === 'string' ? item.relativePath : '';
      const baseName = String(file.name || '').replace(/[\/:*?"<>|]/g, '_') || 'file';
      const rawRelative = String(presetRelative || (isDirectoryPick ? file.webkitRelativePath : '') || '').replace(/\\/g, '/');
      const segments = rawRelative.split('/').filter((segment) => segment && segment !== '.' && segment !== '..');
      const relativePath = segments.length ? segments.join('/') : baseName;
      return { file, relativePath };
    });
    if (!entries.length) { if (input) input.value = ''; return; }
    // Warn before overwriting existing files/folders in the target directory.
    if (tab.sftpState && tab.sftpState.path === rootPath && Array.isArray(tab.sftpState.items) && tab.sftpState.items.length) {
      const existingNames = new Set(tab.sftpState.items.map((item) => item.name));
      const topNames = [...new Set(entries.map((entry) => entry.relativePath.split('/')[0]).filter(Boolean))];
      const conflicts = topNames.filter((name) => existingNames.has(name));
      if (conflicts.length) {
        const previewList = conflicts.slice(0, 8).join('\n') + (conflicts.length > 8 ? `\n… 其余 ${conflicts.length - 8} 项` : '');
        const confirmed = await openConfirmDialog({
          title: '目标目录存在同名项',
          message: `当前目录（${rootPath}）中已存在 ${conflicts.length} 个同名文件或文件夹，继续上传将覆盖同名文件。`,
          detail: previewList,
          confirmLabel: '覆盖并上传',
          tone: 'warning'
        });
        if (!confirmed) { if (input) input.value = ''; return; }
      }
    }
    const upload = { active: true, currentXhr: null, cancelled: false, index: 0, totalBytes: entries.reduce((sum, entry) => sum + entry.file.size, 0), sentBytes: 0, startedAt: Date.now() };
    tab.upload = upload;
    const cancelButton = $('[data-upload-cancel]', view);
    if (cancelButton) cancelButton.onclick = () => { if (tab.upload !== upload) return; upload.cancelled = true; cancelButton.disabled = true; upload.currentXhr?.abort(); };
    const sendNext = () => {
      if (tab.upload !== upload) return;
      if (upload.cancelled) { tab.upload = null; finishUpload(tab, view, input, '上传已取消', 'cancelled'); return; }
      const entry = entries[upload.index];
      if (!entry) {
        tab.upload = null;
        finishUpload(tab, view, input, `上传完成（${entries.length} 个文件）`);
        if (tab.sftpState?.path === rootPath) loadFiles(tab, rootPath, { pushHistory: false, preserveSelection: true });
        return;
      }
      const form = new FormData(); form.append('file', entry.file); form.append('path', rootPath); form.append('relativePath', entry.relativePath);
      const xhr = new XMLHttpRequest(); upload.currentXhr = xhr; xhr.timeout = 0; const fileNumber = upload.index + 1;
      const initialPercent = upload.totalBytes ? Math.min(99, Math.round((upload.sentBytes / upload.totalBytes) * 100)) : 0;
      setUploadStatus(view, { label: `上传 ${entry.relativePath}`, percent: initialPercent, speed: '', stage: 'uploading', detail: `${fileNumber} / ${entries.length} · ${formatSize(upload.sentBytes)} / ${formatSize(upload.totalBytes)}`, cancellable: true });
      xhr.open('POST', `/api/servers/${tab.serverId}/files/upload`); xhr.withCredentials = true; if (state.csrfToken) xhr.setRequestHeader('X-CSRF-Token', state.csrfToken); xhr.responseType = 'json';
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || tab.upload !== upload) return;
        const clampedLoaded = Math.min(entry.file.size, event.loaded);
        const loaded = upload.sentBytes + clampedLoaded;
        const rawPercent = upload.totalBytes ? Math.round((loaded / upload.totalBytes) * 100) : 0;
        const percent = Math.min(99, rawPercent);
        const transferringRemote = event.total > 0 && event.loaded >= event.total;
        const elapsedSec = Math.max(0.2, (Date.now() - upload.startedAt) / 1000);
        const speedBps = loaded / elapsedSec;
        const etaText = !transferringRemote && speedBps > 0 && upload.totalBytes > loaded ? formatEta((upload.totalBytes - loaded) / speedBps) : '';
        const speedLabel = !transferringRemote && speedBps > 0 ? `${formatSize(speedBps)}/s` : '';
        setUploadStatus(view, {
          label: transferringRemote ? `写入远端 ${entry.relativePath}` : `上传 ${entry.relativePath}`,
          percent,
          speed: speedLabel,
          stage: transferringRemote ? 'writing' : 'uploading',
          detail: transferringRemote
            ? `${fileNumber} / ${entries.length} · 已上传至服务，正在通过 SFTP 写入远端主机…`
            : `${fileNumber} / ${entries.length} · ${formatSize(loaded)} / ${formatSize(upload.totalBytes)}${etaText ? ` · ${etaText}` : ''}`,
          cancellable: true
        });
      };
      xhr.upload.onload = () => {
        if (tab.upload !== upload) return;
        const loaded = upload.sentBytes + entry.file.size;
        const percent = upload.totalBytes ? Math.min(99, Math.round((loaded / upload.totalBytes) * 100)) : 99;
        setUploadStatus(view, {
          label: `写入远端 ${entry.relativePath}`,
          percent,
          speed: '远端写入',
          stage: 'writing',
          detail: `${fileNumber} / ${entries.length} · 已上传至服务，正在通过 SFTP 写入远端主机…`,
          cancellable: true
        });
      };
      xhr.onload = () => { if (tab.upload !== upload) return; if (xhr.status === 401) { finishUpload(tab, view, input, '登录已过期，请重新登录', 'error'); logout(); return; } if (xhr.status >= 200 && xhr.status < 300) { upload.sentBytes += entry.file.size; upload.index += 1; sendNext(); } else { tab.upload = null; finishUpload(tab, view, input, uploadErrorMessage(xhr), 'error'); } };
      xhr.onerror = () => { if (tab.upload === upload) { tab.upload = null; finishUpload(tab, view, input, '上传失败，请检查网络连接', 'error'); } };
      xhr.onabort = () => { if (tab.upload !== upload) return; if (tab.manualClose) { tab.upload = null; if (input) input.value = ''; return; } if (upload.cancelled) { tab.upload = null; finishUpload(tab, view, input, '上传已取消', 'cancelled'); } else { tab.upload = null; finishUpload(tab, view, input, '上传已中止', 'error'); } };
      xhr.send(form);
    };
    sendNext();
  }
  function sftpPath(value) { const parts = String(value || '/').split('/').filter(Boolean); const out=[]; parts.forEach((part) => part === '..' ? out.pop() : part !== '.' && out.push(part)); return '/' + out.join('/'); }
  const SFTP_FILE_ICONS = {
    directory:'<path d="M3.5 6.5h6l2 2h9v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M2.5 10.5h18"/>',
    file:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5"/>',
    markdown:'<rect x="2.75" y="5" width="18.5" height="14" rx="2.25"/><path d="M6.25 15v-6l2.75 3 2.75-3v6M15.5 9v6m-2.25-2.25L15.5 15l2.25-2.25"/>',
    code:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5M9 12.5 6.75 15 9 17.5m6-5 2.25 2.5L15 17.5m-3.5.5 1.25-6"/>',
    terminal:'<rect x="2.75" y="4" width="18.5" height="16" rx="2.25"/><path d="m6.5 9 3 3-3 3m5.5 0h5"/>',
    config:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5M8 12.5h6m-6 3h8m-8 3h5"/>',
    image:'<rect x="3" y="4" width="18" height="16" rx="2.25"/><circle cx="8.25" cy="9" r="1.5"/><path d="m4.5 17 4.75-4.75 3.25 3.25 2.25-2.25L19.5 18"/>',
    archive:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5M10.5 5h2m-2 3h2m-2 3h2m-2 3h2m-2 3h2"/>',
    pdf:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5"/><text x="11" y="17.25" text-anchor="middle" class="sftp-icon-text">PDF</text>',
    sheet:'<rect x="3.25" y="3.25" width="17.5" height="17.5" rx="2"/><path d="M3.25 8.5h17.5M8.75 8.5v12.25m5.75-12.25v12.25M3.25 14.5h17.5"/>',
    database:'<ellipse cx="12" cy="5.75" rx="7.75" ry="3"/><path d="M4.25 5.75v6.25c0 1.65 3.47 3 7.75 3s7.75-1.35 7.75-3V5.75M4.25 12v6.25c0 1.65 3.47 3 7.75 3s7.75-1.35 7.75-3V12"/>',
    media:'<rect x="3" y="4" width="18" height="16" rx="2.25"/><path d="m10 8 6 4-6 4V8Z"/>',
    document:'<path d="M6 2.75h7l5 5V21H6a2 2 0 0 1-2-2V4.75a2 2 0 0 1 2-2Z"/><path d="M13 2.75v5h5M8 12h7m-7 3h7m-7 3h4"/>'
  };
  const SFTP_HIDDEN_BADGE = '<circle class="sftp-icon-badge-bg" cx="17.25" cy="17.25" r="5"/><path class="sftp-icon-badge" d="M13.65 17.25s1.3-2 3.6-2 3.6 2 3.6 2-1.3 2-3.6 2-3.6-2-3.6-2Z"/><path class="sftp-icon-badge" d="m14.15 14.15 6.2 6.2"/>';
  const SFTP_SYMLINK_BADGE = '<circle class="sftp-icon-badge-bg" cx="17.5" cy="17.5" r="4.8"/><path class="sftp-icon-badge" d="M15.4 19.6 19.4 15.6m-3 0h3v3"/>';
  const SFTP_RASTER_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif']);
  const SFTP_NON_TEXT_EXTS = new Set(['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'rar', '7z', 'zst', 'pdf', 'xls', 'xlsx', 'ods', 'doc', 'docx', 'odt', 'ppt', 'pptx', 'db', 'sqlite', 'sqlite3', 'mp3', 'wav', 'ogg', 'flac', 'm4a', 'mp4', 'webm', 'mov', 'avi', 'mkv', 'exe', 'dll', 'so', 'dylib', 'bin', 'dmg', 'iso', 'pkg', 'deb', 'rpm', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'class', 'jar', 'pyc', 'wasm', 'tif', 'tiff']);
  function sftpFilePresentation(item) {
    const name = String(item?.name || '');
    const directory = item?.type === 'd';
    const symlink = item?.type === 'l';
    const hidden = name.startsWith('.');
    if (directory) return { icon:'directory', kind:hidden ? 'hidden-directory' : 'directory', hidden, directory, symlink, previewKind:'none' };
    const lower = name.toLowerCase();
    const lastDot = lower.lastIndexOf('.');
    const extension = lastDot > 0 ? lower.slice(lastDot + 1) : '';
    const exactConfig = ['dockerfile', 'makefile', 'procfile', 'vagrantfile', 'gemfile', 'rakefile', '.env', '.gitignore', '.dockerignore', '.editorconfig', '.npmrc', '.prettierrc', '.eslintrc', '.bashrc', '.zshrc', '.profile', '.bash_profile'].includes(lower) || lower.startsWith('.env.');
    const groups = [
      ['markdown', ['md','markdown','mdx']],
      ['terminal', ['sh','bash','zsh','fish','ps1','bat','cmd']],
      ['code', ['js','jsx','mjs','cjs','ts','tsx','vue','svelte','html','htm','css','scss','sass','less','py','rb','php','java','c','h','cpp','hpp','cs','go','rs','swift','kt','kts','lua','r','dart','ex','exs','zig']],
      ['config', ['json','jsonc','yaml','yml','toml','ini','conf','cfg','xml','lock','properties','env','service','socket','timer','nginx','htaccess']],
      ['image', ['png','jpg','jpeg','gif','webp','svg','ico','bmp','avif','tif','tiff']],
      ['archive', ['zip','tar','gz','tgz','bz2','xz','rar','7z','zst']],
      ['pdf', ['pdf']],
      ['sheet', ['csv','tsv','xls','xlsx','ods']],
      ['database', ['sql','db','sqlite','sqlite3']],
      ['media', ['mp3','wav','ogg','flac','m4a','mp4','webm','mov','avi','mkv']],
      ['document', ['txt','log','rtf','doc','docx','odt','out','err','pid']]
    ];
    const match = groups.find(([, extensions]) => extensions.includes(extension));
    const detectedKind = exactConfig ? 'config' : (match?.[0] || (hidden ? 'hidden-file' : 'file'));
    const icon = detectedKind === 'hidden-file' ? 'file' : detectedKind;
    const previewKind = SFTP_RASTER_IMAGE_EXTS.has(extension) ? 'image' : (SFTP_NON_TEXT_EXTS.has(extension) ? 'none' : 'text');
    return { icon, kind: hidden && detectedKind === 'file' ? 'hidden-file' : detectedKind, hidden, directory, symlink, previewKind };
  }
  function sftpFileIcon(presentation) {
    const body = SFTP_FILE_ICONS[presentation.icon] || SFTP_FILE_ICONS.file;
    const badge = presentation.symlink ? SFTP_SYMLINK_BADGE : (presentation.hidden ? SFTP_HIDDEN_BADGE : '');
    return `<span class="sftp-file-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${body}${badge}</svg></span>`;
  }
  function sftpSkeletonMarkup(label = '正在加载目录…') {
    const rows = Array.from({ length: 6 }, (_, idx) => `<div class="sftp-skeleton-row"><span class="sftp-skel-box"></span><span class="sftp-skel-bar" style="width:${42 + ((idx * 13) % 36)}%"></span><span class="sftp-skel-meta"></span><span class="sftp-skel-meta"></span></div>`).join('');
    return `<div class="sftp-skeleton-wrap" aria-busy="true" aria-label="${escapeHtml(label)}"><div class="sftp-skeleton-label">${escapeHtml(label)}</div>${rows}</div>`;
  }
  function formatSftpTime(timestamp) {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const hhmm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    const sameYear = date.getFullYear() === now.getFullYear();
    const sameDay = sameYear && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
    if (sameDay) return `今天 ${hhmm}`;
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()) {
      return `昨天 ${hhmm}`;
    }
    if (sameYear) return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hhmm}`;
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hhmm}`;
  }
  function highlightSftpName(name, query) {
    const text = String(name || '');
    const q = String(query || '').trim();
    if (!q) return escapeHtml(text);
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return escapeHtml(text);
    return `${escapeHtml(text.slice(0, idx))}<mark class="sftp-match">${escapeHtml(text.slice(idx, idx + q.length))}</mark>${escapeHtml(text.slice(idx + q.length))}`;
  }
  function renderSftpBreadcrumbs(panel, pathStr) {
    const container = $('[data-breadcrumbs]', panel);
    if (!container) return;
    const normalized = sftpPath(pathStr);
    const parts = normalized.split('/').filter(Boolean);
    const crumbs = [`<button type="button" class="sftp-crumb${parts.length === 0 ? ' is-current' : ''}" data-crumb-path="/" title="根目录 /">/</button>`];
    let acc = '';
    parts.forEach((part, index) => {
      acc += `/${part}`;
      const isLast = index === parts.length - 1;
      crumbs.push(`<span class="sftp-crumb-sep" aria-hidden="true">›</span><button type="button" class="sftp-crumb${isLast ? ' is-current' : ''}" data-crumb-path="${escapeHtml(acc)}" title="${escapeHtml(acc)}">${escapeHtml(part)}</button>`);
    });
    container.innerHTML = crumbs.join('');
    requestAnimationFrame(() => { container.scrollLeft = container.scrollWidth; });
  }
  function syncSftpSortHeaders(panel) {
    if (!panel) return;
    panel.querySelectorAll('[data-sort]').forEach((btn) => {
      const active = btn.dataset.sort === sftpPrefs.sort.key;
      btn.classList.toggle('is-sorted', active);
      btn.dataset.dir = active ? sftpPrefs.sort.dir : '';
      const arrow = $('.sftp-sort-arrow', btn);
      if (arrow) arrow.textContent = active ? (sftpPrefs.sort.dir === 'asc' ? '▲' : '▼') : '';
    });
  }
  function syncSftpHistoryButtons(tab) {
    if (!tab?.view || !tab.sftpState) return;
    const panel = $('.sftp-panel', tab.view);
    const st = tab.sftpState;
    const backBtn = $('[data-back]', panel);
    const forwardBtn = $('[data-forward]', panel);
    const upBtn = $('[data-up]', panel);
    if (backBtn) backBtn.disabled = st.historyIndex <= 0;
    if (forwardBtn) forwardBtn.disabled = st.historyIndex < 0 || st.historyIndex >= st.history.length - 1;
    if (upBtn) upBtn.disabled = sftpPath(st.path) === '/';
  }
  async function downloadFile(tab, remotePath, filename, triggerButton, options = {}) {
    if (triggerButton) {
      triggerButton.disabled = true;
      triggerButton.classList.add('is-busy');
    }
    const downloadUrl = `/api/servers/${tab.serverId}/files/download?path=${encodeURIComponent(remotePath)}`;
    try {
      // Preflight checks auth, file stat and size limit so errors surface as a
      // toast, then let the browser stream the actual file straight to disk
      // instead of buffering multi-GB blobs in tab memory.
      const response = await fetch(`${downloadUrl}&check=1`, { credentials:'same-origin' });
      if (!response.ok) {
        let body = {};
        try { body = await response.json(); } catch { /* empty */ }
        if (response.status === 401) clearClientSession();
        throw new Error(body.error || '下载失败');
      }
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (!options.silentStart) notify(`开始下载 ${filename}`);
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      if (triggerButton) {
        triggerButton.disabled = false;
        triggerButton.classList.remove('is-busy');
      }
    }
  }
  async function renameSftpItem(tab, directory, item) {
    const currentDir = sftpPath(directory);
    const oldName = item.name;
    const nextName = await openInputDialog({
      title: item.type === 'd' ? '重命名目录' : '重命名文件',
      message: `原路径：${sftpPath(`${currentDir}/${oldName}`)}`,
      label: '新名称',
      value: oldName,
      placeholder: '输入新的名称',
      confirmLabel: '保存名称',
      selectStem: item.type !== 'd',
      validate: (val) => {
        if (val === '.' || val === '..' || val.includes('/') || val.includes('\\') || val.includes('\0')) return '名称不能包含斜杠或非法字符';
        if (val !== oldName && tab.sftpState?.items?.some((entry) => entry.name === val)) return '当前目录已存在同名项';
        return '';
      }
    });
    if (!nextName || nextName === oldName) return;
    try {
      await api(`/api/servers/${tab.serverId}/files/rename`, {
        method: 'POST',
        body: JSON.stringify({
          from: sftpPath(`${currentDir}/${oldName}`),
          to: sftpPath(`${currentDir}/${nextName}`)
        })
      });
      if (tab.sftpState?.selected?.has(oldName)) {
        tab.sftpState.selected.delete(oldName);
        tab.sftpState.selected.add(nextName);
      }
      notify(`已重命名为 ${nextName}`);
      loadFiles(tab, currentDir, { pushHistory: false, preserveSelection: true });
    } catch (error) {
      notify(error.message, 'error');
    }
  }
  async function deleteSftpItems(tab, directory, items) {
    const list = Array.isArray(items) ? items : [items];
    if (!list.length) return;
    const currentDir = sftpPath(directory);
    const dirCount = list.filter((entry) => entry.type === 'd').length;
    const single = list.length === 1 ? list[0] : null;
    const title = single ? (single.type === 'd' ? '删除目录？' : '删除文件？') : `删除选中的 ${list.length} 个项目？`;
    const message = single
      ? (single.type === 'd'
        ? `确认永久删除目录「${single.name}」吗？Linux 主机将递归清空并删除该目录内的全部文件，此操作无法撤销。`
        : `确认永久删除文件「${single.name}」吗？此操作无法撤销。`)
      : `确认永久删除以下 ${list.length} 个项目吗？${dirCount ? `其中包含 ${dirCount} 个目录（目录内所有内容将一并删除）。` : ''}此操作无法撤销。`;
    const detail = list.slice(0, 10).map((entry) => `${entry.type === 'd' ? '[目录] ' : ''}${sftpPath(`${currentDir}/${entry.name}`)}`).join('\n')
      + (list.length > 10 ? `\n… 其余 ${list.length - 10} 项` : '');
    const confirmed = await openConfirmDialog({
      title,
      message,
      detail,
      confirmLabel: '确认删除',
      tone: 'danger'
    });
    if (!confirmed) return;
    let deleted = 0;
    const failed = [];
    for (const entry of list) {
      try {
        await api(`/api/servers/${tab.serverId}/files?path=${encodeURIComponent(sftpPath(`${currentDir}/${entry.name}`))}`, { method: 'DELETE' });
        tab.sftpState?.selected?.delete(entry.name);
        deleted += 1;
      } catch (error) {
        failed.push(`${entry.name}: ${error.message}`);
      }
    }
    if (failed.length) {
      notify(`已删除 ${deleted} 项，${failed.length} 项失败：${failed[0]}`, 'error');
    } else {
      notify(single ? `已删除 ${single.name}` : `已删除 ${deleted} 个项目`);
    }
    loadFiles(tab, currentDir, { pushHistory: false, preserveSelection: true });
  }
  function openNewFileDialog(tab, directory) {
    const currentDir = sftpPath(directory);
    const previousFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal sftp-newfile-modal" role="dialog" aria-modal="true"><div class="modal-head"><h3>新建文本文件</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><form data-newfile-form><div class="modal-body dialog-body"><p class="dialog-message">保存位置：<code>${escapeHtml(currentDir)}</code></p><div class="field"><label>文件名称</label><input name="name" placeholder="例如：docker-compose.yml、.env、notes.txt" autocomplete="off" spellcheck="false" required /></div><div class="field"><label>初始内容 <small>（可留空创建空白文件）</small></label><textarea name="content" class="sftp-code-textarea" rows="8" placeholder="可在此直接输入文件内容，按 Ctrl/Cmd+S 快速保存…" spellcheck="false"></textarea></div><div class="error" data-newfile-error role="alert"></div></div><div class="modal-actions"><button type="button" class="secondary" data-close>取消</button><button type="submit" class="primary" data-newfile-submit>创建并保存</button></div></form></div>`;
    const form = $('[data-newfile-form]', backdrop);
    const nameInput = $('[name="name"]', form);
    const contentInput = $('[name="content"]', form);
    const errorBox = $('[data-newfile-error]', form);
    const submitBtn = $('[data-newfile-submit]', form);
    const close = () => {
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const onKeyDown = (event) => {
      const modals = document.querySelectorAll('.modal-backdrop');
      if (modals[modals.length - 1] !== backdrop) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      else if ((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 's') {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    backdrop.querySelectorAll('[data-close]').forEach((btn) => { btn.onclick = close; });
    backdrop.onclick = (event) => { if (event.target === backdrop) close(); };
    contentInput.onkeydown = (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = contentInput.selectionStart;
        const end = contentInput.selectionEnd;
        contentInput.value = `${contentInput.value.slice(0, start)}  ${contentInput.value.slice(end)}`;
        contentInput.selectionStart = contentInput.selectionEnd = start + 2;
      }
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      errorBox.textContent = '';
      const name = String(nameInput.value || '').trim();
      if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\') || name.includes('\0')) {
        errorBox.textContent = '文件名无效，不能包含斜杠或非法字符';
        nameInput.focus();
        return;
      }
      if (tab.sftpState?.path === currentDir && tab.sftpState.items.some((entry) => entry.name === name)) {
        const overwrite = await openConfirmDialog({ title: '覆盖同名文件？', message: `目录中已存在 ${name}，是否覆盖原文件内容？`, confirmLabel: '覆盖保存', tone: 'warning' });
        if (!overwrite) return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = '正在保存…';
      try {
        await uploadSingleTextFile(tab, currentDir, name, contentInput.value);
        close();
        notify(`已创建文件 ${name}`);
        loadFiles(tab, currentDir, { pushHistory: false });
      } catch (error) {
        errorBox.textContent = error.message || '创建文件失败';
        submitBtn.disabled = false;
        submitBtn.textContent = '创建并保存';
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);
    nameInput.focus();
  }
  const SFTP_TEXT_PREVIEW_LIMIT = 512 * 1024;
  const SFTP_IMAGE_PREVIEW_LIMIT = 6 * 1024 * 1024;
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.readAsDataURL(blob);
    });
  }
  async function openSftpPreviewModal(tab, item, remotePath) {
    const presentation = sftpFilePresentation(item);
    const parentDir = remotePath.split('/').slice(0, -1).join('/') || '/';
    const downloadUrl = `/api/servers/${tab.serverId}/files/download?path=${encodeURIComponent(remotePath)}`;
    const previousFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal sftp-preview-modal" role="dialog" aria-modal="true"><div class="modal-head sftp-preview-head"><div class="sftp-preview-title">${sftpFileIcon(presentation)}<div class="sftp-preview-title-text"><h3 title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</h3><small title="${escapeHtml(remotePath)}">${escapeHtml(remotePath)}</small></div></div><div class="sftp-preview-head-actions"><button type="button" class="secondary sftp-preview-btn hidden" data-preview-wrap>自动换行</button><button type="button" class="secondary sftp-preview-btn hidden" data-preview-copy>复制内容</button><button type="button" class="secondary sftp-preview-btn hidden" data-preview-edit>编辑</button><button type="button" class="secondary sftp-preview-btn" data-preview-download>下载</button><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div></div><div class="modal-body sftp-preview-body" data-preview-body><div class="sftp-preview-state">正在读取文件…</div></div><div class="modal-actions sftp-preview-foot" data-preview-foot><span class="sftp-preview-meta" data-preview-meta>${escapeHtml(formatSize(item.size))}${item.modifyTime ? ` · ${escapeHtml(new Date(item.modifyTime).toLocaleString())}` : ''}${item.permissions ? ` · ${escapeHtml(item.permissions)}` : ''}</span><div class="sftp-preview-edit-actions hidden" data-edit-actions><button type="button" class="secondary" data-edit-cancel>取消编辑</button><button type="button" class="primary" data-edit-save>保存修改 (Ctrl+S)</button></div></div></div>`;
    const bodyEl = $('[data-preview-body]', backdrop);
    const metaEl = $('[data-preview-meta]', backdrop);
    const wrapBtn = $('[data-preview-wrap]', backdrop);
    const copyBtn = $('[data-preview-copy]', backdrop);
    const editBtn = $('[data-preview-edit]', backdrop);
    const downloadBtn = $('[data-preview-download]', backdrop);
    const editActions = $('[data-edit-actions]', backdrop);
    const editCancelBtn = $('[data-edit-cancel]', backdrop);
    const editSaveBtn = $('[data-edit-save]', backdrop);
    let currentText = '';
    let isEditing = false;
    let isDirty = false;
    let wrapped = false;
    let saving = false;
    const renderCodeViewer = (text) => {
      const lines = text.split('\n');
      const lineNumbers = lines.map((_, idx) => `<span>${idx + 1}</span>`).join('');
      bodyEl.innerHTML = `<div class="sftp-code-viewer${wrapped ? ' is-wrapped' : ''}"><div class="sftp-code-gutter" aria-hidden="true">${lineNumbers}</div><pre class="sftp-code-content">${escapeHtml(text || '')}</pre></div>`;
      metaEl.textContent = `${lines.length} 行 · ${formatSize(new Blob([text]).size)}${item.permissions ? ` · ${item.permissions}` : ''}`;
    };
    const enterEditMode = () => {
      isEditing = true;
      isDirty = false;
      editBtn.classList.add('hidden');
      wrapBtn.classList.add('hidden');
      editActions.classList.remove('hidden');
      bodyEl.innerHTML = `<textarea class="sftp-code-editor" data-preview-editor spellcheck="false"></textarea>`;
      const editor = $('[data-preview-editor]', bodyEl);
      editor.value = currentText;
      const updateEditorMeta = () => {
        const lineCount = editor.value.split('\n').length;
        metaEl.textContent = `编辑中${isDirty ? '（未保存）' : ''} · ${lineCount} 行 · ${editor.value.length} 字符`;
      };
      updateEditorMeta();
      editor.oninput = () => { isDirty = editor.value !== currentText; updateEditorMeta(); };
      editor.onkeydown = (event) => {
        if (event.key === 'Tab') {
          event.preventDefault();
          const start = editor.selectionStart;
          const end = editor.selectionEnd;
          editor.value = `${editor.value.slice(0, start)}  ${editor.value.slice(end)}`;
          editor.selectionStart = editor.selectionEnd = start + 2;
          isDirty = editor.value !== currentText;
          updateEditorMeta();
        }
      };
      editor.focus();
    };
    const saveEdit = async () => {
      if (!isEditing || saving) return;
      const editor = $('[data-preview-editor]', bodyEl);
      if (!editor) return;
      saving = true;
      editSaveBtn.disabled = true;
      editSaveBtn.textContent = '正在保存…';
      try {
        await uploadSingleTextFile(tab, parentDir, item.name, editor.value);
        currentText = editor.value;
        isEditing = false;
        isDirty = false;
        editActions.classList.add('hidden');
        editBtn.classList.remove('hidden');
        wrapBtn.classList.remove('hidden');
        renderCodeViewer(currentText);
        notify(`已保存 ${item.name}`);
        if (tab.sftpState?.path === parentDir) loadFiles(tab, parentDir, { pushHistory: false, preserveSelection: true });
      } catch (error) {
        notify(error.message || '保存失败', 'error');
      } finally {
        saving = false;
        editSaveBtn.disabled = false;
        editSaveBtn.textContent = '保存修改 (Ctrl+S)';
      }
    };
    const close = async (force = false) => {
      if (!force && isEditing && isDirty) {
        const discard = await openConfirmDialog({ title: '放弃未保存的修改？', message: `文件「${item.name}」有尚未保存的更改，确认关闭吗？`, confirmLabel: '放弃修改', tone: 'warning' });
        if (!discard) return;
      }
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const onKeyDown = (event) => {
      const modals = document.querySelectorAll('.modal-backdrop');
      if (modals[modals.length - 1] !== backdrop) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        void close(false);
      } else if (isEditing && (event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 's') {
        event.preventDefault();
        void saveEdit();
      }
    };
    backdrop.querySelectorAll('[data-close]').forEach((btn) => { btn.onclick = () => { void close(false); }; });
    backdrop.onclick = (event) => { if (event.target === backdrop) void close(false); };
    downloadBtn.onclick = () => downloadFile(tab, remotePath, item.name, downloadBtn);
    wrapBtn.onclick = () => {
      wrapped = !wrapped;
      wrapBtn.classList.toggle('is-active', wrapped);
      $('.sftp-code-viewer', bodyEl)?.classList.toggle('is-wrapped', wrapped);
    };
    copyBtn.onclick = () => copyText(isEditing ? ($('[data-preview-editor]', bodyEl)?.value ?? currentText) : currentText, '文件内容已复制');
    editBtn.onclick = () => enterEditMode();
    editCancelBtn.onclick = async () => {
      if (isDirty) {
        const discard = await openConfirmDialog({ title: '取消编辑？', message: '未保存的更改将被丢弃。', confirmLabel: '放弃修改', tone: 'warning' });
        if (!discard) return;
      }
      isEditing = false;
      isDirty = false;
      editActions.classList.add('hidden');
      editBtn.classList.remove('hidden');
      wrapBtn.classList.remove('hidden');
      renderCodeViewer(currentText);
    };
    editSaveBtn.onclick = () => { void saveEdit(); };
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);

    const renderUnsupported = (reason) => {
      bodyEl.innerHTML = `<div class="sftp-preview-empty">${sftpFileIcon(presentation)}<strong>${escapeHtml(item.name)}</strong><p>${escapeHtml(reason)}</p><button type="button" class="primary" data-inline-download>下载到本地查看</button></div>`;
      $('[data-inline-download]', bodyEl).onclick = (e) => downloadFile(tab, remotePath, item.name, e.currentTarget);
    };
    try {
      const checkRes = await fetch(`${downloadUrl}&check=1`, { credentials: 'same-origin' });
      if (!checkRes.ok) {
        let body = {};
        try { body = await checkRes.json(); } catch { /* empty */ }
        if (checkRes.status === 401) clearClientSession();
        throw new Error(body.error || '无法读取文件信息');
      }
      const info = await checkRes.json();
      const fileSize = Number(info.size ?? item.size ?? 0);
      if (presentation.previewKind === 'image') {
        if (fileSize > SFTP_IMAGE_PREVIEW_LIMIT) {
          renderUnsupported(`图片大小为 ${formatSize(fileSize)}，超过 ${formatSize(SFTP_IMAGE_PREVIEW_LIMIT)} 在线预览限制，请直接下载查看。`);
          return;
        }
        const fileRes = await fetch(downloadUrl, { credentials: 'same-origin' });
        if (!fileRes.ok) throw new Error('图片加载失败');
        const blob = await fileRes.blob();
        const dataUrl = await blobToDataUrl(blob);
        if (!backdrop.isConnected) return;
        bodyEl.innerHTML = `<div class="sftp-image-stage"><img src="${dataUrl}" alt="${escapeHtml(item.name)}" /></div>`;
        const img = $('img', bodyEl);
        img.onload = () => {
          metaEl.textContent = `${img.naturalWidth} × ${img.naturalHeight} px · ${formatSize(fileSize)}${item.modifyTime ? ` · ${new Date(item.modifyTime).toLocaleString()}` : ''}`;
        };
        img.onclick = () => img.classList.toggle('is-actual');
        img.title = '点击切换适应窗口 / 原始尺寸';
        return;
      }
      if (presentation.previewKind === 'none') {
        renderUnsupported(`此类型文件（${formatSize(fileSize)}）暂不支持在线文本预览，可直接下载到本地打开。`);
        return;
      }
      if (fileSize > SFTP_TEXT_PREVIEW_LIMIT) {
        renderUnsupported(`文件大小为 ${formatSize(fileSize)}，超过 ${formatSize(SFTP_TEXT_PREVIEW_LIMIT)} 在线预览上限，请下载到本地查看。`);
        return;
      }
      const fileRes = await fetch(downloadUrl, { credentials: 'same-origin' });
      if (!fileRes.ok) throw new Error('文件内容读取失败');
      const buffer = await fileRes.arrayBuffer();
      if (!backdrop.isConnected) return;
      const sample = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8192));
      for (let i = 0; i < sample.length; i += 1) {
        if (sample[i] === 0) {
          renderUnsupported(`检测到二进制内容（${formatSize(fileSize)}），为避免乱码损坏文件，请直接下载到本地查看。`);
          return;
        }
      }
      currentText = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      wrapBtn.classList.remove('hidden');
      copyBtn.classList.remove('hidden');
      editBtn.classList.remove('hidden');
      renderCodeViewer(currentText);
    } catch (error) {
      if (!backdrop.isConnected) return;
      bodyEl.innerHTML = `<div class="sftp-preview-empty"><p class="danger">${escapeHtml(error.message || '读取失败')}</p></div>`;
    }
  }
  let activeSftpMenu = null;
  function dismissSftpContextMenu() {
    if (!activeSftpMenu) return;
    document.removeEventListener('pointerdown', activeSftpMenu.onOutside, true);
    document.removeEventListener('keydown', activeSftpMenu.onKeyDown, true);
    activeSftpMenu.node.remove();
    activeSftpMenu = null;
  }
  function openSftpItemMenu(tab, directory, item, anchorEl, clientPoint = null) {
    dismissSftpContextMenu();
    const currentDir = sftpPath(directory);
    const remotePath = sftpPath(`${currentDir}/${item.name}`);
    const presentation = sftpFilePresentation(item);
    const dir = presentation.directory;
    const menu = document.createElement('div');
    menu.className = 'tab-context-menu sftp-context-menu';
    menu.setAttribute('role', 'menu');
    const itemsHtml = [
      dir
        ? `<button type="button" data-sftp-menu="open"><span>打开目录</span><small>进入 ${escapeHtml(item.name)}</small></button>`
        : (presentation.symlink
          ? `<button type="button" data-sftp-menu="symlink"><span>打开 / 预览</span><small>尝试进入目录或预览文件</small></button>`
          : `<button type="button" data-sftp-menu="preview"><span>${presentation.previewKind === 'text' ? '预览 / 编辑' : '查看详情'}</span><small>${presentation.previewKind === 'text' ? '在线查看或修改文本' : '查看文件信息与预览'}</small></button>`),
      !dir ? `<button type="button" data-sftp-menu="download"><span>下载文件</span><small>${escapeHtml(formatSize(item.size))}</small></button>` : '',
      `<button type="button" data-sftp-menu="rename"><span>重命名</span><small>修改文件或目录名</small></button>`,
      `<button type="button" data-sftp-menu="copy"><span>复制完整路径</span><small>${escapeHtml(remotePath)}</small></button>`,
      `<div class="tab-menu-divider"></div>`,
      `<button type="button" class="danger" data-sftp-menu="delete"><span>删除</span><small>${dir ? '递归删除目录及内容' : '永久删除此文件'}</small></button>`
    ].filter(Boolean).join('');
    menu.innerHTML = itemsHtml;
    document.body.appendChild(menu);
    const rect = anchorEl?.getBoundingClientRect?.();
    const menuRect = menu.getBoundingClientRect();
    let left = clientPoint ? clientPoint.x : (rect ? rect.right - menuRect.width : 16);
    let top = clientPoint ? clientPoint.y : (rect ? rect.bottom + 6 : 16);
    left = Math.max(8, Math.min(left, window.innerWidth - menuRect.width - 8));
    if (top + menuRect.height > window.innerHeight - 8) {
      top = Math.max(8, (clientPoint ? clientPoint.y : (rect ? rect.top - 6 : window.innerHeight - 8)) - menuRect.height);
    }
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.querySelectorAll('[data-sftp-menu]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.sftpMenu;
        dismissSftpContextMenu();
        if (action === 'open') loadFiles(tab, remotePath);
        else if (action === 'symlink') void tryOpenSftpSymlink(tab, item, remotePath);
        else if (action === 'preview') void openSftpPreviewModal(tab, item, remotePath);
        else if (action === 'download') void downloadFile(tab, remotePath, item.name);
        else if (action === 'rename') void renameSftpItem(tab, currentDir, item);
        else if (action === 'copy') void copyText(remotePath, '完整路径已复制');
        else if (action === 'delete') void deleteSftpItems(tab, currentDir, [item]);
      };
    });
    const onOutside = (event) => { if (!menu.contains(event.target)) dismissSftpContextMenu(); };
    const onKeyDown = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismissSftpContextMenu(); } };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKeyDown, true);
    activeSftpMenu = { node: menu, onOutside, onKeyDown };
  }
  async function tryOpenSftpSymlink(tab, item, remotePath) {
    try {
      await api(`/api/servers/${tab.serverId}/files?path=${encodeURIComponent(remotePath)}`);
      loadFiles(tab, remotePath);
    } catch {
      void openSftpPreviewModal(tab, item, remotePath);
    }
  }
  function compareSftpItems(a, b) {
    const dirA = a.type === 'd' ? 0 : 1;
    const dirB = b.type === 'd' ? 0 : 1;
    if (dirA !== dirB) return dirA - dirB;
    const factor = sftpPrefs.sort.dir === 'desc' ? -1 : 1;
    if (sftpPrefs.sort.key === 'size') {
      const diff = Number(a.size || 0) - Number(b.size || 0);
      if (diff !== 0) return diff * factor;
    } else if (sftpPrefs.sort.key === 'modifyTime') {
      const diff = Number(a.modifyTime || 0) - Number(b.modifyTime || 0);
      if (diff !== 0) return diff * factor;
    }
    const nameDiff = SFTP_NAME_COLLATOR ? SFTP_NAME_COLLATOR.compare(String(a.name || ''), String(b.name || '')) : String(a.name || '').localeCompare(String(b.name || ''));
    return sftpPrefs.sort.key === 'name' ? nameDiff * factor : nameDiff;
  }
  function renderSftpFiles(tab) {
    if (!tab?.view || !tab.sftpState) return;
    const panel = $('.sftp-panel', tab.view);
    const filesEl = $('[data-files]', panel);
    const batchBar = $('[data-batch-bar]', panel);
    const batchSummary = $('[data-batch-summary]', panel);
    const selectAllInput = $('[data-select-all]', panel);
    const statsEl = $('[data-sftp-stats]', panel);
    const st = tab.sftpState;
    const target = sftpPath(st.path || '/');
    const query = String(st.filter || '').trim().toLowerCase();
    const allItems = Array.isArray(st.items) ? st.items : [];
    const hiddenTotal = allItems.filter((item) => String(item.name || '').startsWith('.')).length;
    const filtered = allItems
      .filter((item) => sftpPrefs.showHidden || !String(item.name || '').startsWith('.'))
      .filter((item) => !query || String(item.name || '').toLowerCase().includes(query))
      .sort(compareSftpItems);
    st.visibleItems = filtered;
    if (st.focusIndex >= filtered.length) st.focusIndex = filtered.length - 1;

    // Update batch selection bar & select-all checkbox state.
    const selectedVisibleCount = filtered.filter((item) => st.selected.has(item.name)).length;
    if (selectAllInput) {
      selectAllInput.disabled = filtered.length === 0;
      selectAllInput.checked = filtered.length > 0 && selectedVisibleCount === filtered.length;
      selectAllInput.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < filtered.length;
    }
    const selectedItems = allItems.filter((item) => st.selected.has(item.name));
    if (batchBar) {
      batchBar.classList.toggle('hidden', selectedItems.length === 0);
      if (selectedItems.length && batchSummary) {
        const selectedFiles = selectedItems.filter((item) => item.type !== 'd');
        const selectedBytes = selectedFiles.reduce((sum, item) => sum + Number(item.size || 0), 0);
        batchSummary.textContent = `已选 ${selectedItems.length} 项${selectedFiles.length ? ` · ${selectedFiles.length} 个文件（${formatSize(selectedBytes)}）` : ''}`;
      }
    }

    // Update footer summary stats.
    if (statsEl) {
      const dirCount = allItems.filter((item) => item.type === 'd').length;
      const fileItems = allItems.filter((item) => item.type !== 'd');
      const totalBytes = fileItems.reduce((sum, item) => sum + Number(item.size || 0), 0);
      const parts = [];
      if (query) parts.push(`筛选命中 ${filtered.length} / ${allItems.length} 项`);
      else parts.push(`${dirCount} 个文件夹 · ${fileItems.length} 个文件${fileItems.length ? ` · ${formatSize(totalBytes)}` : ''}`);
      if (!sftpPrefs.showHidden && hiddenTotal > 0) parts.push(`已隐藏 ${hiddenTotal} 个点文件`);
      statsEl.textContent = parts.join(' · ');
    }

    const rowHtml = [];
    if (target !== '/' && !query) {
      const parentPath = target.split('/').slice(0, -1).join('/') || '/';
      rowHtml.push(`<div class="file-row file-row-parent" data-parent-row title="返回上一级目录：${escapeHtml(parentPath)}"><span class="sftp-check-cell"></span><span class="file-name is-directory">${sftpFileIcon({ icon:'directory', kind:'directory', hidden:false, directory:true, symlink:false })}<span class="file-name-label">..</span><span class="sftp-parent-hint">返回上一级</span></span><span class="file-col-perm"></span><span class="file-meta align-right file-col-size">—</span><span class="file-meta file-col-time"></span><span class="file-actions"></span></div>`);
    }
    filtered.forEach((item, index) => {
      const presentation = sftpFilePresentation(item);
      const dir = presentation.directory;
      const sizeText = dir ? '—' : formatSize(item.size);
      const relTime = formatSftpTime(item.modifyTime);
      const fullTime = item.modifyTime ? new Date(item.modifyTime).toLocaleString() : '';
      const rawName = String(item.name || '');
      const nameEsc = escapeHtml(rawName);
      const nameMarkup = highlightSftpName(rawName, st.filter);
      const checked = st.selected.has(rawName);
      const focused = st.focusIndex === index;
      const perm = escapeHtml(item.permissions || '—');
      const mobileSub = `${dir ? '文件夹' : sizeText}${relTime !== '—' ? ` · ${relTime}` : ''}${item.permissions ? ` · ${item.permissions}` : ''}`;
      const previewBtn = !dir && presentation.previewKind !== 'none'
        ? `<button type="button" class="sftp-act-btn" data-preview="${nameEsc}" title="${presentation.previewKind === 'text' ? '预览 / 编辑' : '预览图片'} ${nameEsc}" aria-label="预览 ${nameEsc}">${SFTP_UI_ICONS.eye}</button>`
        : '';
      const downloadBtn = !dir
        ? `<button type="button" class="sftp-act-btn sftp-act-primary" data-download="${nameEsc}" title="下载 ${nameEsc}" aria-label="下载 ${nameEsc}">${SFTP_UI_ICONS.download}</button>`
        : '';
      rowHtml.push(`<div class="file-row file-kind-${presentation.kind}${presentation.hidden ? ' is-hidden' : ''}${checked ? ' is-selected' : ''}${focused ? ' is-focused' : ''}" data-row-index="${index}" data-item-name="${nameEsc}"><label class="sftp-check-cell"><input type="checkbox" data-row-check="${nameEsc}" ${checked ? 'checked' : ''} aria-label="选择 ${nameEsc}" /></label><div class="file-name-cell"><span class="file-name${dir || presentation.symlink ? ' is-directory' : ''}" data-file="${nameEsc}" data-dir="${dir}" data-symlink="${presentation.symlink}" title="${dir ? '打开目录：' : ''}${nameEsc}">${sftpFileIcon(presentation)}<span class="file-name-text"><span class="file-name-label">${nameMarkup}${presentation.symlink ? '<em class="sftp-symlink-tag">链接</em>' : ''}</span><span class="file-mobile-meta">${escapeHtml(mobileSub)}</span></span></span></div><span class="file-meta file-col-perm" title="POSIX 权限">${perm}</span><span class="file-meta align-right file-col-size">${escapeHtml(sizeText)}</span><span class="file-meta file-col-time" title="${escapeHtml(fullTime)}">${escapeHtml(relTime)}</span><span class="file-actions">${previewBtn}${downloadBtn}<button type="button" class="sftp-act-btn sftp-act-desktop" data-rename="${nameEsc}" title="重命名 ${nameEsc}" aria-label="重命名 ${nameEsc}">${SFTP_UI_ICONS.edit}</button><button type="button" class="sftp-act-btn sftp-act-desktop" data-copy-item="${nameEsc}" title="复制路径" aria-label="复制 ${nameEsc} 的路径">${SFTP_UI_ICONS.copy}</button><button type="button" class="sftp-act-btn sftp-act-desktop danger" data-delete="${nameEsc}" title="删除 ${nameEsc}" aria-label="删除 ${nameEsc}">${SFTP_UI_ICONS.trash}</button><button type="button" class="sftp-act-btn sftp-act-more" data-more="${nameEsc}" title="更多操作" aria-label="更多操作">${SFTP_UI_ICONS.more}</button></span></div>`);
    });

    if (!filtered.length) {
      if (query) {
        rowHtml.push(`<div class="sftp-empty-card"><strong>未找到匹配「${escapeHtml(st.filter)}」的文件</strong><p>可以尝试调整关键词，或清空当前目录筛选。</p><button type="button" class="secondary" data-empty-clear-filter>清空筛选</button></div>`);
      } else if (!sftpPrefs.showHidden && hiddenTotal > 0) {
        rowHtml.push(`<div class="sftp-empty-card"><strong>此目录仅包含 ${hiddenTotal} 个隐藏项</strong><p>当前已关闭显示以 “.” 开头的隐藏文件。</p><button type="button" class="secondary" data-empty-show-hidden>显示隐藏项</button></div>`);
      } else {
        rowHtml.push(`<div class="sftp-empty-card"><strong>目录为空</strong><p>将文件或文件夹拖拽到此处即可上传，也可以点击上方新建目录或文件。</p></div>`);
      }
    }
    filesEl.innerHTML = rowHtml.join('');

    const itemByName = new Map(filtered.map((item) => [item.name, item]));
    const parentRow = $('[data-parent-row]', filesEl);
    if (parentRow) {
      parentRow.onclick = () => loadFiles(tab, target.split('/').slice(0, -1).join('/') || '/');
    }
    const clearFilterEmptyBtn = $('[data-empty-clear-filter]', filesEl);
    if (clearFilterEmptyBtn) {
      clearFilterEmptyBtn.onclick = () => {
        const filterInput = $('[data-filter]', panel);
        if (filterInput) filterInput.value = '';
        $('[data-filter-clear]', panel)?.classList.add('hidden');
        st.filter = '';
        renderSftpFiles(tab);
      };
    }
    const showHiddenEmptyBtn = $('[data-empty-show-hidden]', filesEl);
    if (showHiddenEmptyBtn) {
      showHiddenEmptyBtn.onclick = () => {
        sftpPrefs.showHidden = true;
        saveSftpPrefs();
        const hiddenBtn = $('[data-toggle-hidden]', panel);
        if (hiddenBtn) {
          hiddenBtn.setAttribute('aria-pressed', 'true');
          hiddenBtn.classList.add('is-active');
          hiddenBtn.innerHTML = `${SFTP_UI_ICONS.eye}<span>隐藏项</span>`;
        }
        renderSftpFiles(tab);
      };
    }

    filesEl.querySelectorAll('.file-row[data-item-name]').forEach((row) => {
      const name = row.dataset.itemName;
      const rowIndex = Number(row.dataset.rowIndex);
      const item = itemByName.get(name);
      if (!item) return;
      row.onclick = (event) => {
        if (event.target.closest('button, input, label, [data-file]')) return;
        st.focusIndex = rowIndex;
        if (event.shiftKey && st.anchorName) {
          const anchorIdx = filtered.findIndex((entry) => entry.name === st.anchorName);
          if (anchorIdx >= 0) {
            const [start, end] = anchorIdx < rowIndex ? [anchorIdx, rowIndex] : [rowIndex, anchorIdx];
            for (let i = start; i <= end; i += 1) st.selected.add(filtered[i].name);
            renderSftpFiles(tab);
            return;
          }
        }
        st.anchorName = name;
        filesEl.querySelectorAll('.file-row.is-focused').forEach((n) => n.classList.remove('is-focused'));
        row.classList.add('is-focused');
      };
      row.ondblclick = (event) => {
        if (event.target.closest('button, input, label')) return;
        const remotePath = sftpPath(`${target}/${name}`);
        if (item.type === 'd') loadFiles(tab, remotePath);
        else if (item.type === 'l') void tryOpenSftpSymlink(tab, item, remotePath);
        else void openSftpPreviewModal(tab, item, remotePath);
      };
      row.oncontextmenu = (event) => {
        event.preventDefault();
        openSftpItemMenu(tab, target, item, row, { x: event.clientX, y: event.clientY });
      };
    });

    filesEl.querySelectorAll('[data-row-check]').forEach((checkbox) => {
      checkbox.onclick = (event) => {
        event.stopPropagation();
        const name = checkbox.dataset.rowCheck;
        const idx = filtered.findIndex((entry) => entry.name === name);
        if (event.shiftKey && st.anchorName && idx >= 0) {
          const anchorIdx = filtered.findIndex((entry) => entry.name === st.anchorName);
          if (anchorIdx >= 0) {
            const [start, end] = anchorIdx < idx ? [anchorIdx, idx] : [idx, anchorIdx];
            for (let i = start; i <= end; i += 1) {
              if (checkbox.checked) st.selected.add(filtered[i].name);
              else st.selected.delete(filtered[i].name);
            }
            renderSftpFiles(tab);
            return;
          }
        }
        st.anchorName = name;
        if (checkbox.checked) st.selected.add(name);
        else st.selected.delete(name);
        renderSftpFiles(tab);
      };
    });

    filesEl.querySelectorAll('[data-file]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        const name = node.dataset.file;
        const item = itemByName.get(name);
        if (!item) return;
        const remotePath = sftpPath(`${target}/${name}`);
        if (item.type === 'd') {
          loadFiles(tab, remotePath);
        } else if (item.type === 'l') {
          void tryOpenSftpSymlink(tab, item, remotePath);
        } else {
          void openSftpPreviewModal(tab, item, remotePath);
        }
      };
    });
    filesEl.querySelectorAll('[data-preview]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        const item = itemByName.get(node.dataset.preview);
        if (item) void openSftpPreviewModal(tab, item, sftpPath(`${target}/${item.name}`));
      };
    });
    filesEl.querySelectorAll('[data-download]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        void downloadFile(tab, sftpPath(`${target}/${node.dataset.download}`), node.dataset.download, node);
      };
    });
    filesEl.querySelectorAll('[data-rename]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        const item = itemByName.get(node.dataset.rename);
        if (item) void renameSftpItem(tab, target, item);
      };
    });
    filesEl.querySelectorAll('[data-copy-item]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        void copyText(sftpPath(`${target}/${node.dataset.copyItem}`), '完整路径已复制');
      };
    });
    filesEl.querySelectorAll('[data-delete]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        const item = itemByName.get(node.dataset.delete);
        if (item) void deleteSftpItems(tab, target, [item]);
      };
    });
    filesEl.querySelectorAll('[data-more]').forEach((node) => {
      node.onclick = (event) => {
        event.stopPropagation();
        const item = itemByName.get(node.dataset.more);
        if (item) openSftpItemMenu(tab, target, item, node);
      };
    });
  }
  async function loadFiles(tab, directory, options = {}) {
    if (!tab?.view) return;
    const panel = $('.sftp-panel', tab.view);
    const pathInput = $('.path-input', panel);
    const filesEl = $('[data-files]', panel);
    const loadingBar = $('[data-sftp-loading]', panel);
    const refreshBtn = $('[data-refresh]', panel);
    const target = sftpPath(directory);
    if (!tab.sftpState) {
      tab.sftpState = { path: '/', lastTerminalCwd: '', initialized: false, items: [], visibleItems: [], filter: '', selected: new Set(), anchorName: '', focusIndex: -1, history: [], historyIndex: -1, loadSeq: 0, loading: false, error: '' };
    }
    const st = tab.sftpState;
    const previousPath = st.path;
    const switchingDir = !st.initialized || previousPath !== target;
    const seq = ++st.loadSeq;
    st.loading = true;
    st.error = '';
    dismissSftpContextMenu();
    if (pathInput) pathInput.value = target;
    renderSftpBreadcrumbs(panel, target);
    loadingBar?.classList.add('is-active');
    refreshBtn?.classList.add('is-spinning');
    if (switchingDir) {
      st.filter = '';
      const filterInput = $('[data-filter]', panel);
      if (filterInput) filterInput.value = '';
      $('[data-filter-clear]', panel)?.classList.add('hidden');
      st.selected.clear();
      st.anchorName = '';
      st.focusIndex = -1;
      filesEl.innerHTML = sftpSkeletonMarkup(`正在读取 ${target}…`);
    }
    try {
      const result = await api(`/api/servers/${tab.serverId}/files?path=${encodeURIComponent(target)}`);
      if (seq !== st.loadSeq || !tab.view?.isConnected) return;
      const resolvedPath = sftpPath(result.path || target);
      st.path = resolvedPath;
      st.initialized = true;
      st.items = Array.isArray(result.items) ? result.items : [];
      if (!options.preserveSelection) {
        st.selected.clear();
      } else {
        const validNames = new Set(st.items.map((item) => item.name));
        [...st.selected].forEach((name) => { if (!validNames.has(name)) st.selected.delete(name); });
      }
      if (options.pushHistory !== false) {
        if (st.historyIndex < 0 || st.history[st.historyIndex] !== resolvedPath) {
          st.history = st.history.slice(0, st.historyIndex + 1);
          st.history.push(resolvedPath);
          if (st.history.length > 50) st.history.shift();
          st.historyIndex = st.history.length - 1;
        }
      }
      if (pathInput) pathInput.value = resolvedPath;
      renderSftpBreadcrumbs(panel, resolvedPath);
      syncSftpHistoryButtons(tab);
      syncSftpCwdIndicator(tab);
      syncSftpSortHeaders(panel);
      renderSftpFiles(tab);
      if (switchingDir) {
        const listEl = $('[data-file-list]', panel);
        if (listEl) listEl.scrollTop = 0;
      }
    } catch (error) {
      if (seq !== st.loadSeq || !tab.view?.isConnected) return;
      st.error = error.message || '目录读取失败';
      const parentPath = target === '/' ? '/' : target.split('/').slice(0, -1).join('/') || '/';
      filesEl.innerHTML = `<div class="sftp-empty-card is-error"><strong>无法读取目录</strong><p>${escapeHtml(st.error)}</p><div class="sftp-empty-actions"><button type="button" class="secondary" data-error-retry>重试</button>${target !== '/' ? `<button type="button" class="secondary" data-error-parent>返回上一级</button>` : ''}<button type="button" class="secondary" data-error-root>回到根目录</button></div></div>`;
      $('[data-error-retry]', filesEl)?.addEventListener('click', () => loadFiles(tab, target, { pushHistory: false }));
      $('[data-error-parent]', filesEl)?.addEventListener('click', () => loadFiles(tab, parentPath));
      $('[data-error-root]', filesEl)?.addEventListener('click', () => loadFiles(tab, '/'));
      syncSftpHistoryButtons(tab);
      const statsEl = $('[data-sftp-stats]', panel);
      if (statsEl) statsEl.textContent = '目录读取失败';
    } finally {
      if (seq === st.loadSeq) {
        st.loading = false;
        loadingBar?.classList.remove('is-active');
        refreshBtn?.classList.remove('is-spinning');
      }
    }
  }
  function formatSize(size) { if (!size) return '0 B'; const units=['B','KB','MB','GB','TB']; let n=size, i=0; while(n>=1024&&i<units.length-1){n/=1024;i++;} return `${n.toFixed(i?1:0)} ${units[i]}`; }
  function attachModalDismiss(backdrop, { onClose = null, allowBackdropClick = true, canDismiss = null } = {}) {
    const previousFocus = document.activeElement;
    let closed = false;
    const close = ({ restoreFocus = true } = {}) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (typeof onClose === 'function') onClose();
      if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const isTopModal = () => {
      const all = document.querySelectorAll('.modal-backdrop');
      return all.length > 0 && all[all.length - 1] === backdrop;
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || !isTopModal()) return;
      if (typeof canDismiss === 'function' && !canDismiss('escape')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKeyDown, true);
    if (allowBackdropClick) {
      backdrop.addEventListener('click', (event) => {
        if (event.target !== backdrop) return;
        if (typeof canDismiss === 'function' && !canDismiss('backdrop')) return;
        close();
      });
    }
    return close;
  }
  function renderUserHeader() { syncUserMenuContent(); applyUserPreferences(); }
  async function openAboutModal() {
    let version = String(state.systemStatus?.version || '未知');
    try { const result = await api('/api/version'); version = String(result.version || version); } catch (error) { notify(error.message, 'error'); return; }
    const hostName = String(state.systemStatus?.name || 'NexTerm Server');
    const roleLabel = state.user?.role === 'admin' ? '管理员' : (state.user?.role || '成员');
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal about-modal" role="dialog" aria-modal="true" aria-label="关于 NexTerm"><div class="modal-head"><h3>关于 NexTerm</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body about-body">${brandMark('about-mark')}<h4>NexTerm</h4><p class="about-tagline">Remote dev workspace</p><div class="about-version-pill"><span>当前版本</span><strong>v${escapeHtml(version)}</strong><button type="button" class="about-copy-btn" data-copy-version title="复制版本号" aria-label="复制版本号">复制</button></div><div class="about-info-grid"><div class="about-info-row"><span>部署主机</span><strong>${escapeHtml(hostName)}</strong></div><div class="about-info-row"><span>当前账户</span><strong>${escapeHtml(state.user?.username || '-')} · ${escapeHtml(roleLabel)}</strong></div><div class="about-info-row"><span>工作区状态</span><strong>${state.servers.length} 台服务器 · ${state.tabs.size} 个标签</strong></div><div class="about-info-row"><span>安全保护</span><strong class="${state.user?.totpEnabled ? 'is-safe' : 'is-warn'}">${state.user?.totpEnabled ? '2FA 双因素已启用' : '未启用双因素认证'}</strong></div></div><div class="about-actions"><button type="button" class="secondary" data-about-evolution>提交进化反馈</button><button type="button" class="primary" data-close>完成</button></div></div></div>`;
    document.body.appendChild(backdrop);
    const close = attachModalDismiss(backdrop);
    backdrop.querySelectorAll('[data-close]').forEach((button) => { button.onclick = () => close(); });
    $('[data-copy-version]', backdrop).onclick = () => copyText(version, `版本号 ${version} 已复制`);
    $('[data-about-evolution]', backdrop).onclick = () => { close({ restoreFocus: false }); openEvolutionModal(); };
  }
  const EVOLUTION_STATUS_LABELS = { pending:'待处理', fixed:'待你确认', verified:'已确认闭环', rejected:'未修复 / 不接受' };
  const evolutionStatusIcon = (status) => status === 'verified' ? '<span class="evolution-mark verified" title="已确认闭环">✔</span>' : status === 'fixed' ? '<span class="evolution-mark fixed" title="AI 已修复，待你确认">✓</span>' : status === 'rejected' ? '<span class="evolution-mark rejected" title="未修复或不接受">✕</span>' : '<span class="evolution-mark pending" title="待处理">•</span>';
  function openEvolutionModal() {
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal evolution-modal"><div class="modal-head"><h3>进化</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><p class="evolution-hint">每一行提交一条改进建议或一个 bug 描述，提交后保存在服务器数据库中；AI IDE 会在下次开发时读取并针对性优化。AI 标记「已修复」后记录会显示为「待你确认」，请点击「确认已修复」才算闭环；如果问题仍在，点「仍未修复」会退回待处理并累计次数。</p><form id="evolution-form"><div class="field"><label>改进建议 / bug 描述（每行一条）</label><textarea name="text" rows="4" data-evolution-input placeholder="每行一条，例如：&#10;终端在手机上无法滚动&#10;建议：服务器列表支持按名称搜索" maxlength="20000"></textarea></div><div class="evolution-form-foot"><span class="evolution-count" data-evolution-count>0 条</span><button class="primary evolution-submit" type="submit">提交</button></div><div class="error" data-evolution-error></div></form><div class="evolution-list-head"><h4>提交记录</h4><span class="evolution-list-tools"><span class="evolution-pager" data-evolution-pager></span><button class="secondary" type="button" data-evolution-refresh>刷新</button></span></div><div class="evolution-list" data-evolution-list><div class="empty">正在加载…</div></div></div></div>`;
    document.body.appendChild(backdrop);
    const list = $('[data-evolution-list]', backdrop); const form = $('#evolution-form', backdrop); const input = $('[data-evolution-input]', backdrop); const error = $('[data-evolution-error]', backdrop); const count = $('[data-evolution-count]', backdrop); const submit = $('.evolution-submit', form); const pager = $('[data-evolution-pager]', backdrop);
    const PAGE_SIZE = 10;
    let allItems = []; let page = 1; let expandedId = '';
    const lineCount = () => input.value.split('\n').map((line) => line.trim()).filter(Boolean).length;
    const updateCount = () => { count.textContent = `${lineCount()} 条`; };
    input.oninput = updateCount;
    // Sort: pending/fixed (needs attention) first, then by newest.
    const statusRank = (status) => status === 'pending' ? 0 : status === 'fixed' ? 1 : status === 'verified' ? 2 : 3;
    const sortedItems = () => [...allItems].sort((a, b) => {
      const rank = statusRank(a.status) - statusRank(b.status);
      if (rank !== 0) return rank;
      const ta = new Date(a.createdAt || 0).getTime(); const tb = new Date(b.createdAt || 0).getTime();
      return tb - ta;
    });
    const renderPager = () => {
      const total = allItems.length;
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      page = Math.min(Math.max(1, page), pages);
      if (total <= PAGE_SIZE) { pager.innerHTML = total ? `<span>共 ${total} 条</span>` : ''; return; }
      pager.innerHTML = `<button type="button" class="evolution-page" data-page-prev ${page === 1 ? 'disabled' : ''}>‹</button><span>第 ${page} / ${pages} 页 · 共 ${total} 条</span><button type="button" class="evolution-page" data-page-next ${page === pages ? 'disabled' : ''}>›</button>`;
      $('[data-page-prev]', backdrop).onclick = () => { page = Math.max(1, page - 1); renderPage(); };
      $('[data-page-next]', backdrop).onclick = () => { page = Math.min(pages, page + 1); renderPage(); };
    };
    const renderPage = () => {
      renderPager();
      if (!allItems.length) { list.innerHTML = '<div class="empty">还没有提交过建议或 bug 描述。</div>'; return; }
      const items = sortedItems();
      const start = (page - 1) * PAGE_SIZE;
      const slice = items.slice(start, start + PAGE_SIZE);
      list.innerHTML = slice.map((item) => {
        const expanded = item.id === expandedId;
        const reopenLabel = item.status === 'pending' && item.reopenCount > 0 ? ` · ${item.reopenCount} 次仍未修复` : '';
        const quickButtons = item.status === 'fixed'
          ? '<button class="primary evolution-confirm" type="button" data-evolution-verify="' + escapeHtml(item.id) + '" data-action="confirm">确认已修复</button><button class="secondary" type="button" data-evolution-verify="' + escapeHtml(item.id) + '" data-action="reopen">仍未修复</button>'
          : item.status === 'verified'
            ? '<button class="secondary" type="button" data-evolution-verify="' + escapeHtml(item.id) + '" data-action="reopen">重新打开</button>'
            : '';
        const statusOptions = ['pending', 'fixed', 'verified', 'rejected']
          .map((key) => `<option value="${key}"${item.status === key ? ' selected' : ''}>${escapeHtml(EVOLUTION_STATUS_LABELS[key])}</option>`)
          .join('');
        const statusControl = `<label class="evolution-status-control"><span>状态</span><select class="evolution-status-select" data-evolution-status-select="${escapeHtml(item.id)}" aria-label="修改状态">${statusOptions}</select></label>`;
        const actions = `<div class="evolution-actions">${quickButtons}${statusControl}</div>`;
        const meta = `<span class="evolution-kind ${escapeHtml(item.kind)}">${item.kind === 'bug' ? 'bug' : '建议'}</span><span>${escapeHtml(EVOLUTION_STATUS_LABELS[item.status] || '待处理')}${reopenLabel ? escapeHtml(reopenLabel) : ''}</span><span>${escapeHtml(new Date(item.createdAt).toLocaleString())}</span>`;
        const detail = `<div class="evolution-detail"><p class="evolution-item-text">${escapeHtml(item.text)}</p><div class="evolution-item-meta">${meta}${item.fixedVersion ? `<span>修复于 ${escapeHtml(item.fixedVersion)}</span>` : ''}${item.verifiedAt ? `<span>确认于 ${escapeHtml(new Date(item.verifiedAt).toLocaleString())}</span>` : ''}${item.note ? `<span class="evolution-note">${escapeHtml(item.note)}</span>` : ''}</div>${actions}</div>`;
        return `<div class="evolution-item ${escapeHtml(item.status)}${expanded ? ' expanded' : ''}" data-evolution-id="${escapeHtml(item.id)}">${evolutionStatusIcon(item.status)}<div class="evolution-item-main"><button type="button" class="evolution-summary" data-evolution-toggle="${escapeHtml(item.id)}"><span class="evolution-summary-text">${escapeHtml(item.text)}</span><span class="evolution-caret">${expanded ? '▾' : '▸'}</span></button>${expanded ? detail : `<div class="evolution-item-meta collapsed">${meta}</div>`}</div><button type="button" class="icon-btn evolution-delete" data-evolution-delete="${escapeHtml(item.id)}" title="删除记录" aria-label="删除记录">×</button></div>`;
      }).join('');
      list.querySelectorAll('[data-evolution-toggle]').forEach((button) => {
        button.onclick = () => { const target = button.dataset.evolutionToggle; expandedId = expandedId === target ? '' : target; renderPage(); };
      });
      list.querySelectorAll('[data-evolution-verify]').forEach((button) => {
        button.onclick = async () => {
          button.disabled = true;
          try {
            await api(`/api/evolutions/${encodeURIComponent(button.dataset.evolutionVerify)}/verify`, { method:'POST', body:JSON.stringify({ action:button.dataset.action }) });
            notify(button.dataset.action === 'reopen' ? '已退回待处理，AI IDE 下次开发会重新处理' : '已确认修复，该条记录闭环');
            await loadList();
          } catch (e) { notify(e.message, 'error'); button.disabled = false; }
        };
      });
      list.querySelectorAll('[data-evolution-status-select]').forEach((select) => {
        select.onchange = async () => {
          const itemId = select.dataset.evolutionStatusSelect;
          const nextStatus = select.value;
          select.disabled = true;
          try {
            await api(`/api/evolutions/${encodeURIComponent(itemId)}/status`, { method:'PATCH', body:JSON.stringify({ status: nextStatus }) });
            notify(`状态已更新为「${EVOLUTION_STATUS_LABELS[nextStatus] || nextStatus}」`);
            await loadList();
          } catch (e) { notify(e.message, 'error'); await loadList(); }
        };
      });
      list.querySelectorAll('[data-evolution-delete]').forEach((button) => {
        button.onclick = async (event) => {
          event.stopPropagation();
          const itemId = button.dataset.evolutionDelete;
          const record = allItems.find((entry) => entry.id === itemId);
          const preview = record ? String(record.text || '').slice(0, 120) : '';
          const confirmed = await openConfirmDialog({
            title: '删除进化记录？',
            message: '删除后该条目将从列表中永久移除，无法恢复。',
            detail: preview,
            confirmLabel: '确认删除',
            tone: 'warning'
          });
          if (!confirmed) return;
          button.disabled = true;
          try {
            await api(`/api/evolutions/${encodeURIComponent(itemId)}`, { method:'DELETE' });
            if (expandedId === itemId) expandedId = '';
            notify('已删除该条进化记录');
            await loadList();
          } catch (e) { notify(e.message, 'error'); button.disabled = false; }
        };
      });
    };
    const loadList = async () => {
      try { const result = await api('/api/evolutions'); allItems = Array.isArray(result?.items) ? result.items : []; updateEvolutionSummary(allItems); renderPage(); }
      catch (e) { list.innerHTML = `<div class="empty danger">${escapeHtml(e.message)}</div>`; }
    };
    form.onsubmit = async (event) => {
      event.preventDefault(); error.textContent = '';
      const text = input.value; if (!lineCount()) { error.textContent = '请至少输入一条建议或 bug 描述'; return; }
      submit.disabled = true;
      try {
        const result = await api('/api/evolutions', { method:'POST', body:JSON.stringify({ text }) });
        input.value = ''; updateCount();
        notify(`已提交 ${result?.count ?? 0} 条，AI IDE 将在下次开发时处理`);
        page = 1; await loadList();
      } catch (e) { error.textContent = e.message; }
      finally { submit.disabled = false; input.focus(); }
    };
    const close = attachModalDismiss(backdrop, { canDismiss: (reason) => reason !== 'backdrop' || !input.value.trim() });
    $('[data-evolution-refresh]', backdrop).onclick = () => loadList();
    backdrop.querySelectorAll('[data-close]').forEach((button) => button.onclick = () => close());
    updateCount(); loadList(); input.focus();
  }
  const APPROVAL_PRESETS = [
    { label:'TokenMeter 网关（本机 9080）', baseUrl:'https://127.0.0.1:9080/v1', model:'<在 TokenMeter 中绑定的模型>' },
    { label:'LM Studio（本机）', baseUrl:'http://127.0.0.1:1234/v1', model:'<LM Studio 已加载模型>' },
    { label:'Ollama（本机）', baseUrl:'http://127.0.0.1:11434/v1', model:'qwen2.5:7b' },
    { label:'vLLM', baseUrl:'http://127.0.0.1:8000/v1', model:'<vLLM 服务模型>' },
    { label:'OpenAI', baseUrl:'https://api.openai.com/v1', model:'gpt-4o-mini' }
  ];
  const APPROVAL_CHOICE_LABELS = { approve_once:'按 1（本次批准）', approve_always:'按 2（不再询问）', deny:'交回人工（建议拒绝）', unsafe:'交回人工（危险）', unknown:'交回人工（不确定）' };
  const APPROVAL_STOP_LABELS = {
    deny: '模型判定为「拒绝」，已停止并交回人工，请在终端自行选择',
    unsafe: '模型判定该操作为高危/危险，已停止并交回人工',
    unknown: '模型无法判断该操作是否安全，已停止并交回人工',
    model_error: '审批模型调用失败（网络/超时/返回无法解析），重试达到上限后已停止',
    no_model: '未配置可用的审批模型',
    rate_limited: '审批模型调用过于频繁，触发限流保护',
    upstream_failures: '审批模型连续多次调用失败，已进入冷却保护',
    key_no_effect: '连续自动按键后确认提示仍未消失，已停止自动审批并交回人工处理',
    write_failed: '向终端写入按键失败（终端可能已断开）',
    account_missing: '账户信息不可用，已停止自动审批',
    client_disabled: '已按你的操作关闭',
    stopped: '自动审批已停止'
  };
  const approvalStopLabel = (reason, message) => message || APPROVAL_STOP_LABELS[reason] || (reason ? `自动审批已停止（${reason}）` : '自动审批已停止');
  async function refreshApprovalModels() {
    try { const result = await api('/api/approval-models'); if (state.user) state.user.approvalModels = result.models || []; return result.models || []; }
    catch (error) { notify(error.message, 'error'); return []; }
  }
  function openApprovalSettings() {
    console.info('[NexTerm] build', CLIENT_BUILD_TAG);
    void (async () => {
      let models = await refreshApprovalModels();
      const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `<div class="modal approval-modal"><div class="modal-head"><h3>自动审批模型</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><p class="settings-note">终端里出现 Codex 等 CLI 的确认提示时，由这里配置的大模型判断该按 1、2 还是 3。兼容 OpenAI Chat Completions 协议的服务都可以用，例如 TokenMeter 网关、LM Studio、Ollama、vLLM、OpenAI。密钥只保存在服务端并加密，不会下发到浏览器。</p><div class="approval-default" data-approval-default></div><div class="approval-list" data-approval-list></div><div class="approval-editor" data-approval-editor></div></div><div class="modal-actions"><button type="button" class="secondary" data-close>关闭</button><button type="button" class="primary" data-add>添加模型</button></div></div>`;
      document.body.appendChild(backdrop);
      const list = $('[data-approval-list]', backdrop); const editor = $('[data-approval-editor]', backdrop); const defaultSlot = $('[data-approval-default]', backdrop);
      const closeEditor = () => { editor.innerHTML = ''; editor.dataset.editing = ''; };
      const renderList = () => {
        const currentDefault = state.user?.preferences?.approvalDefaultModelId || '';
        list.innerHTML = models.length ? models.map((model) => { const safeModelId = escapeHtml(model.id); return `<div class="approval-item${model.enabled === false ? ' disabled' : ''}${model.id === currentDefault ? ' is-default' : ''}" data-approval-item="${safeModelId}"><div class="approval-item-main"><strong>${escapeHtml(model.name)}${model.id === currentDefault ? ' <span class="approval-default-tag">（默认）</span>' : ''}</strong><small>${escapeHtml(maskApprovalSecrets(model.baseUrl))} · ${escapeHtml(maskApprovalSecrets(model.model))}</small><small>${model.hasKey ? `密钥已隐藏` : '未设置密钥'}${model.enabled === false ? ' · 已停用' : ''}</small></div><div class="approval-item-actions"><button type="button" class="secondary" data-default="${safeModelId}" data-is-default="${model.id === currentDefault ? '1' : '0'}">${model.id === currentDefault ? '取消默认' : '设为默认'}</button><button type="button" class="secondary" data-test="${safeModelId}">测试</button><button type="button" class="secondary" data-edit="${safeModelId}">编辑</button><button type="button" class="secondary danger" data-delete="${safeModelId}">删除</button></div><div class="approval-test-result" data-test-result="${safeModelId}"></div></div>`; }).join('') : '<div class="empty">还没有审批模型。点击「添加模型」接入 TokenMeter 或 LM Studio。</div>';
        renderDefault();
      };
      const renderDefault = () => {
        const current = state.user?.preferences?.approvalDefaultModelId || '';
        defaultSlot.innerHTML = models.length
          ? `<label class="approval-default-label">默认审批模型</label><div class="approval-default-status${current ? ' is-active' : ''}" data-approval-default-status></div><small>点击终端闪电图标时未单独指定模型的标签会使用这个默认模型。请在下方模型上点击「设为默认」。</small>${current ? '<button type="button" class="secondary" data-reset-default>恢复自动选择</button>' : ''}`
          : '';
        updateDefaultStatus(current, false);
      };
      const updateDefaultStatus = (modelId, changed) => {
        const status = $('[data-approval-default-status]', defaultSlot);
        if (!status) return;
        const model = models.find((m) => m.id === modelId);
        if (!modelId) { status.textContent = '当前为自动选择（列表中的第一个已启用模型）'; status.classList.remove('is-active'); return; }
        status.textContent = `当前默认：${maskApprovalSecrets(model ? model.name : modelId)}`;
        status.classList.add('is-active');
        if (changed) { status.classList.remove('just-set'); void status.offsetWidth; status.classList.add('just-set'); setTimeout(() => status.classList.remove('just-set'), 900); }
      };
      const syncDefaultMarks = (currentDefault) => {
        list.querySelectorAll('.approval-item').forEach((el) => {
          const id = el.dataset.approvalItem || '';
          const isDefault = id === currentDefault;
          el.classList.toggle('is-default', isDefault);
          const btn = el.querySelector('[data-default]');
          if (btn) { btn.textContent = isDefault ? '取消默认' : '设为默认'; btn.dataset.isDefault = isDefault ? '1' : '0'; if (btn.dataset.busy === '1') btn.textContent = isDefault ? '取消中…' : '设置中…'; }
          let tag = el.querySelector('.approval-default-tag');
          if (isDefault && !tag) {
            const strong = el.querySelector('.approval-item-main strong');
            if (strong) { const t = document.createElement('span'); t.className = 'approval-default-tag'; t.textContent = '（默认）'; strong.appendChild(t); }
          } else if (!isDefault && tag) { tag.remove(); }
        });
      };
      const setApprovalDefault = async (id, changed) => {
        const currentDefault = state.user?.preferences?.approvalDefaultModelId || '';
        syncDefaultMarks(currentDefault);
        updateDefaultStatus(currentDefault, false);
        renderDefault();
        if (changed) {
          const item = [...list.querySelectorAll('.approval-item.is-default')].find((el) => el.dataset.approvalItem === currentDefault) || null;
          const status = $('[data-approval-default-status]', defaultSlot);
          const model = models.find((m) => m.id === currentDefault);
          notify(currentDefault ? `默认审批模型已切换为「${model ? model.name : currentDefault}」` : '已恢复自动选择审批模型');
          if (item) { item.classList.add('just-set'); item.scrollIntoView({ block:'nearest', behavior:'smooth' }); setTimeout(() => item.classList.remove('just-set'), 900); }
          if (status) { status.classList.add('just-set'); setTimeout(() => status.classList.remove('just-set'), 900); }
        }
      };
      const changeDefault = async (id) => {
        if (!state.user) state.user = {};
        if (!state.user.preferences) state.user.preferences = {};
        const was = state.user.preferences.approvalDefaultModelId || '';
        try {
          const result = await api('/api/approval-models/default', { method:'PUT', body:JSON.stringify({ modelId:id }) });
          if (result.preferences) state.user.preferences = result.preferences;
          state.user.approvalModels = result.models || state.user.approvalModels;
          models = result.models || models;
          const now = state.user.preferences.approvalDefaultModelId || '';
          const changed = now !== was;
          if (changed) applyDefaultToOpenTabs(now);
          await setApprovalDefault(id, true);
          if (!changed) {
            const model = models.find((m) => m.id === now);
            notify(now ? `「${model ? model.name : now}」已是默认审批模型` : '当前已是自动选择');
          }
        } catch (e) { console.error('[approval-default] 设置默认失败', e); notify(e && e.message ? e.message : '设置默认审批模型失败', 'error'); }
      };
      const renderEditor = (model = null) => {
        editor.dataset.editing = model?.id || '';
        editor.innerHTML = `<form class="approval-form" data-approval-form><h4>${model ? '编辑模型' : '添加模型'}</h4><div class="field"><label>名称</label><input name="name" maxlength="64" required value="${escapeHtml(cleanApprovalField(model?.name))}" placeholder="例如：本机 LM Studio" /></div><div class="field"><label>Base URL</label><input name="baseUrl" required value="${escapeHtml(cleanApprovalField(model?.baseUrl))}" placeholder="http://127.0.0.1:1234/v1" /><small>通常以 /v1 结尾；TokenMeter 用 https://HOST:9080/v1</small></div><div class="field"><label>模型 ID</label><input name="model" maxlength="256" required value="${escapeHtml(cleanApprovalField(model?.model))}" placeholder="例如：qwen2.5-coder-7b" /></div><div class="field"><label>API Key${model?.hasKey ? '（留空保持不变）' : '（本地服务可留空）'}</label><input name="apiKey" type="password" autocomplete="off" value="" placeholder="${escapeHtml(model?.hasKey ? model.keyHint : 'sk-...')}" /></div><label class="approval-enabled"><input name="enabled" type="checkbox" ${model?.enabled === false ? '' : 'checked'} /><span>启用此模型</span></label><div class="approval-presets"><span>快速填充：</span>${APPROVAL_PRESETS.map((preset, index) => `<button type="button" class="secondary" data-preset="${index}">${escapeHtml(preset.label)}</button>`).join('')}</div><div class="error" data-editor-error></div><div class="modal-actions inline"><button type="button" class="secondary" data-editor-cancel>取消</button><button type="submit" class="primary">${model ? '保存修改' : '保存模型'}</button></div></form>`;
        editor.scrollIntoView({ block:'end', behavior:'smooth' });
        const form = $('[data-approval-form]', editor);
        backdrop.querySelectorAll('[data-preset]').forEach((button) => button.onclick = () => {
          const preset = APPROVAL_PRESETS[Number(button.dataset.preset)]; if (!preset) return;
          if (!form.baseUrl.value || /\/v1$/.test(form.baseUrl.value)) form.baseUrl.value = preset.baseUrl;
          if (!form.model.value) form.model.value = preset.model;
        });
        $('[data-editor-cancel]', editor).onclick = closeEditor;
        form.onsubmit = async (event) => {
          event.preventDefault();
          const error = $('[data-editor-error]', editor); error.textContent = '';
          const body = JSON.stringify({ name:form.name.value, baseUrl:form.baseUrl.value, model:form.model.value, enabled:form.enabled.checked, ...(form.apiKey.value ? { apiKey:form.apiKey.value } : {}) });
          const editing = editor.dataset.editing;
          try {
            const result = await api(editing ? `/api/approval-models/${editing}` : '/api/approval-models', { method: editing ? 'PUT' : 'POST', body });
            models = Array.isArray(result.models) ? result.models : [];
            if (!state.user) state.user = {};
            state.user.approvalModels = models;
            closeEditor(); renderList(); updateApprovalIndicators(); syncUserMenuContent(); notify(editing ? '审批模型已更新' : '审批模型已添加');
          } catch (e) { error.textContent = e.message; }
        };
      };
      const runDefaultToggle = async (button) => {
        const id = button.dataset.default;
        if (button.dataset.busy === '1') return;
        button.dataset.busy = '1';
        button.textContent = button.dataset.isDefault === '1' ? '取消中…' : '设置中…';
        const currentDefault = state.user?.preferences?.approvalDefaultModelId || '';
        try {
          await changeDefault(id === currentDefault ? '' : id);
        } catch (err) {
          console.error('[approval-default] 点击设为默认异常', err);
          notify('设置默认审批模型失败', 'error');
        } finally {
          delete button.dataset.busy;
          if (button.isConnected) syncDefaultMarks(state.user?.preferences?.approvalDefaultModelId || '');
        }
      };
      // Push the new default into open SSH terminals that follow the default
      // model without interrupting active approval or overwriting per-tab picks.
      const applyDefaultToOpenTabs = (id) => {
        state.tabs.forEach((tab) => {
          if (tab.kind !== 'ssh' || !tab.approvalEnabled) return;
          if (tab.approvalModelId) return;
          if (sendApprovalControl(tab, 'set_model', { modelId: '' })) {
            const label = id ? approvalModelLabel(id) : approvalModelLabel(defaultApprovalModelId());
            setTabApprovalStatus(tab, label ? `默认模型已切换 · ${label}` : '已跟随默认模型', 'info', 4000);
          }
        });
        persistSessions();
        updateApprovalIndicators();
      };
      list.onclick = async (event) => {
        const defaultButton = event.target.closest('[data-default]');
        if (defaultButton) { await runDefaultToggle(defaultButton); return; }
        const id = event.target.closest('[data-edit]')?.dataset.edit || event.target.closest('[data-delete]')?.dataset.delete || event.target.closest('[data-test]')?.dataset.test;
        if (!id) return;
        const model = models.find((item) => item.id === id);
        if (event.target.closest('[data-edit]')) { renderEditor(model); return; }
        if (event.target.closest('[data-delete]')) {
          const confirmed = await openConfirmDialog({
            title: '删除审批模型？',
            message: `确认删除「${model?.name || ''}」？删除后引用该模型的标签将自动切回默认或自动选择。`,
            confirmLabel: '确认删除',
            tone: 'danger'
          });
          if (!confirmed) return;
          try { const result = await api(`/api/approval-models/${id}`, { method:'DELETE' }); state.user.approvalModels = result.models || []; models = state.user.approvalModels; if (result.preferences) state.user.preferences = result.preferences; closeEditor(); renderList(); updateApprovalIndicators(); syncUserMenuContent(); notify('审批模型已删除'); }
          catch (e) { notify(e.message, 'error'); }
          return;
        }
        const slot = $(`[data-test-result="${id}"]`, list);
        if (slot) slot.innerHTML = '<span class="approval-testing">正在请求模型…</span>';
        try {
          const result = await api(`/api/approval-models/${id}/test`, { method:'POST', body:'{}' });
          if (slot) slot.innerHTML = result.ok
            ? `<span class="approval-ok">可用（${Number(result.latencyMs || 0)} ms）：${escapeHtml(APPROVAL_CHOICE_LABELS[result.decision?.choice] || result.decision?.choice || '')}${result.decision?.reason ? ` · ${escapeHtml(result.decision.reason)}` : ''}</span>`
            : `<span class="approval-fail">${escapeHtml(result.error || '测试失败')}</span>`;
        } catch (e) { if (slot) slot.innerHTML = `<span class="approval-fail">${escapeHtml(e.message)}</span>`; }
      };
      defaultSlot.onclick = async (event) => {
        if (event.target.closest('[data-reset-default]')) { await changeDefault(''); }
      };
      const closeApproval = attachModalDismiss(backdrop, { canDismiss: (reason) => reason !== 'backdrop' || !editor.innerHTML });
      backdrop.querySelectorAll('[data-close]').forEach((button) => button.onclick = () => closeApproval());
      $('[data-add]', backdrop).onclick = () => renderEditor();
      renderList();
    })();
  }
  // Upstream API keys can appear in the captured prompt block when a model is
  // configured with credentials embedded in its Base URL. Never echo them back
  // to the browser in the approval history.
  const APPROVAL_SECRET_MASK_RE = [
    /\bBearer\s+[A-Za-z0-9\-_.~+\/]+={0,2}/gi,
    /\b(?:sk|pk|gsk|tm|key|token)_[A-Za-z0-9]{8,}/g,
    /\b[A-Za-z0-9]{16,}(?:[+/][A-Za-z0-9]+)*(?:={0,2})\b/g,
    /[+\/]{2,}[A-Za-z0-9+/=]{16,}/g,
    /(?<=[?:=])\s*['"]?[A-Za-z0-9+/=_\-]{20,}['"]?/g,
    /[A-Za-z0-9+/=_\-]{16,}(:[A-Za-z0-9+/=_\-]+){2,}/g,
    /Bearer%20[A-Za-z0-9%\-_.~+]{8,}/gi,
    /\b(?:sk|pk|gsk|tm|key|token)%5F[A-Za-z0-9]{8,}/gi,
    /\b[A-Za-z0-9]{16,}(?:%2F[0-9A-Za-z]+)*\b/g,
    /%2F{2,}[0-9A-Za-z%]{16,}/g
  ];
  const maskApprovalSecrets = (text) => {
    const value = String(text || '');
    if (!value) return value;
    let masked = value;
    for (const pattern of APPROVAL_SECRET_MASK_RE) { pattern.lastIndex = 0; masked = masked.replace(pattern, '••••（已隐藏）'); }
    return masked;
  };
  // Values can arrive percent-encoded (legacy data or a paste from an address
  // bar). Decode for display/editing only; the save path re-validates.
  const cleanApprovalField = (value) => { try { return decodeURIComponent(String(value || '')); } catch { return String(value || ''); } };
  function openApprovalHistoryModal(targetTab = null) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const live = (targetTab && state.tabs.has(targetTab.id) ? state.tabs.get(targetTab.id) : null)
      || (state.activeTab ? state.tabs.get(state.activeTab) : null);
    const scopeSessionId = live ? live.id : '';
    const scopeSessionName = live ? (live.name || '') : '';
    const scopeHost = live ? (state.servers.find((item) => item.id === live.serverId)?.host || '') : '';
    const scopeLabel = scopeHost ? `${scopeSessionName || '当前标签'} · ${scopeHost}` : (scopeSessionName || '当前标签');
    const tabModelSection = live?.kind === 'ssh'
      ? `<div class="approval-tab-models"><h4>本标签审批模型</h4><div class="approval-tab-models-grid" data-history-model-picker>${renderTabApprovalModelOptions(live)}</div></div>`
      : '';
    backdrop.innerHTML = `<div class="modal approval-modal"><div class="modal-head"><h3>自动审批记录 · <small style="font-weight:500;color:var(--muted)">${escapeHtml(scopeLabel)}</small></h3><button type="button" class="secondary" data-tab-model-picker${live?.kind === 'ssh' ? '' : ' hidden'} title="为当前标签单独选择自动审批模型">本标签审批模型</button><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><div class="approval-history">${tabModelSection}<h4>最近一次停止</h4><div class="approval-history-list" data-history-stop><div class="empty">正在加载…</div></div><h4>高危人工处理</h4><div class="approval-history-list" data-history-high><div class="empty">正在加载…</div></div><h4>最近模型决定</h4><div class="approval-history-list" data-history-decisions><div class="empty">正在加载…</div></div></div></div><div class="modal-actions"><button type="button" class="secondary" data-close>关闭</button></div></div>`;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
    backdrop.querySelectorAll('[data-close]').forEach((button) => { button.onclick = close; });
    const escape = escapeHtml;
    let stopReason = live ? (live.approvalStopReason || '') : '';
    let stopMessage = live ? (live.approvalStopReasonMessage || '') : '';
    let stopModel = live ? approvalModelLabel(live.approvalModelId || defaultApprovalModelId()) : '';
    let stopRememberAll = Boolean(live?.approvalRememberAll);
    let liveEnabled = Boolean(live?.approvalEnabled);
    let modelChangedInModal = false;
    const stopHost = live ? (state.servers.find((item) => item.id === live.serverId)?.host || live.name || '') : '';

    const renderStopSection = () => {
      const stopSlot = $('[data-history-stop]', backdrop);
      if (!stopSlot) return;
      const stopLabel = approvalStopLabel(stopReason, stopMessage);
      stopSlot.innerHTML = live
        ? (liveEnabled
            ? `<div class="approval-history-item"><div class="approval-history-item-head"><span>${escape(stopHost)}</span><span class="risk-tag risk-low">运行中</span></div><small>自动审批当前已开启${stopModel ? `（${escape(maskApprovalSecrets(stopModel))}）` : ''}${stopRememberAll ? ' · 已记住同类操作' : ''}。</small></div>`
            : stopReason
              ? `<div class="approval-history-item"><div class="approval-history-item-head"><span>${escape(stopHost)}</span><span class="risk-tag risk-medium">已停止</span></div><small>${escape(stopLabel)}</small>${stopModel ? `<small>使用模型：${escape(maskApprovalSecrets(stopModel))}${stopRememberAll ? ' · 已记住同类操作' : ''}</small>` : ''}<div class="approval-history-actions"><button type="button" class="primary" data-rearm-approval>重新开启自动审批</button><button type="button" class="secondary" data-approval-settings>更换/配置模型</button></div></div>`
              : '<div class="empty">该标签尚未触发过自动审批停止。</div>')
        : '<div class="empty">当前没有已连接的终端标签。</div>';
      const rearmBtn = $('[data-rearm-approval]', stopSlot);
      if (rearmBtn) rearmBtn.onclick = () => { rearmTabApproval(live); close(); };
      const cfgBtn = $('[data-approval-settings]', stopSlot);
      if (cfgBtn) cfgBtn.onclick = () => { close(); openApprovalSettings(); };
    };

    const inlineModelPicker = $('[data-history-model-picker]', backdrop);
    const refreshInlineModelPicker = () => {
      if (inlineModelPicker && live && backdrop.isConnected) {
        inlineModelPicker.innerHTML = renderTabApprovalModelOptions(live);
      }
    };
    if (inlineModelPicker && live) {
      inlineModelPicker.addEventListener('click', (event) => {
        const button = event.target.closest('.approval-model-option');
        if (!button || button.disabled || button.classList.contains('disabled')) return;
        const picked = applyTabApprovalModel(live, button.dataset.modelId || '');
        if (!picked.ok) return;
        modelChangedInModal = true;
        stopModel = picked.label || '';
        refreshInlineModelPicker();
        renderStopSection();
      });
    }
    const modelPickerButton = $('[data-tab-model-picker]', backdrop);
    if (modelPickerButton && live) {
      modelPickerButton.onclick = (event) => {
        event.stopPropagation();
        openTabApprovalModelPicker(live, {
          onSelected: (picked) => {
            modelChangedInModal = true;
            stopModel = picked.label || '';
            refreshInlineModelPicker();
            renderStopSection();
          }
        });
      };
    }

    const fmtTime = (value) => { try { return new Date(value).toLocaleString(); } catch { return String(value || ''); } };
    const RISK_LABELS = { low:'低', medium:'中', high:'高', critical:'严重' };
    const choiceLabel = (choice, fallback = '') => APPROVAL_CHOICE_LABELS[choice] || fallback || choice || '—';
    const blockHtml = (block) => {
      const text = String(block || '').trim();
      if (!text) return '';
      return `<details class="approval-history-block"><summary>待确认内容</summary><pre>${escape(maskApprovalSecrets(text.slice(0, 1200)))}</pre></details>`;
    };
    void (async () => {
      if (live?.kind === 'ssh' && !(state.user?.approvalModels || []).length) {
        await refreshApprovalModels();
        refreshInlineModelPicker();
      }
      let result;
      const qs = new URLSearchParams();
      if (scopeSessionId) qs.set('sessionId', scopeSessionId);
      if (scopeSessionName && !scopeSessionId) qs.set('sessionName', scopeSessionName);
      const qsString = qs.toString();
      try { result = await api(`/api/approval-history${qsString ? `?${qsString}` : ''}`); } catch (e) { $('[data-history-high]', backdrop).innerHTML = `<div class="empty">${escape(e.message)}</div>`; $('[data-history-decisions]', backdrop).innerHTML = '<div class="empty">无记录</div>'; return; }
      if (live && live.kind === 'ssh') {
        try {
          const st = await requestApprovalState(live, 1500);
          if (st && st.action === 'state') {
            stopReason = st.stopReason || stopReason;
            stopMessage = st.message || stopMessage;
            stopRememberAll = Boolean(st.rememberAll);
            liveEnabled = st.enabled === true;
            if (!modelChangedInModal) {
              stopModel = st.modelName ? `${st.modelName} · ${st.model}` : (st.model || stopModel);
              if (st.followDefault === true) live.approvalModelId = '';
              else if (st.explicitModelId !== undefined) live.approvalModelId = String(st.explicitModelId || '');
              refreshInlineModelPicker();
            }
          }
        } catch { /* status fetch is best-effort */ }
      }
      renderStopSection();
      const highRisk = Array.isArray(result.highRisk) ? result.highRisk : [];
      $('[data-history-high]', backdrop).innerHTML = highRisk.length ? highRisk.map((entry) => {
        const risk = entry.risk ? `<span class="risk-tag risk-${escape(entry.risk)}">${escape(RISK_LABELS[entry.risk] || entry.risk)}</span>` : '';
        const model = entry.modelReason ? `<small>模型：${escape(maskApprovalSecrets(choiceLabel(entry.choice, entry.modelReason)))} · ${escape(maskApprovalSecrets(entry.modelReason))}</small>` : '';
        const human = entry.humanChoice
          ? `<small class="human-resolved">人工处理：${escape(entry.humanChoiceLabel || entry.humanChoice)}${entry.resolvedAt ? ` · ${escape(fmtTime(entry.resolvedAt))}` : ''}</small>`
          : `<small class="human-pending">人工处理：未记录${entry.resolvedAt ? ` · ${escape(fmtTime(entry.resolvedAt))}` : ''}</small>`;
        return `<div class="approval-history-item"><div class="approval-history-item-head"><span>${escape(fmtTime(entry.time))}</span>${risk}</div>${model}${human}${blockHtml(entry.block)}</div>`;
      }).join('') : '<div class="empty">暂无高危处理记录。遇到高危提示时会自动记录你的人工选择。</div>';
      const decisions = Array.isArray(result.decisions) ? result.decisions : [];
      $('[data-history-decisions]', backdrop).innerHTML = decisions.length ? decisions.map((item) => {
        const risk = item.risk ? `<span class="risk-tag risk-${escape(item.risk)}">${escape(RISK_LABELS[item.risk] || item.risk)}</span>` : '';
        const summary = item.type === 'approval.auto_key'
          ? `自动执行：${escape(maskApprovalSecrets(item.message || ''))}`
          : `模型决定：${escape(maskApprovalSecrets(choiceLabel(item.choice, item.reason)))}${item.reason ? ` · ${escape(maskApprovalSecrets(item.reason))}` : ''}`;
        return `<div class="approval-history-item"><div class="approval-history-item-head"><span>${escape(fmtTime(item.time))}</span>${risk}</div><small>${summary}</small>${blockHtml(item.promptBlock)}</div>`;
      }).join('') : '<div class="empty">暂无模型决定记录。</div>';
    })();
  }
  function openSettingsModal({ focusSection = '' } = {}) {
    const preferences = state.user?.preferences || {};
    const models = Array.isArray(state.user?.approvalModels) ? state.user.approvalModels : [];
    const enabledModels = models.filter((item) => item.enabled !== false);
    const defaultModel = models.find((item) => item.id === (preferences.approvalDefaultModelId || '') && item.enabled !== false) || enabledModels[0] || null;
    const currentSize = Math.max(11, Math.min(24, Number(preferences.terminalFontSize || 13)));
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<form class="modal settings-modal" id="profile-settings" role="dialog" aria-modal="true" aria-label="个人设置"><div class="modal-head"><h3>个人设置</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><div class="settings-grid"><section class="settings-card${focusSection === 'avatar' ? ' is-highlighted' : ''}" data-settings-avatar-section><div class="settings-card-head"><h4>头像</h4><span class="settings-hint-pill">支持拖拽或滚轮缩放</span></div><div class="avatar-editor"><div class="avatar-dropzone" data-avatar-dropzone><div class="avatar-stage"><canvas width="256" height="256" data-avatar-canvas></canvas><span class="avatar-guide-ring" aria-hidden="true"></span></div><span class="avatar-drop-hint" aria-hidden="true">松开即可载入头像</span></div><div class="avatar-editor-actions"><label class="secondary file-picker-btn"><span>选择图片</span><input type="file" class="sr-file-input" accept="image/png,image/jpeg,image/webp" data-avatar-file /></label><button class="secondary" type="button" data-avatar-reset>重置位置</button><button class="secondary danger" type="button" data-avatar-remove>移除头像</button></div><div class="field avatar-zoom-field"><label><span>缩放比例</span><strong data-avatar-zoom-val>1.00×</strong></label><div class="avatar-zoom-controls"><button type="button" class="avatar-zoom-btn" data-avatar-zoom-out aria-label="缩小头像">−</button><input type="range" min="1" max="3" step="0.01" value="1" data-avatar-zoom /><button type="button" class="avatar-zoom-btn" data-avatar-zoom-in aria-label="放大头像">＋</button></div></div><small>支持 10 MB 以内的 JPG、PNG 或 WebP；拖动调整构图，保存时自动居中裁剪。</small></div></section><section class="settings-card"><div class="settings-card-head"><h4>界面与终端</h4><span class="settings-hint-pill">跨设备同步</span></div><div class="field"><label>全局界面字体</label><select name="fontFamily"><option value="system">系统默认</option><option value="modern">现代无衬线</option><option value="serif">衬线字体</option><option value="monospace">等宽字体</option></select></div><div class="field"><label><span>终端字号</span><strong data-terminal-size>${currentSize} px</strong></label><input name="terminalFontSize" type="range" min="11" max="24" step="1" value="${currentSize}" /></div><div class="settings-preview" data-settings-preview><div class="settings-preview-ui" data-preview-ui>NexTerm 工作区 · 界面字体实时预览</div><div class="settings-preview-term" data-preview-term><span class="preview-prompt">dev@nexterm</span>:<span class="preview-path">~/app</span>$ codex --status</div></div><p class="settings-note">字体设置保存在账户中，对所有服务器标签全局生效。</p><div class="settings-links"><button class="settings-link-card" type="button" data-approval-settings><span class="settings-link-icon tone-blue">${ICONS.approval}</span><span class="settings-link-copy"><strong>自动审批模型</strong><small>${escapeHtml(defaultModel ? `默认：${maskApprovalSecrets(defaultModel.name)}` : '配置 CLI 自动审批大模型')}</small></span><span class="user-menu-badge ${enabledModels.length ? 'tone-blue' : 'tone-neutral'}">${enabledModels.length ? `${enabledModels.length} 可用` : '未配置'}</span><span class="settings-link-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button><button class="settings-link-card" type="button" data-security-settings><span class="settings-link-icon tone-teal">${ICONS.security}</span><span class="settings-link-copy"><strong>安全与密码</strong><small>修改登录密码、双因素认证与受信任设备</small></span><span class="user-menu-badge ${state.user?.totpEnabled ? 'tone-accent' : 'tone-warn'}">${state.user?.totpEnabled ? '2FA 已开' : '建议开启'}</span><span class="settings-link-arrow" aria-hidden="true">${ICONS.chevronRight}</span></button></div></section></div><div class="error" data-settings-error></div></div><div class="modal-actions"><button type="button" class="secondary" data-close>取消</button><button type="submit" class="primary" data-settings-submit>保存设置</button></div></form>`;
    document.body.appendChild(backdrop);
    const form = $('#profile-settings', backdrop);
    const canvas = $('[data-avatar-canvas]', backdrop);
    const context = canvas.getContext('2d');
    const dropzone = $('[data-avatar-dropzone]', backdrop);
    const zoomInput = $('[data-avatar-zoom]', backdrop);
    const zoomVal = $('[data-avatar-zoom-val]', backdrop);
    const zoomOutBtn = $('[data-avatar-zoom-out]', backdrop);
    const zoomInBtn = $('[data-avatar-zoom-in]', backdrop);
    const resetBtn = $('[data-avatar-reset]', backdrop);
    const removeBtn = $('[data-avatar-remove]', backdrop);
    const fileInput = $('[data-avatar-file]', backdrop);
    const fontSelect = $('[name="fontFamily"]', form);
    const terminalSize = $('[name="terminalFontSize"]', form);
    const previewUi = $('[data-preview-ui]', form);
    const previewTerm = $('[data-preview-term]', form);
    fontSelect.value = preferences.fontFamily || 'system';
    const editor = { image:null, zoom:1, offsetX:0, offsetY:0, dragging:false, lastX:0, lastY:0, removed:!state.user?.avatar, dirty:false, loadToken:0 };
    const syncAvatarControls = () => {
      const hasImage = Boolean(editor.image);
      zoomInput.value = String(editor.zoom);
      zoomInput.disabled = !hasImage;
      zoomOutBtn.disabled = !hasImage || editor.zoom <= 1.001;
      zoomInBtn.disabled = !hasImage || editor.zoom >= 2.999;
      resetBtn.disabled = !hasImage || (Math.abs(editor.zoom - 1) < 0.005 && Math.abs(editor.offsetX) < 0.5 && Math.abs(editor.offsetY) < 0.5);
      removeBtn.disabled = !hasImage;
      zoomVal.textContent = `${editor.zoom.toFixed(2)}×`;
      canvas.classList.toggle('has-image', hasImage);
    };
    const drawAvatar = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (!editor.image) {
        const grad = context.createLinearGradient(0, 0, canvas.width, canvas.height);
        grad.addColorStop(0, '#66e3b4');
        grad.addColorStop(1, '#53b7ff');
        context.fillStyle = grad;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#072219';
        context.font = '800 84px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(userInitials(), 128, 134);
        syncAvatarControls();
        return;
      }
      context.fillStyle = '#0e1722';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const base = Math.max(canvas.width / editor.image.naturalWidth, canvas.height / editor.image.naturalHeight);
      const scale = base * editor.zoom;
      const width = editor.image.naturalWidth * scale;
      const height = editor.image.naturalHeight * scale;
      const maxX = Math.max(0, (width - canvas.width) / 2);
      const maxY = Math.max(0, (height - canvas.height) / 2);
      editor.offsetX = Math.max(-maxX, Math.min(maxX, editor.offsetX));
      editor.offsetY = Math.max(-maxY, Math.min(maxY, editor.offsetY));
      context.drawImage(editor.image, (canvas.width - width) / 2 + editor.offsetX, (canvas.height - height) / 2 + editor.offsetY, width, height);
      syncAvatarControls();
    };
    const loadEditorImage = (source, { markDirty = false } = {}) => {
      const token = ++editor.loadToken;
      const image = new Image();
      image.onload = () => { if (token !== editor.loadToken) return; editor.image = image; editor.zoom = 1; editor.offsetX = 0; editor.offsetY = 0; editor.removed = false; if (markDirty) editor.dirty = true; drawAvatar(); };
      image.onerror = () => { if (token === editor.loadToken) notify('头像图片读取失败', 'error'); };
      image.src = source;
    };
    const loadAvatarFile = (file) => {
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) {
        notify('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片', 'error');
        fileInput.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => loadEditorImage(reader.result, { markDirty: true });
      reader.readAsDataURL(file);
    };
    if (state.user?.avatar) loadEditorImage(state.user.avatar, { markDirty: false }); else drawAvatar();
    fileInput.onchange = () => loadAvatarFile(fileInput.files?.[0]);
    const setZoom = (nextZoom) => {
      if (!editor.image) return;
      editor.zoom = Math.max(1, Math.min(3, Number(nextZoom) || 1));
      editor.dirty = true;
      drawAvatar();
    };
    zoomInput.oninput = () => setZoom(zoomInput.value);
    zoomOutBtn.onclick = () => setZoom(Math.round((editor.zoom - 0.15) * 100) / 100);
    zoomInBtn.onclick = () => setZoom(Math.round((editor.zoom + 0.15) * 100) / 100);
    resetBtn.onclick = () => { if (!editor.image) return; editor.zoom = 1; editor.offsetX = 0; editor.offsetY = 0; editor.dirty = true; drawAvatar(); };
    removeBtn.onclick = () => { if (!editor.image && editor.removed) return; editor.loadToken += 1; editor.image = null; editor.removed = true; editor.zoom = 1; editor.offsetX = 0; editor.offsetY = 0; editor.dirty = true; fileInput.value = ''; drawAvatar(); };
    canvas.addEventListener('wheel', (event) => {
      if (!editor.image) return;
      event.preventDefault();
      const step = event.deltaY < 0 ? 0.12 : -0.12;
      setZoom(Math.round((editor.zoom + step) * 100) / 100);
    }, { passive: false });
    canvas.onpointerdown = (event) => { if (!editor.image) return; editor.dragging = true; editor.lastX = event.clientX; editor.lastY = event.clientY; canvas.setPointerCapture(event.pointerId); };
    canvas.onpointermove = (event) => { if (!editor.dragging) return; const factor = canvas.width / canvas.clientWidth; editor.offsetX += (event.clientX - editor.lastX) * factor; editor.offsetY += (event.clientY - editor.lastY) * factor; editor.lastX = event.clientX; editor.lastY = event.clientY; editor.dirty = true; drawAvatar(); };
    canvas.onpointerup = canvas.onpointercancel = () => { editor.dragging = false; };
    dropzone.addEventListener('dragover', (event) => { event.preventDefault(); dropzone.classList.add('is-dragover'); });
    dropzone.addEventListener('dragleave', (event) => { if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('is-dragover'); });
    dropzone.addEventListener('drop', (event) => { event.preventDefault(); dropzone.classList.remove('is-dragover'); const file = event.dataTransfer?.files?.[0]; if (file) loadAvatarFile(file); });
    const updatePreview = () => {
      const size = Number(terminalSize.value);
      $('[data-terminal-size]', form).textContent = `${size} px`;
      if (previewUi) previewUi.style.fontFamily = FONT_STACKS[fontSelect.value] || FONT_STACKS.system;
      if (previewTerm) previewTerm.style.fontSize = `${size}px`;
    };
    fontSelect.onchange = updatePreview;
    terminalSize.oninput = updatePreview;
    updatePreview();
    const isFormDirty = () => editor.dirty || fontSelect.value !== (preferences.fontFamily || 'system') || Number(terminalSize.value) !== currentSize;
    const close = attachModalDismiss(backdrop, { canDismiss: (reason) => reason !== 'backdrop' || !isFormDirty() });
    backdrop.querySelectorAll('[data-close]').forEach((button) => { button.onclick = () => close(); });
    $('[data-approval-settings]', backdrop).onclick = () => { close({ restoreFocus: false }); openApprovalSettings(); };
    $('[data-security-settings]', backdrop).onclick = () => { close({ restoreFocus: false }); openSecurityModal({ tab: 'mfa' }); };
    if (focusSection === 'avatar') $('[data-settings-avatar-section]', backdrop)?.scrollIntoView({ block: 'nearest' });
    form.onsubmit = async (event) => {
      event.preventDefault();
      const error = $('[data-settings-error]', form); error.textContent = '';
      const submitBtn = $('[data-settings-submit]', form);
      const payload = { preferences:{ ...(state.user?.preferences || {}), fontFamily:fontSelect.value, terminalFontSize:Number(terminalSize.value) } };
      if (editor.dirty) payload.avatar = editor.image ? canvas.toDataURL('image/jpeg', 0.88) : '';
      submitBtn.disabled = true; submitBtn.textContent = '保存中…';
      try {
        const result = await api('/api/auth/profile', { method:'PUT', body:JSON.stringify(payload) });
        state.user = result.user;
        localStorage.removeItem(MOBILE_FONT_STORAGE_KEY);
        renderUserHeader();
        close();
        notify('个人设置已保存');
      } catch (e) {
        error.textContent = e.message;
        submitBtn.disabled = false; submitBtn.textContent = '保存设置';
      }
    };
  }
  async function openSecurityModal({ tab = 'mfa' } = {}) {
    let status; try { status = await api('/api/auth/2fa/status'); } catch (e) { notify(e.message, 'error'); return; }
    if (state.user) state.user.totpEnabled = Boolean(status.enabled);
    syncUserMenuContent();
    let activeTab = tab === 'password' ? 'password' : 'mfa';
    const backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
    document.body.appendChild(backdrop);
    const close = attachModalDismiss(backdrop, { allowBackdropClick: false });
    const renderEventsHtml = () => Array.isArray(status.recentEvents) && status.recentEvents.length
      ? `<div class="security-event-list"><h4>最近安全事件</h4>${status.recentEvents.map((item) => {
        const isWarn = /fail|block|disabled|revoked/i.test(String(item.type || ''));
        return `<div class="security-event"><span class="security-event-dot ${isWarn ? 'is-warn' : 'is-ok'}" aria-hidden="true"></span><div class="security-event-copy"><strong>${escapeHtml(item.message || item.type)}</strong><span>${escapeHtml(new Date(item.time).toLocaleString())}${item.ip ? ` · ${escapeHtml(item.ip)}` : ''}</span></div></div>`;
      }).join('')}</div>`
      : '';
    const renderView = () => {
      const mfaBanner = status.enabled
        ? `<div class="security-banner is-safe"><span class="security-banner-icon">${ICONS.security}</span><div class="security-banner-copy"><strong>双因素认证已启用</strong><span>当前有 <b data-trusted-count>${Number(status.trustedDeviceCount || 0)}</b> 台受信任设备。重新绑定、停用或撤销设备需验证当前密码和动态验证码。</span></div></div>`
        : `<div class="security-banner is-warn"><span class="security-banner-icon">${ICONS.security}</span><div class="security-banner-copy"><strong>双因素认证未启用</strong><span>开启后每次新设备登录均需输入 FreeOTP 等验证器的 6 位动态码，显著提升服务器凭据安全性。</span></div></div>`;
      const mfaContent = status.enabled
        ? `${mfaBanner}<form id="manage-2fa"><div class="grid-2"><div class="field"><label>当前密码</label><input name="currentPassword" type="password" autocomplete="current-password" required /></div><div class="field"><label>当前动态验证码</label><input name="otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6 位数字" required /></div></div><div class="error" data-security-error></div><div class="security-actions"><button class="secondary" type="button" data-rebind>重新绑定验证器</button><button class="secondary" type="button" data-revoke-devices>撤销受信任设备</button><button class="secondary danger" type="submit">停用双因素认证</button></div></form><div id="setup-2fa"></div>`
        : `${mfaBanner}<form id="start-2fa-form"><div class="field"><label>当前密码</label><input name="currentPassword" type="password" autocomplete="current-password" required /></div><div class="error" data-security-error></div><button class="primary" type="submit">验证并生成二维码</button></form><div id="setup-2fa"></div>`;
      const passwordContent = `<div class="security-banner is-info"><span class="security-banner-icon">${ICONS.password}</span><div class="security-banner-copy"><strong>修改管理员登录密码</strong><span>保存后将自动撤销其他旧会话与受信任设备，当前浏览器保持登录。</span></div></div><form id="account-change-password-form"><div class="field"><label>当前密码</label><input name="currentPassword" type="password" autocomplete="current-password" required /></div><div class="grid-2"><div class="field"><label>新密码（至少 12 位）</label><input name="newPassword" type="password" autocomplete="new-password" minlength="12" required /></div><div class="field"><label>确认新密码</label><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></div></div><div class="password-rules" data-password-rules><span data-rule="length">≥ 12 位字符</span><span data-rule="username">不含用户名</span><span data-rule="repeat">非单一重复字符</span><span data-rule="match">两次输入一致</span></div>${status.enabled ? '<div class="field"><label>动态验证码（已开启 2FA）</label><input name="otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="请输入 6 位动态验证码" required /></div>' : ''}<div class="error" data-password-error></div><button class="primary" type="submit" data-password-submit>更新密码</button></form>`;
      backdrop.innerHTML = `<div class="modal security-modal" role="dialog" aria-modal="true" aria-label="安全与密码"><div class="modal-head"><h3>安全与密码</h3><button type="button" class="icon-btn" data-close aria-label="关闭">×</button></div><div class="modal-body"><div class="security-tabs" role="tablist"><button type="button" role="tab" class="security-tab${activeTab === 'mfa' ? ' active' : ''}" aria-selected="${activeTab === 'mfa'}" data-security-tab="mfa">${ICONS.security}<span>双因素认证</span></button><button type="button" role="tab" class="security-tab${activeTab === 'password' ? ' active' : ''}" aria-selected="${activeTab === 'password'}" data-security-tab="password">${ICONS.password}<span>修改密码</span></button></div>${activeTab === 'mfa' ? mfaContent : passwordContent}${renderEventsHtml()}</div></div>`;
      backdrop.querySelector('[data-close]').onclick = () => close();
      backdrop.querySelectorAll('[data-security-tab]').forEach((btn) => {
        btn.onclick = () => {
          const next = btn.dataset.securityTab === 'password' ? 'password' : 'mfa';
          if (next === activeTab) return;
          activeTab = next;
          renderView();
        };
      });
      if (activeTab === 'mfa') {
        const showSetup = async (credentials, rebind = false) => {
          const error = $('[data-security-error]', backdrop); if (error) error.textContent = '';
          try {
            const setup = await api('/api/auth/2fa/setup', { method:'POST', body:JSON.stringify(credentials) });
            if (!setup?.qrDataUrl) throw new Error('二维码暂不可用，请重建并重启 NexTerm 服务');
            const container = $('#setup-2fa', backdrop);
            container.innerHTML = `<div class="totp-setup"><div class="totp-qr"><img src="${escapeHtml(setup.qrDataUrl)}" alt="扫描此二维码绑定身份验证器" /><small>用 FreeOTP 扫描二维码</small></div><div class="totp-setup-details"><p class="setup-hint">打开 FreeOTP 扫描二维码，再输入应用显示的 6 位验证码。新的 MFA 生效后，旧会话和受信任设备会立即失效。</p><div class="setup-actions"><button type="button" class="secondary" data-copy-secret>复制手动密钥</button><button type="button" class="secondary" data-copy-uri>复制 URI</button></div><div class="field"><label>手动密钥</label><input readonly value="${escapeHtml(setup.secret)}" /></div><div class="field"><label>otpauth URI</label><textarea rows="3" readonly>${escapeHtml(setup.otpauthUrl)}</textarea></div></div></div><form id="enable-2fa"><div class="field"><label>新验证器中的 6 位验证码</label><input name="otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required /></div><div class="error" data-enable-error></div><button class="primary" type="submit">${rebind ? '确认重新绑定' : '确认启用'}</button></form>`;
            $('[data-copy-secret]', backdrop).onclick = () => copyText(setup.secret, '手动密钥已复制');
            $('[data-copy-uri]', backdrop).onclick = () => copyText(setup.otpauthUrl, 'otpauth URI 已复制');
            $('#enable-2fa', backdrop).onsubmit = async (event) => {
              event.preventDefault();
              try {
                await api('/api/auth/2fa/enable', { method:'POST', body:JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
                if (state.user) state.user.totpEnabled = true;
                renderUserHeader();
                close();
                notify(rebind ? '双因素认证已重新绑定' : '双因素认证已启用');
              } catch (e) { $('[data-enable-error]', backdrop).textContent = e.message; }
            };
            $('#enable-2fa [name="otp"]', backdrop).focus();
          } catch (e) { if (error) error.textContent = e.message; else notify(e.message, 'error'); }
        };
        if (status.enabled) {
          const manageForm = $('#manage-2fa', backdrop);
          manageForm.onsubmit = async (event) => {
            event.preventDefault();
            try {
              await api('/api/auth/2fa/disable', { method:'POST', body:JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
              if (state.user) state.user.totpEnabled = false;
              renderUserHeader();
              close();
              notify('双因素认证已停用');
            } catch (e) { $('[data-security-error]', backdrop).textContent = e.message; }
          };
          $('[data-revoke-devices]', backdrop).onclick = async () => {
            const error = $('[data-security-error]', backdrop); error.textContent = '';
            if (!manageForm.reportValidity()) return;
            try {
              await api('/api/auth/2fa/trusted-devices/revoke', { method:'POST', body:JSON.stringify(Object.fromEntries(new FormData(manageForm))) });
              status.trustedDeviceCount = 0;
              $('[data-trusted-count]', backdrop).textContent = '0';
              notify('所有受信任设备已撤销');
            } catch (e) { error.textContent = e.message; }
          };
          $('[data-rebind]', backdrop).onclick = () => {
            if (!manageForm.reportValidity()) return;
            const data = Object.fromEntries(new FormData(manageForm));
            showSetup({ currentPassword:data.currentPassword, currentOtp:data.otp }, true);
          };
        } else {
          $('#start-2fa-form', backdrop).onsubmit = (event) => { event.preventDefault(); showSetup(Object.fromEntries(new FormData(event.currentTarget)), false); };
        }
      } else {
        const pwdForm = $('#account-change-password-form', backdrop);
        const newInput = $('[name="newPassword"]', pwdForm);
        const confirmInput = $('[name="confirmPassword"]', pwdForm);
        const usernameLower = String(state.user?.username || '').toLowerCase();
        const syncRules = () => {
          const next = newInput.value;
          const confirmVal = confirmInput.value;
          const checks = {
            length: next.length >= 12,
            username: next.length > 0 && (!usernameLower || !next.toLowerCase().includes(usernameLower)),
            repeat: next.length > 0 && !/^(.)\1+$/.test(next),
            match: next.length > 0 && next === confirmVal
          };
          Object.entries(checks).forEach(([key, ok]) => {
            const el = $(`[data-rule="${key}"]`, pwdForm);
            if (el) el.classList.toggle('is-pass', ok);
          });
        };
        newInput.oninput = syncRules;
        confirmInput.oninput = syncRules;
        pwdForm.onsubmit = async (event) => {
          event.preventDefault();
          const err = $('[data-password-error]', pwdForm); err.textContent = '';
          const submitBtn = $('[data-password-submit]', pwdForm);
          submitBtn.disabled = true; submitBtn.textContent = '正在更新…';
          try {
            await api('/api/auth/change-password', { method:'POST', body:JSON.stringify(Object.fromEntries(new FormData(pwdForm))) });
            notify('密码已更新，其他旧会话已撤销');
            try { status = await api('/api/auth/2fa/status'); } catch { /* ignore */ }
            renderView();
          } catch (e) {
            err.textContent = e.message;
            submitBtn.disabled = false; submitBtn.textContent = '更新密码';
          }
        };
      }
    };
    renderView();
  }
  function openServerModal(server = null) {
    const editing = Boolean(server); const colors = [{ value:'', label:'无' }, { value:'#ef4444', label:'红' }, { value:'#f97316', label:'橙' }, { value:'#eab308', label:'黄' }, { value:'#22c55e', label:'绿' }, { value:'#06b6d4', label:'青' }, { value:'#3b82f6', label:'蓝' }, { value:'#8b5cf6', label:'紫' }]; let selectedColor = server?.color || '';
    const palette = colors.map((item) => `<button type="button" class="color-swatch ${selectedColor === item.value ? 'active' : ''}" data-color="${item.value}" title="${item.label}" aria-label="${item.label}" ${item.value ? `style="--swatch:${item.value}"` : ''}>${item.value ? '' : '×'}</button>`).join('');
    const osOptions = SERVER_OS_OPTIONS.map((item) => `<option value="${item.value}" ${String(server?.os || '') === item.value ? 'selected' : ''}>${item.label}</option>`).join('');
    const backdrop = document.createElement('div'); backdrop.className='modal-backdrop'; backdrop.innerHTML = `<form class="modal" id="server-form"><div class="modal-head"><h3>${editing ? '编辑服务器' : '添加服务器'}</h3><button type="button" class="icon-btn" data-close>×</button></div><div class="modal-body"><div class="grid-2"><div class="field"><label>显示名称</label><input name="name" value="${escapeHtml(server?.name || '')}" placeholder="家里 AlmaLinux" required /></div><div class="field"><label>分组（可选）</label><input name="group" value="${escapeHtml(server?.group || '')}" placeholder="Personal" /></div><div class="field"><label>主机地址</label><input name="host" value="${escapeHtml(server?.host || '')}" placeholder="192.168.1.20" required /></div><div class="field"><label>端口</label><input name="port" type="number" min="1" max="65535" value="${server?.port || 22}" required /><small>由系统自动决定：SSH 默认 22，Windows 远程桌面(VNC) 默认 5900，可手动修改。</small></div><div class="field"><label>系统（决定图标与连接方式）</label><select name="os">${osOptions}</select><small>选择“自动识别”时，会根据名称和主机地址匹配系统。</small></div></div><div class="field"><label>用户名 <span class="field-tag" data-protocol-tag></span></label><input name="username" value="${escapeHtml(server?.username || '')}" placeholder="root" required /></div><div class="field"><label>SSH 主机指纹（可选）</label><input name="hostFingerprint" value="${escapeHtml(server?.hostFingerprint || '')}" placeholder="SHA256:..." /><small>${server?.hostFingerprint ? `已固定${server.hostKeyPinnedAt ? `于 ${escapeHtml(new Date(server.hostKeyPinnedAt).toLocaleString())}` : ''}。主机地址变化时会自动清空。` : '留空时首次成功连接会自动记录（TOFU），后续指纹变化将拒绝连接。'}</small></div><div class="field"><label>服务器列表背景色</label><div class="color-palette">${palette}</div><small>文字颜色会根据背景亮度自动调整。</small></div><div class="protocol-note" data-protocol-note></div><div class="sftp-bridge ${server?.os !== 'windows' ? 'hidden' : ''}" data-sftp-bridge><label class="sftp-bridge-toggle"><input type="checkbox" name="sftpBridgeEnabled" ${server?.sftpBridgeEnabled ? 'checked' : ''} /> 启用 SFTP 文件传输（Windows 主机）</label><small>启用后，NexTerm 会连接 Windows 上运行的 SFTP 服务（如 Win32-OpenSSH 的 sftp-server.exe、FileZilla Server 或 WinSCP），在标签页里使用与 Linux 相同的 SFTP 文件面板。</small><div class="sftp-bridge-fields"><div class="grid-2"><div class="field"><label>SFTP 端口</label><input name="sftpBridgePort" type="number" min="1" max="65535" value="${server?.sftpBridgePort || 2222}" /><small>Windows 上 SFTP 服务监听端口，默认 2222。</small></div><div class="field"><label>根目录</label><input name="sftpBridgeRoot" value="${escapeHtml(server?.sftpBridgeRoot || 'C:\\')}" placeholder="C:\" /><small>面板中的 "/" 对应此 Windows 目录。</small></div></div><div class="field"><label>SFTP 用户名</label><input name="sftpBridgeUser" value="${escapeHtml(server?.sftpBridgeUser || '')}" placeholder="留空则使用上方用户名" /></div><div class="auth-toggle"><button type="button" data-sftp-auth="password" class="${!server || server.sftpBridgeAuth !== 'key' ? 'active' : ''}">密码</button><button type="button" data-sftp-auth="key" class="${server?.sftpBridgeAuth === 'key' ? 'active' : ''}">私钥</button></div><div class="field sftp-bridge-password ${server?.sftpBridgeAuth === 'key' ? 'hidden' : ''}"><label>SFTP 密码</label><input name="sftpBridgePassword" type="password" autocomplete="new-password" /></div><div class="sftp-bridge-key ${server?.sftpBridgeAuth !== 'key' ? 'hidden' : ''}"><div class="field"><label>SFTP 私钥（PEM）</label><textarea name="sftpBridgePrivateKey" rows="4" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"></textarea></div><div class="field"><label>私钥口令（可选）</label><input name="sftpBridgePassphrase" type="password" /></div></div><div class="field"><label>SFTP 主机指纹（可选）</label><input name="sftpFingerprint" value="${escapeHtml(server?.sftpFingerprint || '')}" placeholder="SHA256:..." /><small>${server?.sftpFingerprint ? `已固定${server.sftpFingerprintPinnedAt ? `于 ${escapeHtml(new Date(server.sftpFingerprintPinnedAt).toLocaleString())}` : ''}。` : '留空时首次连接自动记录（TOFU），指纹变化将拒绝连接。'}</small></div></div></div><div class="auth-toggle"><button type="button" data-auth="password" class="${!server || server.authType === 'password' ? 'active' : ''}">密码认证</button><button type="button" data-auth="key" class="${server?.authType === 'key' ? 'active' : ''}">私钥认证</button></div><div class="field auth-password ${server?.authType === 'key' ? 'hidden' : ''}"><label>密码 ${editing ? '<small>留空则保留原密码</small>' : ''}</label><input name="password" type="password" autocomplete="new-password" /></div><div class="auth-key ${!server || server.authType !== 'key' ? 'hidden' : ''}"><div class="field"><label>私钥内容（PEM）</label><textarea name="privateKey" rows="6" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"></textarea></div><div class="field"><label>私钥口令（可选）</label><input name="passphrase" type="password" /></div></div><div class="error" data-form-error></div></div><div class="modal-actions">${editing ? '<button type="button" class="secondary danger" data-delete>删除服务器</button>' : ''}<span style="flex:1"></span><button type="button" class="secondary" data-close>取消</button><button class="primary" type="submit">保存</button></div></form>`;
    document.body.appendChild(backdrop); const form = $('#server-form', backdrop); let authType = server?.authType || 'password';
    // The OS choice decides how we reach the machine: Windows → VNC desktop
    // (default 5900), everything else → SSH terminal (default 22). The port is
    // pre-filled accordingly but stays editable for non-default setups.
    const protocolTag = $('[data-protocol-tag]', backdrop); const protocolNote = $('[data-protocol-note]', backdrop); const portInput = $('[name="port"]', form);
    const osSelect = $('[name="os"]', form);
    const portTouched = { value: Boolean(server) };
    const applyProtocol = (isVnc) => {
      if (protocolTag) protocolTag.textContent = isVnc ? 'VNC 远程桌面' : 'SSH 终端';
      if (protocolNote) protocolNote.textContent = isVnc ? 'Windows 主机走 VNC 远程桌面：浏览器直接操作桌面。端口默认 5900，可在上方“端口”修改。若需在网页里管理 Windows 文件，请启用下方“SFTP 文件传输”。' : '非 Windows 主机走 SSH 终端：标准 xterm 终端 + SFTP 文件传输。端口默认 22，可在上方“端口”自定义。';
      if (!portTouched.value && portInput) portInput.value = isVnc ? '5900' : '22';
    };
    let sftpBridgeBlockRef = $('[data-sftp-bridge]', backdrop);
    const syncProtocolFromOs = () => {
      const chosen = osSelect?.value || '';
      const isWindows = chosen === 'windows' || (chosen === '' && detectServerOs({ name: $('[name="name"]', form)?.value, host: $('[name="host"]', form)?.value }) === 'windows');
      applyProtocol(isWindows);
      if (sftpBridgeBlockRef) sftpBridgeBlockRef.classList.toggle('hidden', !isWindows);
    };
    syncProtocolFromOs();
    if (editing) { const fingerprintInput = $('[name="hostFingerprint"]', form); const resetFingerprintIfEndpointChanged = () => { if ($('[name="host"]', form).value !== server.host || Number($('[name="port"]', form).value) !== Number(server.port || 22)) fingerprintInput.value = ''; }; $('[name="host"]', form).addEventListener('input', resetFingerprintIfEndpointChanged); $('[name="port"]', form).addEventListener('input', resetFingerprintIfEndpointChanged); }
    backdrop.querySelectorAll('[data-auth]').forEach((button) => button.onclick = () => { authType = button.dataset.auth; backdrop.querySelectorAll('[data-auth]').forEach((item) => item.classList.toggle('active', item === button)); $('.auth-password', backdrop).classList.toggle('hidden', authType !== 'password'); $('.auth-key', backdrop).classList.toggle('hidden', authType !== 'key'); });
    let sftpBridgeAuth = server?.sftpBridgeAuth === 'key' ? 'key' : 'password';
    const sftpBridgeBlock = $('[data-sftp-bridge]', backdrop);
    sftpBridgeBlockRef = sftpBridgeBlock;
    const applySftpBridgeAuth = () => { if (!sftpBridgeBlock) return; backdrop.querySelectorAll('[data-sftp-auth]').forEach((item) => item.classList.toggle('active', item.dataset.sftpAuth === sftpBridgeAuth)); $('.sftp-bridge-password', sftpBridgeBlock).classList.toggle('hidden', sftpBridgeAuth !== 'password'); $('.sftp-bridge-key', sftpBridgeBlock).classList.toggle('hidden', sftpBridgeAuth !== 'key'); };
    backdrop.querySelectorAll('[data-sftp-auth]').forEach((button) => { button.onclick = () => { sftpBridgeAuth = button.dataset.sftpAuth; applySftpBridgeAuth(); }; });
    applySftpBridgeAuth();
    const applySftpBridgeVisibility = (isVnc) => { if (sftpBridgeBlock) sftpBridgeBlock.classList.toggle('hidden', !isVnc); };
    applySftpBridgeVisibility(osSelect?.value === 'windows');
    osSelect?.addEventListener('change', () => { applySftpBridgeVisibility(osSelect?.value === 'windows'); });
    osSelect?.addEventListener('change', () => { portTouched.value = false; syncProtocolFromOs(); });
    const autoOsWatch = () => { if ((osSelect?.value || '') === '') syncProtocolFromOs(); };
    $('[name="name"]', form)?.addEventListener('input', autoOsWatch);
    $('[name="host"]', form)?.addEventListener('input', autoOsWatch);
    portInput?.addEventListener('input', () => { portTouched.value = true; });
    backdrop.querySelectorAll('[data-color]').forEach((button) => button.onclick = () => { selectedColor = button.dataset.color; backdrop.querySelectorAll('[data-color]').forEach((item) => item.classList.toggle('active', item === button)); });
    backdrop.querySelectorAll('[data-close]').forEach((button) => button.onclick = () => backdrop.remove());
    $('[data-delete]', backdrop)?.addEventListener('click', async () => { if (!confirm('删除这台服务器？')) return; try { await api(`/api/servers/${server.id}`, { method:'DELETE' }); state.servers = state.servers.filter((item) => item.id !== server.id); state.serverStatuses.delete(server.id); [...state.tabs.values()].filter((tab) => tab.serverId === server.id).forEach((tab) => closeTab(tab.id)); backdrop.remove(); renderServers(); notify('服务器已删除'); } catch (e) { $('[data-form-error]', backdrop).textContent = e.message; } });
    form.addEventListener('submit', async (event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(form)); data.authType = authType; data.color = selectedColor; const isVnc = osSelect && osSelect.value === 'windows'; data.protocol = isVnc ? 'vnc' : 'ssh'; data.port = Number(data.port || (isVnc ? 5900 : 22)); if (isVnc) { data.vncPort = String(data.port); data.sftpBridgeEnabled = Boolean($('[name="sftpBridgeEnabled"]', form)?.checked); if (data.sftpBridgeEnabled) { data.sftpBridgePort = Number($('[name="sftpBridgePort"]', form)?.value || 2222); data.sftpBridgeRoot = String($('[name="sftpBridgeRoot"]', form)?.value || 'C:\\').trim() || 'C:\\'; data.sftpBridgeUser = String($('[name="sftpBridgeUser"]', form)?.value || '').trim(); data.sftpBridgeAuth = sftpBridgeAuth; data.sftpBridgePassword = String($('[name="sftpBridgePassword"]', form)?.value || ''); data.sftpBridgePrivateKey = String($('[name="sftpBridgePrivateKey"]', form)?.value || ''); data.sftpBridgePassphrase = String($('[name="sftpBridgePassphrase"]', form)?.value || ''); data.sftpFingerprint = String($('[name="sftpFingerprint"]', form)?.value || '').trim(); } } try { const saved = await api(editing ? `/api/servers/${server.id}` : '/api/servers', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(data) }); if (editing) state.servers = state.servers.map((item) => item.id === saved.id ? saved : item); else state.servers.push(saved); state.serverStatuses.delete(saved.id); backdrop.remove(); renderServers(); refreshServerStatuses(); notify(editing ? '服务器已更新' : '服务器已添加'); } catch (e) { $('[data-form-error]', backdrop).textContent = e.message; } });
  }
  function dismissTabContextMenu() { document.querySelector('.tab-context-menu:not(.tab-server-picker)')?.remove(); }
  function openTabContextMenu(event, tabId) {
    const tab = state.tabs.get(tabId); if (!tab) return;
    dismissTabContextMenu(); dismissServerPicker();
    const menu = document.createElement('div'); menu.className = 'tab-context-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<button type="button" data-tab-action="rename"><span>重命名</span><small>修改标签名称</small></button><button type="button" data-tab-action="clone"><span>克隆</span><small>当前服务器与目录</small></button><button type="button" data-tab-action="sftp"><span>SFTP</span><small>打开文件传输</small></button><div class="tab-menu-divider"></div><button type="button" class="danger" data-tab-action="close"><span>关闭</span><small>结束此标签会话</small></button>`;
    menu.style.left = `${event.clientX}px`; menu.style.top = `${event.clientY}px`; document.body.appendChild(menu);
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(event.clientX, innerWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(event.clientY, innerHeight - bounds.height - 8))}px`;
    menu.onclick = async (clickEvent) => {
      const action = clickEvent.target.closest('[data-tab-action]')?.dataset.tabAction; if (!action) return;
      dismissTabContextMenu();
      if (action === 'rename') { const name = prompt('标签名称', tab.name); if (name?.trim()) { tab.name = name.trim().slice(0, 80); persistSessions(); renderTabs(); } }
      else if (action === 'clone') await cloneTab(tabId);
      else if (action === 'sftp') openTabSftp(tabId);
      else if (action === 'close') closeTab(tabId);
    };
  }
  // Capture copy shortcuts before xterm sees them. Full-screen TUIs such as
  // Codex paint their own selection instead of using xterm's selection model,
  // so a recent mouse drag means the TUI must perform the copy for us.
  document.addEventListener('keydown', (event) => {
    const key = String(event.key || '').toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    const terminalTarget = event.target instanceof Element ? event.target.closest('.terminal, .xterm') : null;
    const view = terminalTarget?.closest('.session');
    const tab = view ? state.tabs.get(view.dataset.sessionId) : null;
    if (!tab?.terminal) return;
    if (event.altKey || !modifier || key !== 'c') { terminalSelectionGesture = null; return; }
    const selection = readTerminalSelection(tab);
    const forceCopy = (event.ctrlKey && event.shiftKey) || (event.metaKey && !event.ctrlKey);
    if (!selection && (hasTerminalSelectionGesture(tab) || (forceCopy && terminalUsesMouseReporting(tab)))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      requestTerminalAppCopy(tab);
      return;
    }
    // Plain Ctrl+C without a selection must keep reaching the shell as SIGINT.
    if (!selection && !forceCopy) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void copyTerminalSelection(tab, selection);
  }, true);
  document.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const screen = event.target.closest('.xterm-screen');
    const view = screen?.closest('.session');
    const tab = view ? state.tabs.get(view.dataset.sessionId) : null;
    if (!tab?.terminal) return;
    terminalPointerDrag = { tabId:tab.id, startX:event.clientX, startY:event.clientY, moved:false, detail:event.detail };
  }, true);
  document.addEventListener('mousemove', (event) => {
    const drag = terminalPointerDrag;
    if (!drag || !(event.buttons & 1) || drag.moved) return;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 4) drag.moved = true;
  }, true);
  document.addEventListener('mouseup', (event) => {
    if (event.button === 2 && event.target instanceof Element && event.target.closest('.terminal, .xterm')) event.stopPropagation();
    if (event.button !== 0 || !terminalPointerDrag) return;
    const drag = terminalPointerDrag; terminalPointerDrag = null;
    const selected = drag.moved || event.detail >= 2 || drag.detail >= 2;
    terminalSelectionGesture = selected ? { tabId:drag.tabId, timestamp:Date.now() } : null;
  }, true);
  document.addEventListener('dblclick', (event) => {
    const screen = event.target instanceof Element ? event.target.closest('.xterm-screen') : null;
    const view = screen?.closest('.session');
    const tab = view ? state.tabs.get(view.dataset.sessionId) : null;
    if (tab?.terminal) terminalSelectionGesture = { tabId:tab.id, timestamp:Date.now() };
  }, true);
  document.addEventListener('wheel', (event) => {
    if (event.target instanceof Element && event.target.closest('.terminal, .xterm')) terminalSelectionGesture = null;
  }, { capture:true, passive:true });
  document.addEventListener('mousedown', (event) => {
    if (event.button !== 2 || !(event.target instanceof Element)) return;
    const terminal = event.target.closest('.terminal, .xterm');
    const view = terminal?.closest('.session');
    const tab = view ? state.tabs.get(view.dataset.sessionId) : null;
    if (!tab) { terminalRightClickSnapshot = null; return; }
    let selection = String(tab.terminal?.getSelection?.() || '');
    if (!selection) {
      try {
        const native = document.getSelection?.();
        if (native && !native.isCollapsed && native.anchorNode && tab.view?.contains(native.anchorNode)) selection = String(native.toString() || '');
      } catch { /* the native selection may not be readable */ }
    }
    terminalRightClickSnapshot = { tabId:tab.id, selection, timestamp:Date.now() };
    // Handle the action on mousedown and consume the event before xterm can
    // forward it to Codex. Waiting for contextmenu leaves a window where the
    // TUI receives the same right click and pastes after we copy.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Date.now() - terminalRightClickHandledAt > 750) {
      terminalRightClickHandledAt = Date.now();
      void handleTerminalContextMenu(event);
    }
  }, true);
  // Handle terminal right clicks before xterm's target listener moves the
  // selection into its hidden textarea. Reading the live xterm selection here
  // makes right-click copy deterministic across Chrome, Safari and Firefox.
  document.addEventListener('contextmenu', (event) => {
    const terminal = event.target instanceof Element ? event.target.closest('.terminal, .xterm') : null;
    if (!terminal) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Date.now() - terminalRightClickHandledAt > 750) handleTerminalContextMenu(event);
  }, true);
  document.addEventListener('contextmenu', (event) => {
    const tab = event.target.closest('.tab[data-tab]');
    if (tab && state.tabs.has(tab.dataset.tab)) { event.preventDefault(); openTabContextMenu(event, tab.dataset.tab); return; }
    dismissTabContextMenu();
    event.preventDefault();
  });
  document.addEventListener('click', (event) => { if (!event.target.closest('.tab-context-menu')) { dismissTabContextMenu(); dismissServerPicker(); } });
  window.addEventListener('blur', () => { dismissTabContextMenu(); dismissServerPicker(); if (tabDrag) { const wasDragging = tabDrag.dragging; stopTabDrag(); if (wasDragging) renderTabs(); } });
  let lastMobileLayoutMode = isMobileLayout();
  let lastViewportHeight = 0;
  function syncMobileViewport() {
    const vv = window.visualViewport;
    const height = Math.round(vv ? vv.height : window.innerHeight);
    if (height > 0 && height !== lastViewportHeight) {
      lastViewportHeight = height;
      document.documentElement.style.setProperty('--app-height', `${height}px`);
    }
    const mobile = isMobileLayout();
    const keyboardOpen = mobile && Boolean(vv) && (window.innerHeight - height) > 120;
    document.documentElement.classList.toggle('keyboard-open', keyboardOpen);
    if (keyboardOpen && window.scrollY > 0) window.scrollTo(0, 0);
    if (mobile !== lastMobileLayoutMode) {
      lastMobileLayoutMode = mobile;
      if (!mobile && state.sidebarOpen) setSidebarVisible(false);
      if (state.user) applyUserPreferences();
    } else if (state.user && mobile) {
      const targetFont = effectiveTerminalFontSize();
      const activeTabObj = state.activeTab ? state.tabs.get(state.activeTab) : null;
      if (activeTabObj?.terminal && activeTabObj.terminal.options.fontSize !== targetFont) applyUserPreferences();
    }
    const active = state.activeTab ? state.tabs.get(state.activeTab) : null;
    if (active?.kind === 'ssh' && active.terminal) {
      scheduleTerminalFit(active);
      if (keyboardOpen && active.followOutput !== false) requestAnimationFrame(() => scrollTerminalToBottom(active, false));
    }
  }
  syncMobileViewport();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncMobileViewport);
    window.visualViewport.addEventListener('scroll', syncMobileViewport);
  }
  window.addEventListener('orientationchange', () => { setTimeout(syncMobileViewport, 120); setTimeout(syncMobileViewport, 320); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.sidebarOpen && isMobileLayout()) { setSidebarVisible(false); return; }
    // SFTP keyboard navigation & shortcuts (never hijack keystrokes meant for modals or split-view terminal).
    if (document.querySelector('.modal-backdrop') || activeSftpMenu) return;
    const activeTab = state.activeTab ? state.tabs.get(state.activeTab) : null;
    if (!activeTab?.sftp || !activeTab.view) return;
    const panel = $('.sftp-panel', activeTab.view);
    if (!panel || panel.classList.contains('hidden')) return;
    const targetEl = event.target instanceof Element ? event.target : null;
    const inSftp = Boolean(targetEl && panel.contains(targetEl));
    const inSplit = activeTab.view.classList.contains('sftp-split');
    const inTerminal = Boolean(targetEl && targetEl.closest('.terminal, .xterm'));
    if (inSplit && !inSftp) return;
    if (inTerminal) return;
    const inField = Boolean(targetEl && targetEl.matches('input, textarea, select, [contenteditable="true"]'));
    const keyLower = String(event.key || '').toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    if (mod && keyLower === 'l') {
      event.preventDefault();
      activeTab.setSftpPathEditing?.(true);
      return;
    }
    if ((mod && keyLower === 'f') || (!inField && !mod && !event.altKey && event.key === '/')) {
      event.preventDefault();
      const filterInput = $('[data-filter]', panel);
      filterInput?.focus();
      filterInput?.select();
      return;
    }
    if (inField) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (activeTab.sftpState?.selected?.size) {
        activeTab.sftpState.selected.clear();
        renderSftpFiles(activeTab);
      } else {
        activeTab.closeSftp?.();
      }
      return;
    }
    if (event.altKey && event.key === 'ArrowLeft') {
      event.preventDefault();
      $('[data-back]', panel)?.click();
      return;
    }
    if (event.altKey && event.key === 'ArrowRight') {
      event.preventDefault();
      $('[data-forward]', panel)?.click();
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      $('[data-up]', panel)?.click();
      return;
    }
    const visible = activeTab.sftpState?.visibleItems || [];
    if (!visible.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const st = activeTab.sftpState;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = st.focusIndex < 0 ? (delta > 0 ? 0 : visible.length - 1) : Math.max(0, Math.min(visible.length - 1, st.focusIndex + delta));
      st.focusIndex = next;
      const rows = panel.querySelectorAll('.file-row[data-item-name]');
      rows.forEach((n, i) => n.classList.toggle('is-focused', i === next));
      rows[next]?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter' && activeTab.sftpState.focusIndex >= 0) {
      const item = visible[activeTab.sftpState.focusIndex];
      if (!item) return;
      event.preventDefault();
      const remotePath = sftpPath(`${activeTab.sftpState.path}/${item.name}`);
      if (item.type === 'd') loadFiles(activeTab, remotePath);
      else if (item.type === 'l') void tryOpenSftpSymlink(activeTab, item, remotePath);
      else void openSftpPreviewModal(activeTab, item, remotePath);
      return;
    }
    if (event.key === 'F2' && activeTab.sftpState.focusIndex >= 0) {
      const item = visible[activeTab.sftpState.focusIndex];
      if (!item) return;
      event.preventDefault();
      void renameSftpItem(activeTab, activeTab.sftpState.path, item);
    }
  });
  window.addEventListener('resize', () => { syncMobileViewport(); dismissTabContextMenu(); dismissSftpContextMenu(); dismissServerPicker(); updateTabOverflowControls(); syncAllOpenSftpLayouts(); if (tabDrag) { const wasDragging = tabDrag.dragging; stopTabDrag(); if (wasDragging) renderTabs(); } });
  // Double-click a server item to edit it.
  document.addEventListener('dblclick', (event) => { const item = event.target.closest('[data-server]'); if (!item) return; const server = state.servers.find((entry) => entry.id === item.dataset.server); if (server) openServerModal(server); });
  function resumeSessions() {
    if (document.hidden) return;
    state.tabs.forEach((tab) => {
      if (tab.manualClose) return;
      if (tab.reconnectTimer) { clearTimeout(tab.reconnectTimer); tab.reconnectTimer = null; tab.reconnectAttempt = 0; }
      if (!tab.ws || tab.ws.readyState > WebSocket.OPEN) connectTab(tab);
      else if (tab.id === state.activeTab) { fitTerminal(tab); sendResize(tab); }
    });
    syncAllTabStreamVisibility();
    if (!isOffline()) { refreshSystemStatus(); refreshServerStatuses(); }
  }
  function currentRunningIndicators() {
    let working = 0;
    const waitingColors = new Set();
    for (const item of state.tabs.values()) {
      if (!item?.connected || !item?.terminal) continue;
      const status = latestCodexStatus(item);
      if (status.inputRequired) {
        const color = state.servers.find((server) => server.id === item.serverId)?.color || '';
        waitingColors.add(/^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#ffd166');
      } else if (status.codexActive) {
        working += 1;
      }
    }
    return { working, waitingColors: [...waitingColors] };
  }

  function paintRunningFavicon({ working, waitingColors }, frame) {
    let link = document.querySelector('link[data-running-favicon]');
    if (!waitingColors.length && !working) {
      if (link) {
        if (link.getAttribute('href') !== NEXTERM_ICON_URL) link.href = NEXTERM_ICON_URL;
      } else {
        const staticLink = document.querySelector('link[rel="icon"]');
        if (staticLink && staticLink.getAttribute('href') !== NEXTERM_ICON_URL) staticLink.href = NEXTERM_ICON_URL;
      }
      return;
    }
    const slot = Math.floor(frame / 4);
    let icon = '';
    if (waitingColors.length && (!working || slot % 2 === 0)) {
      const colorIndex = (working ? Math.floor(slot / 2) : slot) % waitingColors.length;
      const color = waitingColors[colorIndex];
      icon = `<rect width="64" height="64" rx="14" fill="${serverForeground(color)}"/><path d="M37 4 9 37h19l-4 23 31-34H36l5-22Z" fill="${color}"/>`;
    } else if (working) {
      const rotation = (frame % 12) * 30;
      icon = `<circle cx="32" cy="32" r="28" fill="${working > 1 ? '#243447' : 'none'}" stroke="#243447" stroke-width="7"/>`;
      icon += `<circle cx="32" cy="32" r="28" pathLength="360" stroke-dasharray="132 228" transform="rotate(${rotation - 90} 32 32)" fill="none" stroke="#66e3b4" stroke-width="7" stroke-linecap="round"/>`;
      if (working > 1) {
        const label = String(working);
        const fontSize = Math.min(44, 72 / label.length);
        icon += `<text x="32" y="32" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>`;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${icon}</svg>`;
    const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; link.type = 'image/svg+xml'; link.dataset.runningFavicon = ''; document.head.appendChild(link); }
    if (link.href !== url) link.href = url;
  }
  let faviconFrame = 0;
  let faviconStatus = { working: 0, waitingColors: [] };
  function renderRunningFavicon(status) {
    const { working, waitingColors } = status;
    if (Boolean(working) !== Boolean(faviconStatus.working) || waitingColors.join() !== faviconStatus.waitingColors.join()) {
      faviconFrame = 0;
    }
    faviconStatus = status;
    const title = state.takenOverTabs.size ? '会话已接力 · NexTerm' : waitingColors.length ? '需要操作 · NexTerm' : 'NexTerm · Web SSH Workspace';
    if (document.title !== title) document.title = title;
    paintRunningFavicon(status, faviconFrame);
  }
  setInterval(() => {
    const { working, waitingColors } = faviconStatus;
    if (!waitingColors.length && (!working || document.hidden)) return;
    faviconFrame += 1;
    renderRunningFavicon(currentRunningIndicators());
  }, 300);
  paintRunningFavicon(faviconStatus, faviconFrame);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      syncAllTabStreamVisibility();
      return;
    }
    const active = state.activeTab ? state.tabs.get(state.activeTab) : null;
    if (active?.needsAttention) clearTabAttention(active);
    updateAttentionTitle();
    resumeSessions();
    if (active?.kind === 'ssh' && active.terminal && !active.webgl && !active.webglDisabled) {
      requestAnimationFrame(() => {
        if (state.activeTab !== active.id || document.hidden || active.view?.classList?.contains('hidden')) return;
        if (syncActiveTerminalRenderer(active)) {
          fitTerminal(active);
          sendResize(active);
          active.terminal.refresh(0, Math.max(0, active.terminal.rows - 1));
        }
      });
    }
  });
  window.addEventListener('focus', resumeSessions);
  window.addEventListener('online', () => { showOnlineToast(); syncUserMenuContent(); resumeSessions(); });
  window.addEventListener('offline', () => { showOfflineToast(); syncUserMenuContent(); });
  const releaseVncFrames = (closeDecoder = false) => { state.tabs.forEach((tab) => { try { tab?.vnc?.rfb?._vncUnpinVideoFrames?.(closeDecoder); } catch { /* ignore */ } }); };
  // 后台只释放已经解码完成的帧，保留 VideoDecoder 继续处理在途数据；关页
  // 或断开时才关闭解码器，避免恢复后因缺少关键帧而停住。
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseVncFrames(false); });
  window.addEventListener('pagehide', () => releaseVncFrames(true));
  api('/api/auth/me').then((result) => { if (result.user.mustChangePassword) renderChangePassword(); else return loadWorkspace(); }).catch(() => renderLogin());
})();

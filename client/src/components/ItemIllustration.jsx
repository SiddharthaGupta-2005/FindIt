export function resolveIllustrationKind(category, title = '') {
  const cat = String(category || '').toLowerCase();
  const text = String(title || '').toLowerCase();

  if (cat === 'electronics') {
    if (/charger|adapter|cable|brick|power|usb|cord|watt|\b\d+w\b/.test(text)) {
      return 'charger';
    }
    if (/airpod|earbud|earphone|headphone|tws|bud|pod/.test(text)) {
      return 'airpods';
    }
    return 'electronics';
  }

  if (
    ['bottle', 'wallet', 'keys', 'id_card', 'bag', 'books', 'clothing'].includes(
      cat
    )
  ) {
    return cat;
  }

  if (/bottle|flask|hydro|tumbler|mug/.test(text)) return 'bottle';
  if (/wallet|purse|card holder/.test(text)) return 'wallet';
  if (/key|keychain|keyring/.test(text)) return 'keys';
  if (/id card|idcrd|student id|lanyard|badge/.test(text)) return 'id_card';
  if (/airpod|earbud|earphone|headphone/.test(text)) return 'airpods';
  if (/charger|adapter|cable|power brick/.test(text)) return 'charger';
  if (/bag|backpack|tote|duffel|pouch/.test(text)) return 'bag';
  if (/book|notebook|diary|journal/.test(text)) return 'books';
  if (/hoodie|jacket|shirt|cap|sweater|coat/.test(text)) return 'clothing';

  return 'other';
}

const BG_CLASSES = {
  bottle: 'bg-[#e8eef7] dark:bg-[#151c28]',
  airpods: 'bg-[#eef2f6] dark:bg-[#191d24]',
  charger: 'bg-[#f1f5f9] dark:bg-[#1a1e25]',
  electronics: 'bg-[#edf2f7] dark:bg-[#181d25]',
  wallet: 'bg-[#eceef1] dark:bg-[#1a1c21]',
  keys: 'bg-[#fef9e7] dark:bg-[#221f16]',
  id_card: 'bg-[#e9effd] dark:bg-[#161c2a]',
  bag: 'bg-[#eaeff6] dark:bg-[#161c25]',
  books: 'bg-[#ebf5ee] dark:bg-[#16211b]',
  clothing: 'bg-[#eef1f7] dark:bg-[#191d25]',
  other: 'bg-[#f1f3f6] dark:bg-[#1b1d22]',
};

const LIGHT_BG_HEX = {
  bottle: '#e8eef7',
  airpods: '#eef2f6',
  charger: '#f1f5f9',
  electronics: '#edf2f7',
  wallet: '#eceef1',
  keys: '#fef9e7',
  id_card: '#e9effd',
  bag: '#eaeff6',
  books: '#ebf5ee',
  clothing: '#eef1f7',
  other: '#f1f3f6',
};

function IllustrationGraphic({ kind, forceLight = false }) {
  const d = (classes) => (forceLight ? '' : classes);

  switch (kind) {
    case 'bottle':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Cap & straw spout */}
          <rect
            x="52.5"
            y="10"
            width="15"
            height="9"
            rx="2.5"
            fill="#1e2430"
            stroke="none"
            strokeWidth="1.25"
            className={d('dark:fill-[#64748b] dark:stroke-[#cbd5e1]')}
          />
          <rect
            x="49"
            y="17"
            width="22"
            height="5"
            rx="2.5"
            fill="#334155"
            className={d('dark:fill-[#94a3b8]')}
          />
          {/* Body */}
          <rect
            x="44"
            y="21"
            width="32"
            height="63"
            rx="10"
            fill="#1e3a5f"
            stroke="none"
            strokeWidth="1.5"
            className={d('dark:fill-[#3b6ea5] dark:stroke-[#7aa6d6]')}
          />
          <rect
            x="48"
            y="25"
            width="4"
            height="52"
            rx="2"
            fill="#2b4f7e"
            opacity="0.55"
            className={d('dark:fill-[#6092c8] dark:opacity-75')}
          />
          {/* Stickers */}
          <circle cx="66" cy="63" r="4.5" fill="#f59e0b" />
          <rect x="52" y="71" width="14" height="5.5" rx="2.75" fill="#10b981" />
        </svg>
      );

    case 'airpods':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Outer carabiner ring */}
          <circle
            cx="80"
            cy="24"
            r="7"
            fill="none"
            stroke="#334155"
            strokeWidth="3.5"
            className={d('dark:stroke-[#94a3b8]')}
          />
          {/* Charging case */}
          <rect
            x="34"
            y="24"
            width="52"
            height="48"
            rx="16"
            fill="#f8fafc"
            stroke="#cbd5e1"
            strokeWidth="2.5"
            className={d('dark:fill-[#f1f5f9] dark:stroke-[#94a3b8]')}
          />
          {/* Lid seam */}
          <line x1="35" y1="42" x2="85" y2="42" stroke="#cbd5e1" strokeWidth="2" />
          <rect x="52" y="39" width="16" height="3" rx="1.5" fill="#cbd5e1" />
          {/* Status LED */}
          <circle cx="60" cy="54" r="2.6" fill="#10b981" />
        </svg>
      );

    case 'charger':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Cord */}
          <path
            d="M78 48 C90 48, 92 66, 82 74 C76 79, 68 79, 65 79"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {/* Power brick */}
          <rect
            x="36"
            y="22"
            width="44"
            height="48"
            rx="11"
            fill="#f8fafc"
            stroke="#cbd5e1"
            strokeWidth="2.5"
          />
          {/* Subtle spec tile */}
          <rect x="49" y="39" width="18" height="12" rx="3" fill="#e2e8f0" />
          <rect x="52" y="43.5" width="12" height="3" rx="1.5" fill="#64748b" />
        </svg>
      );

    case 'wallet':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Main body */}
          <rect
            x="26"
            y="23"
            width="68"
            height="50"
            rx="10"
            fill="#1f2937"
            stroke="none"
            strokeWidth="1.75"
            className={d('dark:fill-[#5f6b7c] dark:stroke-[#94a3b8]')}
          />
          {/* Stitched border */}
          <rect
            x="31"
            y="28"
            width="58"
            height="40"
            rx="7"
            fill="none"
            stroke="#4b5563"
            strokeWidth="1.75"
            strokeDasharray="3 3"
            className={d('dark:stroke-[#cbd5e1]')}
          />
          {/* Snap flap */}
          <rect
            x="68"
            y="39"
            width="26"
            height="18"
            rx="9"
            fill="#111827"
            stroke="#374151"
            strokeWidth="1.5"
            className={d('dark:fill-[#465163] dark:stroke-[#cbd5e1]')}
          />
          <circle
            cx="77"
            cy="48"
            r="2.75"
            fill="#9ca3af"
            className={d('dark:fill-[#e5e7eb]')}
          />
        </svg>
      );

    case 'keys':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Brass key */}
          <rect x="53" y="39" width="33" height="6.5" rx="2.5" fill="#d97706" className={d('dark:fill-[#f59e0b]')} />
          <rect x="70" y="44" width="5.5" height="9" rx="1.5" fill="#d97706" className={d('dark:fill-[#f59e0b]')} />
          <rect x="79" y="44" width="5.5" height="12" rx="1.5" fill="#d97706" className={d('dark:fill-[#f59e0b]')} />
          {/* Keyring */}
          <circle
            cx="48"
            cy="43"
            r="12"
            fill="none"
            stroke="#64748b"
            strokeWidth="3.5"
            className={d('dark:stroke-[#94a3b8]')}
          />
          {/* Dark fob */}
          <rect
            x="45"
            y="54"
            width="24"
            height="10.5"
            rx="5.25"
            transform="rotate(32 45 54)"
            fill="#1e293b"
            stroke="none"
            strokeWidth="1.5"
            className={d('dark:fill-[#64748b] dark:stroke-[#cbd5e1]')}
          />
        </svg>
      );

    case 'id_card':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Lanyard slot */}
          <rect x="24" y="22" width="72" height="52" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
          {/* Blue header band */}
          <path
            d="M24 30 a8 8 0 0 1 8 -8 h56 a8 8 0 0 1 8 8 v7 h-72 z"
            fill="#1b4fd8"
            className={d('dark:fill-[#3b82f6]')}
          />
          {/* Portrait avatar */}
          <rect x="33" y="45" width="18" height="20" rx="4" fill="#dbeafe" />
          <circle cx="42" cy="52" r="3.6" fill="#1b4fd8" className={d('dark:fill-[#2563eb]')} />
          <path d="M35.5 62.5 a6.5 6.5 0 0 1 13 0 z" fill="#1b4fd8" className={d('dark:fill-[#2563eb]')} />
          {/* Text lines */}
          <rect x="57" y="46" width="29" height="4.5" rx="2.25" fill="#334155" />
          <rect x="57" y="54" width="22" height="3.5" rx="1.75" fill="#94a3b8" />
          <rect x="57" y="61" width="16" height="3.5" rx="1.75" fill="#cbd5e1" />
        </svg>
      );

    case 'bag':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          {/* Top loop */}
          <path
            d="M52 24 v-4 a8 8 0 0 1 16 0 v4"
            fill="none"
            stroke="#334155"
            strokeWidth="3.5"
            strokeLinecap="round"
            className={d('dark:stroke-[#94a3b8]')}
          />
          {/* Main pack */}
          <rect
            x="35"
            y="24"
            width="50"
            height="56"
            rx="16"
            fill="#334155"
            stroke="none"
            strokeWidth="1.75"
            className={d('dark:fill-[#5a6b82] dark:stroke-[#94a3b8]')}
          />
          {/* Front pocket */}
          <rect
            x="42"
            y="49"
            width="36"
            height="24"
            rx="7"
            fill="#1e293b"
            stroke="none"
            strokeWidth="1.25"
            className={d('dark:fill-[#3d4d63] dark:stroke-[#94a3b8]')}
          />
          <line
            x1="47"
            y1="54"
            x2="73"
            y2="54"
            stroke="#64748b"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={d('dark:stroke-[#cbd5e1]')}
          />
          {/* Accent tag */}
          <rect
            x="53"
            y="34"
            width="14"
            height="5"
            rx="2.5"
            fill="#1b4fd8"
            className={d('dark:fill-[#60a5fa]')}
          />
        </svg>
      );

    case 'books':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          <rect
            x="36"
            y="16"
            width="48"
            height="64"
            rx="6"
            fill="#0f766e"
            className={d('dark:fill-[#14b8a6]')}
          />
          {/* Spine */}
          <rect
            x="36"
            y="16"
            width="10"
            height="64"
            rx="4"
            fill="#115e59"
            className={d('dark:fill-[#0d9488]')}
          />
          {/* Label */}
          <rect x="52" y="28" width="24" height="14" rx="3" fill="#f8fafc" opacity="0.9" />
          {/* Elastic band */}
          <rect
            x="74"
            y="16"
            width="3.5"
            height="64"
            fill="#134e4a"
            className={d('dark:fill-[#0f766e]')}
          />
        </svg>
      );

    case 'clothing':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          <path
            d="M46 21 L36 27 L24 41 L35 49 L41 42 L41 75 L79 75 L79 42 L85 49 L96 41 L84 27 L74 21 C71 27, 49 27, 46 21 Z"
            fill="#334155"
            stroke="#1e293b"
            strokeWidth="2"
            strokeLinejoin="round"
            className={d('dark:fill-[#5a6b82] dark:stroke-[#94a3b8]')}
          />
          <path
            d="M49 22 C52 28, 68 28, 71 22"
            fill="none"
            stroke="#64748b"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={d('dark:stroke-[#cbd5e1]')}
          />
        </svg>
      );

    case 'electronics':
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          <rect
            x="40"
            y="14"
            width="40"
            height="68"
            rx="8"
            fill="#1e293b"
            stroke="#475569"
            strokeWidth="2"
            className={d('dark:fill-[#5a6b82] dark:stroke-[#94a3b8]')}
          />
          <rect
            x="44"
            y="22"
            width="32"
            height="50"
            rx="4"
            fill="#334155"
            className={d('dark:fill-[#334155]')}
          />
          <rect
            x="54"
            y="17.5"
            width="12"
            height="2.2"
            rx="1.1"
            fill="#64748b"
            className={d('dark:fill-[#cbd5e1]')}
          />
          <circle
            cx="60"
            cy="76.5"
            r="2.2"
            fill="#64748b"
            className={d('dark:fill-[#cbd5e1]')}
          />
          <circle
            cx="60"
            cy="47"
            r="6"
            fill="#3b82f6"
            opacity="0.85"
            className={d('dark:fill-[#60a5fa] dark:opacity-100')}
          />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 120 96" className="w-full h-full" aria-hidden="true">
          <rect
            x="33"
            y="24"
            width="54"
            height="48"
            rx="8"
            fill="#475569"
            stroke="#334155"
            strokeWidth="2"
            className={d('dark:fill-[#64748b] dark:stroke-[#cbd5e1]')}
          />
          <line
            x1="33"
            y1="38"
            x2="87"
            y2="38"
            stroke="#334155"
            strokeWidth="2.5"
            className={d('dark:stroke-[#cbd5e1]')}
          />
          <rect
            x="54"
            y="24"
            width="12"
            height="22"
            rx="2"
            fill="#cbd5e1"
            opacity="0.85"
            className={d('dark:fill-[#e2e8f0] dark:opacity-100')}
          />
        </svg>
      );
  }
}

export function ItemIllustration({
  category,
  title = '',
  compact = false,
  forceLight = false,
  className = '',
}) {
  const kind = resolveIllustrationKind(category, title);
  const bgClass = forceLight ? '' : BG_CLASSES[kind] || BG_CLASSES.other;
  const gridStyle = {
    ...(forceLight ? { backgroundColor: LIGHT_BG_HEX[kind] || LIGHT_BG_HEX.other } : {}),
    backgroundImage:
      'linear-gradient(to right, rgba(100, 116, 139, 0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(100, 116, 139, 0.09) 1px, transparent 1px)',
    backgroundSize: compact ? '10px 10px' : '16px 16px',
  };

  return (
    <div
      style={gridStyle}
      className={`w-full h-full flex items-center justify-center ${bgClass} ${className}`}
    >
      <div className={compact ? 'w-[84%] h-[84%]' : 'w-full max-w-[200px] h-full p-2'}>
        <IllustrationGraphic kind={kind} forceLight={forceLight} />
      </div>
    </div>
  );
}

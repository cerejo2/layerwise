/**
 * The three ways in, drawn as line art on their cards (landing v2). Pointing at a card prints its
 * drawing again, layer by layer (index.css → .lw-reprint): the part on the bed in the browser,
 * my answer in the chat, the job moving up a shop's queue. Decoration: hidden from screen readers.
 */
type Way = 'browser' | 'chat' | 'shop';

export function WayArt({ way }: { way: Way }) {
  return (
    <svg
      viewBox="0 0 320 150"
      aria-hidden="true"
      className="block h-auto w-full rounded-lg bg-viewport text-fg-subtle"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {way === 'browser' && <Browser />}
      {way === 'chat' && <Chat />}
      {way === 'shop' && <Shop />}
    </svg>
  );
}

function Browser() {
  return (
    <>
      <rect x="20" y="16" width="280" height="118" rx="8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M20 34h280" stroke="currentColor" strokeWidth="1.5" />
      {[34, 46, 58].map((x) => (
        <circle key={x} cx={x} cy="25" r="2.5" fill="currentColor" />
      ))}
      {/* The bed, in perspective, with its grid. */}
      <path d="M86 112 160 128 234 112 160 96Z" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M104.5 108 178.5 124M123 104 197 120M141.5 100 215.5 116M104.5 116 178.5 100M123 120 197 104M141.5 124 215.5 108"
        stroke="currentColor"
        strokeWidth="0.6"
        opacity="0.6"
      />
      {/* The part on it, printing again: layers of an L lying on its side. */}
      <g className="lw-reprint text-fg">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <path
            key={i}
            d={`M132 ${106 - i * 3} 160 ${112 - i * 3} 196 ${104 - i * 3}`}
            stroke="currentColor"
            strokeWidth="1.4"
          />
        ))}
        <path d="M132 106V88M160 112V94M196 104V86" stroke="currentColor" strokeWidth="1.4" />
        <path d="M132 88 160 94 196 86 168 80Z" stroke="currentColor" strokeWidth="1.4" />
      </g>
      <path d="M150 60h20M160 60v10" stroke="var(--lw-accent)" strokeWidth="2" />
    </>
  );
}

function Chat() {
  return (
    <>
      <rect x="22" y="20" width="150" height="34" rx="10" stroke="currentColor" strokeWidth="1.5" />
      <path d="M36 33h100M36 42h70" stroke="currentColor" strokeWidth="1.5" />
      <g className="lw-reprint">
        <rect
          x="120"
          y="66"
          width="178"
          height="66"
          rx="10"
          stroke="var(--lw-fg)"
          strokeWidth="1.5"
        />
        <path d="M134 82h90M134 92h120" stroke="currentColor" strokeWidth="1.5" />
        {/* The part I made, with my pick. */}
        <path
          d="M140 120 156 104h28v-6h10v22Z"
          stroke="var(--lw-fg)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <rect x="216" y="104" width="66" height="18" rx="5" fill="var(--lw-accent)" />
        <path d="M228 113h42" stroke="var(--lw-on-accent)" strokeWidth="2" />
      </g>
    </>
  );
}

function Shop() {
  const rows = [26, 62, 98];
  return (
    <>
      {rows.map((y, i) => (
        <g key={y}>
          <rect
            x="22"
            y={y}
            width="276"
            height="28"
            rx="7"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path d={`M38 ${y + 14}h${80 - i * 14}`} stroke="currentColor" strokeWidth="1.5" />
          <circle cx="276" cy={y + 14} r="4" stroke="currentColor" strokeWidth="1.5" />
        </g>
      ))}
      {/* The first job goes to the printer: its bar fills, its dot lights. */}
      <g className="lw-reprint-x">
        <rect x="150" y="37" width="100" height="6" rx="3" fill="var(--lw-accent)" />
        <circle cx="276" cy="40" r="4" fill="var(--lw-accent)" />
      </g>
    </>
  );
}

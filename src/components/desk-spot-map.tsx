import { honestVacancy } from "@/lib/now-loops";
import { useCopy } from "@/lib/use-copy";
import { displayCentreName } from "@/lib/utils";
import type { DaycareCard } from "@/lib/types";

type PillKind = "open" | "few" | "wait" | "name" | "sel";

type Pill = {
  id: string;
  x: number;
  y: number;
  label: string;
  kind: PillKind;
};

function spread(pills: Pill[]): Pill[] {
  const placed: Pill[] = [];
  for (const pill of pills) {
    let y = pill.y;
    for (const other of placed) {
      if (Math.abs(other.x - pill.x) < 18 && Math.abs(other.y - y) < 16) y = Math.min(68, other.y + 18);
    }
    placed.push({ ...pill, y });
  }
  return placed;
}

/** Real counts only. One selected centre name. No invented open numbers, no truncated entity. */
function pillsFor(items: DaycareCard[], openWord: string, waitWord: string): Pill[] {
  const rows = items.filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng)).slice(0, 5);
  if (!rows.length) return [];
  const lats = rows.map((row) => row.lat);
  const lngs = rows.map((row) => row.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latSpan = maxLat - minLat || 0.02;
  const lngSpan = maxLng - minLng || 0.02;
  const pills: Pill[] = [];
  rows.forEach((item, index) => {
    const vacancy = honestVacancy(item);
    const x = Math.min(58, 16 + ((item.lng - minLng) / lngSpan) * 48);
    const y = 28 + ((maxLat - item.lat) / latSpan) * 44;
    const id = item.id || item.slug || String(index);
    if (vacancy.kind === "open" && vacancy.spots > 0) {
      pills.push({ id: `${id}-open`, x: Math.min(62, x), y, label: `${vacancy.spots} ${openWord}`, kind: vacancy.spots > 1 ? "open" : "few" });
    } else if (vacancy.kind === "waitlist") {
      pills.push({ id: `${id}-wait`, x: Math.min(62, x), y, label: waitWord, kind: "wait" });
    }
  });
  if (!pills.some((pill) => pill.kind !== "sel")) return [];
  const selected = rows[0];
  if (selected) {
    const label = displayCentreName(selected.name).trim();
    const x = Math.min(62, 16 + ((selected.lng - minLng) / lngSpan) * 48);
    pills.unshift({ id: `${selected.id || selected.slug || "sel"}-name`, x, y: 36, label, kind: "sel" });
  }
  return spread(pills);
}

const PILL_CLASS: Record<PillKind, string> = {
  open: "bg-white text-fg",
  few: "bg-white text-fg",
  wait: "bg-white text-fg",
  name: "bg-white text-fg",
  sel: "bg-[#1A3790] text-white",
};

const DOT_CLASS: Record<PillKind, string> = {
  open: "bg-[#0E9F6E]",
  few: "bg-[#D98A00]",
  wait: "bg-[#8A93AD]",
  name: "bg-[#1A3790]",
  sel: "bg-white",
};

/** Rounded spot map. Counts come from the listing. No invented open numbers. */
export function DeskSpotMap({ items }: { items: DaycareCard[] }) {
  const { locale } = useCopy();
  const fr = locale === "fr";
  const pills = pillsFor(items, fr ? "ouvertes" : "open", fr ? "Liste d’attente" : "Waitlist");
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#EEF2EA]" data-ke="desk-spot-map" aria-hidden={pills.length ? true : undefined}>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 600 180" preserveAspectRatio="xMidYMid slice">
        <rect width="600" height="180" fill="#EEF2EA" />
        <path d="M-20 112 C 120 90, 210 154, 330 126 S 510 80, 640 100" stroke="#BFDDF2" strokeWidth="26" fill="none" />
        <ellipse cx="108" cy="46" rx="72" ry="28" fill="#D5EBCB" />
        <ellipse cx="468" cy="148" rx="60" ry="22" fill="#D5EBCB" />
        <g stroke="#fff" strokeWidth="7" fill="none">
          <path d="M0 64 L600 50" />
          <path d="M252 0 L288 180" />
          <path d="M420 0 L396 180" />
          <path d="M0 162 L600 148" />
        </g>
        <g stroke="#fff" strokeWidth="3" fill="none" opacity="0.9">
          <path d="M60 0 L90 180" />
          <path d="M528 0 L540 180" />
          <path d="M0 22 L600 14" />
          <path d="M0 108 L600 118" />
          <path d="M168 0 L180 180" />
        </g>
      </svg>
      {pills.length === 0 ? (
        <p className="absolute inset-0 flex items-center px-4 text-[13px] font-semibold text-[#1A3790]" data-ke="desk-map-empty">
          {fr ? "Aucune place confirmée sur cette carte." : "No confirmed open spots on this map."}
        </p>
      ) : pills.map((pill) => (
        <span
          key={pill.id}
          className={`absolute inline-flex max-w-[42%] -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold shadow-[0_4px_12px_rgba(13,20,51,0.18)] ${PILL_CLASS[pill.kind]}`}
          style={{ left: `${pill.x}%`, top: `${pill.y}%` }}
        >
          <span className={`size-2 shrink-0 rounded-full ${DOT_CLASS[pill.kind]}`} />
          <span className="truncate">{pill.label}</span>
        </span>
      ))}
    </div>
  );
}

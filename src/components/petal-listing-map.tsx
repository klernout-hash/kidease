import { useEffect, useRef, useState } from "react";
import { StoreMapFallback } from "@/components/store-map-fallback";
import { petalMapTiles } from "@/lib/petal-map";
import { useCopy } from "@/lib/use-copy";

export function PetalListingMap({
  lat,
  lng,
  title,
  radiusM,
  pin,
}: {
  lat: number;
  lng: number;
  title: string;
  radiusM?: number | null;
  pin: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const { locale } = useCopy();
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  const key = import.meta.env.VITE_PETAL_MAPS_API_KEY;
  if (
    failed ||
    !key?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 85.05 ||
    Math.abs(lng) > 180
  )
    return <StoreMapFallback compact />;
  const preview = petalMapTiles({ ...size, key, lat, lng, radiusM, language: locale });
  return (
    <div
      ref={host}
      className="relative h-40 w-full overflow-hidden bg-map md:h-48"
      role="img"
      aria-label={title}
    >
      {preview?.tiles.map((tile) => (
        <img
          key={tile.id}
          src={tile.src}
          alt=""
          loading="lazy"
          decoding="async"
          width={256}
          height={256}
          className="absolute h-64 w-64 max-w-none"
          style={{ left: tile.left, top: tile.top }}
          onError={() => setFailed(true)}
        />
      ))}
      {preview?.diameter ? (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#1A3790] bg-[#1A3790]/[.18]"
          style={{ width: preview.diameter, height: preview.diameter }}
        />
      ) : preview ? (
        <div
          className="ke-logo-pin !absolute bottom-1/2 left-1/2 -translate-x-1/2"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: pin }}
        />
      ) : null}
      {preview ? (
        <span className="absolute bottom-0 right-0 max-w-full bg-white px-1 text-right text-xs text-black">
          © Petal Maps · © TomTom · © OpenStreetMap contributors
        </span>
      ) : null}
    </div>
  );
}

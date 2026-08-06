import { ImageOff } from "lucide-react";

type PlaceholderImageProps = {
  label: string;
  className?: string;
};

/**
 * Elegant stand-in for product/collection photography that hasn't been
 * shot yet. Clearly marked so it's obvious what needs replacing, but styled
 * to match the brand system rather than looking like a broken image.
 *
 * TODO: Replace every usage of this component with real showroom
 * photography (next/image with the actual product/collection photo) as it
 * becomes available.
 */
export default function PlaceholderImage({ label, className = "" }: PlaceholderImageProps) {
  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-stone/40 via-espresso/90 to-espresso ${className}`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(176,141,87,0.18),transparent_55%)]" />
      <div className="relative flex flex-col items-center gap-3 px-6 text-center">
        <ImageOff size={22} strokeWidth={1.2} className="text-brass/70" />
        <span className="font-sans text-[11px] uppercase tracking-widest2 text-ivory/60">
          Replace with showroom photography
        </span>
        <span className="font-serif text-lg italic text-ivory/85">{label}</span>
      </div>
    </div>
  );
}

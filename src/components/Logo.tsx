import { BRAND } from "@/lib/constants";

type LogoProps = {
  /** "light" for use over dark/transparent hero, "dark" for solid nav/footer */
  tone?: "light" | "dark";
  className?: string;
};

/**
 * Recreated brand mark — a brass monogram "E" with a flourish, paired with
 * the "EMMA LUXE" serif wordmark, echoing the real showroom signage.
 * Built as inline SVG + text rather than a raster logo file.
 */
export default function Logo({ tone = "dark", className = "" }: LogoProps) {
  const wordmarkColor = tone === "light" ? "text-ivory" : "text-espresso";

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <svg
        width="38"
        height="38"
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="22" cy="22" r="21" stroke="#B08D57" strokeWidth="1" />
        <path
          d="M15 13H29M15 13V31M15 13C15 13 15 17.5 15 22M15 31H29M15 22H25M15 22C15 22 15 26.5 15 31"
          stroke="#B08D57"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9 22C9 22 11.5 19 14 19"
          stroke="#B08D57"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <path
          d="M35 22C35 22 32.5 25 30 25"
          stroke="#B08D57"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`font-serif text-lg sm:text-xl tracking-[0.12em] uppercase ${wordmarkColor}`}
      >
        {BRAND.name}
      </span>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import Logo from "./Logo";
import MobileMenu from "./MobileMenu";
import { NAV_LINKS } from "@/lib/constants";

/**
 * Sticky navbar — transparent over the hero, solid ivory once the page
 * scrolls past it. The "Book a Visit" CTA stays visible in both states.
 */
export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ease-luxe ${
          scrolled
            ? "bg-ivory/95 shadow-[0_1px_0_0_rgba(28,26,23,0.08)] backdrop-blur-sm"
            : "bg-transparent"
        }`}
      >
        <div className="container-luxe flex items-center justify-between py-5">
          <a href="#top" aria-label="Emma Luxe home">
            <Logo tone={scrolled ? "dark" : "light"} />
          </a>

          <nav className="hidden items-center gap-10 lg:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`font-sans text-[13px] uppercase tracking-widest2 transition-colors ${
                  scrolled
                    ? "text-espresso/80 hover:text-brass"
                    : "text-ivory/90 hover:text-brass-light"
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <a
              href="#book-a-visit"
              className={`hidden items-center border border-brass px-6 py-2.5 font-sans text-[13px] uppercase tracking-widest2 transition sm:inline-flex hover:bg-brass hover:text-espresso ${
                scrolled ? "text-brass" : "text-ivory"
              }`}
            >
              Book a Visit
            </a>
            <button
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
              className={`p-2 lg:hidden ${scrolled ? "text-espresso" : "text-ivory"}`}
            >
              <Menu size={26} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}

"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import Logo from "./Logo";
import { NAV_LINKS } from "@/lib/constants";

type MobileMenuProps = {
  open: boolean;
  onClose: () => void;
};

const panelVariants = {
  hidden: { x: "100%" },
  visible: { x: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
  exit: { x: "100%", transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } },
};

const listVariants = {
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.2 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

/**
 * Full-screen, editorial mobile navigation — a refined slide-in panel with
 * staggered link reveals rather than a generic bottom sheet.
 */
export default function MobileMenu({ open, onClose }: MobileMenuProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex flex-col bg-espresso text-ivory md:hidden"
          initial="hidden"
          animate="visible"
          exit="exit"
          variants={panelVariants}
        >
          <div className="container-luxe flex items-center justify-between py-6">
            <Logo tone="light" />
            <button
              aria-label="Close menu"
              onClick={onClose}
              className="p-2 text-ivory/80 transition hover:text-brass"
            >
              <X size={26} strokeWidth={1.5} />
            </button>
          </div>

          <div className="hairline-brass opacity-30" />

          <motion.nav
            className="container-luxe flex flex-1 flex-col justify-center gap-2"
            variants={listVariants}
            initial="hidden"
            animate="visible"
          >
            {NAV_LINKS.map((link) => (
              <motion.a
                key={link.href}
                href={link.href}
                onClick={onClose}
                variants={itemVariants}
                className="border-b border-ivory/10 py-5 font-serif text-4xl tracking-wide text-ivory transition-colors hover:text-brass"
              >
                {link.label}
              </motion.a>
            ))}
            <motion.a
              variants={itemVariants}
              href="#book-a-visit"
              onClick={onClose}
              className="mt-8 inline-flex w-fit items-center bg-brass px-8 py-4 font-sans text-sm uppercase tracking-widest2 text-espresso transition hover:bg-brass-light"
            >
              Book a Visit
            </motion.a>
          </motion.nav>

          <div className="container-luxe pb-10 text-xs uppercase tracking-widest2 text-ivory/40">
            Guwahati, Assam
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

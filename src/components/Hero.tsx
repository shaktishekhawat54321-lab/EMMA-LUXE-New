"use client";

import { motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import FacadePhoto from "./FacadePhoto";
import { BRAND } from "@/lib/constants";

const fadeUp = {
  hidden: { opacity: 0, y: 28 },
  visible: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] },
  }),
};

/**
 * Full-bleed hero using the real showroom facade as its background, with a
 * bottom-to-top dark gradient overlay so the headline stays legible.
 */
export default function Hero() {
  return (
    <section
      id="top"
      className="relative flex h-[100svh] min-h-[640px] w-full items-end overflow-hidden"
    >
      <div className="absolute inset-0">
        <FacadePhoto
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-espresso via-espresso/55 to-espresso/20" />
        <div className="absolute inset-0 bg-espresso/10" />
      </div>

      <div className="container-luxe relative z-10 pb-24 pt-40 sm:pb-32">
        <motion.p
          custom={0}
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="eyebrow mb-6 text-ivory/90"
        >
          {BRAND.eyebrow}
        </motion.p>

        <motion.h1
          custom={0.15}
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="font-serif text-6xl leading-[0.95] tracking-wide text-ivory sm:text-7xl md:text-8xl lg:text-[7.5rem]"
        >
          {BRAND.name}
        </motion.h1>

        <motion.p
          custom={0.3}
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="mt-6 max-w-xl font-serif text-xl italic text-ivory/85 sm:text-2xl"
        >
          {BRAND.tagline}.
        </motion.p>

        <motion.div
          custom={0.45}
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="mt-12 flex flex-col gap-4 sm:flex-row sm:items-center"
        >
          <a
            href="#book-a-visit"
            className="inline-flex items-center justify-center bg-brass px-9 py-4 font-sans text-sm uppercase tracking-widest2 text-espresso transition duration-300 ease-luxe hover:bg-brass-light"
          >
            Book a Showroom Visit
          </a>
          <a
            href="#collections"
            className="inline-flex items-center justify-center border border-ivory/50 px-9 py-4 font-sans text-sm uppercase tracking-widest2 text-ivory transition duration-300 ease-luxe hover:border-ivory hover:bg-ivory/10"
          >
            Explore Collections
          </a>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2, duration: 0.8 }}
        className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 text-ivory/70"
      >
        <motion.div
          animate={{ y: [0, 8, 0] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        >
          <ChevronDown size={22} strokeWidth={1.2} />
        </motion.div>
      </motion.div>
    </section>
  );
}

"use client";

import { motion } from "framer-motion";
import { Instagram } from "lucide-react";
import PlaceholderImage from "./PlaceholderImage";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/constants";

const TILE_LABELS = [
  "Showroom Detail",
  "New Arrival",
  "Styled Vignette",
  "Material Study",
  "Client Install",
  "Behind The Scenes",
];

/**
 * Social proof strip teasing the Instagram feed. Image tiles are
 * placeholders until real post imagery/API integration is wired up.
 */
export default function InstagramStrip() {
  return (
    <section className="bg-espresso py-24 text-ivory sm:py-32">
      <div className="container-luxe">
        <div className="mb-12 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow mb-4">Follow Along</p>
            <h2 className="font-serif text-3xl sm:text-4xl">
              Follow @{INSTAGRAM_HANDLE}
            </h2>
          </div>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 border border-ivory/30 px-7 py-3 font-sans text-sm uppercase tracking-widest2 transition hover:border-brass hover:text-brass"
          >
            <Instagram size={16} strokeWidth={1.4} /> View Profile
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {TILE_LABELS.map((label, i) => (
            <motion.div
              key={label}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.6, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="group aspect-square overflow-hidden"
            >
              <div className="h-full w-full transition-transform duration-700 ease-luxe group-hover:scale-110">
                <PlaceholderImage label={label} className="from-stone/30 via-espresso/95 to-espresso" />
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

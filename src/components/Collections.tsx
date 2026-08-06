"use client";

import { motion } from "framer-motion";
import PlaceholderImage from "./PlaceholderImage";

// TODO: Replace each `image` placeholder with real showroom photography
// (e.g. "/images/collections/living-room.jpg") once available.
const COLLECTIONS = [
  {
    name: "Living Room",
    description: "Sculptural seating, statement coffee tables.",
    span: "lg:col-span-7",
  },
  {
    name: "Bedroom",
    description: "Serene, tactile, unmistakably restful.",
    span: "lg:col-span-5",
  },
  {
    name: "Dining",
    description: "Tables built for long, unhurried evenings.",
    span: "lg:col-span-5",
  },
  {
    name: "Office & Study",
    description: "Refined workspaces for considered focus.",
    span: "lg:col-span-7",
  },
  {
    name: "Outdoor",
    description: "All-weather luxury for terraces and gardens.",
    span: "lg:col-span-6",
  },
  {
    name: "Bespoke Interiors",
    description: "Fully custom pieces, designed around you.",
    span: "lg:col-span-6",
  },
];

/**
 * Asymmetric collections grid with hover-zoom imagery and minimal captions
 * revealed on interaction, in the spirit of an Italian design house catalog.
 */
export default function Collections() {
  return (
    <section id="collections" className="bg-ivory py-28 sm:py-36">
      <div className="container-luxe">
        <div className="mb-16 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow mb-4">Curated Collections</p>
            <h2 className="font-serif text-4xl text-espresso sm:text-5xl">
              A Room For Every Ambition
            </h2>
          </div>
          <p className="max-w-sm font-sans text-sm leading-relaxed text-espresso/60">
            Six worlds of design, each assembled from imported and
            designer-grade pieces — browse by room, or let us curate one
            entirely bespoke to you.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
          {COLLECTIONS.map((c, i) => (
            <motion.a
              key={c.name}
              href="#book-a-visit"
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.7, delay: (i % 2) * 0.08, ease: [0.22, 1, 0.36, 1] }}
              className={`group relative block aspect-[4/5] overflow-hidden sm:aspect-[4/5] ${c.span}`}
            >
              <div className="absolute inset-0 transition-transform duration-[900ms] ease-luxe group-hover:scale-110">
                <PlaceholderImage label={c.name} />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-espresso/80 via-espresso/10 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-95" />

              <div className="absolute inset-x-0 bottom-0 p-7">
                <h3 className="font-serif text-2xl text-ivory sm:text-3xl">{c.name}</h3>
                <p className="mt-2 max-h-0 overflow-hidden font-sans text-sm text-ivory/75 opacity-0 transition-all duration-500 ease-luxe group-hover:mt-2 group-hover:max-h-12 group-hover:opacity-100">
                  {c.description}
                </p>
              </div>
            </motion.a>
          ))}
        </div>
      </div>
    </section>
  );
}

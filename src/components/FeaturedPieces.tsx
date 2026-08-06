"use client";

import { motion } from "framer-motion";
import PlaceholderImage from "./PlaceholderImage";

// TODO: Replace with real flagship pieces, photography, and descriptions
// once the current showroom inventory / lookbook is finalized.
const PIECES = [
  {
    name: "The Lucera Sofa",
    description:
      "Hand-upholstered in Italian leather, its silhouette borrowed from mid-century restraint and modern comfort.",
  },
  {
    name: "Marchetti Dining Table",
    description:
      "Book-matched marble atop a solid brass base — a table built to outlast trends, and generations.",
  },
  {
    name: "Aurelio Lounge Chair",
    description:
      "A single sculpted curve of walnut and boucle, designed for the room's quietest corner.",
  },
];

/**
 * Editorial lookbook showcase for flagship pieces — large imagery, poetic
 * copy, and a soft "Price on Request" call to action rather than a hard sell.
 */
export default function FeaturedPieces() {
  return (
    <section className="bg-ivory py-28 sm:py-36">
      <div className="container-luxe">
        <div className="mb-16">
          <p className="eyebrow mb-4">The Lookbook</p>
          <h2 className="font-serif text-4xl text-espresso sm:text-5xl">
            Flagship Pieces
          </h2>
        </div>

        <div className="flex flex-col gap-24">
          {PIECES.map((piece, i) => (
            <motion.div
              key={piece.name}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              className={`grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16 ${
                i % 2 === 1 ? "lg:[&>*:first-child]:order-2" : ""
              }`}
            >
              <div className="lg:col-span-7">
                <div className="aspect-[16/11] overflow-hidden">
                  <PlaceholderImage label={piece.name} />
                </div>
              </div>
              <div className="lg:col-span-5">
                <span className="font-sans text-xs uppercase tracking-widest2 text-brass">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-4 font-serif text-3xl text-espresso sm:text-4xl">
                  {piece.name}
                </h3>
                <p className="mt-5 max-w-md font-sans text-base leading-relaxed text-espresso/65">
                  {piece.description}
                </p>
                <a
                  href="#book-a-visit"
                  className="mt-8 inline-flex items-center gap-3 border-b border-brass pb-1 font-sans text-sm uppercase tracking-widest2 text-brass transition hover:gap-4"
                >
                  Price on Request <span aria-hidden>&rarr;</span>
                </a>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

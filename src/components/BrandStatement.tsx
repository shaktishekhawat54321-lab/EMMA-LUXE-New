"use client";

import { motion } from "framer-motion";
import { Star } from "lucide-react";
import { BRAND } from "@/lib/constants";

/**
 * A short editorial "about" strip establishing Emma Luxe as the region's
 * first true luxury furniture house — calm, spacious, no hard sell.
 */
export default function BrandStatement() {
  return (
    <section className="bg-ivory py-28 sm:py-36">
      <div className="container-luxe">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-3xl text-center"
        >
          <p className="eyebrow mb-6">The Emma Luxe Story</p>
          <p className="font-serif text-3xl leading-snug text-espresso sm:text-4xl">
            Northeast India&rsquo;s first true luxury furniture house — a
            global design sensibility, handpicked collections, and a level
            of craft this region has never seen displayed under one roof.
          </p>
          <p className="mt-8 font-sans text-base leading-relaxed text-espresso/70 sm:text-lg">
            Every piece at Emma Luxe is sourced with intent — imported and
            designer-grade furniture curated for those who see their home as
            a statement of taste. Our in-house design consultants work
            alongside you, from first sketch to final placement, to bring an
            interior that feels entirely, quietly, luxurious.
          </p>

          <div className="mt-10 flex items-center justify-center gap-3">
            <div className="flex items-center gap-1 text-brass">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} size={18} fill="#B08D57" strokeWidth={0} />
              ))}
            </div>
            <span className="font-sans text-sm tracking-wide text-espresso/70">
              {BRAND.rating} on Google &mdash; the region&rsquo;s highest-rated
              luxury furniture showroom
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

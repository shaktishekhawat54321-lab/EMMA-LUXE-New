"use client";

import { motion } from "framer-motion";
import { Globe2, PenTool, Truck, Sparkles } from "lucide-react";

const REASONS = [
  {
    icon: Globe2,
    title: "Imported & Designer Collections",
    text: "Handpicked from the world's most respected furniture houses, brought to Northeast India for the first time.",
  },
  {
    icon: PenTool,
    title: "In-House Interior Design Consultation",
    text: "Our designers work with you personally — from spatial planning to final styling.",
  },
  {
    icon: Truck,
    title: "White-Glove Delivery & Installation",
    text: "Every piece arrives, is placed, and is finished with the same care it was designed with.",
  },
  {
    icon: Sparkles,
    title: "Bespoke & Made-to-Order Pieces",
    text: "Can't find exactly what you envision? We design and craft it around you.",
  },
];

/**
 * Four-item "why us" grid — icon + short copy, no boxes or shadows, just
 * hairline dividers to keep the layout calm and editorial.
 */
export default function WhyEmmaLuxe() {
  return (
    <section id="why-us" className="bg-espresso py-28 text-ivory sm:py-36">
      <div className="container-luxe">
        <div className="mb-16 max-w-2xl">
          <p className="eyebrow mb-4">Why Emma Luxe</p>
          <h2 className="font-serif text-4xl sm:text-5xl">
            The Only Address For Luxury Furniture In The Northeast
          </h2>
        </div>

        <div className="hairline mb-0 bg-ivory/10" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          {REASONS.map((r, i) => {
            const Icon = r.icon;
            return (
              <motion.div
                key={r.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.7, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
                className="border-b border-ivory/10 py-10 pr-6 sm:border-r sm:[&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:[&:nth-child(4n)]:border-r-0"
              >
                <Icon size={26} strokeWidth={1.2} className="mb-6 text-brass" />
                <h3 className="mb-3 font-serif text-xl">{r.title}</h3>
                <p className="font-sans text-sm leading-relaxed text-ivory/60">{r.text}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

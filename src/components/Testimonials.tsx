"use client";

import { motion } from "framer-motion";
import { Quote } from "lucide-react";

// TODO: Replace with verified client testimonials and, where permitted,
// their names/locations once collected.
const TESTIMONIALS = [
  {
    quote:
      "We had resigned ourselves to importing everything ourselves. Emma Luxe changed that entirely — the collection rivals showrooms we've visited in Milan.",
    author: "Private Residence, Guwahati",
  },
  {
    quote:
      "The consultation felt like working with a private architect, not a furniture store. Every recommendation understood the room before we did.",
    author: "Interior Client, Dispur",
  },
  {
    quote:
      "Walking into the showroom feels like stepping out of Guwahati entirely. It's the first time luxury furniture in the Northeast has felt effortless.",
    author: "Design Client, Guwahati",
  },
];

/**
 * Understated testimonial cards — quote mark, editorial serif quote, and a
 * simple attribution line. No star ratings or review-widget clutter here.
 */
export default function Testimonials() {
  return (
    <section className="bg-ivory py-28 sm:py-36">
      <div className="container-luxe">
        <div className="mb-16 max-w-2xl">
          <p className="eyebrow mb-4">In Their Words</p>
          <h2 className="font-serif text-4xl text-espresso sm:text-5xl">
            A Reputation Earned In Person
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-10 sm:grid-cols-3 sm:gap-8">
          {TESTIMONIALS.map((t, i) => (
            <motion.figure
              key={t.author}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.7, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="border-t border-espresso/10 pt-8"
            >
              <Quote size={22} strokeWidth={1} className="mb-6 text-brass" />
              <blockquote className="font-serif text-xl italic leading-snug text-espresso">
                &ldquo;{t.quote}&rdquo;
              </blockquote>
              <figcaption className="mt-6 font-sans text-xs uppercase tracking-widest2 text-espresso/45">
                {t.author}
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  );
}

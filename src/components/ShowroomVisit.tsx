"use client";

import { motion } from "framer-motion";
import { Clock, MapPin } from "lucide-react";
import FacadePhoto from "./FacadePhoto";
import { CONTACT } from "@/lib/constants";

const mapSrc = `https://www.google.com/maps?q=${encodeURIComponent(
  CONTACT.mapsQuery
)}&output=embed`;

const EXPECTATIONS = [
  "A private walkthrough of our full showroom floor, at your pace.",
  "One-on-one time with an in-house design consultant, no obligation.",
  "Material, finish, and fabric samples you can see and feel in person.",
  "Guidance on lead times for imported and made-to-order pieces.",
];

/**
 * Two-column "visit us" section: the real facade photo on the left,
 * practical visit details and a styled map embed on the right.
 */
export default function ShowroomVisit() {
  return (
    <section id="showroom" className="bg-ivory py-28 sm:py-36">
      <div className="container-luxe">
        <div className="mb-16 max-w-2xl">
          <p className="eyebrow mb-4">Visit Our Showroom</p>
          <h2 className="font-serif text-4xl text-espresso sm:text-5xl">
            Where Design Lives
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-16">
          <motion.div
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="relative aspect-[4/5] overflow-hidden rounded-sm shadow-[0_30px_60px_-20px_rgba(28,26,23,0.35)] sm:aspect-[5/6]">
              <FacadePhoto fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            </div>
            <p className="mt-5 font-serif text-lg italic text-espresso/70">
              Our Guwahati flagship &mdash; where design lives.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col justify-center"
          >
            <div className="flex items-start gap-4">
              <MapPin size={22} strokeWidth={1.3} className="mt-1 shrink-0 text-brass" />
              <div>
                <p className="font-sans text-xs uppercase tracking-widest2 text-espresso/50">
                  Address
                </p>
                <p className="mt-2 font-serif text-xl text-espresso">
                  {CONTACT.addressLine1}
                  <br />
                  {CONTACT.addressLine2}
                </p>
              </div>
            </div>

            <div className="hairline my-8" />

            <div className="flex items-start gap-4">
              <Clock size={22} strokeWidth={1.3} className="mt-1 shrink-0 text-brass" />
              <div>
                <p className="font-sans text-xs uppercase tracking-widest2 text-espresso/50">
                  Hours
                </p>
                <p className="mt-2 font-serif text-xl text-espresso">
                  {CONTACT.hoursLine}
                </p>
                <p className="mt-1 font-sans text-sm text-espresso/50">
                  {CONTACT.closedLine}
                </p>
              </div>
            </div>

            <div className="hairline my-8" />

            <div>
              <p className="mb-4 font-sans text-xs uppercase tracking-widest2 text-espresso/50">
                What To Expect
              </p>
              <ul className="space-y-3">
                {EXPECTATIONS.map((item) => (
                  <li
                    key={item}
                    className="flex gap-3 font-sans text-sm leading-relaxed text-espresso/70"
                  >
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brass" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-10 aspect-[16/9] overflow-hidden rounded-sm grayscale-[15%] contrast-[1.05] sepia-[8%]">
              <iframe
                title="Emma Luxe showroom location"
                src={mapSrc}
                className="h-full w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

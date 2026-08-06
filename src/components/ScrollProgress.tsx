"use client";

import { motion, useScroll, useSpring } from "framer-motion";

/**
 * Thin brass progress line fixed to the top of the viewport — a subtle,
 * ambient sense of motion as the visitor scrolls through the page.
 */
export default function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[70] h-[2px] origin-left bg-brass"
    />
  );
}

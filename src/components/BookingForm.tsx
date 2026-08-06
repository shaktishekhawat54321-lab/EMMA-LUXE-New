"use client";

import { useState, type FormEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { CONTACT, INTEREST_AREAS, TIME_SLOTS } from "@/lib/constants";

type FormState = {
  name: string;
  phone: string;
  email: string;
  date: string;
  timeSlot: string;
  interest: string;
  message: string;
};

const INITIAL_STATE: FormState = {
  name: "",
  phone: "",
  email: "",
  date: "",
  timeSlot: "",
  interest: INTEREST_AREAS[0],
  message: "",
};

/**
 * Mock client-side submission — swap this out for a real API call (e.g.
 * `await fetch("/api/booking", { method: "POST", body: JSON.stringify(data) })`)
 * once a backend endpoint exists. Kept as an isolated async function so that
 * wiring it up later is a one-line change, not a rewrite.
 */
async function submitBookingRequest(data: FormState): Promise<{ ok: true }> {
  // TODO: Replace with a real API route call once the backend is ready.
  await new Promise((resolve) => setTimeout(resolve, 900));
  return { ok: true };
}

function isSunday(dateString: string) {
  if (!dateString) return false;
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getDay() === 0;
}

const inputClasses =
  "w-full border-0 border-b border-espresso/20 bg-transparent py-3 font-sans text-espresso placeholder:text-espresso/40 focus:border-brass focus:outline-none focus:ring-0 transition-colors";

const labelClasses = "mb-2 block font-sans text-xs uppercase tracking-widest2 text-espresso/50";

export default function BookingForm() {
  const [form, setForm] = useState<FormState>(INITIAL_STATE);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [dateError, setDateError] = useState("");

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (isSunday(form.date)) {
      setDateError("Emma Luxe is closed on Sundays — please choose Mon–Sat.");
      return;
    }
    setDateError("");
    setStatus("submitting");

    try {
      await submitBookingRequest(form);
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col items-center rounded-sm border border-brass/30 bg-espresso/[0.02] px-8 py-20 text-center"
      >
        <CheckCircle2 size={40} strokeWidth={1.1} className="mb-6 text-brass" />
        <h3 className="font-serif text-2xl text-espresso sm:text-3xl">
          Thank you, {form.name.split(" ")[0] || "there"}.
        </h3>
        <p className="mt-4 max-w-md font-sans text-base text-espresso/65">
          Thank you, our design consultant will confirm your visit shortly.
        </p>
        <button
          onClick={() => {
            setForm(INITIAL_STATE);
            setStatus("idle");
          }}
          className="mt-8 font-sans text-sm uppercase tracking-widest2 text-brass underline underline-offset-4 hover:text-brass-light"
        >
          Book Another Visit
        </button>
      </motion.div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2">
      <div>
        <label className={labelClasses} htmlFor="name">
          Full Name
        </label>
        <input
          id="name"
          required
          type="text"
          placeholder="Your name"
          value={form.name}
          onChange={(e) => update("name", e.target.value)}
          className={inputClasses}
        />
      </div>

      <div>
        <label className={labelClasses} htmlFor="phone">
          Phone
        </label>
        <input
          id="phone"
          required
          type="tel"
          placeholder="+91 00000 00000"
          value={form.phone}
          onChange={(e) => update("phone", e.target.value)}
          className={inputClasses}
        />
      </div>

      <div>
        <label className={labelClasses} htmlFor="email">
          Email
        </label>
        <input
          id="email"
          required
          type="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={(e) => update("email", e.target.value)}
          className={inputClasses}
        />
      </div>

      <div>
        <label className={labelClasses} htmlFor="interest">
          Interest Area
        </label>
        <select
          id="interest"
          value={form.interest}
          onChange={(e) => update("interest", e.target.value)}
          className={`${inputClasses} appearance-none`}
        >
          {INTEREST_AREAS.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={labelClasses} htmlFor="date">
          Preferred Date
        </label>
        <input
          id="date"
          required
          type="date"
          value={form.date}
          onChange={(e) => {
            update("date", e.target.value);
            setDateError("");
          }}
          className={inputClasses}
        />
        <AnimatePresence>
          {dateError && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2 font-sans text-xs text-red-700/80"
            >
              {dateError}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div>
        <label className={labelClasses} htmlFor="timeSlot">
          Preferred Time
        </label>
        <select
          id="timeSlot"
          required
          value={form.timeSlot}
          onChange={(e) => update("timeSlot", e.target.value)}
          className={`${inputClasses} appearance-none`}
        >
          <option value="" disabled>
            Select a time slot
          </option>
          {TIME_SLOTS.map((slot) => (
            <option key={slot} value={slot}>
              {slot}
            </option>
          ))}
        </select>
      </div>

      <div className="sm:col-span-2">
        <label className={labelClasses} htmlFor="message">
          Message <span className="normal-case text-espresso/30">(optional)</span>
        </label>
        <textarea
          id="message"
          rows={3}
          placeholder="Tell us a little about what you're looking for..."
          value={form.message}
          onChange={(e) => update("message", e.target.value)}
          className={`${inputClasses} resize-none`}
        />
      </div>

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={status === "submitting"}
          className="inline-flex w-full items-center justify-center bg-brass px-9 py-4 font-sans text-sm uppercase tracking-widest2 text-espresso transition duration-300 ease-luxe hover:bg-brass-light disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {status === "submitting" ? "Sending..." : "Request Your Visit"}
        </button>

        <p className="mt-6 font-sans text-xs text-espresso/45">
          {CONTACT.hoursLine} &middot; {CONTACT.closedLine}
        </p>
      </div>
    </form>
  );
}

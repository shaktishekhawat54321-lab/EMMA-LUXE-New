"use client";

import { useState, type FormEvent } from "react";
import { Facebook, Instagram, Mail } from "lucide-react";
import Logo from "./Logo";
import { BRAND, CONTACT, INSTAGRAM_URL, NAV_LINKS } from "@/lib/constants";

export default function Footer() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  function handleSubscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // TODO: Wire this up to a real newsletter provider (Mailchimp, Klaviyo,
    // an API route, etc.) once one is chosen.
    setSubscribed(true);
  }

  return (
    <footer id="contact" className="bg-espresso pt-24 text-ivory">
      <div className="container-luxe">
        <div className="grid grid-cols-1 gap-14 pb-16 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          <div>
            <Logo tone="light" />
            <p className="mt-6 font-sans text-sm leading-relaxed text-ivory/55">
              {BRAND.tagline}. Northeast India&rsquo;s premier destination for
              imported and designer-grade furniture.
            </p>
          </div>

          <div>
            <p className="mb-5 font-sans text-xs uppercase tracking-widest2 text-ivory/40">
              Visit
            </p>
            <p className="font-sans text-sm leading-relaxed text-ivory/70">
              {CONTACT.addressLine1}
              <br />
              {CONTACT.addressLine2}
            </p>
            <p className="mt-4 font-sans text-sm text-ivory/70">{CONTACT.hoursLine}</p>
            <p className="font-sans text-sm text-ivory/40">{CONTACT.closedLine}</p>
          </div>

          <div>
            <p className="mb-5 font-sans text-xs uppercase tracking-widest2 text-ivory/40">
              Quick Links
            </p>
            <ul className="space-y-3">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="font-sans text-sm text-ivory/70 transition hover:text-brass"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-6 space-y-2">
              {/* TODO: Replace with the real showroom phone number. */}
              <a
                href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}
                className="block font-sans text-sm text-ivory/70 transition hover:text-brass"
              >
                {CONTACT.phone}
              </a>
              {/* TODO: Replace with the real business email address. */}
              <a
                href={`mailto:${CONTACT.email}`}
                className="block font-sans text-sm text-ivory/70 transition hover:text-brass"
              >
                {CONTACT.email}
              </a>
            </div>
            <div className="mt-6 flex items-center gap-4">
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Emma Luxe on Instagram"
                className="text-ivory/60 transition hover:text-brass"
              >
                <Instagram size={19} strokeWidth={1.4} />
              </a>
              {/* TODO: Replace with the real Facebook page URL, or remove if none exists. */}
              <a
                href="#"
                aria-label="Emma Luxe on Facebook"
                className="text-ivory/60 transition hover:text-brass"
              >
                <Facebook size={19} strokeWidth={1.4} />
              </a>
              <a
                href={`mailto:${CONTACT.email}`}
                aria-label="Email Emma Luxe"
                className="text-ivory/60 transition hover:text-brass"
              >
                <Mail size={19} strokeWidth={1.4} />
              </a>
            </div>
          </div>

          <div>
            <p className="mb-5 font-sans text-xs uppercase tracking-widest2 text-ivory/40">
              Newsletter
            </p>
            <p className="mb-5 font-sans text-sm leading-relaxed text-ivory/60">
              Be the first to know about new collections.
            </p>
            {subscribed ? (
              <p className="font-serif italic text-brass">You&rsquo;re on the list.</p>
            ) : (
              <form onSubmit={handleSubscribe} className="flex items-center border-b border-ivory/25 focus-within:border-brass">
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your email"
                  className="w-full bg-transparent py-2.5 font-sans text-sm text-ivory placeholder:text-ivory/35 focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 font-sans text-xs uppercase tracking-widest2 text-brass transition hover:text-brass-light"
                >
                  Join
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="hairline-brass" />

        <div className="flex flex-col items-center justify-between gap-4 py-8 sm:flex-row">
          <p className="font-sans text-xs text-ivory/35">
            &copy; {new Date().getFullYear()} {BRAND.name}. All rights reserved.
          </p>
          <p className="font-sans text-xs uppercase tracking-widest2 text-ivory/35">
            Guwahati &middot; Assam &middot; India
          </p>
        </div>
      </div>
    </footer>
  );
}

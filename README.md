# Emma Luxe

Northeast India's premier luxury furniture showroom — Guwahati, Assam. Built with Next.js 14 (App Router), TypeScript, Tailwind CSS, and Framer Motion.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run build   # production build
npm run start   # serve the production build
npm run lint    # ESLint
```

## Project Structure

```
src/
  app/            # App Router entry (layout, page, global styles)
  components/     # One component per section (Hero, Collections, BookingForm, ...)
  lib/constants.ts# Business info, contact details, nav links — single source of truth
public/images/    # Static imagery
```

## Before Launch — Replace These Placeholders

Search the codebase for `TODO` to find every spot below in context.

- **Showroom facade photo** — drop the real photograph in at
  `public/images/emma-luxe-facade.jpg`. `FacadePhoto.tsx` tries this path
  first and only falls back to the illustrated placeholder
  (`emma-luxe-facade-placeholder.svg`) if it's missing — no code changes
  needed once the real file is added.
- **Collection & product photography** — every `PlaceholderImage` usage
  (Collections, Featured Pieces, Instagram strip) is marked "Replace with
  showroom photography" and should be swapped for real `next/image` usage.
- **Phone number & email** — `src/lib/constants.ts` (`CONTACT.phone`,
  `CONTACT.email`).
- **Instagram handle** — `src/lib/constants.ts` (`INSTAGRAM_HANDLE`); the
  live handle wasn't confirmed at build time.
- **Facebook URL** — `Footer.tsx`, currently a `#` placeholder.
- **Booking form submission** — `BookingForm.tsx`'s `submitBookingRequest`
  is a mock; wire it to a real API route when the backend exists.
- **Newsletter signup** — `Footer.tsx`'s `handleSubscribe` is a mock; wire
  it to a real ESP/API when one is chosen.

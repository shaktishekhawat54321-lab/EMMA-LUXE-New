// Central source of truth for real Emma Luxe business information.
// Keeping this in one file makes it trivial to swap in real assets/contact
// details as they become available, without hunting through components.

export const BRAND = {
  name: "Emma Luxe",
  tagline: "Furniture That Defines Luxury",
  eyebrow: "Northeast India's Luxury Furniture Destination",
  rating: 4.8,
  ratingLabel: "Google Rating",
};

export const CONTACT = {
  addressLine1: "Lalung Gaon Rd, near Puno Trampoline Park",
  addressLine2: "Ahom Gaon, Guwahati, Assam 781040",
  addressFull:
    "Lalung Gaon Rd, near Puno Trampoline Park, Ahom Gaon, Guwahati, Assam 781040",
  hoursLine: "Mon – Sat, 10:00 AM – 7:00 PM",
  closedLine: "Closed Sundays",
  // TODO: Replace with the real showroom contact number before launch.
  phone: "+91 00000 00000",
  // TODO: Replace with the real business email before launch.
  email: "hello@emmaluxe.in",
  mapsQuery:
    "Lalung Gaon Rd, near Puno Trampoline Park, Ahom Gaon, Guwahati, Assam 781040",
};

// TODO: Confirm the live Instagram handle and swap it in here — used across
// the Instagram strip and footer social links.
export const INSTAGRAM_HANDLE = "emmaluxe";
export const INSTAGRAM_URL = `https://instagram.com/${INSTAGRAM_HANDLE}`;

// TODO: Replace the placeholder facade illustration with the real showroom
// photograph. Drop the real file in at this exact path (jpg/webp/png all
// work) and the <FacadePhoto /> component will pick it up automatically —
// no code changes required.
export const FACADE_IMAGE = {
  real: "/images/emma-luxe-facade.jpg",
  placeholder: "/images/emma-luxe-facade-placeholder.svg",
  alt: "Emma Luxe showroom facade — a two-story glass-fronted building with warm taupe stone cladding and brass signage reading 'Emma Luxe, Furniture That Defines Luxury', in Guwahati, Assam.",
};

export const NAV_LINKS = [
  { label: "Collections", href: "#collections" },
  { label: "Why Us", href: "#why-us" },
  { label: "Showroom", href: "#showroom" },
  { label: "Book a Visit", href: "#book-a-visit" },
  { label: "Contact", href: "#contact" },
];

export const TIME_SLOTS = [
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
];

export const INTEREST_AREAS = [
  "Living Room",
  "Bedroom",
  "Dining",
  "Office & Study",
  "Outdoor",
  "Bespoke Interiors",
  "Other",
];

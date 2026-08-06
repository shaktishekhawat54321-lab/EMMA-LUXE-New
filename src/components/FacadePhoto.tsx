"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";
import { FACADE_IMAGE } from "@/lib/constants";

type FacadePhotoProps = Omit<ImageProps, "src" | "alt"> & {
  alt?: string;
};

/**
 * Renders the real showroom facade photo when it exists at
 * `/public/images/emma-luxe-facade.jpg`, and transparently falls back to a
 * crafted illustration otherwise. Once the real photograph is added to the
 * repo at that path, this component upgrades automatically — no code change.
 */
export default function FacadePhoto({ alt, ...props }: FacadePhotoProps) {
  const [src, setSrc] = useState(FACADE_IMAGE.real);

  return (
    <Image
      {...props}
      src={src}
      alt={alt ?? FACADE_IMAGE.alt}
      onError={() => setSrc(FACADE_IMAGE.placeholder)}
    />
  );
}

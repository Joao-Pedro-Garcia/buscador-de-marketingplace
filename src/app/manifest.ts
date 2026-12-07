import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PRICEHUNTER",
    short_name: "PriceHunter",
    description: "Encontre. Compare. Economize.",
    start_url: "/",
    display: "standalone",
    background_color: "#10131B",
    theme_color: "#10131B",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["undici", "fast-xml-parser"],
  outputFileTracingIncludes: {
    "/*": ["./data/latest.json", "./data/index.json", "./data/executive-brief.json", "./data/archive/*.json"],
  },
};

export default config;

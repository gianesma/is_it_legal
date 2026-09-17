import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@site-compliance/shared", "@site-compliance/ui"],
  poweredByHeader: false,
};
export default config;

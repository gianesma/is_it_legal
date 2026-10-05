import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@site-compliance/shared", "@site-compliance/ui"],
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/api/v1/scans/*/report.pdf": ["./src/fonts/pdf/*.ttf", "./src/fonts/pdf/LICENSE_DEJAVU.txt"],
  },
};
export default config;

import type { NextConfig } from "next";
import { dirname } from "path";
import { fileURLToPath } from "url";
import { uploadBodySizeLimit } from "./config/file-storage";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: { bodySizeLimit: uploadBodySizeLimit },
  },
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;

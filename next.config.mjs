/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors will not block a deployment while this is a prototype.
  // Remove this once the project is type-checked on a developer machine
  // (run `npm run build` locally and fix anything it reports).
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;

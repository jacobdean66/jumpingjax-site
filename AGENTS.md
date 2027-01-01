<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Jumping Jax website deployments

**Rule for every agent: we do not use Vercel.** Do not deploy, preview, configure or check anything there, and do not use Vercel tools or connectors. We use Deployment Studio, which we built and run on Contabo.

Use Deployment Studio for Jumping Jax website releases. Do not use Vercel for this site, even if the repository contains Vercel configuration. When a release is requested, use the existing GitHub main → Deployment Studio workflow. Verify the release in Deployment Studio and on the live site before reporting it live. A preview or GitHub commit alone does not confirm production.

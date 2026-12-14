import { loadWebsiteRentals } from '@/lib/rentals/public-catalog';
import { probeStagingCatalog } from '@/lib/staging-catalog-readiness';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const result = await probeStagingCatalog({
    siteOrigin: process.env.JUMPINGJAX_STAGING_SITE_URL,
    requestHost: request.headers.get('host'),
    vercelEnvironment: process.env.VERCEL_ENV,
    supabaseOrigin: process.env.NEXT_PUBLIC_SUPABASE_URL,
    hasServiceKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  }, loadWebsiteRentals);
  return Response.json(result, {status: result.httpStatus, headers: {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  }});
}

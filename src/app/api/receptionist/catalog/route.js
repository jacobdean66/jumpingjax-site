// Copy catalog.mjs and catalog-route.mjs to src/lib/receptionist/, then place
// this file at src/app/api/receptionist/catalog/route.js in the existing site.
import {loadWebsiteRentals} from '@/lib/rentals/public-catalog';
import {createCatalogGet} from '../../../../lib/receptionist/catalog-route.mjs';

export const dynamic='force-dynamic';
export const GET=createCatalogGet({loadWebsiteRentals});

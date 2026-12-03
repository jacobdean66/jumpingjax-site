import {projectPublicCatalog} from './catalog.mjs';

/** Website route uses the same public catalog loader as its rental pages. */
export function createCatalogGet({loadWebsiteRentals,clock=Date.now}={}){
  if(typeof loadWebsiteRentals!=='function'||typeof clock!=='function')
    throw new TypeError('Website public catalog loader required');
  return async function GET(){
    try{
      const observedAt=new Date(clock()).toISOString();
      const publicItems=await loadWebsiteRentals();
      if(!Array.isArray(publicItems)||publicItems.length>200)
        throw new Error('Public catalog unavailable');
      // The current loader returns only public-approved inventory rows.
      // Omit zero or invalid prices rather than inventing a current quote.
      const items=publicItems.map(item=>({categoryId:item.categoryId,slug:item.slug,
        title:item.title,shortDescription:item.shortDescription??'',description:item.description,
        ageRecommendation:item.ageRecommendation,setupRequirements:item.setupRequirements,
        dimensions:item.dimensions,imageSrc:item.imageSrc,sourceMode:'approved-inventory',
        startingPrice:Number.isFinite(item.startingPrice)&&item.startingPrice>0?item.startingPrice:null,
        publicVisible:true,active:true}));
      const catalog=projectPublicCatalog({tenantId:'jumping-jax',items,observedAt,now:clock()});
      return Response.json(catalog,{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
    }catch{
      return Response.json({error:'catalog_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
  };
}

import {createHash} from 'node:crypto';

const TENANT='jumping-jax';
const ORIGIN='https://jumpingjaxllc.com';
const CATEGORY=new Set(['bounce-houses','combos','inflatable-games','obstacle-courses','slides','water-slides','foam-parties','accessories','yard-games']);
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AGE_MS=5*60_000;
export const CATALOG_MAX_BYTES=256_000;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso=value=>Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;

/** Optional, canonical website-public details. Never infer measurements from prose. */
function publicDetails(item){
  const details={};
  for(const [field,limit] of [['description',4000],['ageRecommendation',400]]){
    const value=item[field];if(value===undefined||value===null)continue;
    if(typeof value!=='string'||value.length>limit||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw new TypeError('Invalid public catalog detail');
    details[field]=value.trim();
  }
  if(item.setupRequirements!==undefined&&item.setupRequirements!==null){
    if(!Array.isArray(item.setupRequirements)||item.setupRequirements.length>20||
       item.setupRequirements.some(value=>typeof value!=='string'||value.length>400||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)))throw new TypeError('Invalid public setup requirements');
    details.setupRequirements=item.setupRequirements.map(value=>value.trim()).filter(Boolean);
  }
  if(item.dimensions!==undefined&&item.dimensions!==null){
    if(typeof item.dimensions!=='object'||Array.isArray(item.dimensions))throw new TypeError('Invalid labeled rental dimensions');
    const dimensions={};
    for(const field of ['lengthFt','widthFt','heightFt']){
      const value=item.dimensions[field];
      if(value===undefined||value===null)dimensions[field]=null;
      else if(typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=1000)dimensions[field]=value;
      else throw new TypeError('Invalid labeled rental dimensions');
    }
    details.dimensions=dimensions;
  }
  const image=item.imageUrl??item.imageSrc;
  if(image!==undefined&&image!==null&&image!==''){
    if(typeof image!=='string'||image.length>2048)throw new TypeError('Invalid public image URL');
    let url;try{url=new URL(image,ORIGIN);}catch{throw new TypeError('Invalid public image URL');}
    if(url.protocol!=='https:'||url.username||url.password||url.hash||
       [...url.searchParams.keys()].some(key=>/token|secret|signature|api.?key|password|session/i.test(key)))throw new TypeError('Invalid public image URL');
    details.imageUrl=url.href;
  }
  return details;
}

/** Project only website-public rental fields. Static catalog prices are not verified current quotes. */
export function projectPublicCatalog({tenantId,items,observedAt,now=Date.now()}={}){
  if(tenantId!==TENANT||!Array.isArray(items)||items.length>200||!iso(observedAt)||
    Date.parse(observedAt)>now||now-Date.parse(observedAt)>60_000)
    throw new TypeError('Current tenant website catalog required');
  const seen=new Set(),rentals=[];
  for(const item of items){
    if(item?.publicVisible!==true||item.active!==true)continue;
    const category=item.categoryId,slug=item.slug;
    if(!CATEGORY.has(category)||typeof slug!=='string'||slug.length>80||!SLUG.test(slug)||
      typeof item.title!=='string'||!item.title.trim()||item.title.length>120||
      typeof item.shortDescription!=='string'||item.shortDescription.length>400||
      !['approved-inventory','public-static-fallback'].includes(item.sourceMode))
      throw new TypeError('Invalid public catalog item');
    const id=`${category}/${slug}`;
    if(seen.has(id))throw new Error('Duplicate public catalog item');
    seen.add(id);
    const price=item.sourceMode==='approved-inventory'&&item.startingPrice!==null&&item.startingPrice!==undefined
      ?Number(item.startingPrice):null;
    if(price!==null&&(!Number.isFinite(price)||price<=0||price>10_000||Math.round(price*100)!==price*100))
      throw new TypeError('Approved listed price required');
    rentals.push({id,categoryId:category,slug,title:item.title.trim(),
      shortDescription:item.shortDescription.trim(),url:`${ORIGIN}/rentals/${category}/${slug}`,
      listedStartingPriceUsd:price,priceBasis:price===null?null:'website-listed-starting-price',
      sourceMode:item.sourceMode,...publicDetails(item)});
  }
  rentals.sort((a,b)=>a.categoryId.localeCompare(b.categoryId)||a.title.localeCompare(b.title));
  const body={schema:1,tenantId:TENANT,source:'jumping-jax-public-rental-catalog',
    sourceUrl:`${ORIGIN}/rentals`,observedAt,expiresAt:new Date(Date.parse(observedAt)+AGE_MS).toISOString(),
    availabilityVerified:false,bookingConfirmed:false,items:rentals};
  const snapshot={...body,digest:hash(body)};
  if(Buffer.byteLength(JSON.stringify(snapshot))>CATALOG_MAX_BYTES)throw new TypeError('Public catalog exceeds bounded detail capacity');
  return snapshot;
}

export function readPublicCatalog(snapshot,{tenantId,now=Date.now()}={}){
  if(tenantId!==TENANT||snapshot?.schema!==1||snapshot.tenantId!==TENANT||
    snapshot.source!=='jumping-jax-public-rental-catalog'||snapshot.sourceUrl!==`${ORIGIN}/rentals`||
    snapshot.availabilityVerified!==false||snapshot.bookingConfirmed!==false||
    !iso(snapshot.observedAt)||!iso(snapshot.expiresAt)||
    Date.parse(snapshot.expiresAt)-Date.parse(snapshot.observedAt)!==AGE_MS||
    Date.parse(snapshot.observedAt)>now||Date.parse(snapshot.expiresAt)<=now||
    !Array.isArray(snapshot.items)||snapshot.items.length>200)
    throw new Error('Current tenant public catalog unavailable');
  if(Buffer.byteLength(JSON.stringify(snapshot))>CATALOG_MAX_BYTES)throw new Error('Public catalog exceeds bounded detail capacity');
  const {digest,...body}=snapshot;
  if(!/^[a-f0-9]{64}$/.test(digest??'')||hash(body)!==digest)
    throw new Error('Public catalog integrity failed');
  for(const item of snapshot.items){
    if(!CATEGORY.has(item.categoryId)||!SLUG.test(item.slug??'')||
      item.id!==`${item.categoryId}/${item.slug}`||
      item.url!==`${ORIGIN}/rentals/${item.id}`||
      !['approved-inventory','public-static-fallback'].includes(item.sourceMode)||
      (item.sourceMode==='public-static-fallback'&&item.listedStartingPriceUsd!==null))
      throw new Error('Invalid public catalog item');
    publicDetails(item);
  }
  return body;
}

/** Fixed HTTPS host and bounded JSON response; no website admin credential or browser session. */
export async function fetchPublicCatalog({tenantId,fetchImpl=fetch,clock=Date.now,timeoutMs=1500}={}){
  if(tenantId!==TENANT||typeof clock!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>5000)
    throw new TypeError('Fixed tenant catalog request required');
  const response=await fetchImpl(`${ORIGIN}/api/receptionist/catalog`,{
    method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))
    throw new Error('Website catalog unavailable');
  if(!response.body)throw new Error('Website catalog response invalid');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>CATALOG_MAX_BYTES)throw new Error('Website catalog response invalid');chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks,size);
  if(bytes.length<2)throw new Error('Website catalog response invalid');
  // The website creates observedAt after the request begins. Validate against
  // receipt time, then retain the validated snapshot for downstream readers.
  const snapshot=JSON.parse(bytes.toString('utf8'));
  readPublicCatalog(snapshot,{tenantId,now:clock()});
  return snapshot;
}

/** The phone can browse examples and ask for an event date; a listing is not a free slot. */
export function answerCatalogQuestion(catalog,{tenantId,text,now=Date.now()}={}){
  const current=readPublicCatalog(catalog,{tenantId,now});
  if(typeof text!=='string'||!text.trim()||text.length>2000)throw new TypeError('Bounded question required');
  const q=text.toLowerCase(),category=/\b(?:waterslides?|water[ -]?slides?)\b/.test(q)?'water-slides':
    /\b(?:bounce[ -]?houses?|bouncers?)\b/.test(q)?'bounce-houses':
    /\b(?:combos?)\b/.test(q)?'combos':null;
  const match=current.items.find(item=>q.includes(item.title.toLowerCase()));
  if(match){
    const price=match.listedStartingPriceUsd===null?'':
      ` The website lists a starting price of ${match.listedStartingPriceUsd} dollars; delivery and final total need verification.`;
    return {text:`${match.title} is listed at ${match.url}.${price} What event date are you considering? I cannot confirm availability or a booking from the catalog.`,
      sourceIds:[match.url],kind:'catalog-listing',availabilityVerified:false,bookingConfirmed:false};
  }
  const items=current.items.filter(item=>!category||item.categoryId===category).slice(0,3);
  if(!items.length)return {text:'I could not verify a matching rental listing right now. Which inflatable did you mean?',
    sourceIds:[current.sourceUrl],kind:'catalog-unmatched',availabilityVerified:false,bookingConfirmed:false};
  return {text:`The website lists ${items.map(item=>item.title).join(', ')}. You can browse at ${category?`${ORIGIN}/rentals/${category}`:current.sourceUrl}. Which item and event date are you considering? Listed items are not confirmed available.`,
    sourceIds:[category?`${ORIGIN}/rentals/${category}`:current.sourceUrl],kind:'catalog-listing',
    availabilityVerified:false,bookingConfirmed:false};
}

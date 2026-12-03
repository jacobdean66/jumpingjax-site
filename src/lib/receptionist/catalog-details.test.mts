import assert from 'node:assert/strict';import test from 'node:test';
import {projectPublicCatalog,readPublicCatalog,fetchPublicCatalog} from './catalog.mjs';
import {createCatalogGet} from './catalog-route.mjs';
import {inventoryRowToRental} from '../rentals/public-catalog';
const now=Date.parse('2026-12-03T18:00:00Z'),tenantId='jumping-jax';
const item={categoryId:'water-slides',slug:'fixture-slide',title:'Fixture Slide 99 feet',shortDescription:'Old description says 99 feet.',sourceMode:'approved-inventory',startingPrice:250,publicVisible:true,active:true};
const project=(items:unknown[])=>projectPublicCatalog({tenantId,items,observedAt:new Date(now).toISOString(),now});
test('public catalog preserves labeled canonical L/W/H and full public details without private fields',()=>{
 const snapshot=project([{...item,description:'Full public product description.',ageRecommendation:'Ages 5+ with supervision.',setupRequirements:['120V outlet','Garden hose'],dimensions:{lengthFt:25,widthFt:11,heightFt:15},imageSrc:'/inflatables/fixture.webp',password:'private',customerEmail:'private@example.com',internalNotes:'private'}]);
 const value=readPublicCatalog(snapshot,{tenantId,now}).items[0];
 assert.deepEqual(value.dimensions,{lengthFt:25,widthFt:11,heightFt:15});assert.equal(value.description,'Full public product description.');assert.equal(value.ageRecommendation,'Ages 5+ with supervision.');assert.deepEqual(value.setupRequirements,['120V outlet','Garden hose']);assert.equal(value.imageUrl,'https://jumpingjaxllc.com/inflatables/fixture.webp');assert.doesNotMatch(JSON.stringify(value),/private|password|customerEmail|internalNotes/);
});
test('same existing route uses latest owner dimensions over stale database/title/description/photo measurements',async()=>{
 const row=(slug:string)=>({slug,category_id:'water-slides',title:'19-foot fixture',short_description:'Old 12-foot description',description:'Published description',starting_price:250,image_src:'/slide.webp',image_alt:'Public slide',age_recommendation:'5+',setup_requirements:['Level ground'],public_visible:true,is_active:true,length_ft:99,width_ft:98,height_ft:19});
 const loadWebsiteRentals=async()=>['mini-waterslide','ruby-falls-waterslide-with-deep-pool','island-breeze-combo-waterslide'].map(slug=>inventoryRowToRental(row(slug)));
 const response=await createCatalogGet({loadWebsiteRentals,clock:()=>now})();assert.equal(response.status,200);const catalog=await response.json();const find=(slug:string)=>catalog.items.find((i:{slug:string})=>i.slug===slug);
 assert.deepEqual(find('mini-waterslide').dimensions,{lengthFt:15,widthFt:10,heightFt:8});assert.deepEqual(find('ruby-falls-waterslide-with-deep-pool').dimensions,{lengthFt:35,widthFt:11,heightFt:18});assert.equal(find('island-breeze-combo-waterslide').dimensions.heightFt,16);
});
test('legacy records remain readable and absent measurements never come from the title',()=>{
 const legacy=project([item]);assert.equal(readPublicCatalog(legacy,{tenantId,now}).items[0].dimensions,undefined);
 const partial=project([{...item,dimensions:{lengthFt:25,widthFt:null,heightFt:null}}]);assert.deepEqual(partial.items[0].dimensions,{lengthFt:25,widthFt:null,heightFt:null});
});
test('invalid public details or secret-bearing image URLs fail closed instead of being truncated or exposed',()=>{
 for(const extra of [{description:'x'.repeat(4001)},{setupRequirements:['x'.repeat(401)]},{setupRequirements:'not-an-array'},{dimensions:{lengthFt:-1,widthFt:10,heightFt:15}},{imageSrc:'https://user:secret@example.com/photo.jpg'},{imageSrc:'javascript:alert(1)'}])assert.throws(()=>project([{...item,...extra}]));
});
test('catalog transport accepts detailed snapshots above the old 100KB cap but is bounded at 256KB',async()=>{
 const items=Array.from({length:100},(_,i)=>({...item,slug:'slide-'+i,description:'Verified detail '.repeat(70),dimensions:{lengthFt:25,widthFt:11,heightFt:15}}));const snapshot=project(items);assert.ok(Buffer.byteLength(JSON.stringify(snapshot))>100000);
 const fetched=await fetchPublicCatalog({tenantId,clock:()=>now,fetchImpl:async()=>Response.json(snapshot)});assert.equal(fetched.items.length,100);
 assert.throws(()=>project(Array.from({length:200},(_,i)=>({...item,slug:'huge-'+i,description:'x'.repeat(3000)}))));
});

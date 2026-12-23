import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { activeHomepagePhoto, resolveHomepagePlan, parseHomepagePhotoSetting, photoObjectPath, validPhotoDate, isMissingHomepagePhoto, MAX_HOMEPAGE_PHOTO_BYTES } from "./homepage-photo";
import { normalizeHomepagePhoto } from "./admin/homepage-photo-store";
import { readFileSync } from "node:fs";

const id = "23d4f0b1-2442-4982-89ca-32e888e883bc";
const current = { kind: "custom", id, alt: "Winter hours", width: 504, height: 628, expiresOn: "2027-01-04" };
test("old flyer, custom image, removal and expiration honor Eastern dates", () => {
  const last = new Date("2027-01-05T04:59:59Z");
  const after = new Date("2027-01-05T05:00:00Z");
  assert.match(activeHomepagePhoto({kind:"default"}, last)?.src ?? "", /holiday-hours-2026-2027/);
  assert.equal(activeHomepagePhoto(parseHomepagePhotoSetting(current), last)?.src, "/api/homepage-photo?v=" + id);
  assert.equal(activeHomepagePhoto(parseHomepagePhotoSetting(current), after), null);
  assert.equal(activeHomepagePhoto({kind:"removed"}, last), null);
  assert.equal(activeHomepagePhoto({kind:"unavailable"}, last), null);
  assert.equal(activeHomepagePhoto({kind:"default"}, after), null);
  assert.ok(activeHomepagePhoto(parseHomepagePhotoSetting({...current, expiresOn:null}), after));
});
test("invalid dates, paths, oversized metadata and unexpected fields never select an asset", () => {
  assert.equal(validPhotoDate("2027-02-30"), false);
  assert.equal(isMissingHomepagePhoto({status:404}), true);
  assert.equal(isMissingHomepagePhoto({status:400, statusCode:"404", message:"Object not found"}), true);
  assert.equal(isMissingHomepagePhoto({status:403, message:"Access denied"}), false);
  assert.equal(isMissingHomepagePhoto({status:402, message:"Quota exceeded"}), false);
  assert.equal(validPhotoDate("2027-01-04"), true);
  assert.equal(parseHomepagePhotoSetting({...current,id:"../public-settings.json"}).kind,"unavailable");
  assert.equal(parseHomepagePhotoSetting({...current,width:1601}).kind,"unavailable");
  assert.throws(()=>photoObjectPath("../public-settings.json"));
  assert.equal(photoObjectPath(id), "homepage-photo/"+id+".jpg");
});
test("real picture is decoded, reduced, flattened and stripped of metadata; disguised images are denied", async () => {
  const original = await sharp({create:{width:2000,height:1000,channels:4,background:"#00aaff"}})
    .png().withMetadata({exif:{IFD0:{Artist:"private metadata"}}}).toBuffer();
  const photo = await normalizeHomepagePhoto(new File([new Uint8Array(original)],"flyer.png",{type:"image/png"}));
  const metadata = await sharp(photo.data).metadata();
  assert.equal(metadata.width,1600);
  assert.equal(metadata.height,800);
  assert.equal(metadata.format,"jpeg");
  assert.equal(metadata.exif,undefined);
  await assert.rejects(normalizeHomepagePhoto(new File(["<svg><script>bad</script></svg>"],"bad.png",{type:"image/png"})));
  await assert.rejects(normalizeHomepagePhoto(new File([new Uint8Array(MAX_HOMEPAGE_PHOTO_BYTES+1)],"too-big.jpg")));
});
test("public route is read-only and admin mutation is owner-only and same-origin", () => {
  const admin = readFileSync(new URL("../app/api/admin/site-settings/homepage-photo/route.ts",import.meta.url),"utf8");
  const publicRoute = readFileSync(new URL("../app/api/homepage-photo/route.ts",import.meta.url),"utf8");
  assert.match(admin,/verifyAdminOwnerAccess\(\)/);
  assert.match(admin,/auth\.identity\.readOnly/);
  assert.match(admin,/origin !== req\.nextUrl\.origin/);
  assert.match(publicRoute,/no-store/);
  assert.doesNotMatch(publicRoute,/export async function POST/);
  assert.match(admin,/getOwnerHomepagePhoto/);
  const settingsPage = readFileSync(new URL("../app/admin/site-settings/page.tsx",import.meta.url),"utf8");
  assert.match(settingsPage,/<details id="homepage-photo"/);
  assert.match(settingsPage,/Save show-through date/);
  assert.match(settingsPage,/Scheduled photos/);
});

test("isolated storage: date-only save, queue, preview, schedule update, rollover, cancel, replace and remove", async (t) => {
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-23T17:00:00Z")});
  const { createServer } = await import("node:http");
  const { loadHomepagePhoto, uploadHomepagePhoto, removeHomepagePhoto, getPublicHomepagePhoto, getOwnerHomepagePhoto, homepagePhotoRevision, updateHomepagePhotoEnd, updateScheduledHomepagePhoto, cancelScheduledHomepagePhoto } = await import("./admin/homepage-photo-store");
  const objects = new Map<string, Buffer>();
  const missing = {statusCode:"404",error:"not_found",message:"Object not found"};
  const server = createServer(async (req,res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/storage/v1/bucket/site-settings") {
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({id:"site-settings",name:"site-settings",public:false}));
      return;
    }
    if (!url.pathname.startsWith("/storage/v1/object/")) {res.writeHead(404); res.end(); return;}
    const path = url.pathname.replace(/^\/storage\/v1\/object\/(?:authenticated\/)?site-settings\//,"");
    if (req.method === "GET") {
      const data=objects.get(path);
      if (!data) {res.writeHead(400,{"Content-Type":"application/json"});res.end(JSON.stringify(missing));return;}
      res.writeHead(200,{"Content-Type":path.endsWith(".json")?"application/json":"image/jpeg"});res.end(data);return;
    }
    if (req.method === "POST" || req.method === "PUT") {
      const chunks:Buffer[]=[];for await(const chunk of req) chunks.push(Buffer.from(chunk));
      objects.set(path,Buffer.concat(chunks));res.setHeader("Content-Type","application/json");res.end(JSON.stringify({Key:path}));return;
    }
    res.writeHead(405);res.end();
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const address=server.address();
  assert.ok(address && typeof address==="object");
  const priorUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const priorKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:"+address.port;
  process.env.SUPABASE_SERVICE_ROLE_KEY="fake-isolated-test-key";
  try {
    assert.equal((await loadHomepagePhoto()).kind,"default");
    let setting=await loadHomepagePhoto();
    await updateHomepagePhotoEnd("default","2027-01-04",homepagePhotoRevision(setting));
    setting=await loadHomepagePhoto();
    assert.equal(activeHomepagePhoto(setting)?.id,"default");
    assert.equal(activeHomepagePhoto(setting)?.expiresOn,"2027-01-04");
    assert.ok(objects.has("homepage-photo/schedule.json"));
    assert.equal(objects.has("homepage-photo/current.json"),false);
    await assert.rejects(updateHomepagePhotoEnd("default","2027-01-06","stale"));
    const bytes=await sharp({create:{width:40,height:50,channels:3,background:"red"}}).jpeg().toBuffer();
    const file=new File([new Uint8Array(bytes)],"flyer.jpg");
    await uploadHomepagePhoto(file,"Next","2027-01-07","2027-01-05",homepagePhotoRevision(setting));
    setting=await loadHomepagePhoto();
    const next=resolveHomepagePlan(setting)?.scheduled[0]?.photo;
    assert.ok(next && next.kind==="custom");
    assert.equal(activeHomepagePhoto(setting)?.id,"default");
    assert.equal(await getPublicHomepagePhoto(next.id),null);
    assert.ok(await getOwnerHomepagePhoto(next.id));
    await assert.rejects(uploadHomepagePhoto(file,"Duplicate","","2027-01-05",homepagePhotoRevision(setting)));
    await uploadHomepagePhoto(file,"Later","","2027-01-08",homepagePhotoRevision(setting));
    setting=await loadHomepagePhoto();
    const later=resolveHomepagePlan(setting)?.scheduled[1]?.photo;
    assert.ok(later);
    await updateScheduledHomepagePhoto(later.id,"2027-01-09","2027-01-10",homepagePhotoRevision(setting));
    setting=await loadHomepagePhoto();
    assert.equal(resolveHomepagePlan(setting)?.scheduled[1]?.startsOn,"2027-01-09");
    await cancelScheduledHomepagePhoto(later.id,homepagePhotoRevision(setting));
    setting=await loadHomepagePhoto();
    assert.equal(resolveHomepagePlan(setting)?.scheduled.length,1);
    assert.equal(activeHomepagePhoto(setting)?.id,"default");
    assert.equal(await getOwnerHomepagePhoto(later.id),null);
    const before=new Date("2027-01-05T04:59:59Z");
    const after=new Date("2027-01-05T05:00:00Z");
    assert.equal(activeHomepagePhoto(setting,before)?.id,"default");
    assert.equal(await getPublicHomepagePhoto(next.id,()=>before),null);
    assert.equal(activeHomepagePhoto(setting,after)?.id,next.id);
    assert.ok(await getPublicHomepagePhoto(next.id,()=>after));
    assert.equal(activeHomepagePhoto(setting,new Date("2027-01-08T05:00:00Z")),null);
    assert.equal(await getPublicHomepagePhoto(next.id,()=>new Date("2027-01-08T05:00:00Z")),null);
    await uploadHomepagePhoto(file,"First","");
    const first=activeHomepagePhoto(await loadHomepagePhoto());
    assert.ok(first);
    assert.ok(await getPublicHomepagePhoto(first.id));
    setting=await loadHomepagePhoto();
    await updateHomepagePhotoEnd(first.id,"2026-12-30",homepagePhotoRevision(setting));
    assert.equal(activeHomepagePhoto(await loadHomepagePhoto())?.expiresOn,"2026-12-30");
    await uploadHomepagePhoto(file,"Replacement","");
    const second=activeHomepagePhoto(await loadHomepagePhoto());
    assert.ok(second);
    assert.notEqual(second.id,first.id);
    assert.equal(await getPublicHomepagePhoto(first.id),null);
    assert.ok(await getPublicHomepagePhoto(second.id));
    await removeHomepagePhoto();
    setting=await loadHomepagePhoto();
    assert.equal(resolveHomepagePlan(setting)?.current.kind,"removed");
    assert.equal(resolveHomepagePlan(setting)?.scheduled.length,1);
    assert.equal(await getPublicHomepagePhoto(second.id),null);
    // An older custom settings file remains readable and unchanged on migration.
    objects.delete("homepage-photo/schedule.json");
    objects.set("homepage-photo/current.json",Buffer.from(JSON.stringify(current)));
    setting=await loadHomepagePhoto();
    assert.equal(activeHomepagePhoto(setting)?.id,id);
    const originalManifest=objects.get("homepage-photo/current.json")!.toString();
    await updateHomepagePhotoEnd(id,"2026-12-31",homepagePhotoRevision(setting));
    assert.equal(activeHomepagePhoto(await loadHomepagePhoto())?.expiresOn,"2026-12-31");
    assert.equal(objects.get("homepage-photo/current.json")!.toString(),originalManifest);
  } finally {
    if(priorUrl===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;else process.env.NEXT_PUBLIC_SUPABASE_URL=priorUrl;
    if(priorKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=priorKey;
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

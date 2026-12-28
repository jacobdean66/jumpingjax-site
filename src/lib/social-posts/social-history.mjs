// Server-only. Keep opaque cursors and caption features in memory, scoped to a verified grant.
// Never persist posts or follow a provider-supplied URL.
import {randomUUID,createHash} from 'node:crypto'
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+|www\.\S+|\S+@\S+|@\S+|\d[\d ()+.-]*/gu,' ').replace(/[^\p{L}'’]+/gu,' ').trim()
const stop=new Set('your with that this will from what were have need when here they them into just more about like some ours there been today tomorrow also their would could should only every check take want please click send calls call book message reserve visit link come time make look ready great best over than before after again these those facebook page really know available thanks thank much para como este esta nuestra nuestro'.split(' '))
const terms=s=>new Set(norm(s).split(' ').filter(x=>x.length>=4&&x.length<=26&&!stop.has(x)).slice(0,60))
const actions=[['message',/\b(dm|message|inbox|escribe)\b/i],['call',/\b(call|text|llama)\b/i],['book',/\b(book|reserve|schedule|reserva)\b/i],['comment',/\b(comment|tell us|share|comenta)\b/i],['visit',/https?:|\b(visit|click|link)\b/i]]
function feature(message,time){
 const s=message.trim().slice(0,6000)
 const opening=s.split(/[.!\n]/,1)[0].slice(0,100)
 return {time,words:Math.min(1000,s.split(/\s+/).length),terms:terms(s),emoji:/\p{Extended_Pictographic}/u.test(s),question:opening.includes('?'),
  emphatic:s.includes('!'),we:/\b(we|our|us)\b/i.test(s),direct:/\b(you|your)\b/i.test(s),tag:/#[\p{L}]/u.test(s),offer:/\b(deal|offer|save|discount|special|off)\b|\$\d|%/i.test(s),
  action:actions.find(([,re])=>re.test(s))?.[0]||'none',
  digest:createHash('sha256').update(norm(s)).digest('hex')}
}
function style(rows){
 if(!rows.length)return null
 const pct=k=>Math.round(100*rows.filter(r=>r[k]).length/rows.length)
 const words=rows.map(r=>r.words).sort((a,b)=>a-b)
 const counts=new Map()
 for(const r of rows)counts.set(r.action,(counts.get(r.action)||0)+1)
 const [cta,n]=[...counts].sort((a,b)=>b[1]-a[1])[0]
 return {count:rows.length,length:words[Math.floor(words.length/2)],emoji:pct('emoji'),question:pct('question'),direct:pct('direct'),we:pct('we'),emphatic:pct('emphatic'),tag:pct('tag'),offer:pct('offer'),cta,ctaPercent:Math.round(n*100/rows.length)}
}
const day=t=>new Date(t).toISOString().slice(0,10)
const describe=s=>s?('Median '+s.length+' words. Question openers '+s.question+'%, emoji '+s.emoji+'%, exclamations '+s.emphatic+'%, hashtags '+s.tag+'%, direct address '+s.direct+'%, first-person plural '+s.we+'%, promotion cues '+s.offer+'%. Most frequent call to action: '+s.cta+' ('+s.ctaPercent+'%).'):'Too few earlier captions to compare.'
// Only numeric receipts for this exact profile, backed by an unambiguous coded link.
export function attributedPosts(workspace,pageId){
 const results=Object.create(null),byCode=new Map()
 for(const post of workspace.posts||[]){
  if(post.status!=='Published')continue
  const code=post.code||post.id
  byCode.set(code,byCode.has(code)?null:post)
 }
 for(const o of workspace.outcomes||[]){
  const p=byCode.get(o.code)
  if(o.source!=='Coded link'||!p?.tracked||p.network!=='Facebook'||p.intent?.target!==workspace.profile.facebook)continue
  try{
   const url=new URL(p.url),path=url.pathname.match(/^\/([^/]+)\/posts\/(\d+)\/?$/)
   if(!path||url.protocol!=='https:'||!['www.facebook.com','facebook.com'].includes(url.host))continue
   const profile=new URL(workspace.profile.facebook)
   if(path[1]!==pageId&&path[1].toLowerCase()!==profile.pathname.split('/')[1].toLowerCase())continue
   const key=pageId+'_'+path[2]
   const item=results[key]??={inquiries:0,bookings:0}
   item.inquiries++
   if(o.stage==='Booked'||o.stage==='Completed')item.bookings++
  }catch{}
 }
 return results
}
export function analyze(rows,facts=''){
 const sorted=[...rows].sort((a,b)=>b.time-a.time)
 const recent=sorted.slice(0,Math.min(12,Math.ceil(sorted.length/2))),earlier=sorted.slice(recent.length)
 const current=style(recent),prior=style(earlier)
 const note=sorted.length<5?'Fewer than five usable captions. Review the Page manually before recommending a post.':''
 const fresh=new Set(recent.slice(0,3).flatMap(r=>[...r.terms]))
 const recurring=[]
 // Only owner-provided terms can be suggested. Never insert historic claims or captions into a model prompt.
 for(const term of terms(facts)){
  const hits=sorted.filter(r=>r.terms.has(term))
  const inquiries=hits.reduce((sum,r)=>sum+(r.attributed?.inquiries||0),0)
  const bookings=hits.reduce((sum,r)=>sum+(r.attributed?.bookings||0),0)
  if(hits.length>=2)recurring.push({term,count:hits.length,inquiries,bookings,dates:[...new Set(hits.map(r=>day(r.time)))].slice(0,3),recent:fresh.has(term)})
 }
 recurring.sort((a,b)=>b.bookings-a.bookings||b.inquiries-a.inquiries||b.count-a.count||a.term.localeCompare(b.term))
 const next=note?null:recurring.find(r=>!r.recent)
 const example=next?sorted.find(r=>r.terms.has(next.term)):null
 const evidence=example?(' On '+day(example.time)+' the caption had '+example.words+' words'+(example.question?', opened with a question':'')+(example.emoji?', used emoji':'')+(example.action!=='none'?' and invited readers to '+example.action:'')+'.'):''
 const outcome=next?.inquiries?' Coded links on these posts recorded '+next.inquiries+' inquiries, including '+next.bookings+' booked or completed. This is an association.':''
 const idea=note||(!next?'Add a current fact about a recurring topic outside the last three captions. No supported new angle yet.':
  'Revisit “'+next.term+'” with one useful customer question or tip. It appears in '+next.count+' captions ('+next.dates.join(', ')+') and is absent from the three latest captions.'+evidence+outcome)
 // Website addition: the numeric statistics behind the two descriptions, for the versioned report.
 return {recentStyle:current,earlierStyle:prior,recent:describe(current),earlier:describe(prior),recentCount:recent.length,earlierCount:earlier.length,
  idea,topic:next?.term||null,avoid:recurring.filter(r=>r.recent).slice(0,6).map(r=>r.term),
  guidance:next?'Use the verified facts about '+next.term+'. '+describe(current)+' Follow the common patterns without forcing rare ones. Do not copy previous promotions.':''}
}
export function historyScanner(clock=Date.now){
 const scans=new Map()
 // Purge even if the owner closes the tab and makes no further requests.
 const schedule=id=>{const timer=setTimeout(()=>scans.delete(id),600000);timer.unref?.()}
 function expire(){for(const [id,s] of scans)if(clock()>=s.expires)scans.delete(id)}
 function get(id,scope){
  expire()
  const s=scans.get(id)
  if(!s||s.scope!==scope||s.busy)throw Error('History unavailable')
  return s
 }
 function forget(id,scope){get(id,scope);scans.delete(id)}
 function guard(id,scope,caption=''){
  const s=get(id,scope)
  if(!s.done||!s.review?.guidance)throw Error('History review required')
  if(caption){
   const f=feature(caption,clock())
   if(!f.terms.has(s.review.topic))throw Error('Draft missed topic')
   for(const r of s.rows.slice(0,12)){
    const overlap=[...r.terms].filter(t=>f.terms.has(t)).length
    if(r.digest===f.digest||overlap>=4&&overlap/(r.terms.size+f.terms.size-overlap)>=.8)throw Error('Repeated draft')
   }
  }
  return s.review.guidance
 }
 async function scan({scope,pageId,read,valid,facts='',id,outcomes={}}){
  expire()
  if(!scope||typeof pageId!=='string'||!/^\d{1,30}$/.test(pageId))throw Error('Check Page')
  if(!id){
   if(scans.size>=24)throw Error('History busy')
   id=randomUUID();schedule(id)
   scans.set(id,{scope,pageId,expires:clock()+600000,seen:new Set(),cursors:new Set(),rows:[],skipped:0,duplicates:0,oldest:Infinity,newest:0})
  }
  const s=get(id,scope)
  if(s.pageId!==pageId||s.done)throw Error('Check Page')
  const check=async()=>{if(scans.get(id)!==s||clock()>=s.expires||!await valid())throw Error('Check access')}
  s.busy=true
  try{
   for(let page=0;page<4;page++){
    await check()
    const query={fields:'id,from{id},created_time,message',limit:'100',...(s.after?{after:s.after}:{})}
    const {status,body}=await read('/'+pageId+'/published_posts',query)
    await check()
    if(status!==200||body?.error||!Array.isArray(body?.data)||body.data.length>100)throw Error('Page read failed')
    for(const row of body.data){
     const t=Date.parse(row?.created_time)
     if(typeof row?.id!=='string'||!row.id.startsWith(pageId+'_')||!/^\d+_\d+$/.test(row.id)||row.from?.id!==pageId||!Number.isFinite(t)||t>clock()+60000){s.skipped++;continue}
     if(s.seen.has(row.id)){s.duplicates++;continue}
     s.seen.add(row.id);s.oldest=Math.min(t,s.oldest);s.newest=Math.max(t,s.newest)
     if(typeof row.message!=='string'||!norm(row.message)){s.skipped++;continue}
     s.rows.push({...feature(row.message,t),attributed:outcomes[row.id]})
    }
    const p=body.paging
    if(p!=null&&(typeof p!=='object'||Array.isArray(p)))throw Error('Invalid pagination')
    if(p?.next==null){s.done=true;break}
    const cursor=p.cursors?.after
    if(typeof p.next!=='string'||!p.next||typeof cursor!=='string'||!cursor||cursor.length>4096||/\s/.test(cursor)||s.cursors.has(cursor))throw Error('Incomplete history')
    if(s.cursors.size>=499||s.rows.length>=50000)throw Error('Scan limit reached')
    s.after=cursor;s.cursors.add(cursor)
   }
   if(s.done){s.rows.sort((a,b)=>b.time-a.time);s.review=analyze(s.rows,facts);s.rows=s.rows.slice(0,12);s.cursors.clear()}
   const count=s.review?s.review.recentCount+s.review.earlierCount:s.rows.length
   return {id,done:!!s.done,count,posts:s.seen.size,skipped:s.skipped,duplicates:s.duplicates,oldest:s.newest?day(s.oldest):null,newest:s.newest?day(s.newest):null,
    coverage:s.done?'End of available results. Older or restricted posts may be missing.':'Partial results. More posts remain.',review:s.review||null}
  }catch{scans.delete(id);throw Error('Scan interrupted. No recommendation available.')}
  finally{s.busy=false}
 }
 return {scan,guard,forget}
}

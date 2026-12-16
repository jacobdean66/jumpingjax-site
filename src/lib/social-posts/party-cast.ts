// The stage uses the original photograph's 600 x 450 coordinate system.
// Only numeric positions and our palette reach the SVG. Never interpolate user text.
const numbers = ["zero","one","two","three","four","five","six","seven","eight","nine"];
const colors = ["#ff596a","#36cfff","#ffc328","#b582ff","#ff7838","#40dbac","#ff67b2","#659dff","#fee253"];
const skins = ["#b9673c","#ffcb92","#8f472c","#ffd5a5","#da8851","#ffbb91","#a45431","#ffce99"];
const hair = ["#25192c","#693b25","#302033","#cd7728","#392033","#783327","#291931","#423047"];
export const studio = "party-cast-v1";

export function castPlan(notes: string) {
  const matches = [...notes.toLowerCase().matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine)\b(?:\s+\w+){0,3}?\s+(kids?|children|child|mid-hop|hop\w*|jump\w*|clap\w*|cheer\w*)\b/g)];
  const countFor = (pattern: RegExp) => {
    const n = matches.find(m=>pattern.test(m[2]))?.[1];
    return n ? Number(n) || numbers.indexOf(n) : 0;
  };
  const hops = countFor(/hop|jump/), claps = countFor(/clap/), cheers = countFor(/cheer/);
  const count = Math.max(1,Math.min(9,countFor(/kids?|child/) || (hops+claps+cheers) || 4));
  const actions = Array.from({length:count},(_,i)=>{
    if (hops || claps || cheers) return i<hops ? "hop" : i<hops+claps ? "clap" : "cheer";
    if (/wave/i.test(notes)) return "wave";
    if (/dance|shuffle/i.test(notes)) return "dance";
    if (/hop|jump|launch|shot/i.test(notes)) return "hop";
    if (/clap/i.test(notes)) return "clap";
    if (/cheer|arms raised|pose/i.test(notes)) return "cheer";
    return ["hop","clap","cheer"][i%3];
  });
  return actions;
}

const ink = "#251832";
function person(i:number,x:number,y:number,scale:number,action:string,time:number) {
  const adult = action === "watch";
  const skin = skins[i%skins.length], locks = hair[i%hair.length], shirt = adult ? "#5b55b2" : colors[i];
  const phase = (time*2 + i*.31 + .45)%1;
  const beat = Math.sin(2*Math.PI*phase);
  const wave = Math.max(0,Math.sin(Math.PI*((time*1.5-i*.28+3)%3)));
  const air = action==="hop" ? Math.max(0,1-(((time*1.6+i*.18+.32)%1-.43)/.4)**2) : 0;
  const lean = adult ? -4 : action==="dance" ? beat*15 : beat*3;
  const bob = adult ? 0 : air ? 0 : (1+beat)*1.4;
  const hands = action==="clap" ? 4+13*(1+beat)/2 : 25;
  function limb(d:string,fill:string,size:number) {
    return `<path d="${d}" stroke="${ink}" stroke-width="${size+3}"/><path d="${d}" stroke="${fill}" stroke-width="${size}"/>`;
  }
  function leg(side:number) {
    const foot = side*(10+air*6), ankle = -5-6*air;
    return limb(`M${side*6} -34 L${side*(8+bob)} -19 L${foot} ${ankle}`,"#30375f",8) +
      limb(`M${foot} ${ankle-3} v4 h${side*4}`,"#fff9ec",6);
  }
  function arm(side:number) {
    const raise = action==="wave" ? wave : action==="cheer" ? .8+.2*beat : action==="hop" ? air :
      action==="dance" ? (1+side*beat)*.5 : 0;
    const hx=hands*side, hy=adult ? -31 : action==="clap" ? -49 : -37-34*raise;
    const d = `M${side*11} -53 Q${side*(action==="clap"?24:20)} ${-31-23*raise} ${hx} ${hy}`;
    return limb(d,skin,6)+`<circle cx="${hx}" cy="${hy}" r="4.6" fill="${skin}" stroke="${ink}" stroke-width="1.6"/>`;
  }
  const tuft = adult ? '<circle cx="8" cy="-96" r="10"/>' : i%3===0 ? '<circle cx="-16" cy="-86" r="10"/><circle cx="16" cy="-86" r="10"/>' :
    i%3===1 ? '<path d="M-17 -81 L-22 -99 L-9 -94 L-7 -104 L0 -97 L14 -100 L17 -83Z"/>' :
    '<path d="M-18 -79 Q-27 -56 -10 -55 H11 Q29 -55 18 -82Z"/>';
  const blink = (time+.25+i*.43)%2.5<.09;
  const eyes = [-7,7].map(cx=>blink ? `<path d="M${cx-2} -74 h4"/>` :
    `<ellipse cx="${cx}" cy="-74" rx="2" ry="3" fill="${ink}" stroke="none"/><circle cx="${cx+.5}" cy="-75.5" r=".8" fill="white" stroke="none"/>`).join("");
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" stroke="${ink}">
    <ellipse cy="0" rx="${19-air*5}" ry="4" stroke="none" fill="#180d36" opacity=".29"/>
    <g transform="translate(0 ${-air*20})" fill="none">
    ${leg(-1)}${leg(1)}
    <g transform="translate(0 ${bob}) rotate(${lean} 0 -32)">
    <path d="M-11 -55 Q0 -65 11 -55 L17 -46 L12 -42 L14 -29 Q0 -25 -14 -29 L-12 -42 L-17 -46Z" fill="${shirt}"/>
    <path d="M0 -50 L2 -46 L7 -45 L3 -41 L4 -36 L0 -38 L-5 -36 L-4 -41 L-7 -45 L-2 -46Z" fill="#fff8df" stroke="none"/>
    <g fill="${locks}">${tuft}</g>
    <rect x="-18" y="-93" width="36" height="35" rx="15" fill="${skin}"/>
    <path d="M-18 -73 C-26 -102 19 -106 19 -77 Q12 -81 9 -87 Q4 -80 -11 -80 L-9 -84Z" fill="${locks}"/>
    ${eyes}<path d="M-5 -68 Q0 -66 5 -68 Q1 -58 -5 -68Z" fill="#fff" stroke-width="1.4"/>
    ${arm(-1)}${arm(1)}
    </g></g></g>`;
}

export function partyCast(notes:string,time=0,width=600) {
  const actions=castPlan(notes);
  const scale=Math.min(1,7/actions.length);
  const people=actions.map((action,i)=>{
    const x=actions.length===1 ? 345 : 154+i*349/(actions.length-1);
    const y=235+(x-150)*.13+(i%2 ? 0 : 13);
    return {y,svg:person(i,x,y,scale*(.78+(x-150)*.0006),action,time)};
  });
  people.push({y:300,svg:person(7,562,300,1.27,"watch",time)});
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450" width="${width}" height="${width*.75}">${people.sort((a,b)=>a.y-b.y).map(p=>p.svg).join("")}</svg>`;
}

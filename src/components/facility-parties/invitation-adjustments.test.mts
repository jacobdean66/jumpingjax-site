import { test } from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Artboard} from "./studio/Artboard";
import {starter, layer, resizeLayer, studioSchema} from "../../lib/facility-parties/invitations/studio";
import {buildInvitationSnapshot} from "../../lib/facility-parties/invitations/snapshot";

test("saved layers use SVG photo adjustments for previews and exports",()=>{
 const project=starter();
 project.layers[1]={...project.layers[1], brightness:2.15,contrast:2.6,saturation:2.45,blur:7.5,sharp:0.5,exposure:-1,opacity:0.3};
 const card={snapshot:buildInvitationSnapshot("Sonic"),childName:"Example",childAge:"6",dateLabel:"Friday",timeLabel:"2 PM"};
 const html=renderToStaticMarkup(createElement(Artboard,{project:studioSchema.parse(JSON.parse(JSON.stringify(project))),card}));
 assert.match(html,/feFuncR[^>]*slope="2.795"/);
 assert.match(html,/feColorMatrix type="saturate" values="2.45"/);
 assert.match(html,/feGaussianBlur stdDeviation="7.5"/);
 assert.match(html,/feConvolveMatrix/);
 assert.doesNotMatch(html,/filter:brightness/);
 assert.match(html,/opacity="0.3"/);
});

test("resizing ink keeps erased and restored marks aligned with the stroke",()=>{
 const original=layer("ink",{w:100,h:50,points:[[0,0],[90,30]],erasures:[{points:[[30,20]],restore:false,width:10},{points:[[10,10]],restore:true,width:5}]});
 const result=resizeLayer(original,200,100);
 assert.deepEqual(result.points,[[0,0],[180,60]]);
 assert.deepEqual(result.erasures,[{points:[[60,40]],restore:false,width:20},{points:[[20,20]],restore:true,width:10}]);
 assert.equal(original.erasures![0].width,10);
});

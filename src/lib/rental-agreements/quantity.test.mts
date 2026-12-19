import test from "node:test";
import assert from "node:assert/strict";
import {prepareRentalBooking} from "./offline-quote.mts";
import {estimateRentalDeliveryFee} from "../rentals/rental-pricing-text";
import {reconcileRentalLines} from "../invoices/rental-lines";
const items=[{rental_item:"8-ft-table",quantity:10,starting_price:8},{rental_item:"chairs",quantity:80,starting_price:3}];
const fee=estimateRentalDeliveryFee(47);
const body={rental_items:items,customer_name:"Test Guest",customer_email:"test@example.invalid",customer_phone:"2025550100",
 idempotency_key:"offline-quantity",event_date:"2030-01-01",duration:"One Day",event_address:"Test address",event_start_time:"12:00",
 requested_delivery_window:"10 AM – 1 PM",setup_surface:"Grass",setup_access:"Driveway",payment_method:"Cash",
 setup_notes:"No additional notes",distance_miles:47,subtotal:320,total:320+fee};
test("80 chairs with ten 8 ft tables, one delivery and priced agreement lines",async()=>{
 delete process.env.SUPABASE_SERVICE_ROLE_KEY;
 const r=await prepareRentalBooking(body);
 assert.ok(!(r instanceof Response));
 assert.equal(r.input.total,320+fee);
 assert.deepEqual(r.input.rental_items.map(i=>[i.quantity,i.unit_price]),[[10,8],[80,3]]);
 assert.match(r.input.setup_notes,/crew/);
 for(const patch of [{total:320},{rental_items:[items[1],items[1]]},...[-1,0,1.5,"80",null,81].map(quantity=>({rental_items:[items[0],{...items[1],quantity}]}))]){
  const rejected=await prepareRentalBooking({...body,...patch});
  assert.ok(rejected instanceof Response && [409,400].includes(rejected.status));
 }
});
test("discount reconciliation preserves total cents and quantity",()=>{
 const lines=reconcileRentalLines([{id:"chairs",description:"Chairs",quantity:80,unitPrice:3}],237.99);
 assert.equal(lines.reduce((n,x)=>n+x.quantity,0),80);
 assert.equal(lines.reduce((n,x)=>n+Math.round(x.unitPrice*100)*x.quantity,0),23799);
});

import { buildRentalListWithPrices } from "../rentals/rental-pricing-text";
test("approval and calendar keep the original price even after catalog changes",()=>{
 const text = buildRentalListWithPrices([{rental_item:"chairs",rental_name:"80 × Chairs",starting_price:4,quantity:80,unit_price:3}],"One Day",1);
 assert.match(text,/80 × Chairs.*\$240/);
});

import { rentalCardInstructions, rentalPaymentHistoryClear } from "../payments/rental-approval";
import { SWIPESIMPLE_RENTAL_PAYMENT_URL } from "../payments/swipesimple";
import { createTestInvoice } from "../invoices/shared";
test("one approval link for the complete matching card invoice only",async()=>{
 const invoice = {...createTestInvoice(),kind:"rental" as const,bookingId:"123",lineItems:[
  {id:"table",description:"Table",quantity:10,unitPrice:8},{id:"chairs",description:"Chairs",quantity:80,unitPrice:3}
 ],deliveryFee:40,tax:0,discount:0,paymentsReceived:0};
 const load=async()=>({...invoice,rentalPaymentClear:rentalPaymentHistoryClear([])});
 assert.equal(await rentalCardInstructions("confirm","Card","123",360,async()=>invoice),null);
 for(const history of [[{status:"needs_review"}],[{status:"posted"},{status:"posted"}],[{status:"unknown"}]]){
  assert.equal(await rentalCardInstructions("confirm","Card","123",360,
    async()=>({...invoice,rentalPaymentClear:rentalPaymentHistoryClear(history)})),null);
 }
 assert.equal(rentalPaymentHistoryClear([{status:"voided"}]),true);
 const text=await rentalCardInstructions("confirm","Card","123",360,load);
 assert.equal(text?.split(SWIPESIMPLE_RENTAL_PAYMENT_URL).length,2);
 assert.match(text!,/370\.80/);
 for(const action of ["reject","cancel","pending"])assert.equal(await rentalCardInstructions(action,"Card","123",360,load),null);
 assert.equal(await rentalCardInstructions("confirm","Cash","123",360,load),null);
 assert.equal(await rentalCardInstructions("confirm","Card","123",350,load),null);
 assert.equal(await rentalCardInstructions("confirm","Card","123",360,async()=>{throw Error("unavailable")}),null);
 invoice.paymentsReceived=10;
 assert.equal(await rentalCardInstructions("confirm","Card","123",360,load),null);
});

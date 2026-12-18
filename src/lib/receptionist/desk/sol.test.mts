import assert from 'node:assert/strict';
import test from 'node:test';
import {listed,matchItems} from './sol';
const slide={id:'a',slug:'blue-slide',title:'Blue slide',is_active:true,public_visible:true,source:'admin',updated_at:null,starting_price:60,category_id:'slides'};
const other={...slide,title:'Blue slide XL',slug:'blue-slide-xl'};
test('exact URL and names rank before partial matches',()=>{
 assert.equal(matchItems([slide,other],'/rentals/slides/blue-slide-xl?ref=desk')[0],other);
 assert.equal(matchItems([other,slide],'hide blue slide XL')[0],other);
 assert.deepEqual(matchItems([slide],'check calls'),[]);
});
test('staff results exclude hidden, deleted and inactive rows',()=>{
 assert.deepEqual([slide,{...slide,source:'admin-deleted'},{...slide,is_active:false},{...slide,public_visible:false}].filter(listed),[slide]);
});

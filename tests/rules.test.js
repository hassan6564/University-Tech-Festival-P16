import test from 'node:test';
import assert from 'node:assert/strict';
import {state,validateEvent,validateOverlap,catalog,validDate,validTime,editEvent,makeEvent} from '../backend/rules.js';
const festival={clock:'2027-01-12T10:00',firstDate:'2027-01-20'};
const event=(overrides={})=>({id:'1',ownerId:'u2',code:'A1',title:'Test workshop',description:'Description',format:'Workshop',capacity:26,fee:5000,opensAt:'2027-01-13T09:00',closesAt:'2027-01-14T09:00',published:true,...overrides});
test('State boundaries use minute precision and draft independent of clock',()=>{
  const e=event();assert.equal(state(e,'2027-01-13T08:59'),'Upcoming');assert.equal(state(e,e.opensAt),'Open');assert.equal(state(e,'2027-01-14T08:59'),'Open');assert.equal(state(e,e.closesAt),'Closed');assert.equal(state({...e,published:false},e.closesAt),'Draft');
});
test('Strict date parsing and valid event limits',()=>{
  validateEvent(event(),festival);assert.equal(validDate('2027-02-29'),false);assert.equal(validTime('2027-01-12T24:00'),false);assert.equal(validTime('2027-01-12T10:00:00'),false);
  for(const change of [{code:'abc'},{code:' ABC123 '},{capacity:27},{capacity:1.5},{fee:5001},{fee:0.5},{title:' '},{opensAt:'2027-01-14T09:00'},{closesAt:'2027-01-20T00:00'}]) assert.throws(()=>validateEvent(event(change),festival));
});
test('Event creation preserves code exactly and accepts whole-number strings',()=>{
  const created=makeEvent({code:'TECH101',title:'Title',description:'Description',format:'Workshop',capacity:'26',fee:'5000',opensAt:'2027-01-13T09:00',closesAt:'2027-01-14T09:00'},'u2','new');
  assert.equal(created.capacity,26);assert.equal(created.fee,5000);validateEvent(created,festival);
  assert.throws(()=>validateEvent(makeEvent({...created,code:' TECH101 '},'u2','spaced'),festival));
});
test('Sweep line rejects triple workshop overlap but accepts exact boundary, competition and another organizer',()=>{
  const a=event(),b=event({id:'2',code:'A2'}),c=event({id:'3',code:'A3'});
  assert.throws(()=>validateOverlap([a,b],c),/at most two/);
  validateOverlap([a,b],{...c,opensAt:a.closesAt,closesAt:'2027-01-15T09:00'});
  validateOverlap([a,b],{...c,format:'Competition'});validateOverlap([a,b],{...c,ownerId:'u3'});
  validateOverlap([a,{...b,published:false}],c);
});
test('No immutable field edits; only title and description after opening',()=>{
  const e=event({opensAt:'2027-01-12T09:00'});assert.throws(()=>editEvent(e,{fee:0},festival,[]));assert.throws(()=>editEvent(e,{code:'B2'},festival,[]));assert.equal(editEvent(e,{title:'Renamed'},festival,[]).title,'Renamed');assert.equal(e.title,'Test workshop');
});
test('Default sorting, tie-break text, filters, pagination and explicit sort',()=>{
  const e=[event({code:'A2'}),event({code:'A10'}),event({code:'B1',opensAt:'2027-01-10T09:00',closesAt:'2027-01-11T09:00'}),event({code:'C1',opensAt:'2027-01-11T09:00',fee:1}),event({code:'D1',published:false})];
  assert.deepEqual(catalog(e,festival.clock).events.map(x=>x.code),['A10','A2','B1','C1']);
  assert.equal(catalog(e,festival.clock,{sort:'fee-asc'}).events[0].code,'C1');assert.equal(catalog(e,festival.clock,{search:' TEST ',state:'Upcoming',format:'Workshop'}).total,2);
  const many=Array.from({length:8},(_,i)=>event({code:'CODE'+i}));assert.equal(catalog(many,festival.clock).events.length,6);assert.equal(catalog(many,festival.clock,{page:2}).events.length,2);
});

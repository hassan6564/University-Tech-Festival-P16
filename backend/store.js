import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { initialData, syncSeedEventWindows, syncSeedPasswords, syncTask2, syncTask3 } from './seed.js';
import { ensureTask2 } from './entries.js';
// A single bounded festival aggregate keeps cross-record rules atomic, including
// uniqueness, clock changes and workshop overlaps. MongoDB CAS retries prevent races.
const sub = (fields) => new mongoose.Schema(fields,{_id:false,strict:true});
const Festival = sub({title:String,firstDate:String,clock:String,datesLocked:Boolean,clockInitialized:Boolean});
const User = sub({id:String,name:String,email:String,role:String,passwordHash:String,university:String,division:String});
const Allocation = sub({venueId:String,day:String,start:String,end:String,version:Number});
const Attendance = sub({status:String,openedAt:String,finalizedAt:String,marks:{type:mongoose.Schema.Types.Mixed,default:{}},rosterEntryIds:[String]});
const Event = sub({id:String,ownerId:String,code:String,title:String,description:String,format:String,capacity:Number,fee:Number,opensAt:String,closesAt:String,published:Boolean,allocation:{type:Allocation,default:null},judgeIds:{type:[String],default:[]},canceled:{type:Boolean,default:false},cancellation:{type:mongoose.Schema.Types.Mixed,default:null},attendance:{type:Attendance,default:undefined}});
const Session = sub({id:String,userId:String,expiresAt:Number});
const Person = sub({id:String,name:String,email:String,division:String});
const Team = sub({id:String,eventId:String,eventCode:String,name:String,captainId:String,memberIds:[String],locked:Boolean,dissolved:Boolean,createdAt:String,seq:Number});
const Entry = sub({id:String,eventId:String,eventCode:String,format:String,teamId:String,teamName:String,captainId:String,memberIds:[String],roster:[Person],division:String,status:String,submittedAt:String,seq:Number,confirmedAt:String,withdrawnAt:String,withdrawReason:String,withdrawnBy:String});
const Invitation = sub({id:String,eventId:String,eventCode:String,teamId:String,teamName:String,senderId:String,recipientId:String,status:String,createdAt:String,seq:Number,outcomeAt:String});
const Notice = sub({id:String,userId:String,eventId:String,eventCode:String,action:String,message:String,teamId:String,teamName:String,entryId:String,createdAt:String,seq:Number,read:Boolean});
const Mixed = {type:mongoose.Schema.Types.Mixed,default:undefined};
const FestivalDatabase = mongoose.models.FestivalDatabase || mongoose.model('FestivalDatabase',new mongoose.Schema({
  _id:String, revision:{type:Number,default:0}, festival:Festival,users:[User],events:[Event],sessions:[Session],teams:{type:[Team],default:[]},entries:{type:[Entry],default:[]},invitations:{type:[Invitation],default:[]},notices:{type:[Notice],default:[]},sequence:{type:Number,default:0},
  venues:{type:[Mixed],default:[]},invoices:{type:[Mixed],default:[]},payments:{type:[Mixed],default:[]},refunds:{type:[Mixed],default:[]},evaluations:{type:[Mixed],default:[]},drafts:{type:[Mixed],default:[]},publications:{type:[Mixed],default:[]},appeals:{type:[Mixed],default:[]},audit:{type:[Mixed],default:[]},operations:{type:[Mixed],default:[]}
},{versionKey:false}));
export function memoryStore(initial) {
  let data = ensureTask2(structuredClone(initial));
  let queue = Promise.resolve();
  return {
    async read(){return structuredClone(data);},
    async change(fn){
      const work = queue.then(async()=>{const next=structuredClone(data);const result=await fn(next);data=next;return result;});
      queue=work.catch(()=>{});return work;
    }
  };
}
export async function openStore({ mongoUri, file, production=false, empty=false }) {
  if (mongoUri) {
    await mongoose.connect(mongoUri);
    if (!(await FestivalDatabase.exists({_id:'p16'}))) {
      const data=await initialData({empty});
      await FestivalDatabase.updateOne({_id:'p16'},{$setOnInsert:{...data,revision:0}},{upsert:true});
    }
    const store = {
      async read(){const { _id,revision,...data }=await FestivalDatabase.findById('p16').lean();return data;},
      async change(fn){
        for(let attempt=0;attempt<12;attempt++){
          const {_id,revision,...data}=await FestivalDatabase.findById('p16').lean();
          const result=await fn(data);
          const saved=await FestivalDatabase.updateOne({_id:'p16',revision},{$set:data,$inc:{revision:1}});
          if(saved.modifiedCount) return result;
        }
        throw new Error('Database busy. Please retry.');
      }
    };
    await store.change(async db => { ensureTask2(db); syncSeedEventWindows(db); syncTask2(db); await syncTask3(db); await syncSeedPasswords(db); });
    return store;
  }
  if (production) throw new Error('MONGO_URI is required in production.');
  await fs.mkdir(path.dirname(file),{recursive:true});
  let data;
  try { data=ensureTask2(JSON.parse(await fs.readFile(file,'utf8'))); syncTask2(data); await syncTask3(data); }
  catch(err){
    if(err.code!=='ENOENT')throw err;
    const demoPassword=randomBytes(18).toString('base64url');
    data=await initialData({demo:true,empty,demoPassword});
    await fs.writeFile(file,JSON.stringify(data,null,2));
    const passwordFile=path.join(path.dirname(file),'LOCAL-DEMO-PASSWORD.txt');
    await fs.writeFile(passwordFile,'Local demo password for all seeded local accounts:\n'+demoPassword+'\n\nThis file is inside the gitignored data folder. Do not commit or share it.\n',{mode:0o600});
    console.log('Local demo password saved to data/LOCAL-DEMO-PASSWORD.txt (do not commit it).');
  }
  let queue=Promise.resolve();
  return {
    async read(){return structuredClone(data);},
    async change(fn){
      const work=queue.then(async()=>{const next=structuredClone(data);const result=await fn(next);await fs.writeFile(file+'.tmp',JSON.stringify(next,null,2));await fs.rename(file+'.tmp',file);data=next;return result;});
      queue=work.catch(()=>{});return work;
    }
  };
}

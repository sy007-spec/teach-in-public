import {fail} from './security.mjs';

// Shared across every learner-facing paid AI route; never keyed by session cookie.
export function aiUserBudget(store,{now=Date.now,minute=12,daily=200,siteDaily=2000,concurrent=2,siteConcurrent=8}={}){
 store.db.exec('CREATE TABLE IF NOT EXISTS ai_request_windows(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL)');
 const active=new Map();let total=0;
 function acquire(user){
  if((active.get(user)||0)>=concurrent||total>=siteConcurrent)fail(429,'AI is busy; try again shortly');
  const time=now(),windows=[['minute:'+user,minute,60000],['day:'+user,daily,86400000],['site-day',siteDaily,86400000]];
  store.transaction(()=>{for(const [key,max] of windows){const row=store.get('SELECT * FROM ai_request_windows WHERE key=?',key);if(row&&row.expires>time&&row.count>=max)fail(429,'AI request limit reached; try later')}
   for(const [key,,period] of windows){const row=store.get('SELECT * FROM ai_request_windows WHERE key=?',key);store.run('INSERT OR REPLACE INTO ai_request_windows VALUES(?,?,?)',key,row&&row.expires>time?row.count+1:1,row&&row.expires>time?row.expires:time+period)}store.run('DELETE FROM ai_request_windows WHERE expires<=?',time);
  });
  active.set(user,(active.get(user)||0)+1);total++;let released=false;
  return ()=>{if(released)return;released=true;total--;const count=active.get(user)-1;if(count)active.set(user,count);else active.delete(user)};
 }
 return {acquire};
}

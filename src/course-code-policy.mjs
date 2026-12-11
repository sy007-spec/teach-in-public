import {token,digest,normalizeCode,passwordHash,passwordValid,fail} from './security.mjs';

export function courseCodePolicy(store,display,{now=Date.now}={}){
 store.db.exec(`CREATE TABLE IF NOT EXISTS retired_course_codes(lookup TEXT PRIMARY KEY,course_id TEXT NOT NULL REFERENCES courses(id),hash TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS code_attempt_windows(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);`);
 const lookup=code=>digest(store.setting('codeKey')+code);
 function available(code,id){const key=lookup(code);if(store.get('SELECT id FROM courses WHERE code_lookup=? AND id<>?',key,id||'')||store.get('SELECT lookup FROM retired_course_codes WHERE lookup=?',key))fail(409,'Code already assigned or retired')}
 function rotate(id,input,{graceHours=0}={}){
  const code=normalizeCode(input||token());if(code.length<3||code.length>100)fail(400,'Invalid course code');
  if(![0,24].includes(graceHours))fail(400,'Code grace period must be 0 or 24 hours');
  const c=store.get('SELECT * FROM courses WHERE id=?',id);if(!c)fail(404,'Course not found');
  if(c.code_lookup===lookup(code))fail(400,'Choose a different course code');available(code,id);
  return store.transaction(()=>{store.run('INSERT INTO retired_course_codes VALUES(?,?,?,?)',c.code_lookup,id,c.code_hash,now()+graceHours*3600000);store.run('UPDATE courses SET code_hash=?,code_lookup=? WHERE id=?',passwordHash(code),lookup(code),id);display.remember(id,code);return status(id)});
 }
 function status(id){return {previousCodeExpires:store.get('SELECT MAX(expires) expires FROM retired_course_codes WHERE course_id=? AND expires>?',id,now())?.expires||null}}
 function limit(key,max){const row=store.get('SELECT * FROM code_attempt_windows WHERE key=?',key);if(!row||row.expires<=now())store.run('INSERT OR REPLACE INTO code_attempt_windows VALUES(?,1,?)',key,now()+900000);else{if(row.count>=max)fail(429,'Too many requests; try later');store.run('UPDATE code_attempt_windows SET count=count+1 WHERE key=?',key)}store.run('DELETE FROM code_attempt_windows WHERE expires<=?',now())}
 function match(input,s){limit('ip:'+s.ip,60);limit('device:'+s.device_hash,20);const code=normalizeCode(input);if(!code||code.length>100)fail(401,'Invalid course code');const key=lookup(code);let c=store.get('SELECT * FROM courses WHERE code_lookup=? AND enabled=1',key);
  if(c&&passwordValid(code,c.code_hash)){if(!display.read(c.id))display.remember(c.id,code);return c}
  const old=store.get('SELECT * FROM retired_course_codes WHERE lookup=? AND expires>?',key,now());if(old&&passwordValid(code,old.hash)){c=store.get('SELECT * FROM courses WHERE id=? AND enabled=1',old.course_id);if(c)return c}fail(401,'Invalid course code');
 }
 function retireOnce(input){const code=normalizeCode(input);if(!code)return;const marker='retired-code:'+lookup(code);if(store.setting(marker))return;const c=store.get('SELECT * FROM courses WHERE code_lookup=?',lookup(code));if(c&&passwordValid(code,c.code_hash))store.transaction(()=>{const result=rotate(c.id,null,{graceHours:24});store.set(marker,result.previousCodeExpires);store.audit('system','course.code-rotated',{course:c.id,previousCodeExpires:result.previousCodeExpires})})}
 return {rotate,status,match,available,retireOnce};
}

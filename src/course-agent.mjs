import {digest,fail,token} from './security.mjs';

export const courseAgentPath='/api/agent/v1/course-management';
export const courseAgentScopes=['course:read','course:create','course:write','course:publish','course:maintain'];

// These are the same operations served by the browser authoring console.
const operations={
 list:['course:read','GET','courses',''],
 inspect:['course:read','GET','course','course'],
 create:['course:create','POST','courses','id title code files'],
 preview:['course:write','POST','material-markdown','course baseVersion baseSha256 replaceLatest files markdown filename'],
 upload:['course:write','POST','material-markdown','course baseVersion baseSha256 replaceLatest files markdown filename'],
 material:['course:read','GET','material','course businessVersion version'],
 source:['course:read','GET','material-source','course version language'],
 revisions:['course:read','GET','revisions','course'],
 tracks:['course:read','GET','business-versions','course'],
 saveMaterial:['course:write','PUT','material','course businessVersion baseVersion material'],
 brief:['course:read','GET','brief','course'],
 saveBrief:['course:write','PUT','brief','course baseUpdated zh en auto'],
 links:['course:read','GET','links','course'],
 addLink:['course:write','POST','links','course page title url'],
 removeLink:['course:write','DELETE','links','course id'],
 publish:['course:publish','POST','publish','course businessVersion version basePublished confirmMarkdown'],
 publicationScope:['course:publish','PUT','publication-scope','course businessVersion revisions currentRevision basePublished baseRevisions'],
 defaultTrack:['course:publish','PUT','default-business','course businessVersion'],
 trackVisibility:['course:publish','PATCH','business-versions','course businessVersion visibility'],
 restrictRevision:['course:publish','POST','material-private','course version'],
 patchCourse:['course:maintain','PATCH','course','course title code enabled'],
 removeRevision:['course:maintain','DELETE','revisions','course revision']
};
const supported=new Map(Object.entries(operations));
const readonly=new Set(['list','inspect','preview','material','source','revisions','tracks','brief','links']);

export function courseAgentManifest(){
 return {protocol:'seii.training.course-management',version:1,authentication:'Bearer',operations:Object.fromEntries(
  Object.entries(operations).map(([name,[scope,, ,fields]])=>[name,{scope,fields:fields?fields.split(' '):[],mutates:!readonly.has(name)}]))};
}

export function courseAgent(store,{dispatch,active}){
 store.db.exec('CREATE TABLE IF NOT EXISTS course_agent_requests(agent_id TEXT,request_key TEXT,request_hash TEXT,status INTEGER,result TEXT,created TEXT,PRIMARY KEY(agent_id,request_key)); CREATE INDEX IF NOT EXISTS course_agent_requests_created ON course_agent_requests(created)');
 return (agent,body,key,raw)=>{
  const spec=supported.get(body?.operation);
  const input=body?.input;
  if(!spec||!input||typeof input!=='object'||Array.isArray(input)||Object.keys(body).some(k=>!['operation','input'].includes(k)))fail(400,'Invalid course operation');
  const [scope,method,route,fields]=spec;
  if(!agent.scopes.includes(scope))fail(403,'Course operation scope required');
  const allowed=new Set(fields.split(' ').filter(Boolean));
  if(Object.keys(input).some(k=>!allowed.has(k)))fail(400,'Unsupported operation field');
  const op=body.operation,course=op==='create'?input.id:input.course;
  if(op!=='list'&&(typeof course!=='string'||!agent.courses.includes(course)))fail(403,'Agent is not authorized for this course');
  const actor={admin:true,user_id:'agent:'+agent.id,delegatedVersionActor:'agent:'+agent.id};
  const values={...input};
  if(op==='patchCourse')values.id=course;
  if(op==='preview')values.preview=true;
  if(op==='publish'&&(!Number.isInteger(input.basePublished)||input.confirmMarkdown!==true))fail(400,'Current published revision and explicit review confirmation required');
  if(op==='publicationScope'&&!Array.isArray(input.baseRevisions))fail(400,'Current visible revisions required');
  if(op==='saveBrief'&&input.baseUpdated===undefined)fail(400,'Current brief timestamp required');
  if(op==='create'&&values.code===undefined)values.code=token();
  if(op==='create'||(op==='patchCourse'&&values.title!==undefined)){
   if(!['zh','en'].every(lang=>typeof values.title?.[lang]==='string'&&values.title[lang].trim()&&values.title[lang].length<=160))fail(400,'Provide a bilingual course title');
  }
  if(op==='saveBrief'){
   if(input.auto===true)fail(400,'Automatic model extraction must be configured in the classroom');
   values.auto=false;
  }
  const params=new URLSearchParams(Object.entries(input).filter(([,value])=>typeof value==='string'||typeof value==='number'));
  const execute=()=>{
   if(op==='list')return {status:200,data:store.all('SELECT id,title,published,draft,enabled,created FROM courses ORDER BY created,id')
    .filter(c=>agent.courses.includes(c.id)).map(c=>({...c,title:JSON.parse(c.title)}))};
   if(op==='inspect'){
    const c=store.get('SELECT id,title,published,draft,enabled,created FROM courses WHERE id=?',course);
    if(!c)fail(404,'Course not found');
    return {status:200,data:{...c,title:JSON.parse(c.title)}};
   }
   if(op==='removeLink'&&!store.get('SELECT id FROM course_links WHERE id=? AND course_id=?',input.id,course))fail(404,'Course link not found');
   const result=dispatch('/api/admin/'+route,method,values,params,actor,(status,data)=>({status,data}));
   if(!result)fail(404,'Course operation unavailable');
   return result;
  };
  if(readonly.has(op))return execute();
  if(!active())fail(403,'Active classroom subscription required');
  if(typeof key!=='string'||!/^[A-Za-z0-9._-]{8,100}$/.test(key))fail(400,'Valid Idempotency-Key required');
  const hash=digest(raw.toString('base64'));
  return store.transaction(()=>{
   store.run('DELETE FROM course_agent_requests WHERE created<?',new Date(Date.now()-86400000).toISOString());
   const existing=store.get('SELECT status,result,request_hash FROM course_agent_requests WHERE agent_id=? AND request_key=?',agent.id,key);
   if(existing){
    if(existing.request_hash!==hash)fail(409,'Idempotency key already used for different input');
    return {status:existing.status,data:JSON.parse(existing.result),replayed:true};
   }
   const result=execute();
   store.run('INSERT INTO course_agent_requests VALUES(?,?,?,?,?,?)',agent.id,key,hash,result.status,JSON.stringify(result.data),store.now());
   store.audit('agent:'+agent.id,'course-agent.changed',{operation:op,course});
   return result;
  });
 };
}

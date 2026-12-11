import {esc} from './render.js';

export function courseList(courses,selected,t){
 return '<section class="card course-overview" aria-labelledby="courseListTitle"><div class="course-list-heading"><h2 id="courseListTitle">'+t('全部课程','All courses')+' <span class="muted">'+courses.length+'</span></h2><label>'+t('搜索课程','Find a course')+'<input id="courseSearch" type="search" placeholder="'+t('中文名、英文名或课程编号','Chinese name, English name or course ID')+'"></label></div><div class="course-grid">'+courses.map(c=>'<div class="course-entry"><button type="button" class="course-tile" data-course-open="'+esc(c.id)+'" aria-pressed="'+(c.id===selected)+'"><span class="course-tile-title">'+esc(c.title.zh||c.title.en)+'</span><span class="course-tile-subtitle">'+esc(c.title.en||c.title.zh)+'</span><span class="course-tile-code">'+t('口令：','Code: ')+(c.code?'<code>'+esc(c.code)+'</code>':t('历史口令未保存，更换后可显示','Historical code not saved; change it to display'))+'</span>'+(c.previousCodeExpires?'<span class="small muted">'+t('旧口令截止：','Previous code expires: ')+esc(new Date(c.previousCodeExpires).toLocaleString())+'</span>':'')+'<span class="course-tile-state"><span>'+t(c.enabled?'已启用':'已停用',c.enabled?'Enabled':'Disabled')+'</span><span>'+t(c.published?'已有发布教材':c.draft?'教材待发布':'尚未上传教材',c.published?'Published material':c.draft?'Unpublished material':'No material uploaded')+'</span></span><span class="course-tile-action">'+t(c.id===selected?'正在管理':'管理课程',c.id===selected?'Currently managing':'Manage course')+'</span></button><a class="course-handoff" href="/admin?view=contentAccess&amp;course='+encodeURIComponent(c.id)+'">'+t('授权并复制接入信息','Authorize and copy connection')+'</a></div>').join('')+'</div><p id="courseSearchEmpty" hidden>'+t('没有匹配的课程','No matching courses')+'</p></section>';
}

export function bindCourseList(courses,onSelect,t=(zh,en)=>en){
 const search=document.getElementById('courseSearch');
 const buttons=[...document.querySelectorAll('[data-course-open]')];
 search.oninput=()=>{const query=search.value.trim().toLocaleLowerCase();let visible=0;for(const button of buttons){const c=courses.find(c=>c.id===button.dataset.courseOpen);button.hidden=![c.id,c.title.zh,c.title.en].join(' ').toLocaleLowerCase().includes(query);button.parentElement.hidden=button.hidden;if(!button.hidden)visible++}document.getElementById('courseSearchEmpty').hidden=visible>0;};
 for(const button of buttons)button.onclick=()=>onSelect(button.dataset.courseOpen);
 for(const button of buttons){
  const course=courses.find(c=>c.id===button.dataset.courseOpen),entry=button.parentElement;
  const copy=document.createElement('button');copy.type='button';copy.className='course-copy';copy.dataset.courseCopy=course.id;copy.textContent=t('复制名称和口令','Copy names and code');
  copy.disabled=!course.code;copy.title=course.code?t('复制中文名称、英文名称和课程口令','Copy Chinese name, English name and course code'):t('历史口令未保存，请先更换课程口令','Historical code not saved; change the course code first');
  const status=document.createElement('span');status.className='course-copy-status small muted';status.setAttribute('role','status');
  const fallback=document.createElement('textarea');fallback.className='course-copy-text';fallback.readOnly=true;fallback.hidden=true;fallback.setAttribute('aria-label',t('课程名称和口令','Course names and code'));
  entry.append(copy,status,fallback);
  copy.onclick=async()=>{
   copy.disabled=true;status.textContent='';fallback.hidden=true;
   const text=['中文名称：'+(course.title.zh||''),'English name: '+(course.title.en||''),'课程口令 / Course code: '+course.code].join('\n');
   try{await navigator.clipboard.writeText(text);status.textContent=t('已复制名称和口令','Names and code copied')}
   catch{fallback.value=text;fallback.hidden=false;fallback.focus();fallback.select();status.textContent=t('浏览器未允许自动复制，请复制下方已选中的文本','Automatic copy unavailable. Copy the selected text below.')}
   finally{copy.disabled=false}
  };
 }
}

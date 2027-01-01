globalThis.LabsPower = (() => {
  const bytes = s => new TextEncoder().encode(s);
  const decode = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
  const hex = b => Array.from(new Uint8Array(b), n=>n.toString(16).padStart(2,'0')).join('');
  async function channel(key) {
    const api = crypto.subtle;
    const root = await api.importKey('raw',decode(key.replace(/-/g,'+').replace(/_/g,'/')),
      {name:'HMAC',hash:'SHA-256'},false,['sign']);
    const derive = label => api.sign('HMAC',root,bytes('labs-power/v1/'+label));
    const input = await api.importKey('raw',await derive('command'),'AES-GCM',false,['encrypt']);
    const output = await api.importKey('raw',await derive('answer'),'AES-GCM',false,['decrypt']);
    return {
      async write(cmd,at=Date.now(),id=hex(crypto.getRandomValues(new Uint8Array(16)))) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await api.encrypt({name:'AES-GCM',iv,additionalData:bytes('command/v1')},
          input,bytes(JSON.stringify({cmd,at,id})));
        return {id,body:btoa(String.fromCharCode(...iv,...new Uint8Array(cipher)))};
      },
      async read(text) {
        const b = decode(text);
        const plain = await api.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:bytes('answer/v1')},output,b.slice(12));
        return JSON.parse(new TextDecoder().decode(plain));
      }
    };
  }

  const wrong='کلید گوشی درست نیست یا تمام شده.';
  const fa = n => n.toLocaleString('fa-IR');
  const label = 'برای خاموش کردن مک بکشید';
  const silent = 'مک جواب نداد؛ شاید خواب یا خاموش است.';
  const messages = {going:'مک در حال خاموش شدن است. از دور دوباره روشن نمی‌شود.',
    failed:'درخواست انجام نشد.',cancelled:'خاموش کردن لغو شد.',busy:'خاموش کردن از قبل شروع شده است.'};

  function slider(button,fire) {
    let start, armed;
    function reset() {
      start=undefined;
      button.classList.remove('moving');
      button.style.removeProperty('--shift');
    }
    button.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0 || e.clientX<button.getBoundingClientRect().right-56) return;
      button.setPointerCapture(e.pointerId);
      start=e.clientX;
      button.classList.add('moving');
    };
    button.onpointermove=e=>{
      if(start===undefined || !e.isPrimary) return;
      const travel=button.clientWidth-52, distance=Math.min(travel,Math.max(0,start-e.clientX));
      button.style.setProperty('--shift',-distance+'px');
      if(travel>0 && distance>=travel*.85) { reset(); fire(); }
    };
    button.onlostpointercapture=button.onpointercancel=button.onpointerup=reset;
    button.onclick=e=>{
      if(e.detail || e.pointerType) return;
      if(armed) { clearTimeout(armed); armed=null; button.textContent=label; return fire(); }
      button.textContent='برای تأیید دوباره فشار دهید';
      armed=setTimeout(()=>{ armed=null; button.textContent=label; },5000);
    };
  }

  function github(repo) {
    const owner=repo.split('/')[0];
    if(!/^[a-z0-9-]+$/i.test(owner)) throw Error();
    const base='https://api.github.com/repos/'+owner+'/labs-button';
    async function request(path,token,body) {
      const headers={Authorization:'Bearer '+token};
      if(body) headers['Content-Type']='application/json';
      const r=await fetch(base+path,{method:body?'PUT':'GET',headers,body:JSON.stringify(body),
        credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
      if(!r.ok) throw r.status;
      return r;
    }
    return {
      async save(token) {
        if(!token) throw 401;
        await request('',token);
        localStorage.setItem('labsSend',token);
      },
      async send(packet) {
        for(let i=1;;i++) try {
          return await request('/contents/c/'+packet.id+'.json',localStorage.getItem('labsSend'),
            {message:'command',content:btoa(packet.body)});
        } catch(e) {
          if(e===422) return; // it is there already: the first try landed
          if([401,403,404].includes(e) || i===8) throw e;
          await new Promise(r=>setTimeout(r,400+Math.random()*400)); // 409: the Mac was writing at the same moment
        }
      },
      async answer(id,wire) {
        try {
          const r=await request('/contents/a/'+id+'.json',localStorage.getItem('labsSend'));
          const a=await wire.read(atob((await r.json()).content.replace(/\s/g,'')));
          if(a.id===id && Math.abs(Date.now()-a.at)<=180000) return a;
        } catch(e) { if(e!==404) throw e; }
      }
    };
  }
  function phone(el,keyName,repo) {
    const api=github(repo);
    el.innerHTML=`<form autocomplete="off"><label for="power-key">برای خاموش کردن از راه دور یک کلید لازم است.</label>
      <input id="power-key" type="password" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" required>
      <button class="btn">ذخیره</button></form>
      <button class="pull" aria-live="polite"></button><small></small><div role="status"></div>
      <button class="cancel" hidden>لغو</button><button class="change">کلید را عوض کن</button>`;
    const [form,pull,warnings,note,cancel,change]=el.children;
    const [,field,save]=form.children;
    const error=e=>[401,403,404].includes(e)?wrong:'اتصال به گیت‌هاب برقرار نشد.';
    let job;
    pull.textContent=label;
    function idle(msg='') {
      clearInterval(job?.timer);
      job=null;
      note.textContent=msg;
      cancel.hidden=true;
      form.hidden=!!localStorage.getItem('labsSend');
      change.hidden=!form.hidden;
      pull.hidden=warnings.hidden=!form.hidden || msg===messages.going;
    }
    idle();
    change.onclick=()=>{localStorage.removeItem('labsSend');idle();field.focus();};
    form.onsubmit=async e=>{
      e.preventDefault();
      const token=field.value.trim();
      field.value='';
      save.disabled=true;
      try { await api.save(token); idle(); }
      catch(e) {note.textContent=error(e);}
      finally {save.disabled=false;}
    };
    slider(pull,async()=>{
      if(job || pull.hidden) return;
      const current=job={}, sent=Date.now();
      pull.hidden=warnings.hidden=change.hidden=true;
      note.textContent='در انتظار پاسخ مک…';
      let wire, packet;
      try {
        wire=await channel(localStorage.getItem(keyName));
        packet=await wire.write('shutdown');
        if(job!==current) return;
        await api.send(packet);
      } catch(e) {
        if(job!==current) return;
        if([401,403,404].includes(e) || !packet) return idle(error(e));
        // A lost PUT response doesn't tell us whether the command landed.
      }
      if(job!==current) return;
      cancel.hidden=cancel.disabled=false;
      cancel.focus({preventScroll:true});
      let end,going,reading=false,next=Date.now()+2000,feedback='';
      cancel.onclick=async()=>{
        if(job!==current || going) return;
        cancel.disabled=true;
        try {
          const stop=await wire.write('cancel');
          if(job!==current) return;
          await api.send(stop);
          feedback='درخواست لغو فرستاده شد.';
        } catch(e) { feedback=error(e); }
        finally { if(job===current) cancel.disabled=false; }
        paint();
      };
      function paint() {
        if(job!==current || going) return;
        const left=end-Date.now();
        cancel.hidden=!!end && left<=0;
        const text=end ? (left>0 ? fa(Math.ceil(left/1000))+' ثانیه تا خاموش شدن' : 'در انتظار پاسخ مک…')
          : Date.now()-sent>=25000 ? silent : 'در انتظار پاسخ مک…';
        const value=[text,feedback].filter(Boolean).join(' ');
        if(note.textContent!==value) note.textContent=value;
      }
      current.timer=setInterval(async()=>{
        const t=Date.now();
        if(going && t-going>65000) return idle(messages.going);
        if(!going && t>(end ? end+75000 : sent+150000)) return idle(silent);
        paint();
        if(reading || t<next) return;
        next=t+2000;
        reading=true;
        try {
          const a=await api.answer(packet.id,wire);
          if(!a || job!==current) return;
          if(a.status==='going') {
            going ||= Date.now();
            cancel.hidden=true;
            note.textContent=messages.going;
          } else if(a.status==='counting' && !going) {
            end=a.end;
            paint();
          } else if(['failed','cancelled','busy'].includes(a.status)) idle(messages[a.status]);
        } catch {} finally {reading=false;}
      },250);
    });
    return d=>{
      const n=d.tabs.filter(t=>t.status==='busy').length;
      warnings.textContent=[d.download?.state==='going'?'دانلود در حال انجام است':'',n?fa(n)+' تب مشغول کار است':''].filter(Boolean).join(' · ');
      if(!d.power?.on && job) idle();
    };
  }

  let update;
  function render(d,remote,keyName,repo) {
    const el=document.getElementById('power');
    el.hidden=remote && !d.power?.on;
    if(remote) {
      if(!el.hidden) update ??= phone(el,keyName,repo);
      update?.(d);
      return;
    }
    if(!el.children.length) {
      el.innerHTML='<div class="setting"><div></div><button class="btn"></button></div><small role="status"></small>';
    }
    const [row,error]=el.children, [title,button]=row.children;
    function show(on) {
      title.textContent='خاموش کردن از گوشی: '+(on?'روشن':'خاموش');
      button.textContent=on?'غیرفعال کن':'فعال کن';
    }
    if(!button.disabled) show(d.power?.on);
    button.onclick=async()=>{
      button.disabled=true;
      try {
        const res=await fetch('/api/power',{method:'POST',headers:{'x-labs':'1'}});
        const data=await res.json();
        show(data.on);
        error.textContent=data.error||'';
      } catch {error.textContent='تغییر تنظیمات انجام نشد.';}
      finally {button.disabled=false;}
    };
  }
  return {render,channel,github};
})();

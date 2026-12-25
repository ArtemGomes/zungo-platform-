/* Великий екран діджея: фон рухається під музику, внизу QR-код для гостей. Звук ніде не записується. */
const HEAD=`#version 300 es
precision highp float; out vec4 o;
uniform vec2 R; uniform float T,t,B,M,H,K,E,A; uniform vec3 c0,c1,c2,c3; uniform sampler2D S,V,W; uniform float wm;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float sp(float x){return texture(S,vec2(clamp(x,0.,1.),.5)).r;}
/* написи Event Space у пробному перегляді: частина самої картинки, повільно пливуть у різні боки */
vec3 mk(vec3 c){if(wm<.5)return c;vec2 p=gl_FragCoord.xy/R.y;p=vec2(p.x*.927+p.y*.375,p.y*.927-p.x*.375);float r=floor(p.y/.18);p.x+=r*.21+t*.02*(mod(r,2.)<1.?1.:-1.);vec2 a=texture(W,vec2(fract(p.x/.56),fract(p.y/.18))).ra;return mix(c*(1.-.4*a.y),vec3(1),a.x*.36);}
void fin(vec3 c){vec2 q=gl_FragCoord.xy/R;c*=mix(.5,1.,pow(16.*q.x*q.y*(1.-q.x)*(1.-q.y),.28));c=1.-exp(-c*1.35);c+=(h2(gl_FragCoord.xy+fract(t)*91.)-.5)*.018;o=vec4(mk(c),1.);}
`
const SCENES={
silk:HEAD+`
float ht(vec2 p){for(float i=1.;i<6.;i++){p.x+=(.55+.16*B)/i*sin(i*1.25*p.y+T*.55+i*1.7);p.y+=(.5+.1*M)/i*cos(i*1.15*p.x+T*.42+i*2.3);}return sin(p.x*1.35+p.y*.9)+.35*sin(p.y*2.2-p.x);}
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y*(.95-.05*K);float e=.012,h=ht(p);vec3 n=normalize(vec3(h-ht(p+vec2(e,0)),h-ht(p+vec2(0,e)),e*2.6));
vec3 l=normalize(vec3(.6*sin(T*.2),.7,.75));float d=max(dot(n,l),0.),s=pow(max(dot(reflect(-l,n),vec3(0,0,1)),0.),22.),f=pow(1.-n.z,2.2);
float m=.5+.5*sin(h*1.5+p.x*.6+T*.15);vec3 b=mix(c1,c2,smoothstep(.1,.9,m));b=mix(b,mix(c1,c3,.55),smoothstep(.8,1.,.5+.5*sin(h*2.1-p.y+T*.1))*.35);
fin(c0*.15+b*(.04+.95*d*d)*(.75+.6*E+.25*K)+mix(c2,vec3(1),.55)*s*(.4+.8*H+.3*K)+c3*f*.28);}`,
beams:HEAD+`
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y;float ar=R.x/R.y;vec3 c=c0*(.22+.12*p.y);
float hz=.35+.95*fb(p*1.5+vec2(T*.12,-t*.07));
for(float i=0.;i<9.;i++){float u=(i+.5)/9.,x=(u*2.-1.)*ar*.95,v=sp(.04+u*.62);vec2 a=vec2(x,1.12),q=p-a;
float an=(sin(T*.5+i*1.3)*.42+sin(T*.23+i*2.1)*.3)*(.7+.5*M);vec2 d=vec2(sin(an),-cos(an));float z=dot(q,d),w=abs(dot(q,vec2(d.y,-d.x)));
float cone=exp(-pow(w/(.018+z*.085),2.))*step(0.,z)/(1.+z*.75),core=exp(-pow(w/(.006+z*.022),2.))*step(0.,z)/(1.+z);
vec3 k=mod(i,3.)<1.?c1:mod(i,3.)<2.?c2:c3;float I=.22+1.7*v*v+.5*K*(mod(i+floor(T*.5),2.));
c+=k*cone*hz*I*1.5+mix(k,vec3(1),.5)*core*I*.7;c+=mix(k,vec3(1),.6)*I*.012/(dot(q,q)+.006);
float fl=(1.12+.93)/max(-d.y,.2);vec2 g=p-(a+d*fl);c+=k*I*.55*exp(-g.x*g.x*5.-g.y*g.y*38.);}
for(float j=0.;j<2.;j++){vec2 g=p*(5.+j*5.)+vec2(T*.12*(j+1.),-t*.18);vec2 id=floor(g),f=fract(g)-.5;float r=h2(id+j*17.);f-=(vec2(r,h2(id+9.))-.5)*.7;c+=mix(c2,vec3(1),.6)*step(.62,r)*exp(-dot(f,f)*700.)*(.25+1.4*H)*(.5+.5*sin(t*2.+r*40.));}
fin(c);}`,
gold:HEAD+`
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y;vec3 c=mix(c0*.2,c1*.32,smoothstep(1.3,-.9,p.y+.4*fb(p+T*.05)))+c2*.16*exp(-dot(p,p)*(.9-.35*B));
for(float L=0.;L<6.;L++){float z=1.1+L*.62;vec2 g=p*z*(1.-.045*K*(6.-L)*.35)+vec2(sin(T*.09+L)*.5+L*3.7,-t*.05*(1.+L*.3)-T*.05);vec2 id=floor(g);
for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 n=id+vec2(a,b);float r=h2(n+L*31.7);if(r<.42)continue;vec2 f=g-n-.5-(vec2(h2(n+3.1),h2(n+7.7))-.5)*.8;
float d=length(f),v=sp(fract(r*7.3)*.7),rad=(L<3.?.13+.2*fract(r*13.):.03+.05*fract(r*13.))*(1.+.35*v+.12*K),sf=L<3.?.05:.02;
float disc=L<3.?smoothstep(rad,rad-sf,d):exp(-d*d/(rad*rad)*3.),rim=L<3.?smoothstep(rad-sf*1.6,rad-sf*.6,d)*disc:0.;float I=(.38+2.6*v*v+.5*E+.35*K)*(.62+.38*sin(t*(.5+r)+r*50.));
vec3 k=mix(c2,c3,fract(r*5.1));k=mix(k,c1*1.6,step(.86,fract(r*9.7)));c+=k*(disc*.34+rim*.3)*I*(L<3.?.75:1.9)+k*exp(-d*d/(rad*rad)*1.4)*I*.12;}}
fin(c);}`,
tunnel:HEAD+`
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y;p+=vec2(sin(T*.21),cos(T*.17))*.2;float r=length(p)+1e-4,an=atan(p.y,p.x)+.3*sin(T*.13)+.12/r*sin(T*.1),z=.75/r+T*1.1;
vec3 c=c0*.10*smoothstep(0.,1.4,r);float fog=smoothstep(.05,.9,r);
float seg=24.,u=an/6.28318*seg,su=mod(floor(u),seg),ring=floor(z*1.5);vec2 f=vec2((fract(u)-.5)*r*6.28318/seg*3.2,(fract(z*1.5)-.5));
float rn=h2(vec2(su,ring)),v=sp(.03+abs(su/seg*2.-1.)*.6);vec3 k=mix(c1,c2,.5+.5*sin(ring*.7+T*.2));k=mix(k,c3,step(.8,rn));
vec2 q=abs(f)-vec2(.05*r+.012,.30);float d=length(max(q,0.))+min(max(q.x,q.y),0.);float I=(.08+1.9*v*v+.5*K*step(.55,rn))*step(.3,rn);
c+=(mix(k,vec3(1),.55)*smoothstep(.02,-.015,d)*1.5+k*exp(-max(d,0.)*13.)*.7*smoothstep(.5,.33,abs(fract(u)-.5))*smoothstep(.5,.4,abs(f.y)))*I*fog;
float rz=abs(fract(z*.375)-.5);c+=mix(c1,c2,.5+.5*sin(ring*.7+T*.2))*exp(-rz*26.)*(.15+.9*B)*fog*.8;c+=mix(c1,c2,.5+.5*sin(T*.3))*(.035+.10*B+.10*K)/(r*r*3.+.07);fin(c);}`,
video:HEAD+`
void main(){vec2 q=gl_FragCoord.xy/R;float s=R.x/R.y;vec2 u=q-.5;u*=s>A?vec2(1.,A/s):vec2(s/A,1.);u*=.97-.055*K-.02*B;float d=.0035*K+.0015*B;
vec3 c=vec3(texture(V,u*(1.+d)+.5).r,texture(V,u+.5).g,texture(V,u*(1.-d)+.5).b);c=pow(c,vec3(1.08))*(.82+.3*E+.16*K);
vec2 p=(gl_FragCoord.xy*2.-R)/R.y;c+=c1*.4*(.15+B)*exp(-length(p-vec2(-s,.3+.4*sin(T*.3)))*1.5)+c3*.32*(.15+M)*exp(-length(p-vec2(s,-.2+.4*cos(T*.25)))*1.5);
c*=mix(.6,1.,pow(16.*q.x*q.y*(1.-q.x)*(1.-q.y),.25));o=vec4(mk(c),1.);}`}

const $=s=>document.querySelector(s),cv=$('#c'),gl=cv.getContext('webgl2',{antialias:false,powerPreference:'high-performance'})
const PAL={'Неон':['#120a2c','#7b2cff','#1deaea','#ff4fa3'],'Золото':['#1a0d08','#b4531c','#ffc45e','#ffe9bd'],'Троянда':['#22061a','#c2185b','#ff9fb8','#ffd9a8'],'Океан':['#041226','#1457c8','#3fd8d0','#d6f6ff'],
'Чорне золото':['#0c0a08','#7a4b12','#f7bd4b','#ffffff'],'Кармін':['#0a0a0a','#8f1024','#f74b60','#efefef'],'Слива':['#0d060b','#470c35','#ff488b','#ffc2dc'],'Нічне небо':['#0a0d14','#123a78','#5ab9fc','#e9edf3'],'Ліс і лайм':['#0f1f10','#1f6b34','#c6fa94','#ffffff'],'Жар':['#18191b','#8e2a12','#ff6742','#ffd2a8'],'М’ята':['#161c1a','#0f6b57','#6ef8c4','#e3e2da'],'Мідь':['#111111','#7d3516','#f7954b','#f2f2f2']}
const NAME={paint:'Фарба',magnet:'Магніт',sand:'Пісок',tiles:'Мозаїка',silk:'Шовк',beams:'Промені',gold:'Вогники',tunnel:'Тунель',video:'Своє відео'}
const AUTO=['paint','magnet','sand','tiles','beams','silk','gold','tunnel']
let scene='beams',prev=null,mix=1,pal='Неон',col,autoScene=true,lastSwitch=0
const setPal=n=>{pal=n;to=PAL[n].map(hsv);from=(cur||to).map(c=>[...c]);cur=cur||to;prog_=0;if(!col)blend(1)}
/* перехід іде по колірному колу, щоб колір не сірів посередині */
let from,to,cur,prog_=1
function hsv(h){const[r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),m=Math.max(r,g,b),d=m-Math.min(r,g,b);return[d?((m===r?(g-b)/d:m===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0,m?d/m:0,m]}
const un=([h,s,v])=>[5,3,1].map(n=>{const k=(n+h/60)%6;return v-v*s*Math.max(0,Math.min(k,4-k,1))})
function blend(p){prog_=p;const e=p*p*(3-2*p);cur=to.map((b,i)=>{const a=from[i];let h=a[1]<.12?b[0]:b[1]<.12?a[0]:a[0]+(((b[0]-a[0])%360+540)%360-180)*e;return[(h+360)%360,a[1]+(b[1]-a[1])*e,a[2]+(b[2]-a[2])*e]});col=cur.map(c=>un(c).map(v=>v**1.6));paintVars()}
const hex=c=>'#'+c.map(v=>Math.round(255*Math.min(1,v)**(1/1.6)).toString(16).padStart(2,'0')).join('')
function paintVars(){const q=col.map(hex),s=document.documentElement.style;s.setProperty('--ac',q[2]);for(const[k,i]of[['--c1',1],['--c1s',1],['--c1h',2],['--c2',2],['--c3',3]])s.setProperty(k,q[i])}
/* авто: плавно з кольору в колір, перехід починається з удару баса */
let lastPal=0
function nextPal(now){lastPal=now;const l=Object.keys(PAL).filter(k=>k!=='Свої'),k=l[(l.indexOf(pal)+5)%l.length];setPal(k);st.pal=k;sync()}
const prog={};let alive={}
if(!gl)$('#err').hidden=false
else{
 const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))console.error('SHADER',gl.getShaderInfoLog(x));return x}
 for(const k in SCENES){const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,SCENES[k]));gl.linkProgram(p);const u={};for(const n of 'R T t B M H K E A c0 c1 c2 c3 S V W wm'.split(' '))u[n]=gl.getUniformLocation(p,n);prog[k]={p,u}}
 alive=window.djLive(gl,HEAD);for(const k of['paint','sand'])if(!alive[k]){delete NAME[k];AUTO.splice(AUTO.indexOf(k),1)}
 gl.bindVertexArray(gl.createVertexArray());for(let i=0;i<3;i++){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const w of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,w,gl.CLAMP_TO_EDGE);for(const f of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,f,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))}
 const c=document.createElement('canvas'),x=c.getContext('2d');c.width=1024;c.height=330;x.font="800 190px 'Fira Sans Extra Condensed','Arial Narrow',Arial,sans-serif"
 const mark=()=>{x.clearRect(0,0,1024,330);x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';x.lineWidth=16;x.strokeStyle='#000';x.strokeText('Event Space',512,165);x.fillStyle='#fff';x.fillText('Event Space',512,165);gl.activeTexture(gl.TEXTURE2);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c)}
 mark();document.fonts.load("800 190px 'Fira Sans Extra Condensed'",'Event Space').then(mark).catch(()=>{})
}
/* звук: нічого не записується, береться лише гучність частот */
let ac,an,an2,ff,low=0,pl=0,ac2=0,fd,src,stream,demo,peak=.25,avg=0,lv={B:0,M:0,H:0,K:0,E:0,N:0},bands=new Float32Array(64),bytes=new Uint8Array(64)
const say=s=>$('#msg').textContent=s
function audio(){ac=ac||new AudioContext();ac.resume();if(!an){an=ac.createAnalyser();an.fftSize=2048;an.smoothingTimeConstant=.5;an2=ac.createAnalyser();an2.fftSize=2048;an2.smoothingTimeConstant=0;an.connect(an2);ff=new Float32Array(an2.frequencyBinCount);fd=new Uint8Array(an.frequencyBinCount)}}
function stopSrc(){if(src)src.disconnect();src=null;if(stream)stream.getTracks().forEach(x=>x.stop());stream=null;if(demo){clearInterval(demo.i);demo.g.disconnect();demo=null}peak=.25}
const mark=id=>document.querySelectorAll('[data-src]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.src===id))
async function useStream(get,id,ok){audio();try{const s=await get();if(!s.getAudioTracks().length){s.getTracks().forEach(x=>x.stop());return say('У цьому джерелі немає звуку. Виберіть вкладку браузера й увімкніть «Поділитися звуком».')}
 stopSrc();stream=s;src=ac.createMediaStreamSource(new MediaStream(s.getAudioTracks()));src.connect(an);mark(id);say(ok);s.getAudioTracks()[0].onended=()=>{stopSrc();mark('');say('Джерело звуку відключилося.')}}catch(e){say(id==='mic'?'Немає доступу до мікрофона. Дозвольте його для сайту в налаштуваннях браузера.':'Звук вкладки не підключено. Спробуйте в Chrome на комп’ютері.')}}
const FILT={echoCancellation:false,noiseSuppression:false,autoGainControl:false}
function playDemo(){audio();stopSrc();const g=ac.createGain();g.gain.value=.55;g.connect(an);g.connect(ac.destination);demo={g,n:ac.currentTime+.1,s:0};mark('demo');say('Грає проста демо-мелодія.')
 const nb=ac.createBuffer(1,ac.sampleRate*.3,ac.sampleRate),d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1
 const tone=(f,t,l,v,ty,f2)=>{const o=ac.createOscillator(),e=ac.createGain(),q=ac.createBiquadFilter();q.type='lowpass';q.frequency.value=ty==='sawtooth'?1400:8000;o.type=ty;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+.12);e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(v,t+.006);e.gain.exponentialRampToValueAtTime(.001,t+l);o.connect(q).connect(e).connect(g);o.start(t);o.stop(t+l+.02)}
 const noise=(t,l,v,hp)=>{const o=ac.createBufferSource(),e=ac.createGain(),q=ac.createBiquadFilter();q.type='highpass';q.frequency.value=hp;o.buffer=nb;e.gain.setValueAtTime(v,t);e.gain.exponentialRampToValueAtTime(.001,t+l);o.connect(q).connect(e).connect(g);o.start(t);o.stop(t+l)}
 const ch=[[57,60,64],[53,57,60],[48,55,64],[55,59,62]],hz=m=>440*2**((m-69)/12),st=60/120/4
 const tick=()=>{while(demo&&demo.n<ac.currentTime+.25){const s=demo.s,t=demo.n,b=s%16,c=ch[(s>>4)%4],full=(s>>4)%8>1;if(b%4===0)tone(150,t,.32,.95,'sine',45);if(b%4===2)noise(t,.07,.2,7000);if(full&&(b===4||b===12))noise(t,.18,.32,1400);if(b%4!==0)tone(hz(c[0]-24),t,.16,.38,'sawtooth');if(full&&[0,3,6,10,13].includes(b))c.forEach((m,i)=>tone(hz(m+12),t,.26,.1,'sawtooth'));if((s>>4)%4>1&&b%2===0)tone(hz(c[(s>>1)%3]+24),t,.2,.09,'triangle');demo.n+=st;demo.s++}}
 tick();demo.i=setInterval(tick,60)}
let lastBeat=0,beats=0,snares=0,lastSnare=0,clow=0,cpl=0,calm=0
function listen(dt,now){const on=an&&(src||demo);let b=0,m=0,h=0;if(on){an.getByteFrequencyData(fd);let mx=0;const hz=ac.sampleRate/an.fftSize
  for(let i=0;i<64;i++){const a=35*2**(i/64*8.4),z=35*2**((i+1)/64*8.4);let s=0,n=0;for(let j=Math.max(1,a/hz|0);j<=Math.min(fd.length-1,z/hz|0);j++){s+=fd[j];n++}const v=(n?s/n:0)/255*(.8+i/64*.7);mx=Math.max(mx,v);bands[i]=v}
  peak=Math.max(.12,mx>peak?peak+(mx-peak)*.25:peak-peak*dt*.05)
  for(let i=0;i<64;i++){const v=Math.pow(Math.min(1,bands[i]/peak),3.2);bytes[i]=Math.max(v*255,bytes[i]*(1-dt*6));if(i<16)b+=v/16;else if(i<42)m+=v/26;else h+=v/22}
  const quiet=mx<.1;if(quiet)b=m=h=0}
 else for(let i=0;i<64;i++){const v=.22+.16*Math.sin(now*.9+i*.35)*Math.sin(now*.37+i*.11);bytes[i]=v*255;b=.2+.1*Math.sin(now*.8);m=.2;h=.15}
 if(on){an2.getFloatFrequencyData(ff);const st=ac.sampleRate/an2.fftSize;let e=0;for(let j=Math.max(1,Math.round(40/st));j<=Math.round(140/st);j++)e+=10**(ff[j]/10);e=Math.sqrt(e)
  if(e>low*1.3&&e>pl*1.04&&e>.004&&now-lastBeat>.28){lastBeat=now;lv.K=1;beats++;beat(now)}
  /* плескіт: різкий стрибок у верхній середині */let c=0;for(let j=Math.round(1500/st);j<=Math.round(6500/st);j++)c+=10**(ff[j]/10);c=Math.sqrt(c);if(c>clow*1.7&&c>cpl*1.25&&c>.0015&&now-lastSnare>.22){lastSnare=now;lv.N=1;snares++}clow+=(c-clow)*Math.min(1,dt*3);cpl=c
  low+=(e-low)*Math.min(1,dt*2.5);pl=e}
 lv.K*=Math.exp(-dt*5.5);lv.N*=Math.exp(-dt*7);const f=(k,v,u,d)=>lv[k]+=(v-lv[k])*Math.min(1,dt*(v>lv[k]?u:d));f('B',b,16,5);f('M',m,12,4);f('H',h,16,6);f('E',(b+m+h)/3*1.9,5,2)}
function beat(now){if(st.autoPal&&now-lastPal>9)nextPal(now);if(autoScene&&now-lastSwitch>24){const l=AUTO;go(l[(l.indexOf(scene)+1)%l.length],true)}}
function go(s,auto){if(s===scene)return;scene=s;lastSwitch=performance.now()/1000;cv.style.opacity=0;setTimeout(()=>{shown=s;cv.style.opacity=1},350);if(!auto){autoScene=false}sync()}
let shown=scene,T=0,last=0,scale=.75,slowN=0,fastN=0;const vid=$('#v')
function size(){const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}}
function frame(ms){if(trial.over)return;requestAnimationFrame(frame);const now=ms/1000,raw=now-last,dt=Math.min(.05,raw);last=now;listen(dt,now);T+=dt*(.35+1.5*lv.E+1.1*lv.K);if(st.autoPal&&now-lastPal>14)nextPal(now);if(prog_<1)blend(Math.min(1,prog_+dt/(st.autoPal?4.5:.7)));
 if(raw>.03&&raw<.5){if(++slowN>40&&scale>.35){scale*=.8;slowN=0}}else slowN=Math.max(0,slowN-1)
 size();
 /* посередині логотип або присвята: живі заставки пригашують там малюнок */calm+=((document.body.matches('.ded')||(!lg.hidden&&st.pos==='mid')?1:0)-calm)*Math.min(1,dt*3)
 if(alive[shown]){gl.activeTexture(gl.TEXTURE0);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,64,1,0,gl.RED,gl.UNSIGNED_BYTE,bytes);alive[shown]({...lv,w:cv.width,h:cv.height,T,t:now%1000,dt,beat:beats,snare:snares,c:col,bands:bytes,calm,wm:trial.on?1:0});return pulse()}
 const {p,u}=prog[shown];gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.useProgram(p);gl.activeTexture(gl.TEXTURE0);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,64,1,0,gl.RED,gl.UNSIGNED_BYTE,bytes)
 if(shown==='video'&&vid.readyState>1){gl.activeTexture(gl.TEXTURE1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,vid);vid.playbackRate=Math.min(1.5,.75+.6*lv.E)}
 gl.uniform2f(u.R,cv.width,cv.height);gl.uniform1f(u.T,T);gl.uniform1f(u.t,now%1000);for(const k of'BMHKE')gl.uniform1f(u[k],lv[k]);gl.uniform1f(u.A,(vid.videoWidth||16)/(vid.videoHeight||9));col.forEach((c,i)=>gl.uniform3fv(u['c'+i],c));gl.uniform1i(u.S,0);gl.uniform1i(u.V,1);gl.uniform1i(u.W,2);gl.uniform1f(u.wm,trial.on?1:0);gl.drawArrays(gl.TRIANGLES,0,3);pulse()}
const pulse=()=>document.body.style.setProperty('--k',lv.K.toFixed(3))

/* пробний перегляд без підписки: написи Event Space, без свого логотипа, відео й повного екрана, 5 хвилин на добу */
const trial={paid:false,on:false,over:false,end:0,asked:false}
const locked=what=>{if(trial.paid)return false;note(`${what}: відкриється з будь-яким тарифом.`,'Відкрити доступ','/#tariffs');return true}
function startTrial(ms){if(trial.over)return;trial.end=performance.now()+ms;if(trial.on)return;trial.on=true;document.body.classList.add('trial');im.removeAttribute('src');drawLogo();if(document.fullscreenElement)document.exitFullscreen();if(scene==='video')go('beams');tickTrial()}
function tickTrial(){if(!trial.on)return;const left=Math.ceil((trial.end-performance.now())/1000);if(left<=0)return endTrial();$('#left').textContent=`${left/60|0}:${String(left%60).padStart(2,'0')}`;setTimeout(tickTrial,500)}
function endTrial(){trial.on=true;trial.over=true;stopSrc();mark('');vid.pause();cv.remove();document.body.classList.add('trial');$('#end').hidden=false;$('#end a').focus()}
async function askTrial(){if(trial.asked)return;trial.asked=true;try{const r=await fetch('/api/dj/trial',{method:'POST',credentials:'same-origin'}),d=await r.json();if(r.ok)startTrial(d.leftMs);else if(d.code==='used')endTrial();else throw 0}catch{trial.asked=false;startTrial(300000)}}
function unlock(){if(trial.paid)return;const was=trial.on;trial.paid=true;trial.on=false;document.body.classList.remove('trial');if(trial.over)return location.reload();if(was)note('');let u;try{u=localStorage.getItem(LKEY)}catch{}if(u)show(u).catch(()=>{});else drawLogo()}
/* логотип */
const PRESET=[['Клуб','beams','Неон'],['Весілля','gold','Золото'],['Глянець','silk','Кармін'],['Майбутнє','tunnel','Океан'],['Романтика','beams','Троянда'],['Вогонь','beams','Жар'],['Оксамит','silk','Слива'],['Гра','tunnel','М’ята'],['Преміум','silk','Чорне золото'],['Вулиця','beams','Ліс і лайм'],['Казка','gold','Нічне небо'],['Диско','gold','Слива']]
const st={size:55,pos:'mid',glow:true,white:false,pal:'Неон',scene:'beams',own:null,autoPal:false}
const KEY='fh-ekran-2',LKEY='fh-logo';try{Object.assign(st,JSON.parse(localStorage.getItem(KEY))||{})}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch{}}
const lg=$('#logo'),im=$('#logo img');let ratio=1
function drawLogo(){lg.hidden=!im.src;$('#haslogo').hidden=!im.src;$('#up').textContent=im.src?'Замінити логотип':'Завантажити логотип (PNG)';if(!im.src)return
 const W=innerWidth*.92,H=innerHeight*(st.pos==='mid'?.64:.42),k=st.size/100,w=Math.min(W,H*ratio)*k;im.style.width=w+'px';lg.className=`at-${st.pos}${st.glow?' glow':''}${st.white?' white':''}`;lg.style.setProperty('--g',Math.max(4,w*.03)+'px')}
const show=u=>new Promise((ok,no)=>{im.onload=()=>{ratio=im.naturalWidth/im.naturalHeight;drawLogo();ok()};im.onerror=()=>{im.removeAttribute('src');drawLogo();no()};im.src=u})
async function loadLogo(f){if(!f||locked('Свій логотип'))return;if(f.type!=='image/png')return say('Потрібен файл PNG. Збережіть логотип у цьому форматі й спробуйте ще раз.')
 let b;try{b=await createImageBitmap(f)}catch{return say('Не вдалося відкрити цей файл. Спробуйте інший PNG.')}
 /* зменшуємо великий файл і зрізаємо порожні прозорі краї, щоб розмір був справжнім */
 const s=Math.min(1,1600/Math.max(b.width,b.height)),w=Math.max(1,Math.round(b.width*s)),h=Math.max(1,Math.round(b.height*s)),c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(b,0,0,w,h)
 const d=x.getImageData(0,0,w,h).data;let l=w,t=h,r=-1,m=-1,n=0;for(let y=0;y<h;y++)for(let i=0;i<w;i++){if(d[(y*w+i)*4+3]>12){if(i<l)l=i;if(i>r)r=i;if(y<t)t=y;if(y>m)m=y}else n++}
 if(r<0)return say('Цей файл повністю прозорий. Виберіть інший.')
 const o=document.createElement('canvas');o.width=r-l+1;o.height=m-t+1;o.getContext('2d').drawImage(c,l,t,o.width,o.height,0,0,o.width,o.height);const u=o.toDataURL('image/png');await show(u);sync()
 let kept=true;try{localStorage.setItem(LKEY,u)}catch{kept=false}
 say(n<w*h*.01?'Готово, але в логотипа немає прозорого тла, тому буде видно прямокутник.':kept?'Логотип на екрані.':'Логотип на екрані, але файл завеликий: після перезапуску додайте його знову.')}
const room=()=>document.body.style.setProperty('--s',document.body.matches('.idle,.closed')||innerWidth<1000?1:(innerWidth-420)/innerWidth);new MutationObserver(room).observe(document.body,{attributes:true,attributeFilter:['class']});addEventListener('resize',()=>{room();drawLogo()});room()
addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();loadLogo(e.dataTransfer.files[0])})
/* свої кольори та Random: гармонійна трійка за колірним колом */
const hsl=(h,s,l)=>{const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return'#'+f(0)+f(8)+f(4)}
function own(p){PAL['Свої']=p;st.own=p;st.autoPal=false;setPal('Свої');st.pal='Свої';$('#own1').value=p[1];$('#own2').value=p[2];$('#own3').value=p[3]}
function randomPal(){const h=Math.random()*360,d=[[28,56],[150,210],[120,240],[180,30],[35,190]][Math.random()*5|0];own([hsl(h,.55,.07),hsl(h,.78,.42),hsl((h+d[0])%360,.92,.66),hsl((h+d[1])%360,.9,.82)])}
const dark=h=>'#'+[1,3,5].map(i=>Math.round(parseInt(h.slice(i,i+2),16)*.16).toString(16).padStart(2,'0')).join('')
/* панель */
const btn=(t,f,d={})=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>{f();save();sync()};Object.assign(b.dataset,d);return b}
const pick=(sc,p)=>{st.scene=sc;st.pal=p;st.autoPal=false;go(sc);autoScene=false;setPal(p)}
$('#presets').append(...PRESET.map(([n,s,p])=>{const b=btn(n,()=>pick(s,p),{pre:n});b.className='pre';b.style.cssText=`background:linear-gradient(120deg,${PAL[p][0]},${PAL[p][1]} 70%,${PAL[p][2]} 135%)`;return b}))
$('#any').onclick=()=>{const l=AUTO.filter(x=>x!==scene);st.scene=l[Math.random()*l.length|0];autoScene=false;go(st.scene);randomPal();save();sync()}
function panel(){document.body.classList.toggle('closed',!!st.closed);$('#tog').setAttribute('aria-expanded',!st.closed);$('#tog span').textContent=st.closed?'Налаштування':'Сховати налаштування'}
$('#tog').onclick=()=>{if(trial.on&&innerWidth>=1000)return;st.closed=!st.closed;panel();save()};panel()
$('#up').onclick=()=>{if(!locked('Свій логотип'))$('#lfile').click()};$('#lfile').onchange=e=>{loadLogo(e.target.files[0]);e.target.value=''}
$('#size').value=st.size;$('#size').oninput=e=>{st.size=+e.target.value;drawLogo();save()}
$('#pos').append(btn('По центру',()=>{st.pos='mid';drawLogo()},{o:'mid'}),btn('Угорі',()=>{st.pos='top';drawLogo()},{o:'top'}))
$('#look').append(btn('Світіння',()=>{st.glow=!st.glow;drawLogo()},{l:'glow'}),btn('Зробити білим',()=>{st.white=!st.white;drawLogo()},{l:'white'}))
$('#del').onclick=()=>{im.removeAttribute('src');try{localStorage.removeItem(LKEY)}catch{}drawLogo();say('Логотип прибрано.')}
$('#scenes').append(btn('Міняти самі',()=>{autoScene=!autoScene;lastSwitch=performance.now()/1000;if(scene==='video')go('beams',true)},{auto:1}),...Object.keys(NAME).map(k=>btn(NAME[k],()=>{if(k==='video'){if(!locked('Своє відео'))$('#file').click()}else{go(k);st.scene=k;autoScene=false}},{s:k})))
$('#pals').append(btn('Авто',()=>{st.autoPal=!st.autoPal;if(st.autoPal)nextPal(performance.now()/1000)},{ap:1}),...Object.keys(PAL).map(k=>{const b=btn(k,()=>{setPal(k);st.pal=k;st.autoPal=false},{p:k}),i=document.createElement('i');i.style.background=`linear-gradient(90deg,${PAL[k][1]} 33%,${PAL[k][2]} 33% 66%,${PAL[k][3]} 66%)`;b.prepend(i);return b}))
$('#rnd').onclick=()=>{randomPal();save();sync()}
for(const i of[1,2,3])$('#own'+i).oninput=()=>{const v=[1,2,3].map(j=>$('#own'+j).value);own([dark(v[0]),...v]);save();sync()}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('.tab').forEach(t=>t.hidden=t.id!=='t-'+b.dataset.tab);$('#body').scrollTop=0})
function sync(){const p=(k,v)=>document.querySelectorAll(`[data-${k}]`).forEach(b=>b.setAttribute('aria-pressed',b.dataset[k]===v));p('s',scene);p('p',st.pal);p('o',st.pos);document.querySelectorAll('[data-l]').forEach(b=>b.setAttribute('aria-pressed',st[b.dataset.l]));const m=PRESET.find(x=>x[1]===scene&&x[2]===st.pal);p('pre',m&&!st.autoPal?m[0]:'');$('[data-ap]').setAttribute('aria-pressed',st.autoPal);$('[data-auto]').setAttribute('aria-pressed',autoScene)}
$('#file').onchange=e=>{const f=e.target.files[0];if(!f||locked('Своє відео'))return;if(vid.src)URL.revokeObjectURL(vid.src);vid.src=URL.createObjectURL(f);vid.play();vid.onerror=()=>say('Це відео браузер не відкриває. Візьміть файл MP4.');autoScene=false;go('video');sync();e.target.value=''}
$('[data-src=mic]').onclick=()=>useStream(()=>navigator.mediaDevices.getUserMedia({audio:FILT}),'mic','Слухаю музику в залі через мікрофон.')
$('[data-src=tab]').onclick=()=>useStream(()=>navigator.mediaDevices.getDisplayMedia({video:true,audio:{...FILT,suppressLocalAudioPlayback:false},systemAudio:'include'}),'tab','Беру звук напряму з комп’ютера.')
$('[data-src=demo]').onclick=()=>{if(demo){stopSrc();mark('');say('Демо вимкнено.')}else playDemo()}
const mode={big:false,final:false},setMode=()=>{document.body.classList.toggle('big',mode.big||mode.final);$('#big').setAttribute('aria-pressed',mode.big);$('#final').setAttribute('aria-pressed',mode.final);caption()}
$('#big').onclick=()=>{mode.big=!mode.big;setMode()};$('#final').onclick=()=>{mode.final=!mode.final;setMode()}
/* зв'язок із сайтом: код QR, чи йде вечір, присвята на екран */
const live={on:false,code:''};let misses=0,qrUrl='',shownAt=0,hideT
function drawQr(url){if(url===qrUrl)return;qrUrl=url;const q=window.qrcode(0,'M');q.addData(url);q.make();$('#qr').innerHTML=q.createSvgTag({cellSize:8,margin:16,scalable:true})}
function caption(){const[t,s='']=mode.final?['Сподобалось? Залиш відгук','Діджей прочитає кожен']:live.on||trial.on?['Замов свою пісню']:['Запроси діджея на своє свято'];$('#card h1').textContent=t;$('#card p').textContent=s}
function dedication(d){if(!d||d.at===shownAt)return;shownAt=d.at;const e=$('#ded');e.querySelector('b').textContent=d.text;e.querySelector('span').textContent=`${d.by}, «${d.title}»`;document.body.classList.add('ded');clearTimeout(hideT);hideT=setTimeout(()=>document.body.classList.remove('ded'),10000)}
/* плашка «Зараз грає»: сервер віддає її 3 хвилини */
let nowAt=0;function playing(p){const n=$('#now');if(!p){n.hidden=true;nowAt=0;return}if(p.at===nowAt)return;nowAt=p.at;const i=n.querySelector('img');i.hidden=!p.cover;if(p.cover)i.src=p.cover;i.onerror=()=>i.hidden=true;n.querySelector('b').textContent=p.title;n.querySelector('span').textContent=[p.artist,p.by&&`замовлення: ${p.by}`].filter(Boolean).join(', ');n.hidden=true;void n.offsetWidth;n.hidden=false}
/* екран не гасне, доки відкрита сторінка */
async function awake(){try{if(!document.hidden)await navigator.wakeLock?.request('screen')}catch{/* браузер не дозволив: лишаються налаштування ноутбука */}}awake();document.addEventListener('visibilitychange',awake);addEventListener('pointerdown',awake,{once:true})
async function poll(){try{const res=await fetch('/api/dj/mine/screen',{credentials:'same-origin'}),d=await res.json().catch(()=>({}));if(res.ok){unlock();Object.assign(live,d);drawQr(`${location.origin}/q/${d.code}`);caption();dedication(d.shown);playing(d.playing);note('')}else if(res.status===401||res.status===403){/* вхід міг закінчитися посеред вечора: оплачений екран не чіпаємо, доки сервер не скаже, що доступу немає */
 if(!trial.paid||d.code==='payment'){trial.paid=false;await askTrial();drawQr(location.origin);caption();playing(null)}else note('Вхід закінчився: нові присвяти не приходять.','Увійти','/#account')}else throw 0}catch{/* немає зв'язку: оплачений екран показує останній стан, новий чекає на відповідь і вмикає пробний режим */if(!trial.paid&&++misses>3)askTrial()}if(!trial.over)setTimeout(poll,document.hidden?8000:trial.on?15000:2500)}
const note=(t,a='',u='/#dj')=>{const n=$('#note'),l=n.querySelector('a');n.hidden=!t;n.querySelector('span').textContent=t;l.textContent=a;l.href=u}
drawQr(location.origin);caption();poll()
$('#fs').onclick=()=>locked('Повний екран')?0:document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.().catch(()=>say('На цьому пристрої повний екран недоступний.'))
let hide;const wake=()=>{document.body.classList.remove('idle');clearTimeout(hide);hide=setTimeout(()=>{if(!$('#panel').matches(':hover')&&!(trial.on&&innerWidth>=1000))document.body.classList.add('idle')},src||demo?3500:7000)};['pointermove','pointerdown','keydown'].forEach(e=>addEventListener(e,wake));wake()
if(st.own){const x=st.autoPal;own(st.own);st.autoPal=x}{const p=JSON.parse((()=>{try{return localStorage.getItem(KEY)}catch{}})()||'{}').pal;st.pal=PAL[p]?p:'Неон'}setPal(st.pal);if(NAME[st.scene])scene=shown=st.scene;drawLogo();sync();if(gl)requestAnimationFrame(frame)

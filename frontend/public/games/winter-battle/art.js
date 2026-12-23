// Малюнки гри «Зимовий батл»: персонажі, ялинка, візерунки, половини поля. Кожна функція повертає рядок SVG.
// Точка відліку персонажа й ялинки: низ посередині. Зріст сніговика приблизно 330, ельфа 360 одиниць.
window.ART = (function () {
const C={blue:'#1d49c9',blueD:'#153799',blueL:'#3f74f2',blueXL:'#7ea6ff',red:'#cf2036',redD:'#a01228',redL:'#ee4c5a',redXL:'#ff8f93',
 snow:'#f6f9ff',shade:'#c3d6fb',coal:'#1b2140',carrot:'#ff8a1f',gold:'#ffc933',green:'#12805a',greenD:'#0b5c43',greenL:'#2aa673',skin:'#ffd3b0',cream:'#fff4dc'};
const T='font-family="Unbounded" font-weight="900"', B='font-family="Onest" font-weight="800"';
const txt=(x,y,s,t,o='')=>`<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="${C.snow}" ${T} ${o}>${t}</text>`;
const bod=(x,y,s,t,o='')=>`<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="${C.snow}" ${B} ${o}>${t}</text>`;
const rad=a=>a*Math.PI/180;
/* рука: s = -1 ліва, 1 права; a = плече (0 вниз, 180 вгору), b = передпліччя */
function limb(s,x,y,l,a,b){const ex=x+s*Math.sin(rad(a))*l,ey=y+Math.cos(rad(a))*l,hx=ex+s*Math.sin(rad(b))*l,hy=ey+Math.cos(rad(b))*l;return{d:`M${x} ${y}L${ex} ${ey}L${hx} ${hy}`,hx,hy,r:-s*b}}
const mitt=(h,c,cuff)=>`<g transform="translate(${h.hx} ${h.hy}) rotate(${h.r})"><path d="M-13 2C-17 24-10 36 2 36S18 22 14 2Z" fill="${c}"/><path d="M11 6c12-2 16 8 9 16l-8 2z" fill="${c}"/><rect x="-15" y="-7" width="31" height="12" rx="5" fill="${cuff}"/></g>`;
const mouth=(m,y)=>m=='sing'?`<ellipse cx="0" cy="${y+5}" rx="11" ry="14" fill="#5b1020"/><ellipse cx="0" cy="${y+12}" rx="7" ry="5" fill="#ff6f7d"/>`
 :m=='sad'?`<path d="M-13 ${y+8}Q0 ${y-4} 13 ${y+8}" fill="none" stroke="${C.coal}" stroke-width="5" stroke-linecap="round"/>`
 :m=='open'?`<path d="M-18 ${y-2}H18Q15 ${y+18} 0 ${y+18}T-18 ${y-2}Z" fill="#5b1020"/><path d="M-9 ${y+13}Q0 ${y+5} 9 ${y+13}Q0 ${y+20} -9 ${y+13}" fill="#ff6f7d"/>`
 :`<path d="M-16 ${y}Q0 ${y+15} 16 ${y}" fill="none" stroke="${C.coal}" stroke-width="5" stroke-linecap="round"/>`;
const pose={idle:[38,20,38,20],up:[150,172,150,172],wave:[38,20,140,175],throw:[60,30,125,165],side:[95,140,95,60],hold:[62,72,62,72],cheer:[128,165,128,165]};
function snowman({p='idle',m='smile',scarf=C.gold,lean=0}={}){
 const a=Array.isArray(p)?p:pose[p],L=limb(-1,-46,-172,44,a[0],a[1]),R=limb(1,46,-172,44,a[2],a[3]);
 const ball=(y,rx,ry)=>`<ellipse cx="0" cy="${y}" rx="${rx}" ry="${ry}" fill="${C.shade}"/><ellipse cx="${-rx*.07}" cy="${y-ry*.08}" rx="${rx*.91}" ry="${ry*.9}" fill="${C.snow}"/>`;
 const arm=h=>`<path d="${h.d}" fill="none" stroke="#7a4a2b" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>${mitt(h,scarf,C.snow)}`;
 return `<g transform="rotate(${lean})">${ball(-62,82,64)}${ball(-152,60,52)}
 <circle cx="0" cy="-140" r="6.5" fill="${C.coal}"/><circle cx="0" cy="-112" r="6.5" fill="${C.coal}"/>
 ${arm(L)}${arm(R)}${ball(-233,52,48)}
 <path d="M-50-206Q0-174 50-206L53-188Q0-152-53-188Z" fill="${scarf}"/><path d="M20-184L46-190 52-122 24-116Z" fill="${scarf}"/><path d="M24-116l4 12 6-14 5 12 6-13 7 9 0-12z" fill="${scarf}"/>
 <path d="M23-150l27-6 1 11-27 6z" fill="${C.coal}" opacity=".28"/><path d="M-30-190l8 5 8-3-8 9-10-4zM-4-183l8 5 8-6-8 11-10-5z" fill="${C.coal}" opacity=".28"/>
 <circle cx="-19" cy="-246" r="7.5" fill="${C.coal}"/><circle cx="19" cy="-246" r="7.5" fill="${C.coal}"/><circle cx="-16.500" cy="-249" r="2.500" fill="#fff"/><circle cx="21.500" cy="-249" r="2.500" fill="#fff"/>
 <ellipse cx="-33" cy="-229" rx="9" ry="6" fill="#ffb3b8"/><ellipse cx="33" cy="-229" rx="9" ry="6" fill="#ffb3b8"/>
 ${mouth(m,-219)}<path d="M-6-241Q4-245 9-238L46-226 8-226Q-6-228-6-241Z" fill="${C.carrot}"/>
 <g transform="translate(6 -272) rotate(9)"><path d="M-34 4L-26-54H28L38 4Z" fill="#e8443f"/><path d="M8 4L10-54H28L38 4Z" fill="#b92a30"/><path d="M-32-12L-29-30H32L35-12Z" fill="${C.cream}"/><path d="M-22-21l7-7 7 7-7 7zM-2-21l7-7 7 7-7 7zM18-21l7-7 7 7-7 7z" fill="#e8443f"/><ellipse cx="2" cy="4" rx="37" ry="7" fill="#8d1d25"/><path d="M-35 2Q-52-26-29-44" fill="none" stroke="${C.coal}" stroke-width="4"/></g></g>`;}
const ea=v=>v>110?110+(v-110)*.55:v; /* в ельфа великі вуха, тож руки вгору розводимо ширше */
function elf({p='idle',m='smile',scarf=C.gold,lean=0}={}){
 const a=Array.isArray(p)?p:pose[p],L=limb(-1,-34,-160,50,ea(a[0]),ea(a[1])),R=limb(1,34,-160,50,ea(a[2]),ea(a[3]));
 const arm=h=>`<path d="${h.d}" fill="none" stroke="${C.green}" stroke-width="23" stroke-linecap="round" stroke-linejoin="round"/>${mitt(h,scarf,C.cream)}`;
 const leg=s=>`<g transform="scale(${s} 1)"><rect x="9" y="-72" width="20" height="60" fill="${C.cream}"/><path d="M9-62h20v10H9zM9-42h20v10H9zM9-22h20v8H9z" fill="#e8443f"/><path d="M5-16H31Q52-16 60-34Q72-26 62-10Q56 2 38 2H5Z" fill="${C.greenD}"/><circle cx="62" cy="-34" r="6" fill="${C.gold}"/></g>`;
 return `<g transform="rotate(${lean})">${leg(-1)}${leg(1)}
 <path d="M-30-176H30L58-74 42-56 28-74 14-56 0-74-14-56-28-74-42-56-58-74Z" fill="${C.green}"/><path d="M8-176H30L58-74 42-56 28-74 18-61Z" fill="${C.greenD}"/>
 <rect x="-45" y="-116" width="90" height="15" fill="${C.coal}"/><rect x="-12" y="-120" width="24" height="23" rx="4" fill="${C.gold}"/>
 ${arm(L)}${arm(R)}
 <path d="M-40-180L-28-150-14-166 0-144 14-166 28-150 40-180Z" fill="${scarf}"/>
 <path d="M-44-224Q-92-250-86-226T-42-202Z" fill="${C.skin}"/><path d="M44-224Q92-250 86-226T42-202Z" fill="#f4bb94"/><path d="M-50-219Q-76-232-74-224T-50-208Z" fill="#f09c80"/><path d="M50-219Q76-232 74-224T50-208Z" fill="#e58b70"/>
 <ellipse cx="0" cy="-218" rx="51" ry="47" fill="${C.skin}"/>
 <circle cx="-19" cy="-222" r="7.500" fill="${C.coal}"/><circle cx="19" cy="-222" r="7.500" fill="${C.coal}"/><circle cx="-16.500" cy="-225" r="2.500" fill="#fff"/><circle cx="21.500" cy="-225" r="2.500" fill="#fff"/>
 <circle cx="0" cy="-210" r="7" fill="#f39a78"/><ellipse cx="-34" cy="-206" rx="9" ry="7" fill="#ff9d8a"/><ellipse cx="34" cy="-206" rx="9" ry="7" fill="#ff9d8a"/>${mouth(m,-196)}
 <path d="M-53-236Q-46-262-20-262L-28-232-40-242Z" fill="#c4501c"/><path d="M53-236Q46-262 20-262L26-234 38-242Z" fill="#a53f12"/>
 <path d="M-52-250Q-40-318 4-352Q52-372 78-330Q50-334 44-312Q48-280 52-250Z" fill="${C.green}"/><path d="M-43-284Q-34-306-19-326L41-300 45-284Q0-296-43-284Z" fill="${C.gold}"/><path d="M4-352Q52-372 78-330Q50-334 44-312L41-300Z" fill="${C.greenD}"/>
 <path d="M-58-262Q0-282 58-262L55-240Q0-260-55-240Z" fill="${C.cream}"/><circle cx="78" cy="-326" r="11" fill="${C.gold}"/><path d="M72-322h12M78-322v6" stroke="${C.coal}" stroke-width="3"/></g>`;}
const at=(x,y,s,g,o='')=>`<g transform="translate(${x} ${y}) scale(${s})" ${o}>${g}</g>`;
const flip=(x,y,s,g)=>`<g transform="translate(${x} ${y}) scale(${-s} ${s})">${g}</g>`;
/* кольори шарфів: у кожного гостя свій */
const scarves=[C.gold,'#ff7a2f','#9be15d','#ff8fd0','#6fe3e0','#fff4dc','#b78bff'];
/* візерунки витинанки */
const flake=(x,y,s,c)=>{let r='';for(let i=0;i<6;i++)r+=`<path transform="rotate(${i*60})" d="M-5 0L-5-34-24-52-18-60-5-48-5-66-15-76 0-96 15-76 5-66 5-48 18-60 24-52 5-34 5 0Z"/>`;return `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}">${r}</g>`};
const star8=(x,y,s,c)=>{let r='';for(let i=0;i<8;i++)r+=`<path transform="rotate(${i*45})" d="M0-8L-20-40 0-94 20-40Z"/><path transform="rotate(${i*45+22.500})" d="M0-62l6-9-6-9-6 9z"/>`;return `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}">${r}</g>`};
function tree(x,y,s,o={}){let r=`<rect x="-20" y="-40" width="40" height="46" fill="#6b3a1e"/>`;const w=[230,192,150,106],top=[-250,-340,-430,-512],bot=[-34,-150,-262,-364];
 w.forEach((q,i)=>{const n=8-i;let d=`M0 ${top[i]}L${q} ${bot[i]}`;for(let k=0;k<n;k++){const a=q-2*q/n*k,b=a-2*q/n;d+=`Q${(a+b)/2} ${bot[i]+34} ${b} ${bot[i]}`}d+='Z';
  r+=`<path d="${d}" fill="${i%2?C.greenL:C.green}" filter="url(#ps)"/>`;const m=5-i;for(let k=0;k<m;k++){const cx=-q*.66+(m>1?q*1.32/(m-1)*k:q*.66),cy=bot[i]-18;r+=`<path d="M${cx} ${cy-17}l11 17-11 17-11-17z" fill="${[C.gold,C.cream,'#ff6b61'][(k+i)%3]}"/>`}});
 r+=`<path d="M0-590l15 36 39 3-30 25 10 38-34-21-34 21 10-38-30-25 39-3z" fill="${C.gold}" filter="url(#ps)"/>`;return at(x,y,s,r,o.g||'')}
const defs=`<defs><filter id="ps" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="7" flood-color="#0a0f2e" flood-opacity=".38"/></filter></defs>`;
/* половина поля цілком, 1920×1080; яку частину видно, вирішує сцена */
const hill=(y,a,c)=>`<path d="M-60 1080V${y}Q620 ${y-a} 960 ${y-a*.25}T1980 ${y}V1080Z" fill="${c}" filter="url(#ps)"/>`;
const halfBlue=()=>`<rect width="1920" height="1080" fill="${C.blue}"/>${flake(230,420,1.8,C.blueD)}${flake(660,300,1.1,C.blueD)}${flake(520,560,.8,C.blueD)}${flake(1120,420,1.4,C.blueD)}${flake(1500,330,1.9,C.blueD)}${hill(760,120,C.blueD)}${hill(880,110,C.blueL)}`;
const halfRed=()=>`<rect width="1920" height="1080" fill="${C.red}"/>${star8(1690,400,1.7,C.redD)}${star8(1250,300,1,C.redD)}${star8(1420,560,.8,C.redD)}${star8(780,420,1.3,C.redD)}${star8(330,340,1.8,C.redD)}${hill(760,120,C.redD)}${hill(880,110,C.redL)}`;
/* тінь у кожного малюнка має свій id: якщо позичити її в схованого малюнка, браузер не покаже нічого */
let ids=0;
const svg=(b,w,h,attrs='')=>{const id='ps'+(++ids);return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${attrs}>${(defs+b).replaceAll('#ps)','#'+id+')').replace('id="ps"','id="'+id+'"')}</svg>`};
const plate=(x,t,v,c)=>`<g filter="url(#ps)"><path d="M${x-190} 40H${x+190}L${x+168} 92 ${x+190} 146H${x-190}L${x-168} 92Z" fill="${C.cream}"/></g>${bod(x,76,28,t,`style="fill:${c}"`)}${txt(x,132,52,v,`style="fill:${c}"`)}`;
/* кульки: хто виграв який конкурс (s, e, "=" нічия, 0 ще не грали) */
const baubles=(a,x,y,r)=>a.map((k,i)=>`<circle cx="${x+(i-(a.length-1)/2)*r*3}" cy="${y}" r="${r}" fill="${k=='s'?C.blueXL:k=='e'?C.redXL:k=='='?C.gold:C.coal}" stroke="${C.cream}" stroke-width="${r*.3}"/>`).join('');
/* скільки пікселів займає один рядок шрифтом Unbounded: щоб табличка заголовка була по тексту */
const title=(t,time)=>{const w=Math.max(560,t.length*39+150);return `<g filter="url(#ps)"><path d="M${960-w/2} 0H${960+w/2}V${time?206:150}l-30 26-30-26-30 26H${960-w/2+90}l-30-26-30 26-30-26Z" fill="${C.coal}"/></g>${txt(960,126,46,t)}${time?txt(960,194,56,time,`style="fill:${C.gold}"`):''}`};
const ball=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${C.shade}"/><circle cx="${x-r*.12}" cy="${y-r*.14}" r="${r*.84}" fill="${C.snow}"/>`;
return {C,scarves,snowman,elf,tree,flake,star8,mitten:(c)=>mitt({hx:0,hy:0,r:0},c,C.cream),halfBlue,halfRed,svg,at,txt,bod,plate,baubles,title,ball};
})();

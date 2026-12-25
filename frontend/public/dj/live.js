/* Живі заставки діджея: картинку будують удари, а не просто яскравість. Кожна сцена малює сама, кілька проходів WebGL2. */
window.djLive = (gl, HEAD) => {
  const float = gl.getExtension('EXT_color_buffer_float')
  const VERT = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'
  const PLAIN = '#version 300 es\nprecision highp float;precision highp sampler2D;out vec4 o;uniform vec2 R;'
  const program = (frag, vert = VERT) => {
    const p = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('SHADER', gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n) }
    return { p, u }
  }
  /* одиниці 0–2 зайняті спектром, відео і написом пробного перегляду */
  const UNIT = 4
  const texture = (filter) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, t)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter)
    return t
  }
  const target = (w, h, full) => {
    const t = texture(full ? gl.NEAREST : gl.LINEAR), fb = gl.createFramebuffer()
    gl.texImage2D(gl.TEXTURE_2D, 0, full ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, full ? gl.FLOAT : gl.HALF_FLOAT, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    return { t, fb, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(fb) } }
  }
  const pair = (w, h, full) => ({ a: target(w, h, full), b: target(w, h, full), swap() { [this.a, this.b] = [this.b, this.a] }, free() { this.a.free(); this.b.free() } })
  /* число, масив чисел або текстура: тип видно зі значення */
  const run = (prog, out, values, textures = {}, draw) => {
    gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb || null); gl.viewport(0, 0, out.w, out.h)
    if (prog.u.R) gl.uniform2f(prog.u.R, out.w, out.h)
    for (const k in values) { const l = prog.u[k], v = values[k]; if (l) typeof v === 'number' ? gl.uniform1f(l, v) : gl[`uniform${v.size || v.length}fv`](l, v.data || v) }
    let i = UNIT
    for (const k in textures) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[k]); gl.uniform1i(prog.u[k], i++) }
    if (prog.u.S) gl.uniform1i(prog.u.S, 0)
    if (prog.u.W) gl.uniform1i(prog.u.W, 2)
    draw ? draw() : gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const common = (f) => ({ T: f.T, t: f.t, B: f.B, M: f.M, H: f.H, K: f.K, E: f.E, N: f.N, calm: f.calm, wm: f.wm, c0: f.c[0], c1: f.c[1], c2: f.c[2], c3: f.c[3] })
  const LIVE = HEAD + 'precision highp sampler2D;uniform float N,calm;\n'
  const lazy = (make) => { let s; return (f) => (s = s || make())(f) }
  const TAU = Math.PI * 2, GOLD = 2.39996

  /* ФАРБА: справжня рідина. Кожен удар випускає квітку з фарби, вона закручується й повільно тане. */
  const paint = lazy(() => {
    const step = {
      move: program(PLAIN + 'uniform sampler2D V,Q;uniform float dt,fade;void main(){vec2 u=gl_FragCoord.xy/R;vec2 v=texture(V,u).xy;o=texture(Q,u-dt*v*vec2(R.y/R.x,1.))/(1.+fade*dt);}'),
      spin: program(PLAIN + 'uniform sampler2D V;uniform float dt;vec2 v(vec2 d){return texture(V,(gl_FragCoord.xy+d)/R).xy;}float w(vec2 d){return v(d+vec2(1,0)).y-v(d-vec2(1,0)).y-v(d+vec2(0,1)).x+v(d-vec2(0,1)).x;}void main(){float c=w(vec2(0));vec2 g=vec2(abs(w(vec2(0,1)))-abs(w(vec2(0,-1))),abs(w(vec2(-1,0)))-abs(w(vec2(1,0))));g/=length(g)+1e-3;o=vec4(clamp(v(vec2(0))+g*c*dt*7.,-3.,3.),0,1);}'),
      drop: program(PLAIN + 'uniform sampler2D Q;uniform vec4 at[14],add[14];uniform float n;void main(){vec2 u=gl_FragCoord.xy/R,p=(u-.5)*vec2(R.x/R.y,1.);vec4 c=texture(Q,u);for(int i=0;i<int(n);i++){vec2 d=p-at[i].xy;c+=add[i]*exp(-dot(d,d)/(at[i].z*at[i].z));}o=c;}'),
      div: program(PLAIN + 'uniform sampler2D V;vec2 v(vec2 d){return texture(V,(gl_FragCoord.xy+d)/R).xy;}void main(){o=vec4(.5*(v(vec2(1,0)).x-v(vec2(-1,0)).x+v(vec2(0,1)).y-v(vec2(0,-1)).y));}'),
      press: program(PLAIN + 'uniform sampler2D P,D;float p(vec2 d){return texture(P,(gl_FragCoord.xy+d)/R).x;}void main(){o=vec4((p(vec2(1,0))+p(vec2(-1,0))+p(vec2(0,1))+p(vec2(0,-1))-texture(D,gl_FragCoord.xy/R).x)*.25);}'),
      grad: program(PLAIN + 'uniform sampler2D P,V;float p(vec2 d){return texture(P,(gl_FragCoord.xy+d)/R).x;}void main(){o=vec4(texture(V,gl_FragCoord.xy/R).xy-.5*vec2(p(vec2(1,0))-p(vec2(-1,0)),p(vec2(0,1))-p(vec2(0,-1))),0,1);}')
    }
    /* три канали = кількість кожного з трьох кольорів, тому зміна палітри одразу перефарбовує все */
    const view = program(LIVE + `uniform sampler2D Q;uniform vec2 px;
float hh(vec2 u){vec4 d=texture(Q,u);return 1.-exp(-(d.r+d.g+d.b)*1.1);}
void main(){vec2 u=gl_FragCoord.xy/R;vec4 d=max(texture(Q,u),0.);float s=d.r+d.g+d.b,k=smoothstep(0.,.62,s);
vec3 w=pow(d.rgb+1e-4,vec3(1.7));vec3 c=(c1*1.15*w.r+c2*w.g+c3*w.b)/(w.r+w.g+w.b);
vec2 g=vec2(hh(u+vec2(px.x,0))-hh(u-vec2(px.x,0)),hh(u+vec2(0,px.y))-hh(u-vec2(0,px.y)));vec3 n=normalize(vec3(-g*3.2,1.));
vec3 l=normalize(vec3(-.45,.65,.62));float df=.42+.75*max(dot(n,l),0.),sp1=pow(max(dot(reflect(-l,n),vec3(0,0,1)),0.),38.);
vec3 bg=c0*(.3+.25*u.y);vec2 q=(u-.5)*vec2(R.x/R.y,1.);float quiet=1.-.8*calm*exp(-dot((q-vec2(0,.09))*vec2(1.,2.4),(q-vec2(0,.09))*vec2(1.,2.4))*2.8);
fin((mix(bg,c*df*(1.25+.9*smoothstep(.2,1.4,s)),k)+mix(c,vec3(1),.7)*sp1*k*(.55+.5*H))*quiet);}`)
    let vel, dye, prs, dv, W = 0, HH = 0, seen = 0, seenN = 0, spin = 0
    const at = new Float32Array(56), add = new Float32Array(56), col = new Float32Array(56)
    let n = 0
    const jet = (x, y, r, vx, vy, k, amount) => { if (n > 13) return; const i = n++ * 4; at.set([x, y, r, 0], i); add.set([vx, vy, 0, 0], i); col.fill(0, i, i + 4); col[i + k] = amount }
    return (f) => {
      const ar = f.w / f.h, sh = 144, sw = Math.round(sh * ar), dh = Math.min(540, f.h), dw = Math.round(dh * ar)
      if (W !== sw || Math.abs(HH - dh) > 90) { for (const x of [vel, dye, prs, dv]) x?.free(); vel = pair(sw, sh); prs = pair(sw, sh); dv = target(sw, sh); dye = pair(dw, dh); W = sw; HH = dh }
      const dt = Math.min(f.dt, 1 / 30)
      n = 0
      if (f.beat !== seen) { seen = f.beat; spin += GOLD / 3; const arms = [5, 6, 4, 8][(seen >> 3) % 4]
        for (let i = 0; i < arms; i++) { const a = spin + i / arms * TAU, x = Math.cos(a), y = Math.sin(a), v = 1.5 + .9 * f.B; jet(x * .13 * Math.min(ar, 1.8), y * .13, .07, x * v * 1.35, y * v, (seen + (i % 2)) % 3, 1.25) } }
      if (f.snare !== seenN) { seenN = f.snare; const y = Math.sin(seenN * GOLD) * .32, k = (seenN + 2) % 3; jet(-ar * .47, y, .045, 1.9, -y * 1.5, k, .8); jet(ar * .47, -y, .045, -1.9, y * 1.5, k, .8) }
      for (let i = 0; i < 2; i++) { const a = f.T * .55 + i * Math.PI, x = Math.cos(a) * ar * .33, y = Math.sin(a * 1.3) * .33, v = .1 + 1.6 * f.M; jet(x, y, .035, -Math.sin(a) * v * dt * 14, Math.cos(a * 1.3) * v * dt * 14, i ? 1 : 2, dt * (1 + 5 * f.M)) }
      run(step.move, vel.b, { dt, fade: .55 }, { V: vel.a.t, Q: vel.a.t }); vel.swap()
      run(step.spin, vel.b, { dt }, { V: vel.a.t }); vel.swap()
      run(step.drop, vel.b, { at: { size: 4, data: at }, add: { size: 4, data: add }, n }, { Q: vel.a.t }); vel.swap()
      run(step.div, dv, {}, { V: vel.a.t })
      for (let i = 0; i < 16; i++) { run(step.press, prs.b, {}, { P: prs.a.t, D: dv.t }); prs.swap() }
      run(step.grad, vel.b, {}, { P: prs.a.t, V: vel.a.t }); vel.swap()
      run(step.move, dye.b, { dt, fade: .3 }, { V: vel.a.t, Q: dye.a.t }); dye.swap()
      run(step.drop, dye.b, { at: { size: 4, data: at }, add: { size: 4, data: col }, n }, { Q: dye.a.t }); dye.swap()
      run(view, f, { ...common(f), px: [1.5 / dw, 1.5 / dh] }, { Q: dye.a.t })
    }
  })

  /* МАГНІТ: крапля чорної магнітної рідини. Частоти витягують з неї шипи, а кожен удар розходиться кільцем світла. */
  const magnet = lazy(() => {
    const view = program(LIVE + `uniform sampler2D P;
const float C=.80901699,D=.30901699;const vec3 nc=vec3(-.5,-C,D),v2=vec3(0,0,1),v3=vec3(D,0,.5),v5=vec3(0,D,C);
vec4 past(float s){return texture(P,vec2(clamp(s,0.,1.),.5));}
mat3 rm;float tip(vec3 d){return sqrt(dot(d,d)+.0006)-.02;}
float spikes(vec3 n){vec3 q=rm*n;for(int i=0;i<5;i++){q.xy=abs(q.xy);q-=2.*min(0.,dot(q,nc))*nc;}
float an=abs(atan(n.x,n.y))/3.14159,v=sp(.03+an*.72);float A=.13+.40*v*v+.20*K+.10*B;
vec3 s=max(vec3(0),1.-vec3(tip(q-normalize(v2))/.30,tip(q-normalize(v3))/.32,tip(q-normalize(v5))/.40));s*=s;return A*max(s.x*.85,max(s.y,s.z*1.15));}
float body(vec3 p){float r=length(p);vec3 n=p/r;return r-(.60+.05*B+.012*sin(n.x*5.+T*1.3)*sin(n.y*4.-T))-spikes(n);}
vec3 room(vec3 r){float a=.5+.5*sin(T*.23);vec3 c=c1*.22*smoothstep(-.9,.9,r.y);
c+=c2*3.2*smoothstep(.30,.06,abs(r.x+.62))*smoothstep(-.35,.45,r.y)*smoothstep(1.,.75,r.y);c+=c3*2.6*smoothstep(.22,.04,abs(r.x-.70+.1*a))*smoothstep(-.6,.2,r.y)*smoothstep(.95,.6,r.y);
c+=mix(c2,vec3(1),.75)*2.4*smoothstep(.955,.985,dot(r,normalize(vec3(-.35,.8,.45))));c+=c1*1.6*smoothstep(-.55,-.95,r.y);return c;}
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y;p.y-=.15;float r=length(p),a=T*.19,b=T*.13;rm=mat3(cos(a),0,sin(a),0,1,0,-sin(a),0,cos(a))*mat3(1,0,0,0,cos(b),-sin(b),0,sin(b),cos(b));
vec4 w=past((r-.55)*.20);float g=exp(-max(r-.5,0.)*1.25);vec3 c=c0*.30+c1*g*(.42+.55*B)+c2*g*g*(.30+.7*K);
c+=mix(c2,c3,smoothstep(.8,2.2,r))*pow(w.r,3.)*(.85*exp(-max(r-.7,0.)*.75));
vec3 ro=vec3(p*1.0,3.),rd=normalize(vec3(p*.10,-1.));ro.xy*=.9;float z=1.55;bool hit=false;vec3 x;
if(r<1.45)for(int i=0;i<56;i++){x=ro+rd*z;float d=body(x);if(d<.0016){hit=true;break;}z+=d*.46;if(z>3.6)break;}
if(hit){vec2 e=vec2(.0022,0);vec3 n=normalize(vec3(body(x+e.xyy)-body(x-e.xyy),body(x+e.yxy)-body(x-e.yxy),body(x+e.yyx)-body(x-e.yyx)));
float fr=.10+.90*pow(1.-max(dot(n,-rd),0.),3.);c=room(reflect(rd,n))*fr*1.7+c0*.05+c1*pow(1.-max(n.z,0.),3.)*(.25+.6*K);}
fin(c*(1.-.35*calm*exp(-r*r*3.)));}`)
    const past = texture(gl.LINEAR), N = 256, data = new Uint8Array(N * 4)
    let left = 0, was = [0, 0, 0, 0]
    return (f) => {
      /* історія гучності з кроком 1/90 с: чим далі від центра, тим давніший звук */
const now = [f.K, f.B, f.M, f.H], steps = Math.floor((left += f.dt) * 90)
      left -= steps / 90
      for (let i = 1; i <= steps; i++) { data.copyWithin(4, 0, (N - 1) * 4); data.set(now.map((v, k) => Math.min(255, 255 * (was[k] + (v - was[k]) * i / steps))), 0) }
      was = now
      gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, past); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
      run(view, f, common(f), { P: past })
    }
  })

  /* ПІСОК: як досліди Хладні. Піщинки збігаються туди, де звук мовчить, і малюють візерунок; удар збиває його, і складається новий. */
  const sand = lazy(() => {
    const PW = 512, PH = 320
    const WAVE = 'uniform vec4 m0,m1;uniform float mx,rot;vec3 wave(vec2 p,vec4 m){vec3 r=vec3(0);int n=int(m.x);for(int i=0;i<n;i++){float a=rot+float(i)*6.2831853/m.x;vec2 d=vec2(cos(a),sin(a))*m.y;float x=dot(p,d)+m.z;r+=vec3(cos(x),-sin(x)*d);}return r/sqrt(m.x);}vec3 field(vec2 p){return mix(wave(p,m0),wave(p,m1),mx);}'
    const RND = 'vec3 rnd(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return vec3(v)/4294967295.;}'
    const move = program(PLAIN + 'uniform sampler2D Q;uniform float dt,K,E,n,ar;' + WAVE + RND + `
void main(){vec4 q=texelFetch(Q,ivec2(gl_FragCoord.xy),0);vec3 r=rnd(uvec3(gl_FragCoord.xy,n)),s=rnd(uvec3(gl_FragCoord.yx,n+7919.));vec2 p=q.xy;
if(n<2.||r.z<.0035||abs(p.x)>ar*1.04||abs(p.y)>1.04){p=(vec2(r.x,s.y)*2.-1.)*vec2(ar,1.)*1.02;o=vec4(p,0,0);return;}
vec3 f=field(p);vec2 g=f.yz;vec2 v=-f.x*g/(dot(g,g)+60.)*(4.+5.*E);float a=s.x*6.2831853;v+=vec2(cos(a),sin(a))*sqrt(r.x)*(.05+abs(f.x)*(.22+2.6*K));
o=vec4(p+v*dt,mix(q.z,length(v),.2),0);}`)
    const dots = program('#version 300 es\nprecision highp float;out vec4 o;in vec3 k;void main(){vec2 d=gl_PointCoord-.5;o=vec4(k*smoothstep(.5,.15,length(d)),1);}',
      '#version 300 es\nprecision highp float;precision highp sampler2D;uniform sampler2D Q;uniform float ar,ps;uniform vec3 c1,c2,c3;out vec3 k;void main(){ivec2 i=ivec2(gl_VertexID%' + PW + ',gl_VertexID/' + PW + ');vec4 q=texelFetch(Q,i,0);float h=fract(sin(float(gl_VertexID)*12.9898)*43758.5453);gl_Position=vec4(q.x/ar,q.y,0,1);gl_PointSize=ps*(.75+.7*h);float r=length(q.xy);k=mix(mix(c2,vec3(1),.35),c3,smoothstep(.15,1.5,r+.35*(h-.5)));k=mix(k,c1*1.8,step(.8,h));k*=.17+.8*min(q.z,1.2);}')
    const view = program(LIVE + `uniform sampler2D Q;void main(){vec2 u=gl_FragCoord.xy/R,p=(u-.5)*vec2(R.x/R.y,1.);vec3 c=texture(Q,u).rgb;
vec3 b=vec3(0);for(int i=0;i<12;i++){float a=float(i)*2.39996,r=.004+.0016*float(i);b+=texture(Q,u+vec2(cos(a)*R.y/R.x,sin(a))*r).rgb;}
float quiet=1.-.7*calm*exp(-dot((p-vec2(0,.09))*vec2(1.,2.4),(p-vec2(0,.09))*vec2(1.,2.4))*2.8);fin((c0*(.22+.35*B*exp(-dot(p,p)*3.))+c*1.35+b*.035*(1.+K))*quiet);}`)
    /* (скільки напрямків, густота ліній, зсув): кожна пара дає свій візерунок */
    const MODES = [[5, 24, 0], [8, 18, 1.2], [7, 27, 0], [9, 23, .9], [8, 22, 0], [5, 30, 1.57], [12, 25, 0], [6, 26, 1.1], [7, 20, .7], [10, 24, 0]]
    let pos, img, i = 0, from = MODES[0], to = MODES[0], mx = 1, seen = 0, n = 0, rot = 0
    return (f) => {
      const ar = f.w / f.h; pos = pos || pair(PW, PH, true)
      if (!img || img.w !== f.w || img.h !== f.h) { img?.free(); img = target(f.w, f.h) }
      if (f.beat !== seen) { if ((f.beat >> 2) !== (seen >> 2)) { from = to; to = MODES[++i % MODES.length]; mx = 0 } seen = f.beat }
      mx = Math.min(1, mx + f.dt * 1.6); rot += f.dt * (.03 + .08 * f.M)
      const m = (x) => [x[0], x[1] * (1 + .10 * f.B), x[2], 0]
      run(move, pos.b, { dt: Math.min(f.dt, .033), K: f.K, E: f.E, n: ++n, ar, m0: m(from), m1: m(to), mx: mx * mx * (3 - 2 * mx), rot }, { Q: pos.a.t }); pos.swap()
      gl.bindFramebuffer(gl.FRAMEBUFFER, img.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      run(dots, img, { ar, ps: Math.max(1.2, f.h / 560), c1: f.c[1], c2: f.c[2], c3: f.c[3] }, { Q: pos.a.t }, () => gl.drawArrays(gl.POINTS, 0, PW * PH))
      gl.disable(gl.BLEND)
      run(view, f, common(f), { Q: img.t })
    }
  })

  /* МОЗАЇКА: афіша, що танцює. Плитки повертаються на удар баса й перегортаються на плескіт. */
  const tiles = lazy(() => {
    const view = program(LIVE + `uniform sampler2D look,paint;uniform vec2 G;
vec3 ink(float i){vec3 k=i<.5?c0*1.5+.004:i<1.5?c1:i<2.5?c2:i<3.5?c3:mix(c3,vec3(1),.82);return pow(k,vec3(.625));}
void main(){float s=R.y/G.y;vec2 q=(gl_FragCoord.xy-.5*R)/s+.5*G,id=floor(q),f=fract(q)-.5;vec4 a=texelFetch(look,ivec2(id),0),b=texelFetch(paint,ivec2(id),0);float w=1.2/s;
vec3 bg=ink(b.x),fg=ink(b.y),c=ink(0.);f.x/=max(abs(a.y),.001);float cut=smoothstep(.5+w,.5-w,abs(f.x)+ (abs(a.y)>.999?-1.:0.));
float cs=cos(a.x),sn=sin(a.x);vec2 p=mat2(cs,-sn,sn,cs)*f;float v=a.w,d;vec2 k=p+.5;
if(a.z<.5)d=length(k)-(.80+.20*v);else if(a.z<1.5)d=max(length(p-vec2(-.5,0))-.5,-p.x-.5);else if(a.z<2.5)d=max(length(k)-1.,length(k-1.)-1.);
else if(a.z<3.5)d=length(p)-(.20+.26*v);else if(a.z<4.5)d=(k.x+k.y-1.)*.7071;else if(a.z<5.5)d=.0835-abs(mod(length(k)*6.+.5,2.)-1.)*.167;
else if(a.z<6.5)d=max(abs(length(p)-.33)-(.05+.10*v),-1.);else d=1.;
if(a.z>4.5&&a.z<5.5)d=max(d,length(k)-1.);
c=mix(c,mix(bg,fg,smoothstep(w,-w,d)),cut);c*=1.-.12*step(.001,1.-abs(a.y));c*=.86+.14*v+.05*K;
c+=(h2(gl_FragCoord.xy)-.5)*.012;o=vec4(mk(c),1.);}`)
    const A = texture(gl.NEAREST), C = texture(gl.NEAREST), rows = 6, rnd = Math.random, ease = (x) => (x >= 1 ? 1 : 1 - 2 ** (-9 * x) * (1 - x))
    let cols = 0, cells, a, c, seen = 0, seenN = 0
    const dress = () => { const bg = [0, 0, 0, 1, 1, 2, 3, 4][rnd() * 8 | 0]; let fg; do fg = rnd() * 5 | 0; while (fg === bg || (bg > 2 && fg > 2)); return { shape: [0, 0, 1, 2, 2, 3, 4, 5, 5, 6][rnd() * 10 | 0], bg, fg } }
    return (f) => {
      const need = Math.ceil(rows * f.w / f.h / 2) * 2
      if (need !== cols) { cols = need; a = new Float32Array(cols * rows * 4); c = new Float32Array(cols * rows * 4)
        cells = Array.from({ length: cols * rows }, (_, i) => { const x = i % cols + .5 - cols / 2, y = (i / cols | 0) + .5 - rows / 2; return { x, y, far: Math.hypot(x, y), turn: rnd() * 4 | 0, from: 0, at: -9, flip: -9, next: null, ...dress() } }) }
      if (f.beat !== seen) { seen = f.beat; const all = seen % 8 === 0
        for (const q of cells) if (all || rnd() < .34) { q.from = q.turn; q.turn += rnd() < .5 ? 1 : -1; q.at = f.t + q.far * .035 } }
      if (f.snare !== seenN) { seenN = f.snare; for (const q of cells) if (rnd() < .2) { q.flip = f.t + rnd() * .08; q.next = dress() } }
      cells.forEach((q, i) => {
        const hush = f.calm > .5 && Math.abs(q.x) < cols * .3 && Math.abs(q.y - .5) < 1.2
        if (q.next && f.t > q.flip + .13) { Object.assign(q, q.next); q.next = null }
        const p = (f.t - q.flip) / .26, e = ease((f.t - q.at) / .42), band = f.bands[Math.min(63, 3 + q.far * 7 | 0)] / 255
        const angle = f.t < q.at ? q.from : q.from + (q.turn - q.from) * Math.max(0, e)
        a.set([angle * Math.PI / 2, p > 0 && p < 1 ? Math.abs(Math.cos(p * Math.PI)) : 1, hush ? 9 : q.shape, band], i * 4); c.set([hush ? 0 : q.bg, q.fg, 0, 0], i * 4)
      })
      gl.activeTexture(gl.TEXTURE0 + UNIT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      for (const [t, d] of [[A, a], [C, c]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, d) }
      run(view, f, { ...common(f), G: [cols, rows] }, { look: A, paint: C })
    }
  })

  return { ...(float ? { paint, sand } : {}), magnet, tiles }
}

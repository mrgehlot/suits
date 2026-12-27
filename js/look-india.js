/* How a street in Mumbai or Ahmedabad looks: paint of the walls and roofs, shops with shutters and their signs, window grilles,
   road paint, and what people wear. Only cities with `india` in place.js use it.
     tint     gives each building the colour of its walls and roof (S.col and S.cap in newyork.js)
     WALLS    changes to the wall shader of city.js, ROAD to the street shader of newyork.js: [from, to] or [from, up to, instead]
     ZONES    districts whose fronts have a style of their own: 1 Art Deco, 2 old stone with arches, 3 carved wood, 4 huts of brick and tin, 5 brick mills and sheds of the docks. S.zone holds it for each wall
     bazaar   the picture with eight shop interiors and thirty-two signs. All names are made up
     CROWD    clothes, skin and hair for people.js */
import * as THREE from 'three';
import { rng } from './util.js';
import { WEAK } from './weak.js';

const pack = s => { const n = parseInt(s.slice(1), 16), q = k => Math.round((n >> k & 255) / 255 * 31); return 1 + q(16) * 1024 + q(8) * 32 + q(0); };
const PAINT = {
  mumbai: ['#d9c79a', '#cfc4ad', '#d8b066', '#cf9a78', '#c48078', '#9db9bd', '#7f9dba', '#a7bd8e', '#cbbfa6', '#b99c6c', '#a79d8e', '#dcb958', '#b88f84', '#d5d3c8', '#8fb0a0', '#c9a08a'],
  ahmedabad: ['#dfcda6', '#dcc38c', '#cfae78', '#bd8558', '#a85f40', '#9a4f34', '#d8d2c2', '#cfae90', '#c98a72', '#a9ba90', '#dfc272', '#b59d74', '#a9764c', '#c9bda6', '#8fb3ae', '#c97f86'],
}, TALL = ['#e6e2d8', '#ddd5c5', '#d8cbb4', '#cfd2d2', '#e3d8c4', '#c9b9a4', '#d9dcd9'], ROOF = {
  mumbai: ['#8b8984', '#7d7b77', '#97938a', '#6f6e6c', '#a29c90'], ahmedabad: ['#b9b2a4', '#c9c4b8', '#a59d8e', '#8f897e', '#d3cfc6'],
}, SHED = { mumbai: ['#2f62a3', '#7a7f82', '#8f9698', '#7a4a34', '#6b6f70', '#8b5a3e', '#9aa0a1'], ahmedabad: ['#8d9294', '#7a4a34', '#a0a5a6', '#6d6f6f', '#8b5a3e'] };
/* [style, share of the houses, no higher than, outline x, z, ...] */
const ZONES = {
  mumbai: [[1, 0.88, 36, 330, 4250, 560, 4400, 760, 4640, 900, 4900, 980, 5650, 900, 5760, 420, 5860, 470, 5150, 430, 4700], [1, 0.8, 36, 640, 5650, 935, 5650, 950, 6300, 640, 6300],
    [2, 0.62, 34, 1110, 4760, 1560, 4560, 1880, 4900, 1880, 6050, 1720, 6350, 1130, 6350, 1090, 5500], [2, 0.8, 30, 1880, 5100, 2320, 5050, 2320, 5800, 1880, 5900], [1, 0.35, 34, 1200, 6350, 1720, 6350, 1650, 6900, 1720, 7700, 1150, 7700], [2, 0.45, 30, 1200, 6350, 1720, 6350, 1650, 6900, 1720, 7700, 1150, 7700],
    [4, 0.9, 13, 3000, -7150, 3900, -7250, 4650, -6800, 4600, -6050, 3900, -5750, 3150, -5900, 2850, -6500], [5, 0.75, 26, 2150, 3250, 3700, 1600, 4300, -1600, 3500, -2300, 2750, -1100, 2500, 900, 2050, 2300, 1950, 3300, 1950, 4900, 2450, 4900], [5, 0.4, 24, 500, -3250, 3100, -3250, 3000, -2700, 1900, -1000, 750, -1000, 500, -1700]],
  ahmedabad: [[3, 0.62, 17, 130, -1250, 700, -1650, 1350, -1500, 1720, -900, 1750, -100, 1500, 700, 1000, 1150, 420, 1100, 120, 500, 60, -300], [5, 0.7, 24, -420, 1250, 120, 1250, 120, 1900, -420, 1900], [5, 0.5, 20, 850, 700, 1900, 750, 1650, 1550, 850, 1500], [5, 0.4, 20, 1600, -2500, 2500, -2300, 2500, -1200, 1700, -1300]],
}, OLD = [null, ['#e6dcc0', '#dccfae', '#e3d3b8', '#d6c59f', '#e5ddd0', '#d4bf9c', '#cfd4c8', '#dcc6b4'], ['#b0976a', '#a08457', '#8c867a', '#9a8d76', '#78756d', '#b6a079', '#9d7657', '#c0ad8b'], ['#8a6242', '#7a5234', '#a5835a', '#b99a6e', '#6f5038', '#8f9d8c', '#c2a878', '#96694a'], ['#7f8f98', '#5f86a3', '#8a6a55', '#6f9a8c', '#9a8f80', '#a4694c', '#8b9aa0', '#b0a48c'], ['#8c4a34', '#7d4330', '#97583d', '#8a5a44', '#a0705a', '#7a4a3a', '#92806c', '#84503c']].map(l => l && l.map(pack));
const inside = (p, x, z) => { let c = false; for (let i = 3, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
export function tint(id, S, BLD, bx, bz) {
  S.zone = new Uint8Array(S.st.length); for (const b of BLD) { const k = S.at[b.s0]; let q = b.seed * 977.7 % 1; for (const Z of ZONES[id] || []) { if (!inside(Z, bx[k], bz[k])) continue; if (q > Z[1]) { q -= Z[1]; continue; } for (let s = b.s0; s < b.s1; s++) if (S.st[s] < 4 && S.hi[s] < Z[2] && !S.col[s]) { S.zone[s] = Z[0]; S.st[s] = 1; S.col[s] = OLD[Z[0]][b.seed * 211.3 % 1 * 8 | 0]; } break; } }
  const P = PAINT[id].map(pack), T = TALL.map(pack), R = ROOF[id].map(pack), H = SHED[id].map(pack), of = (l, k) => l[k * l.length | 0];
  for (const b of BLD) for (let s = b.s0; s < b.s1; s++) { const k = b.seed * 101.3 % 1, st = S.st[s], h = S.hi[s];
    if (!S.col[s] && st > 0 && st < 5) S.col[s] = h > 42 ? of(T, k) : of(P, k);
    if (!S.cap[s]) S.cap[s] = { k: 0, h: 0, a: 0, col: h < 6.5 ? of(H, b.seed * 57.7 % 1) : of(R, b.seed * 57.7 % 1) }; }
}

export const WALLS = id => (WEAK ? L => L.filter(e => !e[1].includes('float gr=inn')).map(e => e.map(t => t.replace('float mo=texture2D(uNoise,vec2(u*.17+seed*3.,v*.021+seed)).r', 'float mo=streak').replace('vec3 h=vec3(ro,0.)+rd*t;', 'vec3 h=vec3(ro,1.);').replace('if(tt.z<=min(tt.x,tt.y)) in_', 'if(true) in_'))) : L => L)([
  ['(seed>.55?surf(3.,vec2(u,v),2.45):surf(4.,vec2(u,v),6.))', 'surf(4.,vec2(u,v),6.)'],
  // the style of the district: other windows, arches, sun shades, carved beams
  ['vec2 fr=st<.5?', 'float zn_=floor(vB.z/65536.), arc_=0.; vec2 fr=zn_>4.5?vec2(.27,.12):zn_>3.5?vec2(.33,.31):zn_>2.5?vec2(.30,.20):zn_>1.5?vec2(.27,.15):zn_>.5?vec2(.13,.27):st<.5?'],
  ['float win=mix(open*e2.x*e2.y,avg,far);', /* glsl */`float win=mix(open*e2.x*e2.y,avg,far);
          if((zn_>1.5&&zn_<2.5||zn_>4.5)&&far<1.){ float hw2=.5-fr.x, r_=hw2*cw/fh, a0=abs(q.x-.5)/hw2, a1=abs(q0_.x-.5)/hw2, y0=1.-fr.y-r_, k_=fract(seed*3.7)<.4?1.35:1.; // round arches, or pointed ones
            float t0=y0+r_*pow(max(1.-pow(min(a0,1.),k_*1.5),0.),k_/1.6), t1=y0+r_*pow(max(1.-pow(min(a1,1.),k_*1.5),0.),k_/1.6), m0=1.-smoothstep(t0-fw.y,t0+fw.y,q.y), m1=1.-smoothstep(t1-fw.y,t1+fw.y,q0_.y); win=mix(win*m0*m1,win,far); jamb*=m1; inShade*=m1;
            float ring=length(vec2((q0_.x-.5)*cw,max(q0_.y-y0,0.)*fh))/(hw2*cw); arc_=(1.-smoothstep(1.24,1.24+fw.x*2.,ring))*step(y0,q0_.y)*(1.-m1*step(a1,1.)); arc_=max(arc_,step(y0-.035,q0_.y)*step(q0_.y,y0)*step(1.,a1)*step(a1,1.3)); arc_*=1.-far; }`],
  // a row of shops along the ground floor, each about 3.9 m wide: open to the street, or behind a rolling shutter
  ['float lobby=', 'vec3 wall=st<.5', /* glsl */`float lobby=step(v,3.5)*step(vHazeW.y,3.7)*step(.05,vB.y-st)*step(vB.y-st,.2), hw_=vS.x*.5, nsh=max(1.,floor(hw_/1.95+.5)), sw=2.*hw_/nsh, su=(u+hw_)/sw, grp=clamp(floor(su),0.,nsh-1.), shut_=0., s1=0.; vec2 shop=vec2(su-grp,v/3.5), sf=vec2(fw.x*cw/sw,fw.y*fh/3.5);
          if(lobby>.5){ s1=h21(vec2(grp,seed*50.+floor(N.x*2.+N.z))); shut_=step(fract(s1*37.),mix(.24,.55,uNight)); float sb=1.-smoothstep(.2,.6,max(sf.x,sf.y)), pane=smoothstep(.045-sf.x,.045+sf.x,shop.x)*smoothstep(.045-sf.x,.045+sf.x,1.-shop.x)*smoothstep(.07-sf.y,.07+sf.y,shop.y)*(1.-smoothstep(.75-sf.y,.75+sf.y,shop.y)); win=mix(.6,pane,sb); jamb=0.; inShade=0.; open=0.; id=vec2(grp,0.); }
          `],
  // painted bands at the floors, and the black streaks that the monsoon leaves
  ['wall*=1.-jamb*.45;', /* glsl */`if(st>.5&&st<1.5&&lobby<.5){ float k_=fract(seed*11.3), b_=1.-smoothstep(.15,.15+fw.y*fh,abs(fract(v/fh+.5)-.5)*fh); wall=mix(wall,k_<.33?vec3(.62,.60,.54):k_<.55?wall*.55:wall,b_*(1.-far)*.85); }
          if(zn_>.5&&lobby<.5){ float fv=fract(v/fh), n_=1.-far, wy=max(fw.y,1e-3); vec3 ac=fract(seed*53.)<.3?vec3(.33,.10,.07):fract(seed*53.)<.55?vec3(.10,.25,.24):fract(seed*53.)<.8?vec3(.42,.30,.14):vec3(.16,.20,.30);
            if(zn_<1.5){ float tri=0.; for(float i=0.;i<3.;i++) tri=max(tri,1.-smoothstep(.011,.011+wy,abs(fv-.05-i*.055))); float mid_=smoothstep(.0,.06,hw_*.16-abs(u))*step(6.,hw_); // three thin lines on every parapet, a sun shade over the windows, a ribbed tower in the middle
              wall=mix(wall,ac,tri*n_*.8*(1.-mid_)); wall*=1.-.5*n_*(1.-smoothstep(0.,.10,.775-fv))*step(fv,.775)*(1.-mid_); wall=mix(wall,wall*1.25+.03,n_*(1.-smoothstep(.014,.014+wy,abs(fv-.79)))*(1.-mid_));
              float rb=abs(fract(u/.62+.5)-.5), fu=fwidth(u/.62); wall=mix(wall,mix(wall*1.12,ac,(1.-smoothstep(.13,.13+fu,rb))*(1.-smoothstep(.2,.6,fu))),mid_*.8); win*=1.-mid_*smoothstep(.05,.13+fu,abs(rb-.25)+.02)*.75; }
            else if(zn_>4.5){ vec4 bk=surf(3.,vec2(u,v),2.45); wall*=mix(1.,.45+1.1*bk.r,1.-smoothstep(60.,200.,dist)); wall=mix(wall,vec3(.50,.44,.35),max(arc_*.9,n_*(1.-smoothstep(.03,.03+wy,abs(fv-.03)))*.7)); float pi_=abs(fract(u/cw)-.5); wall*=1.+.22*n_*smoothstep(.44,.45,pi_); wall=mix(wall,vec3(.11,.10,.09),.35*smoothstep(.45,.75,fbm(vec2(u*.2,v*.06)+seed*9.))); } // brick with piers, soot
            else if(zn_>3.5){ vec2 sh=vec2(floor(u/2.3+seed*9.),floor(v/2.5)); float k_=h21(sh+seed*31.), rb=abs(fract(u/.16)-.5), rf=fwidth(u/.16); vec3 tin_=k_<.22?vec3(.13,.27,.42):k_<.38?vec3(.16,.33,.27):k_<.60?vec3(.33,.35,.36):k_<.74?vec3(.30,.15,.08):vec3(0.); // sheets of tin over brick and plaster
              if(k_<.74){ float ru=smoothstep(.5,.75,fbm(vec2(u*.8,v*.5)+seed*13.)); tin_=mix(tin_,vec3(.22,.10,.05),ru*.7)*(1.-.3*(1.-smoothstep(.1,.35,rb))*(1.-smoothstep(.25,.7,rf))); wall=mix(wall,tin_,.9); vec2 jq=abs(fract(vec2(u/2.3+seed*9.,v/2.5))-.5); wall*=1.-.35*n_*max(smoothstep(.47,.485,jq.x),smoothstep(.47,.485,jq.y)); } else { vec4 bk=surf(3.,vec2(u,v),2.45); wall=mix(wall,vec3(.36,.17,.10),step(.87,k_))*mix(1.,.45+1.1*bk.r,1.-smoothstep(40.,130.,dist)); } }
            else if(zn_<2.5){ float row=floor(v/.42), cx=u/.85+.5*mod(row,2.), jl=max(1.-smoothstep(.02,.02+fwidth(v/.42),abs(fract(v/.42+.5)-.5)),1.-smoothstep(.012,.012+fwidth(u/.85),abs(fract(cx)-.5))), jn=1.-smoothstep(.15,.6,fwidth(v/.42)); // cut stone in courses, pale trim at arches and floors
              wall*=mix(1.,(.82+.36*h21(vec2(floor(cx),row)+seed))*(1.-.4*jl),jn); vec3 trim=fract(seed*17.)<.6?vec3(.56,.50,.40):vec3(.38,.20,.13); float vs=mix(1.,step(.5,fract(atan(q0_.y-.62,q0_.x-.5)*3.5)),.35*(1.-far)); wall=mix(wall,trim*vs,arc_); wall=mix(wall,trim,n_*(1.-smoothstep(.035,.035+wy,abs(fv-.03)))*.85); wall=mix(wall,trim,step(vH-.9,v)*.7); }
            else { float up=step(3.6,v), pl=abs(fract(u/.28)-.5), bm=1.-smoothstep(.05,.05+wy,abs(fv-.04)), post=1.-smoothstep(.035,.035+fw.x,abs(fract(u/cw)-.5+.5*step(.5,fract(u/cw))-.0*u)); vec3 wood=mix(vec3(.13,.065,.035),vec3(.25,.14,.075),fbm(vec2(u*3.,v*.6)+seed*20.)); // timber beams with carved bosses, posts between the windows, planks above
              float pan=step(.45,fract(seed*7.9))*up; wall=mix(wall,wood*(1.-.3*(1.-smoothstep(.0,.1,.5-pl))*(1.-smoothstep(.2,.6,fwidth(u/.28)))),pan*.75); float bos=1.-smoothstep(.16,.2+fwidth(u/.36),length(vec2(fract(u/.36)-.5,(fv-.04)*fh/.36))); wall=mix(wall,wood*mix(.75,1.9,bos*n_),max(bm,post*up)*mix(1.,.5,far));
              vec2 dc=abs(q0_-.5)-(.5-fr); float fd=max(dc.x*cw,dc.y*fh); wall=mix(wall,wood*1.5,step(0.,fd)*(1.-smoothstep(.16,.16+fw.x*cw,fd))*n_); } }
          if(st>.5&&st<4.5){ float mo=texture2D(uNoise,vec2(u*.17+seed*3.,v*.021+seed)).r, m2=streak; wall*=1.-${id === 'mumbai' ? '.62' : '.34'}*smoothstep(.46,.74,mo*.65+m2*.35)*(.35+.65*fract(seed*19.1)); wall=mix(wall,vec3(dot(wall,vec3(.33))),.12); }
          wall*=1.-jamb*.45;`],
  // iron grilles in front of the windows
  ['if(st<1.5||st>2.5&&st<3.5) wall=mix(wall,wall*1.45', /* glsl */`if(st<1.5){ float gr=inn*step(h21(id+seed*3.),.72)*(1.-smoothstep(.02,.07,fm.y)), gb=max(1.-smoothstep(.011,.011+fm.y,abs(fract(qa.y*fh/.15)-.5)*.15),1.-smoothstep(.012,.012+fm.x,abs(fract(qa.x*cw/.62)-.5)*.62)); wall=mix(wall,fract(seed*23.)<.5?vec3(.45,.44,.41):vec3(.07,.075,.08),gb*gr); win*=1.-gb*gr; }
            if(st<1.5||st>2.5&&st<3.5) wall=mix(wall,wall*1.45`],
  ['if(lobby>.5){ vec2 sd=', 'diffuseColor.rgb=mix(wall,glass', /* glsl */`if(lobby>.5){ float n_=floor(h21(vec2(s1*91.,grp+seed*7.))*31.999), kind=mod(n_,8.);
            vec3 rd=vec3(dot(-V,T)/sw,-V.y/2.65,max(dot(V,N),.05)/4.2); vec2 ro=vec2(shop.x,clamp(v/2.65,0.,1.)); vec3 tt=vec3(vec2(rd.x>0.?1.-ro.x:ro.x,rd.y>0.?1.-ro.y:ro.y)/max(abs(rd.xy),1e-4),1./rd.z); float t=min(tt.x,min(tt.y,tt.z)); vec3 h=vec3(ro,0.)+rd*t;
            float lod=clamp(log2(max(sf.x,sf.y)*256.),0.,6.); vec2 c0=vec2(mod(kind,4.),floor(kind*.25)); vec3 in_;
            if(tt.z<=min(tt.x,tt.y)) in_=textureLod(uShop,(c0+vec2(clamp(h.x,.02,.98),clamp(1.-h.y,.02,.98)))*.25,lod).rgb;
            else if(tt.y<tt.x) in_=rd.y>0.?vec3(.45)+2.2*step(abs(h.x-.5),.22)*step(abs(fract(h.z*2.)-.5),.06):vec3(.30,.27,.23);
            else in_=textureLod(uShop,(c0+vec2(clamp(h.z,.02,.98),clamp(1.-h.y,.02,.98)))*.25,lod).rgb*.75;
            in_*=1.-.4*h.z; in_*=mix(vec3(1.),in_,.6); gEmit=in_*win*(1.-shut_)*mix(.95,1.1,uNight);
            float rib=v*8.5, rk=1.-smoothstep(.2,.6,sf.y*3.5*8.5); vec3 iron=(fract(s1*71.)<.5?vec3(.33,.35,.36):fract(s1*71.)<.7?vec3(.10,.20,.34):fract(s1*71.)<.85?vec3(.11,.24,.20):vec3(.34,.14,.09))*(.75+.5*fbm(vec2(u,v)*1.3+s1*20.))*mix(.8,.55+.55*fract(rib),rk);
            wall=mix(wall,iron,win*shut_); win*=1.-shut_; wall=mix(wall,vec3(.24,.22,.20)*(.8+.4*vnoise(vec2(u,v)*3.)),(1.-smoothstep(.07-sf.y,.07+sf.y,shop.y)));
            float sy_=(shop.y-.775)/.205, sign_=smoothstep(.0,.02,shop.x-.015)*smoothstep(.0,.02,.985-shop.x)*step(0.,sy_)*step(sy_,1.)*step(.07,fract(s1*5.3));
            vec3 sc=textureLod(uShop,vec2(mod(n_,4.)*.25,.5+floor(n_*.25)*.0625)+vec2(clamp(shop.x,.01,.99)*.25,(1.-clamp(sy_,.04,.96))*.0625),clamp(log2(max(sf.x*256.,sf.y/.205*64.)),0.,4.)).rgb;
            wall=mix(wall,sc*.8,sign_*(1.-hole)); gRel*=1.-max(sign_,win); gEmit+=sc*sign_*(1.-hole)*uNight*mix(.12,.8,step(.4,fract(s1*17.))); wall*=1.-.45*(1.-sign_)*smoothstep(.70,.775,shop.y)*step(shop.y,.775); }
          `],
  ['gGlass=win; gTan=T;', 'gGlass=win*(1.-lobby); gTan=T;'],
  ['if(st>5.5){ float band', 'if(lobby>.5){ gRough=.85; diffuseColor.rgb*=1.-.9*win; } if(st>5.5){ float band'],
]);

/* One white broken line in the middle instead of two yellow ones, kerbs in black and yellow along the wide roads, and dust at the sides. */
export const ROAD = [
  ['float y=thin(abs(a)-.16,.13,px); lc=mix(lc,vec3(.58,.42,.10),step(abs(a),.8)); line=max(line,y);', 'line=max(line,thin(a,.15,px)*mix(smoothstep(-.02,.02,abs(fract(s/6.)-.5)-.22),.5,smoothstep(1.5,5.,px))*step(4.5,hw));'],
  ['c=mix(c,vec3(.42,.41,.39)*(.8+.3*ta.r),kb);', 'c=mix(c,vec3(.30,.245,.175)*(.7+.6*n2),(1.-smoothstep(.2,1.7+n2,b))*.55*smoothstep(.3,.65,n)*run); vec3 kc=vec3(.42,.41,.39); if(kind<1.5||hw>6.5) kc=mix(vec3(.035),fract(floor(w.x*.004)*.37)<.5?vec3(.62,.44,.05):vec3(.62),mix(smoothstep(-.04-px,.04+px,abs(fract(s/1.6)-.5)-.25),.5,smoothstep(.4,1.2,px)))*(.6+.5*n2); c=mix(c,kc*(.8+.3*ta.r),kb);'],
];
/* Changes a shader text; says so in the console when a place is missing. */
export function alter(f, list) {
  for (const [a, b, c] of list) { const i = f.indexOf(a), j = c === undefined ? i + a.length : f.indexOf(b, i); if (i < 0 || j < 0) { console.warn('look-india: missing', a); continue; } f = f.slice(0, i) + (c ?? b) + f.slice(j); } return f;
}

/* The sign's number, divided by eight, leaves the number of the shop interior behind it. */
const SIGNS = {
  mumbai: ['साई किराणा स्टोअर्स', 'Sapna Saree House', 'वडा पाव सेंटर', 'आनंद स्वीट्स', 'श्री गणेश मेडिकल', 'Mobile Repairing', 'Jai Hind Hardware', 'ताजी फळे', 'Krishna Dairy', 'कपडा बाजार', 'चहा • नाश्ता', 'Lucky Bakery', 'Family Clinic', 'Deepak Electronics', 'Star Auto Parts', 'भाजी भांडार', 'दूध डेअरी', 'Bombay Tailors', 'Hotel Sai Krupa', 'लक्ष्मी मिठाई', 'New Bharat Opticals', 'City Watch Co.', 'Raj Cycle Mart', 'Sagar Juice Centre', 'Om General Stores', 'Modern Dresses', 'A-One Fast Food', 'Noor Sweets', 'आरोग्य मेडिकल', 'Xerox & Mobile', 'Royal Steel Centre', 'Fresh Fruits'],
  ahmedabad: ['જય અંબે કરિયાણા', 'સાડી સેન્ટર', 'ખમણ ઢોકળા', 'આનંદ મીઠાઈ', 'શ્રી ગણેશ મેડિકલ', 'Mobile Repairing', 'Jai Hind Hardware', 'તાજા ફળ', 'Krishna Dairy', 'કાપડ બજાર', 'ચા • નાસ્તો', 'Lucky Bakery', 'Family Clinic', 'Deepak Electronics', 'Star Auto Parts', 'શાકભાજી', 'દૂધ ડેરી', 'Bandhani House', 'Hotel Sai Krupa', 'ફરસાણ હાઉસ', 'New Bharat Opticals', 'City Watch Co.', 'Raj Cycle Mart', 'Sagar Juice Centre', 'Om General Stores', 'Patel Fabrics', 'A-One Fast Food', 'લક્ષ્મી મીઠાઈ', 'આરોગ્ય મેડિકલ', 'Xerox & Mobile', 'Royal Steel Centre', 'Fresh Fruits'],
};
export function bazaar(id) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d'), r = rng(41), R = (a, b) => a + r() * (b - a), box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, hue = (s, l) => `hsl(${r() * 360 | 0} ${s}% ${l}%)`, disc = (c, x, y, a, b = a) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  const room = (i, top, low, f) => { g.save(); g.translate(i % 4 * 256, (i >> 2) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); const G = g.createLinearGradient(0, 0, 0, 256); G.addColorStop(0, top); G.addColorStop(1, low); box(G, 0, 0, 256, 256); f(); box('#f4fbff', 60, 6, 136, 5); g.restore(); };
  const rack = (x, y, w, n, gap, h0, h1, w0, w1, s = 65, l = 52) => { for (let k = 1; k <= n; k++) { const Y = y + k * gap; for (let u = x + 2; u < x + w - w1;) { const a = R(w0, w1), h = R(h0, h1); box(hue(s, l + R(-14, 14)), u, Y - h, a - 1.5, h); box('rgba(255,255,255,.3)', u, Y - h, a * 0.25, h); u += a; } box('#54402f', x, Y, w, 4); } };
  const counter = (c, y = 196) => { box(c, 0, y, 256, 256 - y); box('rgba(255,255,255,.35)', 0, y, 256, 5); };
  room(0, '#dfe8d8', '#a9a48c', () => { rack(4, 14, 248, 5, 32, 16, 27, 7, 14); for (let k = 0; k < 26; k++) for (let j = 0; j < 5; j++) box(hue(80, 55), 6 + k * 9.6, 14 + j * 9, 8, 8); counter('#7b5a3a'); for (let k = 0; k < 7; k++) disc(['#c9a24a', '#e8dcc0', '#a4622e', '#d9c27e'][k % 4], 20 + k * 36, 196, 15, 9); }); // groceries, with rows of small packets
  room(1, '#f6efe2', '#d8c7ab', () => { for (let k = 0; k < 7; k++) { const Y = 18 + k * 22; for (let j = 0; j < 9; j++) { box(hue(78, R(34, 60)), 6 + j * 27.5, Y, 25, 17); box('rgba(255,215,120,.7)', 6 + j * 27.5, Y + 12, 25, 2.5); } } for (let k = 0; k < 5; k++) { const x = 14 + k * 50; box(hue(80, 45), x, 92, 30, 92); box('#e3b64a', x, 174, 30, 7); box('rgba(0,0,0,.18)', x + 18, 92, 6, 92); } counter('#f1ece2'); }); // cloth and saris
  room(2, '#cfe3e6', '#6e7f82', () => { box('#8f2a1e', 0, 30, 256, 26); for (let k = 0; k < 4; k++) disc('#3c3f42', 40 + k * 60, 172, 26, 9); for (let k = 0; k < 4; k++) disc(['#d8952b', '#b8541f', '#e2b24f', '#8f5a25'][k], 40 + k * 60, 168, 21, 7); rack(8, 60, 240, 2, 38, 16, 26, 10, 18, 40, 60); counter('#a9b2b5', 180); }); // tea and snacks
  room(3, '#fbe9cf', '#d3a566', () => { for (let j = 0; j < 4; j++) for (let k = 0; k < 8; k++) { box('#e9eef0', 6 + k * 31, 30 + j * 36, 28, 5); for (let q = 0; q < 4; q++) disc(['#e59a2c', '#d8d0b8', '#7f4a24', '#e8c65a', '#5f8f3e'][(k + j) % 5], 10 + k * 31 + q * 6.5, 27 + j * 36, 4, 5); } counter('#e6ddc9', 186); box('#b33a2a', 0, 200, 256, 8); }); // sweets
  room(4, '#eef6f5', '#c4d6d4', () => { rack(4, 12, 248, 6, 28, 12, 21, 6, 13, 45, 68); box('#1f9a68', 118, 2, 22, 7); box('#1f9a68', 125, -4, 8, 20); counter('#dfe9ea'); }); // medicines
  room(5, '#20262e', '#12161b', () => { for (let j = 0; j < 4; j++) for (let k = 0; k < 10; k++) { box('#0a0b0d', 5 + k * 25, 20 + j * 40, 21, 34); box(hue(70, 52), 7 + k * 25, 23 + j * 40, 17, 27); } counter('#3f79b5', 188); box('#e9eef2', 0, 200, 256, 20); }); // telephones
  room(6, '#b9a98c', '#6a5c48', () => { for (let k = 0; k < 60; k++) { const x = R(4, 250), y = R(16, 180); r() < 0.5 ? disc(`hsl(0 0% ${R(35, 75) | 0}%)`, x, y, R(5, 14)) : box(hue(40, 45), x, y, R(5, 20), R(8, 34)); } for (let k = 0; k < 6; k++) { g.strokeStyle = '#17181a'; g.lineWidth = 7; g.beginPath(); g.arc(30 + k * 40, 40, 17, 0, 7); g.stroke(); } counter('#5a4030'); }); // hardware and tyres
  room(7, '#e6efd2', '#8f8a5e', () => { for (let j = 0; j < 4; j++) for (let k = 0; k < 6; k++) { box('#8a6a42', 4 + k * 42, 74 + j * 40, 39, 12); const c = ['#d9482b', '#e8a22c', '#5f9a35', '#7c3f78', '#e9d24a', '#3f7a2e'][(k * 2 + j) % 6]; for (let q = 0; q < 14; q++) disc(c, 8 + k * 42 + R(0, 31), 70 + j * 40 - R(0, 9), 5); } for (let k = 0; k < 8; k++) disc('#d9c23a', 18 + k * 32, 34, 8, 20); }); // fruit and vegetables
  const BG = ['#b3201f', '#f2c21a', '#15408c', '#0f7a45', '#f4f1e8', '#d85a12', '#5a1c6e', '#f7e9c0', '#0c7f94', '#c4185c'], pale = new Set(['#f2c21a', '#f4f1e8', '#f7e9c0']), DARK = ['#a31515', '#12336f', '#1b1b1b', '#0d5c33'], PALE = ['#ffffff', '#ffe45c', '#fff4d8'];
  SIGNS[id].forEach((t, i) => { const x = i % 4 * 256, y = 512 + (i >> 2) * 64, bg = BG[(i * 7 + (i >> 3)) % 10], ink = pale.has(bg) ? DARK[i % 4] : PALE[i % 3]; g.save(); g.beginPath(); g.rect(x, y, 256, 64); g.clip(); box(bg, x, y, 256, 64); if (i % 3 === 0) box(pale.has(bg) ? '#b3201f' : '#f2c21a', x, y + 54, 256, 10); if (i % 4 === 1) { disc(pale.has(bg) ? '#d85a12' : '#ffffff', x + 27, y + 31, 19); disc(bg, x + 27, y + 31, 13); disc(ink, x + 27, y + 31, 7); } const m = i % 4 === 1 ? 50 : 6; g.fillStyle = ink; g.font = `800 ${/[^\x00-\u024f•]/.test(t) ? 36 : 33}px "Kohinoor Devanagari","Kohinoor Gujarati","Noto Sans Devanagari","Noto Sans Gujarati","Nirmala UI","Trebuchet MS",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + (m + 250) / 2, y + (i % 3 ? 33 : 29), 244 - m); g.restore(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/* What a person wears. cut: 0 shirt and trousers, 1 a kurta to the knees, 2 a sari. */
const BRIGHT = ['#c2185b', '#d9481c', '#e0a514', '#0f8a5f', '#1565a8', '#7b1f8a', '#b3151f', '#e07a9a', '#1a8f9c', '#8bb02a', '#cfae6e', '#a83c6c'], SHIRT = ['#c9c6bd', '#b4bfcb', '#a9c0da', '#c9b98f', '#7d8fa8', '#8a2f2a', '#39506e', '#b3ad9f', '#5e6f58', '#c4b48a', '#b7c7b4', '#2c3340'], KURTA = ['#c8c3b5', '#c2b699', '#c4a562', '#93a9b6', '#b55f2e', '#cfcbc0'], PANTS = ['#22252c', '#33302c', '#3a4b66', '#5b5346', '#2b3550', '#8b8069'];
export const CROWD = { skin: [1, 2, 2, 3, 3, 3, 4, 4], hair: [0, 0, 0, 1, 1, 5], wear(fem, pick) { const q = Math.random(); if (fem) return q < 0.4 ? [2, pick(BRIGHT), null] : q < 0.85 ? [1, pick(BRIGHT), pick(q < 0.6 ? KURTA : BRIGHT)] : [0, pick(BRIGHT), pick(PANTS)]; return q < 0.2 ? [1, pick(KURTA), pick(KURTA)] : [0, pick(SHIRT), pick(PANTS)]; } };

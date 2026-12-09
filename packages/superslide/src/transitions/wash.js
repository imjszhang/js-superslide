/**
 * Water wave washing across glass with draining rivulets, beads, sliders, and foam.
 */

import * as THREE from "three";
import { GLSL_HASH, GLSL_NOISE, GLSL_COLOR } from "../glsl.js";
import {
  clamp01,
  invRange,
  smooth,
  smoother,
  mix,
  msaaTarget,
  mipSampler,
  maskBlur,
  homography,
} from "./helpers.js";

var Zb={dur:2.6,create(i){let{gfx:t}=i,e=mipSampler(i,0),n=mipSampler(i,1),o=t.target({scale:.66}),s=t.pass(GLSL_NOISE+`
    uniform float p,uAsp;
    float ss(float a,float b,float x){ return smoothstep(a,b,x); }
    // how far behind the wave's lip a point is (positive = under water)
    float lip(vec2 q){ float k=clamp(p/.36,0.,1.); k=k*(.55+.45*k); vec2 dir=normalize(vec2(.34,1.)); float s=dot(q,dir); float F=mix(-.30,2.05+.30*(uAsp-1.78),k); return F-s+.10*(fbm(q*2.3+vec2(p*2.,0.))-.5)*2.+.030*sin(q.x*9.+p*20.)+.018*(vnoise(q*13.)-.5); }
    // how far above the draining water line a point is (positive = glass already cleared)
    float drain(vec2 q){ float k=clamp((p-.40)/.46,0.,1.); k=k*k*(3.-2.*k); float L=mix(1.32,-.55,k); float col=.30*(fbm(vec2(q.x*2.1,3.))-.5)*2.+.17*(vnoise(vec2(q.x*9.+.35*sin(q.y*5.),9.))-.5)*2.*ss(.40,.6,p)+.05*(vnoise(vec2(q.x*26.+.3*sin(q.y*9.),4.))-.5); return q.y-L-col; }
    float sheet(vec2 q,float a,float d){ float c=ss(-.005,.16,a)*ss(.02,-.14,d); vec2 fl=vec2(p*1.6,p>.4?(p-.4)*3.2:-p*2.2); vec2 w=vec2(fbm(q*2.+fl),fbm(q*2.+fl+5.2)); float wv=fbm(q*vec2(3.2,2.2)+w*1.4+fl*1.3)+.35*vnoise(q*vec2(17.,8.)+w*4.+fl*4.); float st=vnoise(vec2(q.x*30.+3.*w.x,q.y*2.5+fl.y*2.)); float lipB=ss(0.,.05,a)*ss(.22,.05,a)*.55+ss(.02,-.02,d)*ss(-.10,-.02,d)*.28; return c*(.35+.85*wv+.18*st*ss(.38,.55,p))+lipB*c; }
    // water running down cleared glass
    float rivulets(vec2 q,float d){ float h=0.; for(int L=0;L<2;L++){ float n=L==0?7.:13.; float x=q.x*n+float(L)*3.7; float id0=floor(x); for(int j=-1;j<=1;j++){ float id=id0+float(j); vec2 r=hash22(vec2(id,17.+float(L))); if(r.x<.22) continue; float life=ss(0.,.12,d)*(1.-ss(.62+.2*r.y,.80+.17*r.y,p)); float me=.20*sin(q.y*(5.+5.*r.x)+id*1.7)+.09*sin(q.y*17.+id)+.3*(vnoise(vec2(q.y*3.,id))-.5); float cx=id+.5+me+(r.y-.5)*.4; float wd=(L==0?.115:.085)*(.6+.6*r.y)*(.7+.5*vnoise(vec2(q.y*6.+p*9.,id*3.)))*mix(1.,.45,ss(.5,.9,p)); float e=(x-cx)/wd; float bead=.65+.55*ss(.35,.8,vnoise(vec2(q.y*9.+p*(10.+8.*r.x),id*5.))); h=max(h,life*bead*sqrt(max(0.,1.-e*e))*wd*(L==0?1.:.8)); } } return h*1.2; }
    // beads left behind: each has a place, a size, a moment of drying
    float beads(vec2 q,float n,float seed,float d,float big){ vec2 x=q*n; x.x+=.5*mod(floor(x.y),2.); vec2 id=floor(x), f=fract(x)-.5; vec2 r=hash22(id+seed), r2=hash22(id+seed+9.); if(r.x<big) return 0.; float dry=.60+.36*r.y; float slide=r2.x>.82?ss(.5,.9,p)*.0:0.; float rad=(.13+.30*r2.y*r2.y)*(1.-ss(dry-.20,dry,p)); rad*=ss(.00,.10,d-.05*r2.x); vec2 c=(r2-.5)*.34; vec2 e=f-c; e.x*=1.+.25*(r.x-.5); e.y*=mix(1.,.82,r2.x); e.y-=.0; float wob=1.+.14*(vnoise(normalize(e+1e-4)*1.3+id*7.)-.5); float h=rad*rad*wob-dot(e,e); return h>0.?sqrt(h)/n*1.5:0.; }
    // drops that slide, with their own tail of small beads
    float sliders(vec2 q,float n,float seed,float d){ float x=q.x*n; float id=floor(x); float h=0.; for(int j=-1;j<=1;j++){ float c=id+float(j); vec2 r=hash22(vec2(c,seed)), r2=hash22(vec2(c,seed+5.)); float t0=.42+.18*r.y; float t=(p-t0)*2.6; if(t<0.||r.x<.25) continue; float go=t*(.42+.4*r2.y)+.05*sin(t*9.+c)+.035*sin(t*21.+c*2.); float y=1.12-.35*r2.x-go*1.15; float sx=c+.5+(r2.x-.5)*.5+.12*sin(y*9.+c)+.06*sin(y*23.); vec2 e=vec2((x-sx)/n,q.y-y); float rad=(.010+.014*r2.y)*(1.-ss(.80,.97,p)); e.y*=e.y>0.?.62:1.; float a=rad*rad-dot(e,e); h=max(h,a>0.?sqrt(a):0.); float tx=c+.5+(r2.x-.5)*.5+.12*sin(q.y*9.+c)+.06*sin(q.y*23.); float above=q.y-y; if(above>0.&&above<.55){ float cell=q.y*64.; vec2 b=hash22(vec2(floor(cell),c+seed)); float rr=.0048*b.x*b.x*(1.-above/.55)*(1.-ss(.7,.92,p)); vec2 g=vec2((x-tx)/n+(b.y-.5)*.006,(fract(cell)-.5)/64.); float z=rr*rr*1.6-dot(g,g); h=max(h,z>0.?sqrt(z):0.); h=max(h,.0016*ss(rad*.62,0.,abs(x-tx)/n)*ss(.28,0.,above)); } } return h*1.35; }
    void main(){ vec2 q=vUv*vec2(uAsp,1.); float a=lip(q), d=p>.36?drain(q):-1.; float s=0.,w=0.; if(a>-.02&&d<.05) s=sheet(q,a,d)*.085; if(p>.40&&d>-.05){ w=rivulets(q,d)*.11; w=max(w,sliders(q,11.,3.,d)); w=max(w,beads(q,17.,1.,d,.42)); w=max(w,beads(q,38.,4.,d,.45)); w=max(w,beads(q,84.,8.,d,.62)); } o=vec4(s,w,a,d); }`,{p:0,uAsp:1}),a=t.pass(GLSL_COLOR+GLSL_NOISE+`
    uniform sampler2D tA,tB,mA,mB,tH; uniform float p,uAsp;
    float ss(float a,float b,float x){ return smoothstep(a,b,x); }
    vec2 worley(vec2 x){ vec2 n=floor(x), f=fract(x); float d1=9., d2=9.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 o2=.15+.7*hash22(n+g); float d=dot(g+o2-f,g+o2-f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; } return sqrt(vec2(d1,d2)); }
    void main(){ vec2 q=vUv*vec2(uAsp,1.); vec4 h4=texture(tH,vUv); float a=h4.z, d=h4.w; bool dryA=a<-.012&&p<.4, gone=p>.985; if(dryA){ float sh=exp((a+.012)*16.); vec3 c=toLin(clamp(texture(tA,vUv).rgb,0.,1.)); if(sh<.004){ o=texture(tA,vUv); return; } c*=1.-.30*sh*ss(0.,.08,p); o=vec4(toSrgb(c),1.); return; } if(gone){ o=texture(tB,vUv); return; }
      vec2 tx=1./vec2(textureSize(tH,0)); float e=tx.y; vec2 hl=texture(tH,vUv-vec2(tx.x,0.)).xy, hr=texture(tH,vUv+vec2(tx.x,0.)).xy, hd=texture(tH,vUv-vec2(0.,tx.y)).xy, hu=texture(tH,vUv+vec2(0.,tx.y)).xy; vec3 h0=vec3(h4.xy,h4.x+h4.y); vec2 sm=hl+hr+hd+hu; if(h0.z<=0.&&sm.x+sm.y<=0.&&p>.4){ o=texture(tB,vUv); return; }
      vec2 gs=vec2(hr.x-hl.x,hu.x-hd.x)/(2.*e), gw=vec2(hr.y-hl.y,hu.y-hd.y)/(2.*e); vec2 g=gs+gw; float isW=ss(0.,.0012,h0.y); 
      vec3 n=normalize(vec3(-g*vec2(1.),1.)); float thick=clamp(h0.x/.085,0.,2.);
      // refraction: the sheet bends and softens; a drop turns the world over
      vec2 off=-gs*.055*clamp(.5+thick,0.,1.6)-clamp(gw,-2.5,2.5)*.085*isW; off=clamp(off,-.35,.35); vec2 uv=vUv+off/vec2(uAsp,1.); uv=abs(uv); uv=1.-abs(1.-uv); float lod=clamp(thick*1.5+length(gs)*1.4-.4,0.,4.5); 
      float sw=ss(.36,.44,p+.02*(vnoise(q*4.)-.5)); vec3 ca=p<.46?vec3(textureLod(mA,uv-.0025*n.xy,lod).r,textureLod(mA,uv,lod).g,textureLod(mA,uv+.0025*n.xy,lod).b):vec3(0.); vec3 cb=p>.34?vec3(textureLod(mB,uv-.0025*n.xy,lod).r,textureLod(mB,uv,lod).g,textureLod(mB,uv+.0025*n.xy,lod).b):vec3(0.); vec3 c=mix(ca,cb,sw);
      // body of the water
      float depth=thick*ss(0.,.3,a)*ss(.03,-.25,d); float murk=ss(.18,.36,p)*(1.-ss(.45,.66,p)); vec3 ab=exp(-depth*vec3(1.25,.36,.30)*(.55+1.6*murk)); vec3 sc=mix(vec3(.010,.10,.125),vec3(.06,.30,.33),ss(.2,1.1,thick+n.y*.6)); c=c*ab+sc*(1.-ab.g)*mix(1.4,.92,murk); vec3 body=mix(vec3(.012,.085,.105),vec3(.07,.33,.36),ss(.15,1.15,thick+n.y*.7+.35*(vnoise(q*6.+vec2(0.,-p*3.))-.5))); float bw=fbm(vec2(q.x*1.6+1.4*vnoise(q*2.6+p*2.),q.y*5.2-p*(p<.4?3.:-3.))); body*=.55+.95*bw+.5*dot(n,normalize(vec3(-.35,.75,.2))); c=mix(c,body,.72*murk*ss(.0,.5,depth));
      // light on it: sky at the top, a soft key
      vec3 L=normalize(vec3(-.35,.75,.55)), hv=normalize(L+vec3(0.,0.,1.)); float fr=pow(1.-n.z,3.5); vec3 sky=mix(vec3(.25,.42,.5),vec3(.95,1.,1.),ss(-.3,.9,n.y)); c=mix(c,sky,clamp(fr*.75,0.,.6)*(isW>0.?.75:1.)); float sp=pow(max(dot(n,hv),0.),isW>.5?90.:140.); c+=vec3(1.,.99,.96)*sp*(isW>.5?.85:.55*ss(0.,.3,thick)); 
      // drops: dark upper rim, bright lower crescent
      if(isW>0.){ float rim=ss(.45,1.6,length(gw)); c*=1.-.50*rim*ss(-.2,.9,n.y)*isW; c+=isW*rim*ss(.1,.9,-n.y)*vec3(.16,.18,.19); }
      // foam
      float foam=0.; if(d<.06&&a>-.02&&p<.84){ vec2 fq=q+vec2(-p*.55,p<.4?-p*1.1:(p-.4)*1.5); vec2 wq=fq+.16*vec2(fbm(fq*3.1),fbm(fq*3.1+9.))+.028*vec2(vnoise(fq*19.),vnoise(fq*19.+4.)); float ht=ss(.28,.66,fbm(fq*4.7+11.)); vec2 w1=worley(wq*13.), w2=worley(wq*31.+3.), w3=worley(wq*70.); float lace=ss(.03+.26*ht,.0,w1.y-w1.x)*.8+ss(.05+.34*ht,.0,w2.y-w2.x)*.75*(.35+.65*ht); float fizz=ss(.46,.16,w3.x)*.75*(.3+.7*ht)+ss(.3,.05,w2.x)*.3; float pat=fbm(fq*vec2(3.4,4.2)+2.); float nearLip=exp(-max(a,0.)*9.), trail=exp(-max(a,0.)*2.0); float edgeD=exp(-abs(d+.05)*15.)*ss(.42,.5,p)*(1.-ss(.66,.82,p)); float amt=nearLip*1.35+trail*.75*ss(.35,.65,pat)+murk*.95*ss(.42,.68,pat)+edgeD*.55*ss(.35,.6,pat); amt*=ss(-.012,.02,a)*ss(.03,-.03,d); float brk=.35+1.1*ss(.3,.62,fbm(fq*9.)); foam=clamp(amt*(.25+lace*brk+fizz*brk)-.18,0.,1.); foam=max(foam,ss(.035,.0,a)*ss(-.012,.004,a)*(.55+.45*fizz)*.9); float fs=.70+.30*clamp(vnoise(fq*30.)+.6*n.y+.25*w2.x,0.,1.); c=mix(c,vec3(.90,.945,.955)*fs,foam*.96); }
      // spray thrown ahead of the lip is part of the front itself
      float cover=ss(-.012,.0,a); vec3 base=toLin(clamp((p<.4?texture(tA,vUv):texture(tB,vUv)).rgb,0.,1.)); float wet=p<.4?cover:clamp(ss(0.,.0010,h0.z),0.,1.); wet=max(wet,foam); c=mix(base,c,wet*(1.-ss(.955,.985,p))); o=vec4(toSrgb(min(c,vec3(1.))),1.); }`,{tA:null,tB:null,mA:null,mB:null,tH:o.texture,p:0,uAsp:1});return{render({A:r,B:l,p:c,out:u}){if(c<=0)return t.copy(r,u);if(c>=1)return t.copy(l,u);let f=a.u;f.mA.value=c<.5?e.update(r):e.texture,f.mB.value=c>.3?n.update(l):n.texture,f.tA.value=r.texture,f.tB.value=l.texture,f.p.value=c,f.uAsp.value=t.aspect,s.u.p.value=c,s.u.uAsp.value=t.aspect,s.render(o),a.render(u)}}}};

export const wash = Zb;

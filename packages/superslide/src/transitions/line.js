/**
 * Vertical squash into a luminous horizontal string, then unfold into the next slide.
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

var aw={dur:2.4,create(i){let{gfx:t}=i,e=()=>[t.target({w:1280,h:160}),t.target({w:1280,h:20}),t.target({w:1280,h:2})],n=e(),o=e(),s=t.pass(GLSL_COLOR+"uniform sampler2D tA; uniform float uN,uLin; void main(){ vec3 s=vec3(0.); float h=1./uN; for(int i=0;i<10;i++){ vec2 u=vec2(vUv.x,vUv.y+((float(i)+.5)/10.-.5)*h); vec3 c=textureLod(tA,u,0.).rgb; s+=uLin>.5?toLin(clamp(c,0.,1.)):c; } o=vec4(s*.1,1.); }",{tA:null,uN:1,uLin:1}),a=(l,c)=>{let u=l;c.forEach((f,h)=>{s.u.tA.value=u.texture,s.u.uN.value=f.height,s.u.uLin.value=h?0:1,s.render(f),u=f})},r=t.pass(GLSL_COLOR+GLSL_NOISE+`
    uniform sampler2D tA,tB,a0,a1,a2,b0,b1,b2; uniform float p,uAsp;
    float io(float t){ t=clamp(t,0.,1.); return t<.5?16.*t*t*t*t*t:1.-pow(-2.*t+2.,5.)*.5; }
    float ss(float a,float b,float x){ return smoothstep(a,b,x); }
    // height (0..1) of a column of A / B at progress q
    float sA(float x,float q){ float d=abs(x-.5)*2.; float k=io((q-.015-.13*d-.012*sin(x*40.))/.31); return mix(1.,.0022,k); }
    float sB(float x,float q){ float d=1.-abs(x-.5)*2.; float k=(q-.52-.13*d*d-.02*(vnoise(vec2(x*7.,3.))-.5))/.32; k=clamp(k,0.,1.); k=k*k*k*(k*(k*6.-15.)+10.); return mix(.0022,1.,k); }
    // the string
    float yl(float x,float q){ float a=ss(.10,.40,q)*(1.-ss(.52,.86,q)); float t=q*15.; float w=sin(3.14159*x); return .5+a*w*(.060*sin(3.14159*x)*cos(t*1.0)+.034*sin(6.28318*x+.3)*cos(t*1.9+.6)+.016*sin(3.14159*5.*x)*cos(t*3.1)); }
    vec3 colA(float x,float y,float s,sampler2D t,sampler2D c0,sampler2D c1,sampler2D c2,float px){ vec2 u=vec2(x,y); float m=px/s; // source rows under one pixel, in texture rows of the picture
      vec3 c=toLin(clamp(texture(t,u).rgb,0.,1.)); float l=m; c=mix(c,textureLod(c0,u,0.).rgb,ss(1.3,7.,l)); c=mix(c,textureLod(c1,u,0.).rgb,ss(7.,50.,l)); c=mix(c,textureLod(c2,u,0.).rgb,ss(50.,240.,l)); return c; }
    void main(){ float x=vUv.x; float H=uRes.y; vec3 acc=vec3(0.); 
      float s1=sA(x,p), s2=sB(x,p); float y1=yl(x,p);
      if(p>.9&&s2>=1.){ o=vec4(texture(tB,vUv).rgb,1.); return; } if(p<.1&&s1>=1.){ o=vec4(texture(tA,vUv).rgb,1.); return; }
      float live=0.; float lp=1./H;
      vec3 la=textureLod(a2,vec2(x,.5),0.).rgb, lb=textureLod(b2,vec2(x,.5),0.).rgb; float toB=ss(.44,.60,p+.05*sin(x*9.)); 
      // smear of exposures: the shutter stays open while the column moves
      float j=hash12(gl_FragCoord.xy+floor(p*500.)); const int N=12;
      if(p<.62){ vec3 c=vec3(0.); for(int i=0;i<N;i++){ float f=(float(i)+.5+(j-.5)*.8)/float(N); float q=p-.016*f; float s=sA(x,q), yc=mix(.5,yl(x,q),ss(1.,.4,s)); float y=(vUv.y-yc)/s+.5; float e=min(y,1.-y)*s*H; float cov=clamp(e+.5,0.,1.); if(cov<=0.) continue; float gain=1.+1.6*pow(1.-s,6.)+.25*(1.-s); c+=cov*gain*colA(x,clamp(y,0.,1.),s,tA,a0,a1,a2,1.)/float(N); } acc+=c*(1.-ss(.48,.60,p)); }
      if(p>.46){ vec3 c=vec3(0.); for(int i=0;i<N;i++){ float f=(float(i)+.5+(j-.5)*.8)/float(N); float q=min(1.,p+.0)-.014*f*(1.-ss(.93,.995,p)); float s=sB(x,q), yc=mix(.5,yl(x,q),ss(1.,.4,s)); float y=(vUv.y-yc)/s+.5; float e=min(y,1.-y)*s*H; float cov=clamp(e+.5,0.,1.); if(cov<=0.) continue; float gain=1.+1.6*pow(1.-s,6.)+.25*(1.-s); c+=cov*gain*colA(x,clamp(y,0.,1.),s,tB,b0,b1,b2,1.)/float(N); } acc+=c*ss(.47,.60,p); }
      // the thread itself: a hot core and the glow of everything it holds
      float hold=ss(.16,.44,p)*(1.-ss(.62,.95,p)); vec3 lc=max(mix(la,lb,toB),la*.16*(1.-ss(.75,.97,p))); lc=lc/(max(lc.r,max(lc.g,lc.b))+.06)*pow(luma(lc)+.015,.42); float sl=(yl(x+.002,p)-yl(x-.002,p))/.004/uAsp; float dy=abs(vUv.y-y1)/sqrt(1.+sl*sl); float w=mix(.0050,.0015,ss(.2,.45,p)); float core=1.-ss(w*.55,w*.55+lp*1.6,dy); float h1=exp(-dy*80.)*.62, h2=exp(-dy*15.)*.19, h3=exp(-dy*4.2)*.055; float sweep=.85+.15*sin(x*26.-p*60.)*sin(x*7.+p*31.); acc+=hold*lc*(core*2.3+(h1+h2+h3)*sweep)*1.15; acc+=hold*core*luma(lc)*vec3(.5);
      // phosphor: what the column left behind fades slowly
      float gh=(1.-ss(.0,.34,p-.12*abs(x-.5)))*step(s1,.999); if(gh>0.&&p<.5){ acc+=textureLod(a0,vec2(x,vUv.y),0.).rgb*.10*gh*gh; }
      acc=mix(acc,1.-exp(-acc*1.25),hold*ss(.6,1.2,max(acc.r,max(acc.g,acc.b)))); o=vec4(toSrgb(acc),1.); }`,{tA:null,tB:null,a0:n[0].texture,a1:n[1].texture,a2:n[2].texture,b0:o[0].texture,b1:o[1].texture,b2:o[2].texture,p:0,uAsp:1});return{render({A:l,B:c,p:u,out:f}){if(u<=0)return t.copy(l,f);if(u>=1)return t.copy(c,f);u<.64&&a(l,n),u>.4&&a(c,o),r.u.tA.value=l.texture,r.u.tB.value=c.texture,r.u.p.value=u,r.u.uAsp.value=t.aspect,r.render(f)}}}};

export const line = aw;

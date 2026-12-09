/**
 * Heavy paper card slam with camera shake and expanding dust ring.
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

var ew=1.9,nw=.285,iw={dur:ew,create(i){let{gfx:t}=i,e=new THREE.Matrix3,n=t.pass(GLSL_COLOR+GLSL_NOISE+`
    uniform sampler2D tA,tB; uniform float uK,uTau,uAsp,uRing,uDust,uEnd; uniform vec2 uC,uShake; uniform float uRot,uZoom; uniform mat3 uH; uniform float uFace;
    vec3 paperTone(vec2 p){ float f=fbm(p*vec2(70.,64.))-.5, g=vnoise(p*430.)-.5, m=fbm(p*3.)-.5; return vec3(.848,.838,.812)*(1.+f*.045+g*.03+m*.03); }
    float fibre(vec2 q,float n,float seed,float tau,float px){ float r=length(q), a=atan(q.y,q.x); float u=(a/6.28318+.5)*n; float acc=0.; for(int j=-1;j<=1;j++){ float id=mod(floor(u)+float(j),n); vec2 h=hash22(vec2(id,seed)), h2=hash22(vec2(id+40.,seed*3.)); float rr=.05+(.25+1.25*h.x)*(1.-exp(-tau*(2.2+2.*h2.y))); float an=((id+.2+.6*h.y)/n-.5)*6.28318+(h2.x-.5)*.25*tau; vec2 c=rr*vec2(cos(an),sin(an)); vec2 d=q-c; float ro=an+(h2.y-.5)*3.+tau*(h.y-.5)*16.; d=mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*d; float len=.006+.020*h2.x*h2.x; d.y+=d.x*d.x*(h.x-.5)*50.; float w=.0011+.0008*h2.y; float s=smoothstep(w+px,w-px*.4,abs(d.y))*smoothstep(len,len*.6,abs(d.x)); acc=max(acc,s*(.4+.6*h.y)); } return acc; }
    void main(){ vec2 asp=vec2(uAsp,1.); 
      if(uTau<0.){ // ---- the last moment before contact ----
        vec2 d=vUv-uC; float z=1.+.16*uK*uK+.62*uK*uK*uK*uK; float blur=.16*uK*uK*uK; vec3 c=vec3(0.); float j=hash12(gl_FragCoord.xy); if(uK<.02){ c=toLin(clamp(texture(tA,uC+d/z).rgb,0.,1.)); } else { for(int i=0;i<10;i++){ float f=(float(i)+j)/10.-.5; c+=toLin(clamp(texture(tA,uC+d/(z*(1.+blur*f))).rgb,0.,1.)); } c*=.1; }
        // air and light are squeezed out: the gap darkens from the rim inward, the face swallows it
        float rim=smoothstep(.25,.75,length(d*vec2(1.,.8))); float occ=1.-.60*sm5(uK)*rim;
        vec3 q=uH*vec3(vUv*2.-1.,1.); vec2 uv=q.xy/q.z; vec2 e2=min(uv,1.-uv)*vec2(uAsp,1.); float e=min(e2.x,e2.y); float soft=.004+.05*uK; float face=q.z>0.?smoothstep(-soft,soft,e):0.; float sh=q.z>0.?exp(-max(-e,0.)*(14.-6.*uK)):0.; 
        c*=occ*(1.-.62*sh*uFace*uK); vec3 av=vec3(0.); for(int i=0;i<5;i++){ av+=toLin(clamp(textureLod(tA,vec2(.5+.11*float(i-2),.5+.05*float((i*2)%5-2)),0.).rgb,0.,1.)); } av/=5.; vec3 hue=clamp(av/max(luma(av),.12),.75,1.3); vec3 pt=paperTone((vUv-uC)*asp*(1.5-.5*uK))*(1.-.10*(1.-uK)); pt*=mix(hue,vec3(1.),.35+.65*smoothstep(.5,1.,uK)); pt*=mix(clamp(luma(av)/.84,.72,1.02),1.,smoothstep(.55,1.,uK)); pt*=1.-.16*rim*uK; pt*=.94+.06*smoothstep(0.,.3,e); c=mix(c,pt,face*uFace); o=vec4(toSrgb(c),1.); return; }
      // ---- printed ----
      vec2 d0=(vUv-.5)*asp; float cr=cos(uRot), sr=sin(uRot); d0=mat2(cr,sr,-sr,cr)*d0/uZoom; vec2 uv=d0/asp+.5+uShake; vec2 q=(uv-uC)*asp; float r=length(q); vec2 dir=q/max(r,1e-4);
      float x=r-uRing; float amp=exp(-uTau*2.6); float env=exp(-x*x*38.)*amp; float wob=sin(x*34.)*env; float g=(cos(x*34.)*34.-2.*38.*x*sin(x*34.))*env/34.; vec2 off=dir*g*.0085; vec2 bu=uv-off/asp;
      vec3 b=toLin(clamp(texture(tB,clamp(bu,0.,1.)).rgb,0.,1.)); vec3 pt=paperTone(q);
      // pressure arrives as a front, unevenly: the tooth of the paper takes the ink first
      float front=uDust; float n=fbm(q*9.)*.5+vnoise(q*120.)*.22+vnoise(q*330.)*.28; float age=(front-r)*2.1+.55; float press=smoothstep(n-.10,n+.34,age-.12); press=mix(press,1.,uEnd); float lb=luma(b); float ink=1.-lb;
      float take=mix(press,smoothstep(.0,.7,press),ink); vec3 c=mix(pt,b,take);
      // wet squeeze: a darker rim round the type, a bite of relief, both dry away
      float fresh=press*(1.-smoothstep(.55,2.1,age))*(1.-uEnd); vec2 px=1.4/uRes; float lx=luma(texture(tB,clamp(bu+vec2(px.x,0.),0.,1.)).rgb)-luma(texture(tB,clamp(bu-vec2(px.x,0.),0.,1.)).rgb), ly=luma(texture(tB,clamp(bu+vec2(0.,px.y),0.,1.)).rgb)-luma(texture(tB,clamp(bu-vec2(0.,px.y),0.,1.)).rgb);
      c*=1.+fresh*.30*(lx*.6-ly); c*=1.-.10*fresh*(1.-n);
      // the ripple runs through the sheet
      c*=1.+dot(dir,normalize(vec2(-.5,.85)))*g*.16+wob*.03; c*=1.-.10*exp(-uTau*5.)*smoothstep(.2,1.2,r);
      // one ring of dust, and fibres
      float dr=.16+1.5*(1.-exp(-uTau*2.4)); float a=atan(q.y,q.x); vec2 pol=vec2(cos(a),sin(a))*2.2; float dx=(r-dr)/(.10+.34*uTau); float re=exp(-dx*dx*(dx>0.?3.2:1.1))*exp(-uTau*2.7)*(1.-uEnd); if(re>.006){ float dn=fbm(vec3(pol*1.6,r*5.-uTau*3.5))*.65+fbm(vec3(pol*5.,r*13.-uTau*5.))*.35; float ring=re*smoothstep(.30,.72,dn); c=mix(c,vec3(.36,.335,.30)*(.7+.7*dn),clamp(ring*.85,0.,.8)); }
      float fade=exp(-uTau*1.5)*(1.-smoothstep(.75,1.1,uTau)); if(fade>.01){ float pxr=1.2/uRes.y; float s1=fibre(q,61.,3.,uTau,pxr), s2=fibre(q,37.,11.,uTau*.8,pxr); vec2 so=vec2(.006,-.012)*(1.+uTau); float shd=max(fibre(q+so,61.,3.,uTau,pxr*4.),fibre(q+so,37.,11.,uTau*.8,pxr*4.)); c*=1.-.38*shd*fade; c=mix(c,vec3(.50,.48,.45),max(s1,s2)*fade*.95); }
      if(uEnd>=1.){ o=vec4(texture(tB,vUv).rgb,1.); return; } o=vec4(toSrgb(c),1.); }`.replace("void main(){ vec2 asp","float sm5(float t){return t*t*t*(t*(t*6.-15.)+10.);} void main(){ vec2 asp"),{tA:null,tB:null,uK:0,uTau:-1,uAsp:1,uRing:0,uDust:0,uEnd:0,uC:new THREE.Vector2(.5,.46),uShake:new THREE.Vector2,uRot:0,uZoom:1,uH:e,uFace:0});return{render({A:o,B:s,p:a,out:r}){if(a<=0)return t.copy(o,r);if(a>=1)return t.copy(s,r);let l=n.u,c=invRange(a,0,nw),u=(a-nw)*ew;if(l.tA.value=o.texture,l.tB.value=s.texture,l.uK.value=c,l.uTau.value=u,l.uAsp.value=t.aspect,u<0){let f=.93+.75*c*c*c,h=(1-c)*.16,d=0,p=-.04;homography([[d-f*(1+h),p+f*1.02],[d+f*(1+h),p+f*1.02],[d+f*(1-h),p-f],[d-f*(1-h),p-f]],e),l.uFace.value=smooth(invRange(c,.42,1))}else{let f=Math.exp(-u*6.5),h=u*34;l.uShake.value.set(Math.sin(h*1+.4)*.0085*f,Math.cos(h*1.27)*.016*f),l.uRot.value=Math.sin(h*.9+1)*.007*f,l.uZoom.value=1+.035*Math.exp(-u*9)*Math.cos(u*26)+.004*f,l.uRing.value=.06+1.75*(1-Math.exp(-u*2.3)),l.uDust.value=2.9*(1-Math.exp(-u*2.6))-.42,l.uEnd.value=smooth(clamp01((a-.86)/.125))}n.render(r)}}}};

export const slam = iw;

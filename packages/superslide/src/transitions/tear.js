/**
 * Tearing paper down the middle with curling flaps, flying shreds, and drop shadows.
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

var v2=2.8,x2=120,Lh=96,rw=46,g2=`
uniform float uAsp,uP,uYf,uW2; const float CAM=3.0;
float slow(float y){ return .075*sin(y*2.1+.8)+.034*sin(y*5.3+2.)+.012*sin(y*13.+.5); }
float openAt(float y){ return max(0.,y-uYf); }
// sheet point (X,Y) of half sg (-1 left, 1 right) -> world; phi = how far it has turned
vec3 curl(vec2 P,float sg,out float phi,out float over){ float h=openAt(P.y); float d=(P.x-slow(P.y))*sg; float R=.21+.10*smoothstep(0.,1.6,uW2)+.03*P.y; float w=.36*pow(h,1.5)+uW2*smoothstep(0.,.3,h)*(1.+sg*.045+.10*P.y); float s=w-d; float pull=sg*(.010*smoothstep(0.,.10,h)+.050*h+.02*h*h); float x=P.x, z=0.; phi=0.; over=exp(-max(d-w,0.)/(R*.9))*smoothstep(.15,1.5,w/R);
 if(s>0.){ phi=s/R; float xc=slow(P.y)+sg*w; if(phi<3.14159){ x=xc-sg*R*sin(phi); z=R*(1.-cos(phi)); } else { x=xc+sg*(s-3.14159*R); z=2.*R+.06*(s-3.14159*R); phi=3.14159; } }
 // the freed flap also sags and flutters a little
 z+=.02*sin(P.y*4.+uP*17.+sg)*smoothstep(0.,1.,max(s,0.))*1.5; return vec3(x+pull,P.y-.02*max(s,0.)*smoothstep(.2,1.,h),z); }
vec4 proj(vec3 w){ float k=(CAM-w.z)/CAM; return vec4(w.x/uAsp,w.y,0.,k); }
`,f6=`
float tearFine(float y){ return .022*(fbm(vec2(y*9.,3.))-.5)*2.+.007*(vnoise(vec2(y*60.,7.))-.5)+.003*(vnoise(vec2(y*190.,2.))-.5); }
// fibres sticking out of the torn edge: returns coverage for a point e (distance into the sheet, negative outside) at height y
float fibres(float e,float y,float px,float seed){ float a=0.; for(int L=0;L<3;L++){ float n=L==0?70.:L==1?150.:260.; float c=floor(y*n); for(int j=-2;j<=2;j++){ float id=c+float(j); vec2 h=hash22(vec2(id,seed+float(L)*7.)); vec2 h2=hash22(vec2(id+31.,seed+float(L)*3.)); float len=(L==0?.030:L==1?.016:.009)*h.y*h.y*(.4+.6*h2.y); float y0=(id+h.x)/n; float k=clamp(-e/max(len,1e-4),0.,1.); float yy=y0+(h2.x-.5)*len*1.3*k+(h2.y-.5)*len*1.6*k*k; float wd=(L==0?.0012:.0008)*(1.-.75*k); float dd=abs(y-yy)-wd; float end=len+e; a=max(a,smoothstep(px*.7,-px*.5,dd)*smoothstep(0.,.0025,end)*(L==0?.95:.8)); } } return a; }
`,lw={dur:v2,create(i){let{gfx:t}=i,e={uAsp:{value:1},uP:{value:0},uYf:{value:2},uW2:{value:0},tA:{value:null},tB:{value:null},uRes:{value:new THREE.Vector2},uPx:{value:.002}},n=msaaTarget(i),o=maskBlur(i),s=new THREE.Camera,a=new THREE.Scene,r={transparent:!0,depthTest:!1,depthWrite:!1,side:THREE.DoubleSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,glslVersion:THREE.GLSL3,uniforms:e},l=new THREE.RawShaderMaterial({...r,vertexShader:"precision highp float; in vec3 position; out vec2 vP; out float vPhi,vOver; flat out float vSg; "+g2+"void main(){ float sg=position.z; float y=mix(-1.,1.,position.y); float outer=sg*uAsp, inner=slow(y)-sg*.085; float x=mix(outer,inner,position.x); vP=vec2(x,y); vSg=sg; vec3 w=curl(vP,sg,vPhi,vOver); gl_Position=proj(w); }",fragmentShader:"precision highp float; precision highp int; precision highp sampler2D; in vec2 vP; in float vPhi,vOver; flat in float vSg; out vec4 o; uniform sampler2D tA,tB; uniform vec2 uRes; uniform float uPx; "+GLSL_COLOR+GLSL_NOISE+g2+f6+`
    void main(){ float y=vP.y, h=openAt(y); float op=h>0.?smoothstep(.002,.05,h+.006*(vnoise(vec2(y*40.,1.))-.5)):0.; float e0=(vP.x-slow(y))*vSg; bool nr=e0<.15; vec2 uv=vec2(vP.x/uAsp,y)*.5+.5; bool front=gl_FrontFacing; float e=nr?(vP.x-slow(y)-tearFine(y))*vSg:e0; 
     float px=max(fwidth(e0),1e-5);
     float al=1.; if(e<.16){ float f=e<.004?fibres(e,y,max(px,fwidth(y)),vSg*5.):0.; float body=smoothstep(-px*.7,px*.7,e+mix(.02,0.,smoothstep(0.,.012,h))); al=max(body,f*op); } if(al<=.003) discard;
     vec3 n=vec3(vSg*sin(vPhi),0.,cos(vPhi)); const vec3 L=normalize(vec3(-.38,.42,.82)); 
     // the bevel: where the print lifts off and white core shows; whatever one half keeps the other has lost
     float core=0.; if(nr&&op>0.){ float share=smoothstep(.38,.62,fbm(vec2(y*5.5,11.))); float wide=.006+.050*(vSg<0.?share:1.-share)*(.55+.9*fbm(vec2(y*14.,vSg*5.))); float jag=.010*(fbm(vec2(y*38.,vSg*9.))-.5)+.004*(vnoise(vec2(y*170.,vSg))-.5); core=(wide+jag)*op; if(!front) core*=.42; }
     vec3 ink; if(front) ink=toLin(clamp(texture(tA,uv).rgb,0.,1.)); else { float fb=fbm(vP*vec2(70.,55.)); ink=vec3(.021,.021,.024)*(.75+.5*fb)+.006*smoothstep(.62,.8,vnoise(vP*vec2(160.,40.))); }
     float edge=core>0.?smoothstep(-px,px,e-core):1.; vec3 c=ink;
     float tone=1.;
     if(e<core+.02&&op>0.){ // torn core: layered, fibrous, thin at the lip
       float q=clamp(e/max(core,.001),0.,1.); float l1=.34+.22*(fbm(vec2(y*24.,3.+vSg))-.5)*2., l2=.68+.2*(fbm(vec2(y*33.,8.+vSg))-.5)*2.; vec2 fq=vec2(e*70.+y*9.*(vnoise(vec2(y*13.,1.))-.5),y*300.); float str=vnoise(fq)*.5+vnoise(fq*vec2(2.1,1.9)+7.)*.5; float fine=vnoise(vec2(e*900.,y*700.));
       vec3 w=vec3(.93,.915,.885)*(.80+.16*str+.08*fine); float st1=smoothstep(.10,0.,abs(q-l1)), st2=smoothstep(.10,0.,abs(q-l2)); w*=1.-.16*st1*step(q,l1)-.20*st2*step(q,l2)+.06*st1*step(l1,q); w*=mix(.90,1.,smoothstep(0.,.5,q)); 
       vec3 bl=toLin(clamp(texture(tB,gl_FragCoord.xy/uRes).rgb,0.,1.)); float thin=(1.-smoothstep(0.,.75,q))*.55; w=mix(w,w*(.35+.75*bl)+bl*.10,thin);
       // curled ink lip throws a hairline shadow on the core
       w*=1.-.45*exp(-max(core-e,0.)/.0030)*edge*0.-.30*exp(-max(core-e,0.)/.0045);
       c=mix(w,ink,edge); c+=edge*exp(-max(e-core,0.)/.0016)*vec3(.16)*op*(front?1.:.5); tone=mix(1.,0.,edge); }
     vec3 N=front?n:-n; float dl=max(dot(N,L),0.); float eL=front?mix(1.,(.34+.66*dl/L.z),smoothstep(0.,.25,vPhi)):(.16+1.25*dl*dl); c*=eL; vec3 H=normalize(L+vec3(0.,0.,1.)); float gl=pow(max(dot(N,H),0.),front?26.:14.)*smoothstep(0.,.35,vPhi); if(!front){ float rim=pow(1.-abs(N.z),3.); c+=vec3(.5,.6,.75)*.035*rim; } c+=vec3(.9,.95,1.)*gl*(front?.06:.05)*(1.-tone*.8);
     c*=1.-.72*vOver*(1.-smoothstep(0.,.9,vPhi)); 
     o=vec4(c*al,al); }`}),c=new THREE.BufferGeometry,u=[],f=[];for(let m of[-1,1]){let g=u.length/3;for(let b=0;b<=x2;b++)for(let y=0;y<=Lh;y++)u.push(b/x2,y/Lh,m);for(let b=0;b<x2;b++)for(let y=0;y<Lh;y++){let S=g+b*(Lh+1)+y,M=S+Lh+1;m<0?f.push(S,M,M+1,S,M+1,S+1):f.push(S,M+1,M,S,S+1,M+1)}}c.setAttribute("position",new THREE.BufferAttribute(new Float32Array(u),3)),c.setIndex(f),c.boundingSphere=new THREE.Sphere(new THREE.Vector3,1e6);let h=new THREE.Mesh(c,l);h.frustumCulled=!1,h.renderOrder=0,a.add(h);let d=new THREE.RawShaderMaterial({...r,vertexShader:"precision highp float; precision highp int; in vec2 position; out vec2 vQ; flat out vec4 vS; out float vK; "+GLSL_NOISE+g2+`uniform float uT; 
    void main(){ float i=float(gl_InstanceID); vec2 h=hash21(i*1.7+2.), h2=hash21(i*3.1+9.), h3=hash21(i*5.7+4.); float y0=mix(-.98,1.02,(i+h.x)/${rw}.); float yf=uYf; float k=clamp((1.08-y0)/2.4,0.,1.); float t0=(.02+.54*k)*${v2}+h.y*.12; float t=uT-t0; if(t<=0.){ gl_Position=vec4(2.); return; }
     float sz=mix(.007,.034,h2.x*h2.x); float drag=1.-exp(-t*1.6); vec3 c=vec3(slow(y0)+(h2.y-.5)*1.1*drag+.05*sin(t*(5.+6.*h3.x)+i)*min(t,1.),y0+(.25*h3.x+.05)*drag-(.55+.5*h3.y)*t*t-.35*t*sz*8.,.05+.5*h3.x*drag); float a1=t*(4.+9.*h3.y)*(h.x>.5?1.:-1.)+i, a2=t*(5.+8.*h.y)+i*2.; vec2 q=position*sz*vec2(1.,.75); float ca=cos(a1),sa=sin(a1); vec3 P=vec3(q.x*ca-q.y*sa,q.x*sa+q.y*ca,0.); float cb=cos(a2),sb=sin(a2); P=vec3(P.x,P.y*cb,P.y*sb); gl_Position=proj(c+P); vQ=position; vS=vec4(h,h2); vK=sb; }`,fragmentShader:"precision highp float; precision highp int; in vec2 vQ; flat in vec4 vS; in float vK; out vec4 o; "+GLSL_NOISE+"void main(){ float a=atan(vQ.y,vQ.x), r=length(vQ); float sd=3.+floor(vS.z*2.99), aa=a+vS.w*6.28; float R=.50/cos(mod(aa,6.2832/sd)-3.14159/sd)+.26*(vnoise(vec2(cos(a),sin(a))*1.7+vS.xy*40.)-.5)+.14*(vnoise(vec2(cos(a),sin(a))*9.+vS.zw*30.)-.5); float px=fwidth(r); float al=smoothstep(R+px,R-px,r); if(al<.01) discard; float ink=smoothstep(0.,px*1.5,R-.07-.26*vnoise(vQ*2.+vS.xy*9.)*step(.0,vQ.x)-r); vec3 w=vec3(.9,.885,.86)*(.82+.2*vnoise(vQ*9.)); vec3 c=mix(w,gl_FrontFacing?vec3(.022,.022,.026):w*.96,ink); c*=.62+.38*abs(vK)+.25*max(vK,0.); o=vec4(c*al,al); }"});e.uT={value:0};let p=new THREE.InstancedBufferGeometry;p.setAttribute("position",new THREE.BufferAttribute(new Float32Array([-1,-1,1,-1,1,1,-1,1]),2)),p.setIndex([0,1,2,0,2,3]),p.instanceCount=rw,p.boundingSphere=new THREE.Sphere(new THREE.Vector3,1e6);let x=new THREE.Mesh(p,d);x.frustumCulled=!1,x.renderOrder=1,a.add(x);let v=t.pass(GLSL_COLOR+"uniform sampler2D tA,tB,tL,tN,tF; uniform float uAsp,uS; void main(){ vec4 b=texture(tB,vUv), l=texture(tL,vUv); if(l.a<=0.){ float n=texture(tN,vUv+vec2(.006/uAsp,.010)).r, f=texture(tF,vUv+vec2(.020/uAsp,.045)).r; float s=1.-(1.-.62*n*uS)*(1.-.55*f*uS); if(s<.0008){ o=b; return; } } float n=texture(tN,vUv+vec2(.006/uAsp,.010)).r, f=texture(tF,vUv+vec2(.020/uAsp,.045)).r; float s=1.-(1.-.62*n*uS)*(1.-.55*f*uS); vec3 c=toLin(clamp(b.rgb,0.,1.))*mix(vec3(1.),vec3(.20,.23,.30),s); c=c*(1.-l.a)+l.rgb; o=vec4(toSrgb(c),1.); }",{tA:null,tB:null,tL:n.texture,tN:o.near.texture,tF:o.far.texture,uAsp:1,uS:1});return{render({A:m,B:g,p:b,out:y}){if(b<=0)return t.copy(m,y);if(b>=1)return t.copy(g,y);let S=invRange(b,.02,.56);S=mix(S,smooth(S),.55),S+=(.012*Math.sin(S*26)+.005*Math.sin(S*61))*Math.sin(Math.PI*S),e.uAsp.value=t.aspect,e.uP.value=b,e.uT.value=b*v2,e.uYf.value=1.08-2.4*S;let M=invRange(b,.37,.995);e.uW2.value=(t.aspect+.98)*Math.pow(M,2.1)*(1.35-.35*M),e.tA.value=m.texture,e.tB.value=g.texture,e.uRes.value.set(n.width,n.height),t.draw(a,s,n,{color:0,alpha:0}),o.update(n.texture,.007),v.u.tB.value=g.texture,v.u.uAsp.value=t.aspect,v.u.uS.value=1-smooth(invRange(b,.88,.985)),v.render(y)}}}};

export const tear = lw;

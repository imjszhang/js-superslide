/**
 * Split-flap departure board flip transition.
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

var Jb=2.6,p2=12,m2=GLSL_HASH+`
uniform vec2 uGrid; uniform float uT;
float tileStart(vec2 id){ vec2 c=(id+.5)/uGrid; float d=(c.x*1.1+(1.-c.y)*.9)/2.; float h=hash12(id+3.7); return .17+d*1.30+h*.16+.05*sin(c.x*9.+c.y*5.); }
int tileN(vec2 id){ return hash12(id+17.3)>.62?3:2; }
float flipDur(int k,int n){ return k==n-1?.34:(k==0?.22:.19); }
// returns x = flip index (-1 before, n after), y = angle 0..pi, z = seconds since the last flip landed (or until the first starts, negative)
vec3 tileState(vec2 id){ float t=uT-tileStart(id); int n=tileN(id); if(t<=0.) return vec3(-1.,0.,t); for(int k=0;k<n;k++){ float d=flipDur(k,n); if(t<d){ float x=t/d, a; if(k==n-1){ x=t/(d*.62); if(x<1.) a=x*x*(1.35-.35*x); else { float y=(t-d*.62)/(d*.38); a=1.-.085*sin(y*3.14159)*(1.-y); } } else a=pow(x,1.75); return vec3(float(k),a*3.14159265,0.); } t-=d; } return vec3(float(n),0.,t); }
`,Qb=GLSL_COLOR+`
uniform sampler2D tA,tB; 
vec3 slide(vec2 f,vec2 id){ float h=hash12(id+8.1); vec3 c=vec3(.872,.868,.858); float px=.02; float tl=step(abs(f.x-.36),.24)*step(abs(f.y-.80),.035); float b=0.; for(int i=0;i<4;i++){ float y=.60-float(i)*.13; float w=.16+.2*hash12(id+float(i)*3.1); b+=step(abs(f.x-.14-w),w)*step(abs(f.y-y),.017)+step(length((f-vec2(.10,y))*vec2(1.78,1.)),.02); } float box=step(abs(f.x-.74),.15)*step(abs(f.y-.38),.2); if(h<.34) c*=1.-.62*tl-.36*min(b,1.); else if(h<.6) c*=1.-.62*tl-.36*min(b*step(f.x,.55),1.)-.2*box; else if(h<.72) c*=1.-.55*step(abs(f.x-.5),.3)*step(abs(f.y-.52),.04); return c; }
// face k of tile id at tile coords f, linear light
vec3 face(int k,vec2 f,vec2 id){ int n=tileN(id); vec2 uv=(id+f)/uGrid; if(k<=0) return toLin(clamp(textureLod(tA,uv,0.).rgb,0.,1.)); if(k>=n) return toLin(clamp(textureLod(tB,uv,0.).rgb,0.,1.)); if(k==1) return slide(f,id); vec2 sh=floor(hash22(id+float(k))*vec2(uGrid)); vec2 j=mod(id+sh,uGrid); return toLin(clamp(textureLod(tA,(j+f)/uGrid,0.).rgb,0.,1.))*1.0; }
`,c6="precision highp float; precision highp int; in vec2 position; out vec2 vF; flat out vec2 vId; flat out vec3 vSt; uniform float uAsp; "+m2+`
void main(){ int c=int(uGrid.x); vec2 id=vec2(float(gl_InstanceID%c),float(gl_InstanceID/c)); vec3 st=tileState(id); vId=id; vSt=st; if(st.x<-.5||st.x>float(tileN(id))-.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
 vF=vec2(position.x,.5+position.y*.5); vec2 ctr=((id+vec2(position.x,.5))/uGrid*2.-1.)*vec2(uAsp,1.); float hh=1./uGrid.y; float y=position.y*hh*1.0; float th=st.y; vec3 w=vec3(ctr.x,ctr.y+y*cos(th),y*sin(th)); const float D=2.1; float k=(D-w.z)/D; gl_Position=vec4(w.x/uAsp,w.y,(.5-w.z)*k*.5,k); }`,u6="precision highp float; precision highp int; precision highp sampler2D; in vec2 vF; flat in vec2 vId; flat in vec3 vSt; out vec4 o; uniform vec2 uRes; "+m2+Qb+`
void main(){ float th=vSt.y; int k=int(vSt.x+.5); float s=sin(th),c=cos(th); bool front=th<1.5708; vec3 col; float e; float d=(vF.y-.5)*2.; // 0 at hinge, 1 at tip
 vec2 tp=uRes/uGrid; float gx=min(vF.x,1.-vF.x)*tp.x; if(gx<.9) discard;
 // which side faces us in perspective
 front=gl_FrontFacing;
 if(front){ col=face(k,vF,vId); float l=.8*c-.6*s; e=.30+.70*max(l,0.)/.8; e*=1.-.18*s*(1.-d); } else { col=face(k+1,vec2(vF.x,1.-vF.y),vId); float l=.6*s-.8*c; e=.30+.70*max(l,0.)/.8; float sp=smoothstep(.12,.0,abs(th-2.25)); e=mix(1.,e,s); col+=vec3(.05)*sp*s; }
 float tip=smoothstep(2.2,.6,(1.-d)*tp.y*.5); col=mix(col,col*.55+vec3(.16),tip*s*.8); 
 o=vec4(toSrgb(min(col*e,vec3(1.))),1.); }`,tw={dur:Jb,create(i){let{gfx:t}=i,e={uGrid:{value:new THREE.Vector2},uT:{value:0},uAsp:{value:1},tA:{value:null},tB:{value:null},uRes:{value:new THREE.Vector2}},n=msaaTarget(i),o=new THREE.Camera,s=new THREE.Scene,a=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,depthTest:!1,depthWrite:!1,uniforms:e,vertexShader:"precision highp float; in vec2 position; out vec2 vUv; void main(){ vUv=position; gl_Position=vec4(position*2.-1.,.999,1.); }",fragmentShader:"precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform vec2 uRes; "+m2+Qb+`
    void main(){ vec2 g=vUv*uGrid, id=min(floor(g),uGrid-1.), f=g-id; vec3 st=tileState(id); int n=tileN(id); 
     float gap=st.x<-.5?smoothstep(-.10,0.,st.z):st.x>float(n)-.5?1.-smoothstep(.0,.15,st.z):1.; vec2 tp=uRes/uGrid; 
     if(st.x<-.5&&gap<=0.){ o=texture(tA,vUv); return; } if(st.x>float(n)-.5&&gap<=0.){ o=texture(tB,vUv); return; }
     vec2 e=min(f,1.-f)*tp; float line=smoothstep(.1,1.1,min(e.x,e.y)-.25); float mid=smoothstep(.2,.9,abs(f.y-.5)*tp.y); 
     vec3 c; float sh=1.; if(st.x<-.5) c=face(0,f,id); else if(st.x>float(n)-.5) c=face(n,f,id); else { int k=int(st.x+.5); float th=st.y, s=sin(th), q=cos(th); bool top=f.y>.5; float d=abs(f.y-.5)*2.; 
        if(top){ c=face(k+1,f,id); float open=smoothstep(.0,1.35,th); sh=mix(.22,1.,open)*(1.-.35*(1.-smoothstep(1.4,3.1,th))*exp(-d*3.)); }
        else { c=face(k,f,id); float len=s*.95+max(-q,0.)*1.05; float soft=.10+.22*s; float shade=1.-smoothstep(len-soft,len+soft*.6,d); sh=1.-.62*shade*smoothstep(.05,.8,th); } }
     c*=sh; c*=mix(1.,mix(.10,1.,line),gap); c*=mix(1.,mix(.55,1.,mid),gap); o=vec4(toSrgb(c),1.); }`}),r=new THREE.BufferGeometry;r.setAttribute("position",new THREE.BufferAttribute(new Float32Array([0,0,2,0,0,2]),2)),r.boundingSphere=new THREE.Sphere(new THREE.Vector3,1e6);let l=new THREE.Mesh(r,a);l.frustumCulled=!1,l.renderOrder=0,s.add(l);let c=new THREE.InstancedBufferGeometry;c.setAttribute("position",new THREE.BufferAttribute(new Float32Array([0,0,1,0,1,1,0,1]),2)),c.setIndex([0,1,2,0,2,3]),c.boundingSphere=new THREE.Sphere(new THREE.Vector3,1e6);let u=new THREE.Mesh(c,new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:c6,fragmentShader:u6,uniforms:e,side:THREE.DoubleSide}));return u.frustumCulled=!1,u.renderOrder=1,s.add(u),{render({A:f,B:h,p:d,out:p}){if(d<=0)return t.copy(f,p);if(d>=1)return t.copy(h,p);e.uGrid.value.set(Math.max(4,Math.round(t.aspect*p2/(16/9))),p2),c.instanceCount=e.uGrid.value.x*p2,e.uT.value=d*Jb,e.uAsp.value=t.aspect,e.tA.value=f.texture,e.tB.value=h.texture,e.uRes.value.set(n.width,n.height),t.draw(s,o,n),t.copy(n,p)}}}};

export const flaps = tw;

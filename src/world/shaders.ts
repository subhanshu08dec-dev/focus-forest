const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
const GROW = `
uniform float uT,uH,uD,uMoss;uniform int uMode;uniform vec4 uPoke;
in vec3 aP,aN,aC;in vec4 aE;in vec4 iA,iB,iC;
vec3 grow(out float wilt,out vec3 nn,out float grown){
  float age=uH-iB.z;grown=smoothstep(-.004,.06,age);float s=iA.w*grown*mix(iC.w,1.,clamp(age/iB.w,0.,1.));
  bool organic=aE.w>0.||aE.x>0.;wilt=uMode==1?clamp((uD*1.28-iC.x*.82)/.46,0.,1.):0.;
  vec3 p=aP*s;if(aE.w>0.&&aE.w<wilt*1.08-.04)p=vec3(0.,-.5,0.);
  if(uMode==1&&organic&&aE.w==0.){p.y*=1.-.5*wilt;p.xz*=1.+.12*wilt;}
  float t=uT+iB.y*6.28;
  if(uMode==2){float run=iC.y,w=aE.x;float sw=sin(t*iC.z+aE.y);p.z+=sw*w*.34*run*iA.w;p.y+=max(0.,cos(t*iC.z+aE.y))*w*.2*run*iA.w;p.y+=abs(sin(t*iC.z))*.05*run*iA.w+sin(t*1.7)*.012*iA.w*aP.y;p.z+=iC.w*aP.y*.35*iA.w;}
  if(uMode==3){float f=sin(t*iC.z);p.y+=f*aE.x*iC.w*iA.w;p.x*=1.-.35*abs(f)*step(.02,aE.x);}
  float c=cos(iB.x),q=sin(iB.x);p=vec3(p.x*c+p.z*q,p.y,-p.x*q+p.z*c);nn=vec3(aN.x*c+aN.z*q,aN.y,-aN.x*q+aN.z*c);
  p+=iA.xyz;
  if(uMode<=1&&aE.x>0.){float g=sin(uT*1.1+iA.x*.55+iA.z*.4)*.6+sin(uT*2.7+iA.x*1.9+aP.y*2.)*.25+.25;float k=aE.x*s;p.x+=g*k*.17;p.z+=g*k*.06;}
  vec2 dp=iA.xz-uPoke.xy;float pk=uPoke.w*exp(-dot(dp,dp)*1.6);p.xz+=vec2(sin(uPoke.z*17.),cos(uPoke.z*14.))*pk*aP.y*.12;
  return p;}
`;
const NOISE = `float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;
const LIT = `
uniform vec3 uSun,uSunC,uSkyC,uGndC,uFogC,uEye,uFocus;uniform float uNight,uFogK,uExp;uniform sampler2DShadow uSh;uniform mat4 uSM;
float shadow(vec3 P,vec3 N){vec4 q=uSM*vec4(P+N*.035,1.);vec3 c=q.xyz*.5+.5;if(c.x<.0||c.x>1.||c.y<0.||c.y>1.||c.z>1.)return 1.;c.z-=.0012;float s=0.,e=1.1/2048.;
 float a=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*6.28;mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a));
 s+=texture(uSh,c);s+=texture(uSh,vec3(c.xy+m*vec2(1.,.4)*e,c.z));s+=texture(uSh,vec3(c.xy+m*vec2(-.5,1.)*e*1.3,c.z));s+=texture(uSh,vec3(c.xy+m*vec2(-1.,-.6)*e*1.2,c.z));s+=texture(uSh,vec3(c.xy+m*vec2(.6,-1.)*e*1.5,c.z));
 return mix(s/5.,1.,smoothstep(.42,.5,max(abs(c.x-.5),abs(c.y-.5))));}
vec3 tone(vec3 c){c*=uExp*.62;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
vec3 fogged(vec3 c,vec3 P){float d=length(P.xz-uFocus.xz);vec3 v=normalize(P-uEye);float s=pow(max(dot(v,uSun),0.),3.);return mix(c,uFogC*(1.+s*.6),(1.-exp(-pow(d*uFogK,2.2)))*.93);}
vec3 lit(vec3 alb,vec3 N,vec3 P,float thin,float ao){float sh=shadow(P,N);vec3 V=normalize(uEye-P);float nl=dot(N,uSun);float d=mix(max(nl,0.),max((nl+.45)/1.45,0.),thin);
 vec3 c=alb*(uSunC*d*sh+mix(uGndC,uSkyC,N.y*.5+.5)*ao);c+=alb*alb*uSunC*max(thin-.25,0.)*1.33*sh*.55*pow(max(dot(-V,uSun)*.5+.5,0.),2.)*vec3(1.1,1.15,.5);
 c+=uSkyC*pow(1.-max(dot(N,V),0.),4.)*.12*ao;return c;}
`;
export const objV = HEAD + GROW + `uniform mat4 uVP;out vec3 vP,vN,vC;out vec4 vX;out float vW;void main(){float w,g;vec3 n;vec3 p=grow(w,n,g);vP=p;vN=n;vC=aC;vW=w;vX=vec4(aE.z,(aE.w>0.||aE.x>0.)&&uMode<=1?1.:0.,iC.y,aP.y);gl_Position=uVP*vec4(p,1.);}`;
export const objF = HEAD + NOISE + LIT + `uniform int uMode,uKind;uniform float uMoss,uD,uPulse;in vec3 vP,vN,vC;in vec4 vX;in float vW;out vec4 o;void main(){vec3 N=normalize(vN);if(!gl_FrontFacing&&vX.y>.5)N=-N;vec3 a=pow(vC,vec3(2.2));float thin=vX.y;
 if(uMode<=1){a*=mix(.82,1.16,vX.z);a=mix(a,a*vec3(1.12,1.,.8),vX.z*.5*thin);float l=dot(a,vec3(.3,.6,.1));a=mix(a,mix(vec3(.115,.065,.03),vec3(.27,.165,.075),clamp(l*3.,0.,1.)),vW*(vX.y>.5?.95:.45));}
 float ao=mix(.5,1.,smoothstep(0.,.35,vX.w));
 if(uKind==1){float n=vn(vP.xz*9.+vP.y*7.)*.5+vn(vP.xz*31.+vP.y*23.)*.3;a*=.72+n*.6;float mk=vn(vP.xz*3.3+vP.y*2.)*.6+n*.5;float m=smoothstep(.0,.3,N.y*.75+mk-1.45+uMoss*.62)*step(.01,uMoss);a=mix(a,mix(vec3(.045,.09,.018),vec3(.13,.2,.04),n*1.2),m*(1.-uD*.8)*.95);}
 vec3 c=lit(a,N,vP,thin,ao);
 if(uMode==2){float r=pow(1.-max(dot(N,normalize(uEye-vP)),0.),2.5);c+=vec3(.62,.4,.8)*r*uPulse*.34;}
 float g=vX.x;c+=pow(vC,vec3(2.2))*g*(uMode==2||uMode==3?3.2*step(.01,uPulse)+.5:mix(.25,2.6,uNight))*(1.-vW);
 o=vec4(tone(fogged(c,vP)),g>.4?1.:.5);}`;
export const shV = HEAD + GROW + `uniform mat4 uVP;void main(){float w,g;vec3 n;gl_Position=uVP*vec4(grow(w,n,g),1.);}`;
export const shF = HEAD + `out vec4 o;void main(){o=vec4(1.);}`;
export const landV = HEAD + `in vec3 aP,aN;in vec2 aU;uniform mat4 uVP;out vec3 vP,vN;out vec2 vU;void main(){vP=aP;vN=aN;vU=aU;gl_Position=uVP*vec4(aP,1.);}`;
export const landF = HEAD + NOISE + LIT + `uniform sampler2D uTx;uniform float uH,uD,uWet;in vec3 vP,vN;in vec2 vU;out vec4 o;
float hgt(vec2 p){vec4 a=texture(uTx,p*.145),b=texture(uTx,p*.53+.37);return a.r*.58+b.r*.34+b.g*.1;}
void main(){vec2 p=vP.xz;float e=.075,h=hgt(p);vec2 g=vec2(hgt(p+vec2(e,0.))-h,hgt(p+vec2(0.,e))-h)/e;vec4 t1=texture(uTx,p*.09),t2=texture(uTx,p*.31);
 float dry=exp(-uH*.03)*(1.-uWet*smoothstep(2.6,1.6,length(p-vec2(1.5,-2.6))));float ck=smoothstep(.1,.015,t2.b)*dry*smoothstep(.42,.6,t1.r+uD*.2);
 float green=smoothstep(0.,1.,(uH-vU.x)/(4.+vU.x*.2));green*=smoothstep(.02,.5,green+h*.5-.1);
 vec3 soil=mix(vec3(.175,.088,.042),vec3(.36,.2,.1),smoothstep(.28,.72,h));soil=mix(soil,vec3(.47,.3,.165),dry*.45*smoothstep(.4,.75,t1.r));soil*=.66+t2.g*.4;soil*=1.-ck*.72;
 soil=mix(soil,soil*vec3(.55,.5,.45),uWet*vU.y);soil=mix(soil,vec3(dot(soil,vec3(.33)))*vec3(1.05,.92,.8)*.8,uD*.55);
 vec3 turf=mix(vec3(.052,.125,.02),vec3(.16,.28,.045),smoothstep(.3,.75,t1.g*.5+h*.5));turf=mix(turf,vec3(.2,.125,.055),uD*.9);
 vec3 a=mix(soil,turf,green);vec3 N=normalize(vN+vec3(-g.x,0.,-g.y)*mix(.34,.16,green));
 vec3 c=lit(a,N,vP,.25+green*.25,mix(.82,1.,h));o=vec4(tone(fogged(c,vP)),.5);}`;
export const waterV = HEAD + `in vec3 aP;in float aU;uniform mat4 uVP;uniform float uLvl;out vec3 vP;out float vD;void main(){vP=vec3(aP.x,uLvl,aP.z);vD=uLvl-aU;gl_Position=uVP*vec4(vP,1.);}`;
export const waterF = HEAD + NOISE + LIT + `uniform float uT,uD;uniform sampler2D uTx;in vec3 vP;in float vD;out vec4 o;void main(){if(vD<.0)discard;vec2 p=vP.xz;vec3 V=normalize(uEye-vP);
 float a=texture(uTx,p*.23+vec2(uT*.012,uT*.008)).r,b=texture(uTx,p*.31-vec2(uT*.011,-uT*.01)).r;float a2=texture(uTx,p*.23+vec2(.012,0.)+vec2(uT*.012,uT*.008)).r,b2=texture(uTx,p*.31+vec2(0.,.012)-vec2(uT*.011,-uT*.01)).r;
 vec3 N=normalize(vec3((a-a2)*2.6,1.,(b-b2)*2.6));float f=.06+.94*pow(1.-max(dot(N,V),0.),3.5);float sh=shadow(vP,vec3(0.,1.,0.));
 vec3 deep=mix(vec3(.12,.36,.34),vec3(.015,.14,.2),smoothstep(0.,.42,vD));deep=mix(deep,vec3(.12,.1,.06),uD*.8);vec3 c=deep*(uSunC*.42*sh+uSkyC*.9);c+=f*(uSkyC*1.2+uFogC*.6);
 vec3 H=normalize(V+uSun);c+=uSunC*pow(max(dot(N,H),0.),240.)*3.*sh;float foam=smoothstep(.05,.0,abs(vD-.035-.02*sin(uT*.9+a*9.)));c+=foam*(uSunC*.16+uSkyC*.25);
 o=vec4(tone(fogged(c,vP)),smoothstep(0.,.05,vD)*mix(.8,.97,smoothstep(.0,.3,vD)));}`;
export const dotV = HEAD + `layout(location=0) in vec2 aQ;layout(location=1) in vec4 iP;layout(location=2) in vec4 iK;uniform mat4 uVP;uniform vec3 uRt,uUp;out vec2 vQ;out vec4 vK;void main(){vQ=aQ;vK=iK;vec3 p=iP.xyz+(uRt*aQ.x+uUp*aQ.y)*iP.w;gl_Position=uVP*vec4(p,1.);}`;
export const dotF = HEAD + `in vec2 vQ;in vec4 vK;out vec4 o;void main(){float r=length(vQ);if(r>1.)discard;float add=step(0.,vK.a),al=abs(vK.a);float s=add>.5?pow(1.-r,2.2)+smoothstep(.22,.08,r):smoothstep(1.,.55,r);o=vec4(vK.rgb*s*al,add>.5?0.:s*al);}`;
export const quadV = HEAD + `out vec2 vU;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vU=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
export const blurF = HEAD + `uniform sampler2D uA;uniform vec2 uS;uniform float uTh;in vec2 vU;out vec4 o;void main(){vec4 s=vec4(0.);float w=0.;for(int i=-4;i<=4;i++){float k=exp(-float(i*i)*.13);vec4 c=texture(uA,vU+uS*float(i));s+=c*k;w+=k;}o=s/w;}`;
export const postF = HEAD + `uniform sampler2D uA,uB;uniform vec4 uTilt;uniform float uT,uRay,uMen,uWave,uNight;uniform vec3 uRayC;uniform vec2 uAsp;in vec2 vU;out vec4 o;
float h(float x){return fract(sin(x*91.7)*437.5);}float n(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
void main(){vec4 A=texture(uA,vU),B=texture(uB,vU);float m=smoothstep(uTilt.x,uTilt.y,abs(vU.y-uTilt.z))*uTilt.w;vec3 c=mix(A.rgb,B.rgb,m);
 vec3 bl=max(B.rgb-.62,0.)*.55+B.rgb*B.rgb*.1;c=c+bl*(1.-c);
 vec2 q=vec2(vU.x*uAsp.x,vU.y);vec2 s=vec2(-.35*uAsp.x-.12,1.28);vec2 d=q-s;float a=atan(d.y,d.x);float r=n(a*17.+uT*.06)*.55+n(a*41.-uT*.045)*.45;r=smoothstep(.42,.95,r);float f=smoothstep(1.75,.1,length(d));c+=uRayC*(r*.34*f+f*f*.2)*uRay*(1.-c*.6);
 float v=length((vU-vec2(.5,.56))*vec2(.92,.8));c*=1.-smoothstep(.36,.92,v)*(.4+uMen*.35);c=mix(c,c*vec3(.98,.84,1.02),uMen*.4);
 if(uNight>0.){float k=dot(c,vec3(.3,.59,.11));vec3 moon=k*vec3(.4,.62,1.12);float keep=smoothstep(.55,.9,max(c.r,c.g));c=mix(c,moon,uNight*.68*(1.-keep));c*=mix(1.,mix(.84,1.,keep),uNight);c+=vec3(.0,.006,.022)*uNight;}
 float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.12);c=mix(c,c*c*(3.-2.*c),.22);
 if(uWave>=0.){float w=length((vU-vec2(.5,.52))/vec2(1.,uAsp.x));float k=exp(-pow((w-uWave*1.5)*7.,2.))*(1.-uWave);c+=vec3(1.,.82,.42)*k*.75;}
 c+=(h(dot(gl_FragCoord.xy,vec2(.129,.782)))-.5)/255.;o=vec4(c,1.);}`;

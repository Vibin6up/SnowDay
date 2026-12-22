(function(){
 // capture offline buffers
 const OA=window.OfflineAudioContext, sr0=OA.prototype.startRendering;
 OA.prototype.startRendering=function(){return sr0.call(this).then(b=>{window.__lastBuf=b;return b;});};
 function biq(x,b,a){const y=new Float64Array(x.length);let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<x.length;i++){const v=b[0]*x[i]+b[1]*x1+b[2]*x2-a[1]*y1-a[2]*y2;x2=x1;x1=x[i];y2=y1;y1=v;y[i]=v;}return y;}
 function kw(x,fs){ // BS.1770 prefilter, recomputed for fs
  let f0=1681.974450955533,Gd=3.999843853973347,Q=0.7071752369554196,K=Math.tan(Math.PI*f0/fs),Vh=Math.pow(10,Gd/20),Vb=Math.pow(Vh,0.4996667741545416),a0=1+K/Q+K*K;
  let y=biq(x,[(Vh+Vb*K/Q+K*K)/a0,2*(K*K-Vh)/a0,(Vh-Vb*K/Q+K*K)/a0],[1,2*(K*K-1)/a0,(1-K/Q+K*K)/a0]);
  f0=38.13547087602444;Q=0.5003270373238773;K=Math.tan(Math.PI*f0/fs);a0=1+K/Q+K*K;
  return biq(y,[1,-2,1],[1,2*(K*K-1)/a0,(1-K/Q+K*K)/a0]);}
 const db=x=>+(10*Math.log10(Math.max(x,1e-12))).toFixed(1);
 window.__an=function(b,t0){
  const fs=b.sampleRate,n0=Math.floor((t0||0)*fs),chs=[];for(let c=0;c<b.numberOfChannels;c++)chs.push(b.getChannelData(c).slice(n0));
  const n=chs[0].length;let peak=0,sum=0,dc=0,clip=0;const mono=new Float64Array(n);
  chs.forEach(d=>{for(let i=0;i<n;i++){const v=d[i],a=Math.abs(v);if(a>peak)peak=a;if(a>=0.999)clip++;sum+=v*v;dc+=v;mono[i]+=v/chs.length;}});
  const ks=chs.map(d=>kw(d,fs)),bl=Math.round(.4*fs),hop=Math.round(.1*fs),Z=[];
  const mul=chs.length===1?2:1; // mono plays in both speakers
  for(let s=0;s+bl<=n;s+=hop){let z=0;ks.forEach(k=>{let q=0;for(let i=s;i<s+bl;i++)q+=k[i]*k[i];z+=q/bl;});Z.push(z*mul);}
  const L=z=>-0.691+10*Math.log10(Math.max(z,1e-12));
  let g=Z.filter(z=>L(z)>-70),m=g.length?g.reduce((a,x)=>a+x,0)/g.length:0;g=g.filter(z=>L(z)>L(m)-10);const I=g.length?L(g.reduce((a,x)=>a+x,0)/g.length):-99;
  const M=Z.length?L(Math.max.apply(null,Z)):-99;
  // active duration above -50 dB rel peak (10ms windows)
  const w=Math.round(.01*fs);let first=-1,last=0;for(let i=0;i+w<n;i+=w){let q=0;for(let j=i;j<i+w;j++)q+=mono[j]*mono[j];if(Math.sqrt(q/w)>peak*0.01){if(first<0)first=i;last=i+w;}}
  // centroid + band energy by FFT averaging
  const N=2048,win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=.5-.5*Math.cos(2*Math.PI*i/N);const P=new Float64Array(N/2);
  const hopF=Math.max(N/2,Math.floor(n/400));for(let s=Math.max(0,first);s+N<n&&s<last+N;s+=hopF){const re=new Float64Array(N),im=new Float64Array(N);for(let i=0;i<N;i++)re[i]=mono[s+i]*win[i];fft(re,im);for(let i=0;i<N/2;i++)P[i]+=re[i]*re[i]+im[i]*im[i];}
  let tot=0,c=0,lo=0,hi=0,mid=0;for(let i=1;i<N/2;i++){const f=i*fs/N;tot+=P[i];c+=P[i]*f;if(f<300)lo+=P[i];if(f>5000)hi+=P[i];if(f>=2000&&f<=5000)mid+=P[i];}
  return {pk:+(20*Math.log10(Math.max(peak,1e-9))).toFixed(1),rms:db(sum/(n*chs.length)),I:+I.toFixed(1),M:+M.toFixed(1),dur:+((last-Math.max(0,first))/fs).toFixed(2),cen:Math.round(c/tot),lo:Math.round(100*lo/tot),mid:Math.round(100*mid/tot),hi:Math.round(100*hi/tot),dc:+(dc/(n*chs.length)).toFixed(5),clip};
 };
 function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];}}
  for(let l=2;l<=n;l<<=1){const a=-2*Math.PI/l,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<n;i+=l){let cr=1,ci=0;for(let j=0;j<l/2;j++){const p=i+j,q=p+l/2,tr=re[q]*cr-im[q]*ci,ti=re[q]*ci+im[q]*cr;re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t;}}}}
 // count nodes created in a render
 window.__cnt={};['createOscillator','createBufferSource','createGain','createBiquadFilter','createStereoPanner'].forEach(k=>{const P=BaseAudioContext.prototype,o=P[k];P[k]=function(){__cnt[k]=(__cnt[k]||0)+1;const n=o.apply(this,arguments);if(window.__track&&(k==='createOscillator'||k==='createBufferSource')&&this instanceof AudioContext){__track.made++;__track.live++;if(__track.live>__track.max)__track.max=__track.live;n.addEventListener('ended',()=>__track.live--);}return n;};});
 // render an sfx at real live gain
 window.__sfx=async function(name,args,fn){const A=SD.A;A.sfx.__x=function(){const g=(SD.save.settings.sfxVolume||.9)*1.65;A.out.gain.value=g;window.__cnt={};if(fn)fn(A);else A.sfx[name].apply(null,args||[]);window.__c2=Object.assign({},__cnt);};
  await A.renderSfx("__x",0.05);const r=__an(__lastBuf);r.src=(__c2.createOscillator||0)+(__c2.createBufferSource||0);r.nodes=Object.values(__c2).reduce((a,b)=>a+b,0);return r;};
})();

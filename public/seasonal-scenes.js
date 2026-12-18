/* Shared, decorative holiday scenes for Admin preview and idle kiosk clock.
   All illustration assets are licensed SVGs stored locally. No network/timers. */
(function(){
 const decorative=(n,kind)=>Array.from({length:n},(_,i)=>{
  const x=(i*47+13)%98;
  const delay=-((i*7)%24)*.9;
  const seconds=11+(i*5)%15;
  const size=12+(i*7)%16;
  const drift=-28+(i*13)%56;
  return '<i class="scene-particle '+kind+' tone-'+(i%5)+'" style="--x:'+x+'%;--delay:'+delay+'s;--speed:'+seconds+'s;--flake-size:'+size+'px;--drift:'+drift+'px"></i>';
 }).join('');
 const lights='<span class="holiday-light-string">'+Array.from({length:13},(_,i)=>'<i class="holiday-light light-'+(i+1)+'"></i>').join('')+'</span>';
 const glints='<span class="holiday-glints">'+Array.from({length:4},(_,i)=>'<i class="holiday-glint glint-'+(i+1)+'"></i>').join('')+'</span>';
 const scene={
  classic:'',
  thanksgiving:'',
  christmas:'<cfi-winter aria-hidden="true"></cfi-winter>',
  newyear:'',
  fourth:'',
 };
 window.CFIThemeScene={
  ids:Object.keys(scene),
  markup(name){
   const theme=Object.prototype.hasOwnProperty.call(scene,name)?name:'classic';
   return '<span class="season-scene" aria-hidden="true">'+scene[theme]+'</span>';
  }
 };
})();

;(()=>{
 if(!window.customElements||customElements.get('cfi-winter'))return;
 const style=document.createElement('style');
 style.textContent=`
 :is(.theme-stage,.welcome-touch)[data-theme="christmas"] .season-scene:has(cfi-winter){display:contents!important}
 :is(.theme-stage,.welcome-touch)[data-theme="christmas"] cfi-winter{display:block;position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;background:#07182c}
 cfi-winter canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:54% 50%}
 cfi-winter:after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 40% 45% at 50% 48%,rgba(1,10,25,.56),transparent),linear-gradient(transparent 72%,#020e23b8)}
 :is(.theme-stage,.welcome-touch)[data-theme="christmas"][style*="background-image"]:not([style*="images.pexels.com/photos/1684236/"]) cfi-winter{display:none!important}
 @media(orientation:portrait){
 .welcome-touch cfi-winter canvas{object-position:60% 50%}
 }
`;
 document.head.append(style);
 customElements.define('cfi-winter',class extends HTMLElement{
 connectedCallback(){
  const node=this,host=this.closest('.welcome-touch,.theme-stage');
  if(!host)return;
  const c=document.createElement('canvas'),g=c.getContext('2d'),pic=new Image(),R=Math.random;
  c.width=1671;c.height=941;this.replaceChildren(c);
  let paint;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const resume=()=>{cancelAnimationFrame(node.raf);if(paint&&!document.hidden&&!reduced.matches&&node.isConnected&&(!host.style.backgroundImage||host.style.backgroundImage.includes("images.pexels.com/photos/1684236/"))&&host.matches('.welcome-touch[data-theme="christmas"]'))node.raf=requestAnimationFrame(paint)};
  const watch=new MutationObserver(resume);watch.observe(host,{attributes:true,attributeFilter:['style','data-theme']});
  document.addEventListener('visibilitychange',resume);reduced.addEventListener('change',resume);
  this.stop=()=>{pic.onload=null;watch.disconnect();cancelAnimationFrame(node.raf);document.removeEventListener('visibilitychange',resume);reduced.removeEventListener('change',resume)};
  pic.onload=()=>{
   if(!node.isConnected)return;
   g.drawImage(pic,0,0);
const pixels=g.getImageData(0,0,c.width,c.height).data, bulbs=[],snow=[];
for(let y=2;y<680;y+=2)for(let x=500;x<1668;x+=2){
if(!(Math.abs(y-(450-(x-727)*.724))<13 && x>714 && x<1126 || x>1120 && Math.abs(y-156-(x-1120)*.51)<14 || x<760&&Math.abs(y-547+(x-516)*.183)<11 || x>1430&&(y<235||x>1595)|| x>670&&x<1010&&y<Math.min(363,402-(x-730)*.73)))continue;
let j=4*(1671*y+x);
if(pixels[j]<235||pixels[j+1]<155||pixels[j+2]<65||pixels[j]<pixels[j+2]+10)continue;
if(!bulbs.some(b=>Math.abs(b.x-x)<9&&Math.abs(b.y-y)<9))bulbs.push({x,y,s:2.2+R()*2.8,p:R()*6.28});
}
function sprite(color){let a=document.createElement('canvas');a.width=a.height=48;let h=a.getContext('2d'),f=h.createRadialGradient(24,24,0,24,24,24);for(let j=0;j<=24;j++){let d=(j/24)**2;f.addColorStop(j/24,'rgba('+color+','+(color.startsWith('255')?.45*Math.exp(-4*d)+.55*Math.exp(-34*d):Math.exp(-3.5*d))+')')}h.fillStyle=f;h.fillRect(0,0,48,48);return a}
const glow=sprite('255,192,86'),flake=sprite('234,245,255');
for(let i=0;i<950;i++){let z=R()**1.65;snow.push({x:R()*1900,y:R()*1020,z,p:R()*6.28,s:32+z*104+R()*14})}
let last=-1;
function frame(ms){if(!node.isConnected)return;node.raf=requestAnimationFrame(frame);if(ms-last<32)return;last=ms;let t=ms/1000;g.globalAlpha=1;g.drawImage(pic,0,0);
for(let b of bulbs){g.globalAlpha=(.5+.5*Math.sin(b.p+t*b.s))**2;g.drawImage(glow,b.x-28,b.y-28,56,56)}
for(let f of snow){let y=(f.y+t*f.s)%1020-40,x=((f.x-t*(8+f.z*20)+Math.sin(t*.76+f.p)*(10+15*f.z)+11*Math.sin(t*.48))%1900+1900)%1900-100,i=Math.floor(f.z*15.99),s=4.4+.64*i+(i>13?4:0);g.globalAlpha=i>13?.58:.71+.018*i;g.drawImage(flake,x,y,s,s)}

   }
   paint=frame;resume();
  };
  pic.onerror=()=>node.remove();
  pic.src='/cfi-winter.png';
 }
 disconnectedCallback(){this.stop?.()}
 });
})();

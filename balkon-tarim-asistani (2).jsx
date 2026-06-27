import { useState, useRef, useCallback, memo, useEffect } from "react";
const SUPABASE_URL = "https://qgbfussdvbrwpcrwlzub.supabase.co/rest/v1/"; 
const SUPABASE_KEY = "sb_publishable_7i2SGoKC1po9lfCuZKiYGA_SbmqFPaY";

// ─── NOAA Solar ───────────────────────────────────────────────────────────────
const toRad = d => d * Math.PI / 180, toDeg = r => r * 180 / Math.PI;
function calcSunPosition(lat, lon, date) {
  const JD = date.getTime()/86400000+2440587.5, n=JD-2451545.0;
  const g=toRad((357.528+0.9856003*n)%360), L=(280.46+0.9856474*n)%360;
  const lambda=toRad(L+1.915*Math.sin(g)+0.02*Math.sin(2*g));
  const epsilon=toRad(23.439-0.0000004*n), sinDec=Math.sin(epsilon)*Math.sin(lambda);
  const dec=Math.asin(sinDec), RA=Math.atan2(Math.cos(epsilon)*Math.sin(lambda),Math.cos(lambda));
  const GMST=(18.697375+24.065709824279*n)%24, LST=((GMST+lon/15)%24+24)%24;
  const HA=toRad((LST-toDeg(RA)/15)*15), latR=toRad(lat);
  const sinAlt=Math.sin(latR)*sinDec+Math.cos(latR)*Math.cos(dec)*Math.cos(HA);
  const altitude=toDeg(Math.asin(Math.max(-1,Math.min(1,sinAlt))));
  const cosAlt=Math.cos(Math.asin(Math.max(-1,Math.min(1,sinAlt))));
  const cosAz=cosAlt>0.001?(sinDec-Math.sin(latR)*sinAlt)/(Math.cos(latR)*cosAlt):0;
  let azimuth=toDeg(Math.acos(Math.max(-1,Math.min(1,cosAz))));
  if(Math.sin(HA)>0) azimuth=360-azimuth;
  return {altitude,azimuth};
}
function calcSolarData(lat,lon,direction,date){
  const az={"Güney":180,"Güney-Doğu":135,"Güney-Batı":225,"Doğu":90,"Batı":270,"Kuzey":0,"Kuzey-Doğu":45,"Kuzey-Batı":315}[direction]||180;
  let rise=null,set=null,sunHours=0,prev=null; const dh=[];
  for(let h=4;h<=22;h+=0.25){
    const d=new Date(date); d.setHours(Math.floor(h),(h%1)*60,0,0);
    const {altitude,azimuth}=calcSunPosition(lat,lon,d);
    if(prev!==null){if(!rise&&prev<0&&altitude>=0)rise=h;if(!set&&prev>=0&&altitude<0)set=h;}
    if(altitude>5){const diff=Math.abs(((azimuth-az+540)%360)-180);if(diff<90){sunHours+=0.25;dh.push(h);}}
    prev=altitude;
  }
  const now=calcSunPosition(lat,lon,date);
  return{sunHours:Math.round(sunHours*10)/10,peakSun:dh.length?{start:Math.min(...dh),end:Math.max(...dh)}:null,rise,set,altitude:now.altitude,azimuth:now.azimuth};
}
const hhmm=h=>{if(h==null)return"—";return`${String(Math.floor(h)).padStart(2,"0")}:${String(Math.round((h%1)*60)).padStart(2,"0")}`;};

// ─── APIs ─────────────────────────────────────────────────────────────────────
async function fetchWeather(lat,lon){try{const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration,weathercode&current=temperature_2m,relative_humidity_2m,windspeed_10m,weathercode&timezone=auto&forecast_days=7`);return r.ok?r.json():null;}catch{return null;}}
async function geocodeCity(city){try{const r=await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`,{headers:{"Accept-Language":"tr","User-Agent":"BalkonApp/1.0"}});const d=await r.json();return d[0]?{lat:+d[0].lat,lon:+d[0].lon}:null;}catch{return null;}}

// ─── KURAL TABANLI BİTKİ ÖNERİ SİSTEMİ ─────────────────────────────────────
const PLANT_DB = [
  // TAM GÜNEŞ (6+ saat)
  {isim:"Domates",emoji:"🍅",zorluk:"Orta",hasat:"60-80 gün",minSun:5,maxSun:99,seasons:["Yaz","İlkbahar"],dirs:["Güney","Güney-Doğu","Güney-Batı","Doğu","Batı"],renk:"#fff5f0",neden:"Bol güneş seven bir bitki, balkonunuz mükemmel!"},
  {isim:"Biber",emoji:"🫑",zorluk:"Orta",hasat:"70-90 gün",minSun:5,maxSun:99,seasons:["Yaz","İlkbahar"],dirs:["Güney","Güney-Doğu","Güney-Batı"],renk:"#f0fff0",neden:"Sıcak ve güneşli balkonu çok sever."},
  {isim:"Patlıcan",emoji:"🍆",zorluk:"Orta",hasat:"80-100 gün",minSun:6,maxSun:99,seasons:["Yaz"],dirs:["Güney","Güney-Doğu","Güney-Batı"],renk:"#f5f0ff",neden:"Yüksek güneş saatiyle verimli büyür."},
  {isim:"Salatalık",emoji:"🥒",zorluk:"Kolay",hasat:"50-70 gün",minSun:5,maxSun:99,seasons:["Yaz","İlkbahar"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı"],renk:"#f0fff5",neden:"Güneşli balkonda hızlı büyür."},
  {isim:"Çilek",emoji:"🍓",zorluk:"Kolay",hasat:"30-45 gün",minSun:4,maxSun:99,seasons:["İlkbahar","Yaz"],dirs:["Güney","Doğu","Güney-Doğu","Güney-Batı"],renk:"#fff0f3",neden:"Balkonda saksıda mükemmel yetişir."},
  {isim:"Fesleğen",emoji:"🌿",zorluk:"Kolay",hasat:"30-40 gün",minSun:4,maxSun:99,seasons:["Yaz","İlkbahar"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı"],renk:"#f0faf0",neden:"Mutfağa yakın balkonda idealdir."},
  {isim:"Nane",emoji:"🌱",zorluk:"Kolay",hasat:"30-40 gün",minSun:3,maxSun:99,seasons:["İlkbahar","Yaz","Sonbahar"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı","Kuzey-Doğu","Kuzey-Batı"],renk:"#edfff0",neden:"Hızlı büyür, az bakım ister."},
  {isim:"Maydanoz",emoji:"🥬",zorluk:"Kolay",hasat:"40-60 gün",minSun:2,maxSun:99,seasons:["İlkbahar","Yaz","Sonbahar","Kış"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı","Kuzey-Doğu","Kuzey-Batı","Kuzey"],renk:"#f0fff5",neden:"Az güneşte bile iyi yetişir."},
  {isim:"Roka",emoji:"🥗",zorluk:"Kolay",hasat:"25-35 gün",minSun:2,maxSun:99,seasons:["İlkbahar","Sonbahar","Kış"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı","Kuzey-Doğu","Kuzey-Batı","Kuzey"],renk:"#f5fff0",neden:"Serin havada en verimli dönemdedir."},
  {isim:"Marul",emoji:"🥬",zorluk:"Kolay",hasat:"45-60 gün",minSun:2,maxSun:5,seasons:["İlkbahar","Sonbahar","Kış"],dirs:["Kuzey","Kuzey-Doğu","Kuzey-Batı","Doğu","Batı"],renk:"#efffef",neden:"Yarı gölgeyi sever, balkonunuza uygun."},
  {isim:"Ispanak",emoji:"🥬",zorluk:"Kolay",hasat:"40-50 gün",minSun:2,maxSun:5,seasons:["İlkbahar","Sonbahar","Kış"],dirs:["Kuzey","Kuzey-Doğu","Kuzey-Batı","Doğu","Batı"],renk:"#f0fff3",neden:"Serin ve yarı gölgeli ortamı tercih eder."},
  {isim:"Sarımsak",emoji:"🧄",zorluk:"Kolay",hasat:"120-150 gün",minSun:3,maxSun:99,seasons:["Sonbahar","Kış"],dirs:["Güney","Doğu","Güney-Doğu","Güney-Batı"],renk:"#fffef0",neden:"Sonbaharda ekip baharda hasat edersiniz."},
  {isim:"Soğan",emoji:"🧅",zorluk:"Kolay",hasat:"90-120 gün",minSun:4,maxSun:99,seasons:["İlkbahar","Sonbahar"],dirs:["Güney","Doğu","Batı","Güney-Doğu","Güney-Batı"],renk:"#fff8f0",neden:"Derin saksıda rahatlıkla yetişir."},
  {isim:"Kekik",emoji:"🌿",zorluk:"Kolay",hasat:"60-90 gün",minSun:4,maxSun:99,seasons:["İlkbahar","Yaz","Sonbahar"],dirs:["Güney","Güney-Doğu","Güney-Batı","Doğu"],renk:"#f5f0e8",neden:"Kuraklığa dayanıklı, az sulama ister."},
  {isim:"Biberiye",emoji:"🌿",zorluk:"Kolay",hasat:"90 gün",minSun:5,maxSun:99,seasons:["İlkbahar","Yaz"],dirs:["Güney","Güney-Doğu","Güney-Batı"],renk:"#f0f5f0",neden:"Akdeniz bitkisi, güneşli balkonda mükemmel."},
  {isim:"Begonya",emoji:"🌸",zorluk:"Kolay",hasat:"Sürekli çiçek",minSun:0,maxSun:4,seasons:["İlkbahar","Yaz","Sonbahar","Kış"],dirs:["Kuzey","Kuzey-Doğu","Kuzey-Batı"],renk:"#fff0f8",neden:"Gölgeli balkonda en iyi çiçeklerden biri."},
  {isim:"Fuchsia",emoji:"🌺",zorluk:"Orta",hasat:"Sürekli çiçek",minSun:0,maxSun:3,seasons:["İlkbahar","Yaz"],dirs:["Kuzey","Kuzey-Doğu","Kuzey-Batı"],renk:"#fef0ff",neden:"Az ışıkta muhteşem çiçek açar."},
  {isim:"Domates (Cherry)",emoji:"🍅",zorluk:"Kolay",hasat:"55-70 gün",minSun:4,maxSun:99,seasons:["Yaz","İlkbahar"],dirs:["Güney","Doğu","Güney-Doğu","Güney-Batı","Batı"],renk:"#fff3f0",neden:"Küçük saksıda bile bol ürün verir."},
];

function getPlantRecommendations(sunHours, direction, season, weather) {
  const temp = weather?.current?.temperature_2m || 20;
  const scored = PLANT_DB.map(p => {
    let score = 0;
    if (sunHours >= p.minSun && sunHours <= p.maxSun) score += 40;
    else if (sunHours >= p.minSun - 1) score += 20;
    if (p.seasons.includes(season)) score += 30;
    if (p.dirs.includes(direction)) score += 20;
    if (p.zorluk === "Kolay") score += 5;
    // Sıcaklık bonusu
    if (temp > 20 && ["Yaz","İlkbahar"].some(s=>p.seasons.includes(s))) score += 5;
    if (temp < 15 && ["Kış","Sonbahar"].some(s=>p.seasons.includes(s))) score += 5;
    return {...p, score};
  }).filter(p => p.score >= 40).sort((a,b) => b.score - a.score).slice(0,8);
  return scored;
}

function generateReport(sunHours, direction, floor, size, season, weather, peakSun, rise, set) {
  const temp = weather?.current?.temperature_2m;
  const humidity = weather?.current?.relative_humidity_2m;
  const wind = weather?.current?.windspeed_10m;

  const sunLabel = sunHours>=6?"Mükemmel":sunHours>=4?"İyi":sunHours>=2?"Orta":"Yetersiz";
  const floorNote = floor==="13+ kat"?"Yüksek katta rüzgar etkisi fazla olabilir.":floor==="1-3. kat"?"Alçak katta çevre binalar gölge yapıyor olabilir.":"";

  const iklimOzeti = `${direction} cepheli balkonunuza günde ${sunHours} saat direkt güneş düşüyor — bu ${sunLabel.toLowerCase()} bir değer. ${peakSun?`Güneş ${hhmm(peakSun.start)}-${hhmm(peakSun.end)} saatleri arasında etkili.`:""} ${temp?`Anlık sıcaklık ${Math.round(temp)}°C, nem %${humidity}.`:""} ${floorNote} ${size==="Mini < 2m²"?"Küçük alanınız için saksı ve dikey bahçecilik idealdir.":""}`;

  const sulama = sunHours>=5
    ? `Yaz aylarında günde 1-2 kez sabah erken (07:00-09:00) sulayın. Toprak 2-3cm derinlikte kuruyunca sulama zamanı.`
    : sunHours>=3
    ? `Haftada 3-4 kez sulama yeterli. Sabah saatlerini tercih edin.`
    : `Haftada 2 kez sulama yeterli, toprak fazla ıslanmasın.`;

  const toprak = `Balkon bitkisi için hafif, iyi drene olan toprak kullanın. Perlit (%20) + bahçe toprağı (%60) + kompost (%20) karışımı idealdir. Saksı dibine drenaj taşı koyun.`;

  const dikkat = sunHours>=6&&floor==="13+ kat"
    ? "Yüksek katta rüzgar bitkiyi zorlayabilir. Rüzgar kıran veya destek çubukları kullanın."
    : wind&&wind>20
    ? "Rüzgarlı havalarda büyük yapraklı bitkileri içeri alın."
    : humidity&&humidity>80
    ? "Nem fazla, fungal hastalıklara karşı bitkilerin arası açık olsun."
    : "Saksıların drenaj deliklerinin açık olduğundan emin olun.";

  const skorOzeti = `${direction} balkonunuz ${sunLabel.toLowerCase()} güneş alıyor — ${sunHours>=4?"sebze yetiştiriciliği için uygun bir balkon!":"yeşillik ve aromatik bitkiler için ideal."}`;

  return {iklimOzeti, sulama, toprak, dikkat, skorOzeti};
}

// ─── DESIGN ───────────────────────────────────────────────────────────────────
const T={
  leaf:"#2d5a27",leafM:"#4a8c42",leafL:"#6bbf59",
  sun:"#f5a623",sunL:"#ffd166",
  sky:"#3a7bd5",skyL:"#7ab8f5",
  earth:"#8b5e3c",earthL:"#b8845a",
  red:"#e53e3e",
  bg:"linear-gradient(160deg,#f5f0e8 0%,#ecf5e8 55%,#e2f0dc 100%)",
  card:"rgba(255,255,255,0.88)",
  text:"#1c1409",textM:"#4a3728",textL:"#7a6355",
  border:"rgba(255,255,255,0.92)",
  shadow:"0 2px 20px rgba(45,35,20,0.09),0 1px 3px rgba(45,35,20,0.05)",
  mist:"#eaf5ea",
  font:"'DM Sans',system-ui,sans-serif",
  fontD:"'Playfair Display',Georgia,serif",
};
const WX={emoji:{0:"☀️",1:"🌤️",2:"⛅",3:"☁️",45:"🌫️",51:"🌦️",53:"🌦️",55:"🌧️",61:"🌧️",63:"🌧️",65:"🌧️",71:"❄️",80:"🌦️",81:"🌧️",82:"⛈️",95:"⛈️"},name:{0:"Açık",1:"Az bulutlu",2:"Parçalı bulutlu",3:"Bulutlu",45:"Sisli",51:"Hafif yağmur",53:"Yağmurlu",61:"Sağanak",71:"Karlı",80:"Sağanak",95:"Gök gürültülü"}};
const DIRS=["Güney","Güney-Doğu","Güney-Batı","Doğu","Batı","Kuzey","Kuzey-Doğu","Kuzey-Batı"];
const FLOORS=["1-3. kat","4-7. kat","8-12. kat","13+ kat"];
const SIZES=["Mini < 2m²","Küçük 2-4m²","Orta 4-8m²","Büyük 8+m²"];
const DAY_TR=["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"];
const SEASONS=["Kış","Kış","İlkbahar","İlkbahar","İlkbahar","Yaz","Yaz","Yaz","Sonbahar","Sonbahar","Sonbahar","Kış"];

// ─── UI COMPONENTS ────────────────────────────────────────────────────────────
const Card=memo(({children,style})=><div style={{background:T.card,backdropFilter:"blur(20px)",WebkitBackdropFilter:"blur(20px)",borderRadius:16,border:`1px solid ${T.border}`,boxShadow:T.shadow,padding:"18px 16px",marginBottom:12,...style}}>{children}</div>);
const CardHeader=memo(({icon,iconBg,title,sub})=><div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}><div style={{width:40,height:40,background:iconBg||`linear-gradient(135deg,${T.leafM},${T.leafL})`,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>{icon}</div><div><h2 style={{fontFamily:T.fontD,fontSize:17,fontWeight:700,color:T.leaf,margin:0,lineHeight:1.2}}>{title}</h2>{sub&&<p style={{fontSize:11,color:T.textL,margin:"2px 0 0"}}>{sub}</p>}</div></div>);
const Badge=memo(({bg,tc,children})=><span style={{background:bg||T.mist,borderRadius:20,padding:"4px 10px",fontSize:12,fontWeight:600,color:tc||T.leaf,display:"inline-flex",alignItems:"center",gap:3,whiteSpace:"nowrap"}}>{children}</span>);
const Tip=memo(({warn,children})=><div style={{background:warn?"rgba(210,80,30,.06)":"rgba(245,166,35,.08)",border:`1px solid ${warn?"rgba(210,80,30,.2)":"rgba(245,166,35,.22)"}`,borderRadius:10,padding:"11px 13px",fontSize:13,color:T.textM,lineHeight:1.6,marginTop:10}}>{children}</div>);
const Spinner=({size=18,color="#fff"})=><span style={{width:size,height:size,border:`2.5px solid rgba(255,255,255,.3)`,borderTop:`2.5px solid ${color}`,borderRadius:"50%",animation:"spin .8s linear infinite",display:"inline-block",flexShrink:0}}/>;
const SL=({children})=><div style={{fontSize:10,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",color:T.textL,marginBottom:8}}>{children}</div>;
const inputSt={border:"1.5px solid #d0e4c8",borderRadius:12,padding:"13px 14px",fontSize:16,fontFamily:T.font,background:"rgba(255,255,255,.9)",color:T.text,outline:"none",width:"100%",WebkitAppearance:"none"};
const selectSt={...inputSt,appearance:"none",WebkitAppearance:"none",backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%237a6355' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E")`,backgroundRepeat:"no-repeat",backgroundPosition:"right 14px center",paddingRight:36};

// ─── SUN BAR ──────────────────────────────────────────────────────────────────
const SunBar=memo(({solar})=>{
  const{sunHours,peakSun,rise,set,altitude,azimuth}=solar;
  const dayLen=(set&&rise)?set-rise:12;
  const q=sunHours>=6?{l:"Mükemmel",c:T.sun,e:"🌟"}:sunHours>=4?{l:"İyi",c:T.leafL,e:"✅"}:sunHours>=2?{l:"Orta",c:T.skyL,e:"⚠️"}:{l:"Yetersiz",c:"#aaa",e:"❌"};
  const now=new Date();const nowH=now.getHours()+now.getMinutes()/60;
  const nowPct=rise&&set&&altitude>0?Math.max(0,Math.min(100,(nowH-rise)/dayLen*100)):null;
  const ps=peakSun&&rise?Math.max(0,(peakSun.start-rise)/dayLen*100):0;
  const pw=peakSun?Math.min(100-ps,(peakSun.end-peakSun.start)/dayLen*100):0;
  return(
    <div>
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
        <span style={{fontSize:44}}>{altitude>0?(altitude>35?"🌞":"🌤️"):"🌙"}</span>
        <div>
          <div style={{fontFamily:T.fontD,fontSize:28,fontWeight:700,color:q.c,lineHeight:1}}>{sunHours} saat</div>
          <div style={{fontSize:13,color:T.textL,marginTop:3}}>{q.e} {q.l} · balkona direkt güneş</div>
        </div>
      </div>
      <div style={{height:14,borderRadius:10,background:"linear-gradient(90deg,#0d1b4a 0%,#1a3a8f 20%,#f5a623 42%,#ffd166 50%,#f5a623 58%,#1a3a8f 80%,#0d1b4a 100%)",position:"relative",marginBottom:8}}>
        {peakSun&&<div style={{position:"absolute",inset:"-2px 0",left:`${ps}%`,width:`${pw}%`,background:"rgba(107,191,89,.45)",border:"1.5px solid #6bbf59",borderRadius:10}}/>}
        {nowPct!==null&&<div style={{position:"absolute",top:"50%",left:`${nowPct}%`,transform:"translate(-50%,-50%)",width:20,height:20,background:"#ffd166",border:"3px solid #f5a623",borderRadius:"50%",boxShadow:"0 0 12px rgba(245,166,35,.9)"}}/>}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:T.textL,marginBottom:12}}>
        <span>🌅 {hhmm(rise)}</span>
        {peakSun&&<span style={{color:T.leafM,fontWeight:700}}>🌿 {hhmm(peakSun.start)}–{hhmm(peakSun.end)}</span>}
        <span>🌇 {hhmm(set)}</span>
      </div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
        <Badge bg="#fffbe6">☀️ {Math.round(altitude)}° yükseklik</Badge>
        <Badge bg="#edf3ff">🧭 {Math.round(azimuth)}° azimut</Badge>
        <Badge bg={q.c+"22"} tc={q.c}>{q.e} {q.l}</Badge>
      </div>
    </div>
  );
});

const WeatherWeek=memo(({weather})=>{
  if(!weather?.daily)return null;
  const{time,temperature_2m_max:tmax,temperature_2m_min:tmin,precipitation_sum:prec,sunshine_duration:sun,weathercode:wc}=weather.daily;
  const cur=weather.current;
  return(
    <div>
      {cur&&<div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
        <Badge bg="#fffbe6">🌡️ {Math.round(cur.temperature_2m)}°C</Badge>
        <Badge bg="#e8f4ff">💧 %{cur.relative_humidity_2m}</Badge>
        <Badge bg="#f0f0ff">💨 {Math.round(cur.windspeed_10m)}km/s</Badge>
        <Badge>{WX.emoji[cur.weathercode]||"🌤️"} {WX.name[cur.weathercode]||""}</Badge>
      </div>}
      <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:4,WebkitOverflowScrolling:"touch"}}>
        {time?.slice(0,7).map((d,i)=>{
          const isToday=i===0;const s=sun?Math.round(sun[i]/3600*10)/10:null;
          return(<div key={d} style={{background:isToday?"rgba(107,191,89,.14)":"rgba(255,255,255,.6)",border:isToday?`1.5px solid ${T.leafL}`:"1px solid rgba(200,220,200,.8)",borderRadius:12,padding:"10px 8px",textAlign:"center",minWidth:52,flexShrink:0}}>
            <div style={{fontSize:10,color:T.textL,fontWeight:700}}>{isToday?"Bugün":DAY_TR[new Date(d).getDay()]}</div>
            <div style={{fontSize:20,margin:"4px 0"}}>{WX.emoji[wc?.[i]??0]||"🌤️"}</div>
            <div style={{fontSize:13,fontWeight:700}}>{Math.round(tmax[i])}°</div>
            <div style={{fontSize:11,color:T.textL}}>{Math.round(tmin[i])}°</div>
            {prec[i]>0&&<div style={{fontSize:10,color:T.sky,marginTop:2}}>💧{prec[i]}</div>}
            {s!==null&&<div style={{fontSize:10,color:T.sun}}>☀️{s}s</div>}
          </div>);
        })}
      </div>
    </div>
  );
});

const PlantGrid=memo(({plants,onSave})=>(
  <div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:10,marginTop:10}}>
    {plants.map((p,i)=>(
      <div key={i} style={{background:p.renk||"#f0f8ee",borderRadius:14,padding:"14px 12px",border:"1px solid rgba(255,255,255,.85)",display:"flex",flexDirection:"column",alignItems:"center",textAlign:"center",gap:4}}>
        <span style={{fontSize:32}}>{p.emoji||"🌱"}</span>
        <span style={{fontSize:14,fontWeight:700,color:T.leaf}}>{p.isim}</span>
        <span style={{fontSize:11,color:T.textL}}>⏱ {p.hasat}</span>
        <span style={{fontSize:11}}>{p.zorluk==="Kolay"?"🟢":p.zorluk==="Orta"?"🟡":"🔴"} {p.zorluk}</span>
        <span style={{fontSize:11,color:T.textL,lineHeight:1.4,marginTop:2}}>{p.neden}</span>
        {onSave&&<button onClick={()=>onSave(p)} style={{marginTop:6,padding:"7px 14px",background:T.leaf,color:"#fff",border:"none",borderRadius:20,fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:T.font,width:"100%"}}>+ Takibe Al</button>}
      </div>
    ))}
  </div>
));

const PlantTracker=memo(({plants,onWater})=>{
  const today=new Date();
  const needsWater=plants.filter(p=>{if(!p.last_watered)return true;return(today-new Date(p.last_watered))/86400000>=(p.watering_days||2);});
  if(!plants.length)return null;
  return(
    <Card>
      <CardHeader icon="🪴" title="Bitki Takibi" sub={`${plants.length} bitki${needsWater.length>0?` · ${needsWater.length} sulama bekliyor`:""}`}/>
      {needsWater.length>0&&<div style={{background:"rgba(245,166,35,.1)",border:"1px solid rgba(245,166,35,.3)",borderRadius:10,padding:"10px 13px",marginBottom:10,fontSize:13,color:T.textM}}>
        💧 Sulama zamanı: {needsWater.map(p=>p.emoji+" "+p.name).join(", ")}
      </div>}
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {plants.map((p,i)=>{
          const daysSince=p.last_watered?Math.floor((today-new Date(p.last_watered))/86400000):null;
          const overdue=daysSince!==null&&daysSince>=(p.watering_days||2);
          return(
            <div key={p.id||i} style={{display:"flex",alignItems:"center",gap:12,padding:"12px",background:overdue?"rgba(245,166,35,.08)":"rgba(255,255,255,.6)",borderRadius:12,border:`1px solid ${overdue?"rgba(245,166,35,.3)":"#e8f0e0"}`}}>
              <span style={{fontSize:28,flexShrink:0}}>{p.emoji||"🌱"}</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:14,fontWeight:600,color:T.text}}>{p.name}</div>
                <div style={{fontSize:12,color:T.textL}}>{daysSince===null?"Henüz sulanmadı":daysSince===0?"Bugün sulandı":`${daysSince} gün önce`}{overdue?" 🚨":""}</div>
              </div>
              <button onClick={()=>onWater(p)} style={{padding:"12px 16px",background:overdue?T.sun:"#e8f8e8",border:`1.5px solid ${overdue?"#e8a020":"#b8ddb8"}`,borderRadius:10,fontSize:16,fontWeight:700,color:overdue?"#fff":T.leaf,cursor:"pointer",fontFamily:T.font,flexShrink:0}}>
                💧
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
});

const BottomNav=memo(({tab,setTab,unread})=>{
  const items=[{id:"home",icon:"🏠",label:"Ana Sayfa"},{id:"analyze",icon:"🔍",label:"Analiz"},{id:"plants",icon:"🪴",label:"Bitkiler",badge:unread}];
  return(
    <div style={{position:"fixed",bottom:0,left:0,right:0,background:"rgba(255,255,255,.95)",backdropFilter:"blur(20px)",borderTop:"1px solid rgba(200,220,200,.6)",display:"flex",zIndex:200,paddingBottom:"env(safe-area-inset-bottom,8px)"}}>
      {items.map(it=>(
        <button key={it.id} onClick={()=>setTab(it.id)} style={{flex:1,padding:"10px 0 8px",background:"none",border:"none",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:3,position:"relative",fontFamily:T.font}}>
          <span style={{fontSize:24,lineHeight:1}}>{it.icon}</span>
          <span style={{fontSize:10,fontWeight:tab===it.id?700:500,color:tab===it.id?T.leaf:T.textL}}>{it.label}</span>
          {tab===it.id&&<div style={{position:"absolute",top:0,left:"50%",transform:"translateX(-50%)",width:28,height:3,background:T.leafL,borderRadius:"0 0 3px 3px"}}/>}
          {it.badge>0&&<div style={{position:"absolute",top:6,right:"calc(50% - 18px)",background:T.sun,color:"#fff",borderRadius:10,fontSize:9,fontWeight:700,padding:"1px 5px"}}>{it.badge}</div>}
        </button>
      ))}
    </div>
  );
});

// ─── MAIN ─────────────────────────────────────────────────────────────────────
export default function App(){
  const[tab,setTab]=useState("home");
  const[image,setImage]=useState(null);
  const[imgB64,setImgB64]=useState(null);
  const[drag,setDrag]=useState(false);
  const[city,setCity]=useState("");
  const[dir,setDir]=useState("Güney");
  const[floor,setFloor]=useState("4-7. kat");
  const[size,setSize]=useState("Küçük 2-4m²");
  const[loading,setLoading]=useState(false);
  const[step,setStep]=useState("");
  const[result,setResult]=useState(null);
  const[error,setError]=useState(null);
  const[geo,setGeo]=useState(null);
  const[weather,setWeather]=useState(null);
  const[gpsLoading,setGpsLoading]=useState(false);
  const[trackedPlants,setTrackedPlants]=useState([]);
  const fileRef=useRef();

  const compressImage=useCallback((file)=>new Promise(resolve=>{
    const reader=new FileReader();
    reader.onload=e=>{const img=new Image();img.onload=()=>{const canvas=document.createElement("canvas");const MAX=1024;let w=img.width,h=img.height;if(w>MAX||h>MAX){if(w>h){h=h*MAX/w;w=MAX;}else{w=w*MAX/h;h=MAX;}}canvas.width=w;canvas.height=h;canvas.getContext("2d").drawImage(img,0,0,w,h);resolve({preview:canvas.toDataURL("image/jpeg",.82),b64:canvas.toDataURL("image/jpeg",.82).split(",")[1]});};img.src=e.target.result;};reader.readAsDataURL(file);
  }),[]);

  const handleFile=useCallback(async(file)=>{if(!file||!file.type.startsWith("image/"))return;const{preview,b64}=await compressImage(file);setImage(preview);setImgB64(b64);},[compressImage]);

  const getGPS=useCallback(()=>{
    if(!navigator.geolocation)return setError("GPS desteklenmiyor.");
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async({coords:{latitude:lat,longitude:lon}})=>{setGeo({lat,lon,source:"gps"});setCity("");setWeather(await fetchWeather(lat,lon));setGpsLoading(false);},
      ()=>{setGpsLoading(false);setError("GPS izni verilmedi.");},{timeout:8000,enableHighAccuracy:true}
    );
  },[]);

  const waterPlant=useCallback((plant)=>{
    setTrackedPlants(prev=>prev.map(p=>p.id===plant.id?{...p,last_watered:new Date().toISOString()}:p));
  },[]);

  const trackPlant=useCallback((plant)=>{
    setTrackedPlants(prev=>[{...plant,id:Date.now(),name:plant.isim,last_watered:null,watering_days:2},...prev]);
  },[]);

  const analyze=useCallback(async()=>{
    if(!city.trim()&&!geo){setError("Şehir adı girin veya GPS kullanın.");return;}
    setError(null);setLoading(true);setResult(null);

    setStep("Konum belirleniyor...");
    let coords=geo;
    if(!coords){setStep("Şehir aranıyor...");coords=await geocodeCity(city);if(!coords){setError("Şehir bulunamadı.");setLoading(false);return;}setGeo(coords);}

    setStep("Hava durumu alınıyor...");
    const wx=weather||await fetchWeather(coords.lat,coords.lon);
    if(wx&&!weather)setWeather(wx);

    setStep("Güneş hesaplanıyor...");
    const solar=calcSolarData(coords.lat,coords.lon,dir,new Date());
    const season=SEASONS[new Date().getMonth()];

    setStep("Bitkiler seçiliyor...");
    await new Promise(r=>setTimeout(r,400)); // UX için kısa bekleme
    const plants=getPlantRecommendations(solar.sunHours,dir,season,wx);
    const report=generateReport(solar.sunHours,dir,floor,size,season,wx,solar.peakSun,solar.rise,solar.set);

    setResult({...report,plants,_geo:coords,_solar:solar,_season:season});
    setLoading(false);setStep("");
    setTab("analyze");
  },[city,geo,weather,dir,floor,size]);

  const needsWaterCount=trackedPlants.filter(p=>{if(!p.last_watered)return true;return(new Date()-new Date(p.last_watered))/86400000>=(p.watering_days||2);}).length;

  const HomePage=()=>(
    <div>
      <div style={{textAlign:"center",padding:"32px 0 24px"}}>
        <div style={{display:"inline-flex",alignItems:"center",gap:6,background:T.leafL,color:"#fff",fontSize:11,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",padding:"5px 14px",borderRadius:20,marginBottom:14}}>🛰️ NOAA · Gerçek Hava · Ücretsiz</div>
        <h1 style={{fontFamily:T.fontD,fontSize:"clamp(26px,7vw,42px)",fontWeight:700,lineHeight:1.15,color:T.leaf,marginBottom:10}}>Balkon Tarım<br/>Asistanı</h1>
        <p style={{fontSize:15,color:T.textM,lineHeight:1.65,maxWidth:320,margin:"0 auto 24px"}}>GPS konumunuzdan güneş açısını hesaplar, mevsim ve yöne göre en uygun bitkileri önerir.</p>
        <button onClick={()=>setTab("analyze")} style={{padding:"16px 36px",background:`linear-gradient(135deg,${T.leaf},${T.leafL})`,color:"#fff",border:"none",borderRadius:16,fontSize:17,fontWeight:700,cursor:"pointer",fontFamily:T.font,boxShadow:"0 4px 20px rgba(45,90,39,.3)"}}>🌱 Hemen Analiz Et</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
        {[{icon:"☀️",title:"NOAA Güneş",desc:"NASA algoritması ile tam güneş analizi"},{icon:"🌡️",title:"Canlı Hava",desc:"Gerçek zamanlı hava verisi"},{icon:"🌿",title:"18 Bitki",desc:"Güneş ve mevsime göre öneri"},{icon:"🪴",title:"Sulama Takibi",desc:"Bitki takibi ve hatırlatma"},].map(f=>(
          <Card key={f.icon} style={{marginBottom:0,textAlign:"center",padding:"16px 12px"}}>
            <div style={{fontSize:28,marginBottom:6}}>{f.icon}</div>
            <div style={{fontSize:13,fontWeight:700,color:T.leaf,marginBottom:4}}>{f.title}</div>
            <div style={{fontSize:11,color:T.textL,lineHeight:1.4}}>{f.desc}</div>
          </Card>
        ))}
      </div>
      {result&&<Card style={{background:`linear-gradient(135deg,${T.leaf},${T.leafM})`,border:"none"}}>
        <div style={{color:"#fff"}}>
          <div style={{fontSize:10,opacity:.75,letterSpacing:"0.1em",textTransform:"uppercase",marginBottom:6}}>Son Analiz</div>
          <div style={{fontFamily:T.fontD,fontSize:16,lineHeight:1.5,marginBottom:10}}>{result.skorOzeti}</div>
          <button onClick={()=>setTab("analyze")} style={{padding:"10px 20px",background:"rgba(255,255,255,.2)",color:"#fff",border:"1px solid rgba(255,255,255,.4)",borderRadius:10,fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:T.font}}>Sonuçları Gör →</button>
        </div>
      </Card>}
    </div>
  );

  const AnalyzePage=()=>(
    <div>
      <h2 style={{fontFamily:T.fontD,fontSize:22,color:T.leaf,margin:"20px 0 16px"}}>Balkon Analizi</h2>
      <Card>
        <SL>📸 Balkon Fotoğrafı (isteğe bağlı)</SL>
        <div onClick={()=>!image&&fileRef.current.click()} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)}
          onDrop={e=>{e.preventDefault();setDrag(false);handleFile(e.dataTransfer.files[0]);}}
          style={{border:`2px dashed ${drag?T.leafL:image?T.leafM:"#c0d8b8"}`,borderRadius:12,padding:image?0:"28px 16px",textAlign:"center",cursor:"pointer",background:"rgba(255,255,255,.5)",overflow:"hidden",position:"relative",minHeight:image?"auto":100,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
          {image?(<><img src={image} alt="" style={{width:"100%",maxHeight:200,objectFit:"cover",display:"block",borderRadius:10}}/><button onClick={e=>{e.stopPropagation();setImage(null);setImgB64(null);}} style={{position:"absolute",top:9,right:9,background:"rgba(0,0,0,.6)",color:"#fff",border:"none",borderRadius:20,width:32,height:32,fontSize:16,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button></>):(<><div style={{fontSize:32,marginBottom:6}}>📷</div><div style={{fontSize:14,fontWeight:600,color:T.textM}}>Fotoğraf ekle</div><div style={{fontSize:12,color:T.textL,marginTop:3}}>Dokun veya sürükle</div></>)}
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={e=>handleFile(e.target.files[0])}/>
      </Card>

      <Card>
        <SL>📍 Konum</SL>
        <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:10,marginBottom:12}}>
          <input style={inputSt} placeholder="Şehir adı..." value={city} onChange={e=>{setCity(e.target.value);setGeo(null);setWeather(null);}} onKeyDown={e=>e.key==="Enter"&&analyze()}/>
          <button onClick={getGPS} disabled={gpsLoading} style={{padding:"13px 16px",background:geo?.source==="gps"?T.leaf:"#f2faf0",border:`1.5px solid ${geo?.source==="gps"?T.leaf:"#c0d8b8"}`,borderRadius:12,fontSize:14,fontWeight:700,color:geo?.source==="gps"?"#fff":T.textM,cursor:"pointer",fontFamily:T.font,minWidth:56}}>
            {gpsLoading?<Spinner color={T.leafM} size={16}/>:geo?.source==="gps"?"📡✓":"📡"}
          </button>
        </div>
        {geo&&<div style={{background:"rgba(74,140,66,.07)",borderRadius:10,padding:"9px 12px",fontSize:12,color:T.textM,marginBottom:12}}>📍 {geo.lat.toFixed(4)}, {geo.lon.toFixed(4)}{weather?.current&&` · 🌡️${Math.round(weather.current.temperature_2m)}°C`}</div>}
        <SL>🏗️ Balkon Özellikleri</SL>
        <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:12}}>
          <select style={selectSt} value={dir} onChange={e=>setDir(e.target.value)}>{DIRS.map(d=><option key={d}>{d}</option>)}</select>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <select style={selectSt} value={floor} onChange={e=>setFloor(e.target.value)}>{FLOORS.map(f=><option key={f}>{f}</option>)}</select>
            <select style={selectSt} value={size} onChange={e=>setSize(e.target.value)}>{SIZES.map(s=><option key={s}>{s}</option>)}</select>
          </div>
        </div>
        {error&&<div style={{background:"#fff5f5",border:"1px solid #fecaca",borderRadius:10,padding:"12px",fontSize:14,color:T.red,marginBottom:12}}>⚠️ {error}</div>}
        {loading&&<div style={{background:"rgba(107,191,89,.08)",borderRadius:10,padding:"12px",fontSize:13,color:T.leaf,marginBottom:12,display:"flex",alignItems:"center",gap:8}}><Spinner color={T.leafM} size={16}/>{step}</div>}
        <button onClick={analyze} disabled={loading} style={{width:"100%",padding:"16px",background:loading?"#a8c8a0":`linear-gradient(135deg,${T.leaf},${T.leafL})`,color:"#fff",border:"none",borderRadius:14,fontSize:16,fontWeight:700,cursor:loading?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10,fontFamily:T.font,boxShadow:loading?"none":"0 4px 16px rgba(45,90,39,.28)"}}>
          {loading?<><Spinner/>{step}</>:"🌱 Analiz Et"}
        </button>
      </Card>

      {result&&(<>
        <div style={{background:`linear-gradient(135deg,${T.leaf},${T.leafM})`,borderRadius:16,padding:"18px 16px",marginBottom:12,color:"#fff"}}>
          <div style={{fontSize:10,opacity:.75,letterSpacing:"0.1em",textTransform:"uppercase",marginBottom:5}}>Değerlendirme · {result._season}</div>
          <div style={{fontFamily:T.fontD,fontSize:17,lineHeight:1.5}}>{result.skorOzeti}</div>
        </div>
        {result._solar&&<Card><CardHeader icon="☀️" iconBg={`linear-gradient(135deg,${T.sun},${T.sunL})`} title="Güneş Analizi" sub={`NOAA · ${dir} · ${new Date().toLocaleDateString("tr-TR")}`}/><SunBar solar={result._solar}/></Card>}
        {weather&&<Card><CardHeader icon="⛅" iconBg={`linear-gradient(135deg,${T.sky},${T.skyL})`} title="Hava Durumu" sub="Open-Meteo · Gerçek zamanlı"/><WeatherWeek weather={weather}/></Card>}
        {result.iklimOzeti&&<Card><CardHeader icon="🌿" title="Mikro-İklim Analizi"/><p style={{fontSize:14,color:T.textM,lineHeight:1.75,margin:0}}>{result.iklimOzeti}</p></Card>}
        {result.plants?.length>0&&<Card><CardHeader icon="🌱" title="Önerilen Bitkiler" sub={`${result.plants.length} bitki · güneş ve mevsime göre`}/><PlantGrid plants={result.plants} onSave={trackPlant}/></Card>}
        {result.sulama&&<Card>
          <CardHeader icon="📅" iconBg={`linear-gradient(135deg,${T.sky},${T.skyL})`} title="Bakım Rehberi"/>
          <SL>💧 Sulama</SL><p style={{fontSize:14,color:T.textM,margin:"0 0 14px",lineHeight:1.7}}>{result.sulama}</p>
          <SL>🪴 Toprak & Saksı</SL><p style={{fontSize:14,color:T.textM,margin:0,lineHeight:1.7}}>{result.toprak}</p>
          {result.dikkat&&<Tip warn>⚠️ <strong>Dikkat:</strong> {result.dikkat}</Tip>}
        </Card>}
      </>)}
    </div>
  );

  const PlantsPage=()=>(
    <div>
      <h2 style={{fontFamily:T.fontD,fontSize:22,color:T.leaf,margin:"20px 0 16px"}}>Bitkilerim</h2>
      {trackedPlants.length===0?(
        <Card style={{textAlign:"center",padding:"36px 16px"}}>
          <div style={{fontSize:48,marginBottom:12}}>🌱</div>
          <div style={{fontSize:16,fontWeight:700,color:T.leaf,marginBottom:8}}>Henüz bitki yok</div>
          <div style={{fontSize:14,color:T.textM,marginBottom:16,lineHeight:1.5}}>Analiz yap ve önerilen bitkilerden takibe al.</div>
          <button onClick={()=>setTab("analyze")} style={{padding:"12px 24px",background:`linear-gradient(135deg,${T.leaf},${T.leafL})`,color:"#fff",border:"none",borderRadius:12,fontSize:14,fontWeight:700,cursor:"pointer",fontFamily:T.font}}>Analiz Yap</button>
        </Card>
      ):<PlantTracker plants={trackedPlants} onWater={waterPlant}/>}
    </div>
  );

  return(
    <div style={{minHeight:"100vh",background:T.bg,fontFamily:T.font,color:T.text}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
        input,select,button{-webkit-tap-highlight-color:transparent;font-family:inherit;}
        input:focus,select:focus{border-color:#4a8c42!important;box-shadow:0 0 0 3px rgba(74,140,66,.15)!important;outline:none;}
        ::-webkit-scrollbar{width:4px;height:4px;} ::-webkit-scrollbar-thumb{background:#c8d8c0;border-radius:10px;}
      `}</style>

      {/* Top Bar */}
      <div style={{position:"sticky",top:0,zIndex:100,background:"rgba(245,240,232,.93)",backdropFilter:"blur(16px)",borderBottom:"1px solid rgba(200,220,200,.5)",padding:"12px 16px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:22}}>🌱</span>
          <span style={{fontFamily:T.fontD,fontSize:16,fontWeight:700,color:T.leaf}}>Balkon Tarım</span>
        </div>
        <span style={{fontSize:11,background:T.mist,padding:"4px 10px",borderRadius:20,color:T.leafM,fontWeight:600}}>🛰️ Ücretsiz</span>
      </div>

      <div style={{maxWidth:520,margin:"0 auto",padding:"0 14px 88px",animation:"fadeUp .3s ease"}}>
        {tab==="home"&&<HomePage/>}
        {tab==="analyze"&&<AnalyzePage/>}
        {tab==="plants"&&<PlantsPage/>}
      </div>

      <BottomNav tab={tab} setTab={setTab} unread={needsWaterCount}/>
    </div>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { Soldier, Objective, KillFeedEntry, SoldierClass, Team } from '../types';
import { 
  playerShoot, 
  playerReload, 
  cyclePlayerWeapon, 
  playerThrowGrenade, 
  togglePlayerAds, 
  playerCrouchToggle, 
  playerProneToggle,
  playerJump,
  playerSprintToggle,
  MAP_SIZE
} from '../gameEngine';
import { 
  Shield, Heart, Crosshair, RefreshCw, Bomb, 
  Footprints, Info, Sparkles, Zap, ArrowUp, RotateCw, AlignCenter, Swords, Flame
} from 'lucide-react';

interface HUDProps {
  player: Soldier;
  soldiers: Soldier[];
  objectives: Objective[];
  killFeed: KillFeedEntry[];
  weather: string;
  isAds?: boolean;
  fps?: number;
  onExitGame: () => void;
  onMobileJoystickMove: (angle: number, strength: number) => void;
  onMobileLookMove: (deltaX: number, deltaY: number) => void;
}

export default function HUD({
  player,
  soldiers,
  objectives,
  killFeed,
  weather,
  isAds = false,
  fps = 60,
  onExitGame,
  onMobileJoystickMove,
  onMobileLookMove,
}: HUDProps) {
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [forceMobileDisplay, setForceMobileDisplay] = useState(true); // default true so users can run it instantly!
  const [touchDevice, setTouchDevice] = useState(false);
  const [tickerAllies, setTickerAllies] = useState(150);
  const [tickerEnemies, setTickerEnemies] = useState(150);

  // Joystick reference elements
  const joystickRef = useRef<HTMLDivElement>(null);
  
  // Joystick internal tracking states
  const joystickCenter = useRef({ x: 0, y: 0 });
  const [joystickOffset, setJoystickOffset] = useState({ x: 0, y: 0 });
  const isJoystickActive = useRef(false);

  // Look tracking variables
  const lastTouch = useRef({ x: 0, y: 0 });
  const isLookingActive = useRef(false);

  // Autodetect touch capabilities
  useEffect(() => {
    const checkTouch = () => {
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setTouchDevice(isTouch);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  // Update conquest tickets based on objective controls (conquest ticker)
  useEffect(() => {
    const ticketInterval = setInterval(() => {
      let alliesControl = 0;
      let enemiesControl = 0;

      objectives.forEach((obj) => {
        if (obj.controllingTeam === 'Allies') alliesControl++;
        if (obj.controllingTeam === 'Enemies') enemiesControl++;
      });

      setTickerAllies(prev => Math.max(0, prev - (enemiesControl * 0.4)));
      setTickerEnemies(prev => Math.max(0, prev - (alliesControl * 0.4)));
    }, 1800);

    return () => clearInterval(ticketInterval);
  }, [objectives]);

  // Tab key scoreboard listener
  useEffect(() => {
    const handleScoreKeys = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      }
    };
    const handleScoreUp = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        setShowScoreboard(false);
      }
    };
    window.addEventListener('keydown', handleScoreKeys);
    window.addEventListener('keyup', handleScoreUp);
    return () => {
      window.removeEventListener('keydown', handleScoreKeys);
      window.removeEventListener('keyup', handleScoreUp);
    };
  }, []);

  // Left Joystick touch handlers
  const handleJoystickStart = (e: React.TouchEvent | React.MouseEvent) => {
    if (!joystickRef.current) return;
    isJoystickActive.current = true;
    const rect = joystickRef.current.getBoundingClientRect();
    joystickCenter.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    updateJoystickPosition(clientX, clientY);
  };

  const handleJoystickMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isJoystickActive.current) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    updateJoystickPosition(clientX, clientY);
    if ('touches' in e) e.preventDefault();
  };

  const handleJoystickEnd = () => {
    isJoystickActive.current = false;
    setJoystickOffset({ x: 0, y: 0 });
    onMobileJoystickMove(0, 0); // Stop movement
  };

  const updateJoystickPosition = (cx: number, cy: number) => {
    const dx = cx - joystickCenter.current.x;
    const dy = cy - joystickCenter.current.y;
    const distance = Math.hypot(dx, dy);
    
    const maxDist = 60; // Capped radius (increased for larger joystick)
    const angle = Math.atan2(dy, dx);
    const strength = Math.min(1.0, distance / maxDist);

    const clampedX = Math.cos(angle) * strength * maxDist;
    const clampedY = Math.sin(angle) * strength * maxDist;

    setJoystickOffset({ x: clampedX, y: clampedY });
    onMobileJoystickMove(angle, strength); // Send angles to game loop
  };

  // Dedicated Lookpad Drag triggers
  const handleLookStart = (e: React.TouchEvent | React.MouseEvent) => {
    isLookingActive.current = true;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    lastTouch.current = { x: clientX, y: clientY };
  };

  const handleLookMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isLookingActive.current) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const dx = clientX - lastTouch.current.x;
    const dy = clientY - lastTouch.current.y;
    
    lastTouch.current = { x: clientX, y: clientY };

    // continuous aiming callback
    const scale = 0.007; // speed multiplier
    onMobileLookMove(dx * scale, dy * scale);
  };

  const handleLookEnd = () => {
    isLookingActive.current = false;
  };

  const activeWeapon = player.activeWeaponIndex === 0 ? player.primaryWeapon : player.secondaryWeapon;
  const isSniper = activeWeapon.type === 'sniper_rifle';
  const isLowHealth = player.health < 35;
  const showMobileControls = touchDevice || forceMobileDisplay;

  return (
    <div className="absolute inset-0 pointer-events-none select-none font-sans flex flex-col justify-between p-3 md:p-4 z-40" dir="rtl">
      
      {/* الوهج الأحمر عند انخفاض طاقة المقاومة والصحة */}
      {isLowHealth && (
        <div className="absolute inset-0 border-[6px] md:border-[12px] border-red-600/40 pointer-events-none animate-pulse flex justify-center items-center">
          <div className="absolute inset-0 bg-red-950/20 mix-blend-multiply" />
          <div className="text-red-400 font-mono font-black text-[10px] md:text-sm bg-[#141212]/80 backdrop-blur-md px-4 py-2 border border-red-500/20 rounded-full z-10 shadow-2xl animate-bounce">
            ⚠️ المقاومة منخفضة جداً - ابحث عن ساتر فوراً!
          </div>
        </div>
      )}

      {/* الشريط العلوي: النقاط، الأهداف، التحكم الزجاجي */}
      <section className="w-full flex flex-col md:flex-row justify-between items-start gap-2 pointer-events-auto">
        
        {/* المجموعات والبطاقات الميدانية */}
        <div className="flex flex-col gap-1.5 bg-[#1a1815]/50 backdrop-blur-md border border-white/10 p-3 rounded-2xl max-w-xs shadow-2xl w-full md:w-64">
          <div className="flex justify-between items-center text-xs font-mono tracking-wider" dir="ltr">
            <span className="text-cyan-400 font-bold uppercase tracking-widest text-[9px] font-sans">الحلفاء (ALLIES)</span>
            <span className="text-white text-lg font-black italic">{Math.round(tickerAllies)}</span>
            <span className="text-white/20 font-bold">/</span>
            <span className="text-red-400 font-bold uppercase tracking-widest text-[9px] font-sans">الألمان (KAISER)</span>
            <span className="text-white text-lg font-black italic">{Math.round(tickerEnemies)}</span>
          </div>

          <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden flex gap-0.5 border border-white/5">
            <div 
              className="bg-cyan-400 h-full transition-all duration-300 rounded-full" 
              style={{ width: `${(tickerAllies / 150) * 100}%` }}
            />
            <div 
              className="bg-red-500 h-full transition-all duration-300 mr-auto rounded-full" 
              style={{ width: `${(tickerEnemies / 150) * 100}%` }}
            />
          </div>

          {/* حالة الأهداف والنقاط الفاصلة */}
          <div className="grid grid-cols-3 gap-1.5 mt-1">
            {objectives.map((obj) => {
              const activeTheme = 
                obj.controllingTeam === 'Allies' 
                  ? 'bg-cyan-500/35 text-cyan-300 border-cyan-400/20 shadow-lg shadow-cyan-500/10' 
                  : obj.controllingTeam === 'Enemies' 
                    ? 'bg-red-500/35 text-red-300 border-red-400/20 shadow-lg shadow-red-500/10' 
                    : 'bg-white/5 text-white/55 border-white/5';
              return (
                <div 
                  key={obj.id} 
                  className={`px-1.5 py-1 rounded-xl border font-black text-center text-[10px] flex flex-col justify-center items-center shadow-md backdrop-blur-sm ${activeTheme}`}
                  title={`${obj.name}: ${obj.description}`}
                >
                  <span className="font-sans font-black">{obj.id}</span>
                  <div className="text-[8px] font-mono mt-0.5 scale-90">
                    {Math.abs(Math.round(obj.captureProgress))}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* زر التبديل لواجهة اللمس والأزرار الميدانية */}
        <div className="self-center flex flex-wrap justify-center items-center gap-2">
          <div className="bg-[#1a1815]/50 border border-white/10 backdrop-blur-md px-3 py-1.5 rounded-full flex items-center gap-2 text-[10.5px] text-white/80 font-sans">
            <input 
              type="checkbox" 
              id="force_mobile_controls" 
              checked={forceMobileDisplay}
              onChange={(e) => setForceMobileDisplay(e.target.checked)}
              className="rounded bg-black/60 border-white/20 text-cyan-400 focus:ring-0 cursor-pointer w-4 h-4 ml-1"
            />
            <label htmlFor="force_mobile_controls" className="cursor-pointer font-bold select-none text-white/95">
              📱 تفعيل واجهة أزرار اللمس والتحكم الزجاجية
            </label>
          </div>

          {/* عداد الفريمات المتقدم (FPS Counter) */}
          <div className="bg-black/60 border border-emerald-500/30 px-3 py-1.5 rounded-full flex items-center gap-1.5 text-[10px] text-white font-mono shadow-md backdrop-blur-md select-none">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse mr-0.5" />
            <span className="text-white/50 font-sans">معدل الفريمات:</span>
            <span className="text-emerald-400 font-bold">{fps}</span>
            <span className="text-cyan-400 font-sans font-black">FPS</span>
          </div>
        </div>

        {/* أزرار الإعدادات والانسحاب */}
        <div className="flex gap-1.5 self-stretch justify-end items-start md:self-auto">
          <button
            onClick={() => setShowScoreboard(prev => !prev)}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/15 border border-white/10 backdrop-blur-md rounded-full text-white transition text-[10px] tracking-wider font-extrabold cursor-pointer flex items-center gap-1 shrink-0"
          >
            📊 {showScoreboard ? 'إغلاق لوحة النتائج' : 'عرض لوحة النتائج'}
          </button>
          
          <button
            onClick={onExitGame}
            className="px-3.5 py-2 bg-red-600/30 hover:bg-red-500/40 border border-red-500/20 backdrop-blur-md rounded-full text-red-100 transition text-[10px] tracking-wider font-extrabold cursor-pointer shrink-0"
          >
            🚪 معسكر الانسحاب
          </button>
        </div>
      </section>

      {/* المنتصف: البرقيات والاتصالات، الرادار العسكري، مؤشر التصويب */}
      <section className="relative flex-1 flex flex-col md:flex-row justify-between items-stretch w-full my-3">
        
        {/* برقيات خطوط المواجهة والقتلى */}
        <div className="self-start flex flex-col gap-1.5 bg-[#1a1815]/40 border border-white/10 p-3 rounded-2xl max-w-sm backdrop-blur-md shadow-2xl text-right">
          <div className="text-[9px] font-sans tracking-widest text-[#a39a8c] uppercase border-b border-white/5 pb-1 mb-1 font-bold">
            ⚔️ برقيات الاتصالات الحربية واللاسلكي
          </div>
          {killFeed.length === 0 ? (
            <div className="text-[10px] text-[#a39a8c]/50 tracking-wide italic leading-normal font-sans">مرابطة قوات الدفاع وتأمين خط غزة وجرش...</div>
          ) : (
            killFeed.map((kf) => {
              // ترجمة أسماء الأسلحة لواقعية قصوى
              let wepTranslate = kf.weaponName;
              if (wepTranslate.includes('Pistol') || wepTranslate.includes('Colt')) wepTranslate = 'مسدس Colt 1911';
              else if (wepTranslate.includes('Rifle') || wepTranslate.includes('M1907')) wepTranslate = 'بندقية M1907 تكتيكية';
              else if (wepTranslate.includes('Gewehr')) wepTranslate = 'بندقية القنص Gewehr 98';
              else if (wepTranslate.includes('MP18')) wepTranslate = 'رشاش MP18 السريع';
              else if (wepTranslate.includes('Lewis')) wepTranslate = 'رشاش لويس Lewis الثقيل';
              else if (wepTranslate.includes('Grenade')) wepTranslate = 'قنبلة يدوية هجومية Z23';

              return (
                <div key={kf.id} className="text-[10px] leading-tight flex items-center justify-start gap-1.5 py-0.5 border-b border-white/5 select-none text-white/85" dir="rtl">
                  <span className={kf.killerTeam === 'Allies' ? 'text-cyan-400 font-bold' : 'text-red-400 font-bold'}>
                    {kf.killerName}
                  </span>
                  <span className="text-white/40 text-[8px] px-1 py-0.25 bg-white/5 border border-white/5 rounded font-bold font-sans">
                    {wepTranslate}
                  </span>
                  <span className={kf.victimTeam === 'Allies' ? 'text-cyan-300' : 'text-red-300'}>
                    {kf.victimName}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* واجهة التصويب والتوجيه المتقدمة (ADS Scope Overlays) */}
        {isAds && (
          <div className="absolute inset-0 flex justify-center items-center pointer-events-none z-30 transition-all duration-300">
            {/* غطاء رؤية النفق الجانبي (Cinematic Tunnel Vision Vignette) */}
            <div className="absolute inset-0 bg-transparent pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, transparent 30%, rgba(5,4,3,0.85) 85%)' }} />

            {isSniper ? (
              // 1. منظار القناص التكتيكي العسكري الاحترافي (Military Sniper Scope)
              <div className="w-[75vh] h-[75vh] max-w-[90vw] max-h-[90vw] rounded-full border-[35px] border-black/95 relative shadow-inner flex justify-center items-center overflow-hidden bg-black/5">
                {/* خط كونتور الزجاج اللامع */}
                <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/5 via-transparent to-white/10 pointer-events-none" />
                <div className="absolute inset-3 border border-white/10 rounded-full" />
                <div className="absolute inset-10 border border-dashed border-white/5 rounded-full" />
                
                {/* خط الشعر العمودي المزدوج */}
                <div className="absolute top-0 bottom-0 left-1/2 w-[1.5px] bg-red-500/80 transform -translate-x-1/2 z-10" />
                <div className="absolute left-0 right-0 top-1/2 h-[1.5px] bg-red-500/80 transform -translate-y-1/2 z-10" />
                
                {/* مقياس الزوايا الرأسي والخطوط المدرجة (Mil-Dot Reticle) */}
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col justify-between items-center h-48 w-6 pointer-events-none">
                  <div className="w-2.5 h-[1.5px] bg-white/60" />
                  <div className="w-1.5 h-[1.5px] bg-white/60" />
                  <div className="w-2.5 h-[1.5px] bg-white/60" />
                  <div className="w-1.5 h-[1.5px] bg-white/60" />
                  <div className="text-[7px] text-red-400 font-mono scale-90 select-none">-10-</div>
                  <div className="w-1.5 h-[1.5px] bg-white/60" />
                  <div className="w-2.5 h-[1.5px] bg-white/60" />
                  <div className="w-1.5 h-[1.5px] bg-white/60" />
                  <div className="w-2.5 h-[1.5px] bg-white/60" />
                </div>
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex justify-between items-center w-48 h-6 pointer-events-none">
                  <div className="h-2.5 w-[1.5px] bg-white/60" />
                  <div className="h-1.5 w-[1.5px] bg-white/60" />
                  <div className="h-2.5 w-[1.5px] bg-white/60" />
                  <div className="h-1.5 w-[1.5px] bg-white/60" />
                  <div className="text-[7.5px] text-red-400 font-mono scale-90 select-none">ADS</div>
                  <div className="h-1.5 w-[1.5px] bg-white/60" />
                  <div className="h-2.5 w-[1.5px] bg-white/60" />
                  <div className="h-1.5 w-[1.5px] bg-white/60" />
                  <div className="h-2.5 w-[1.5px] bg-white/60" />
                </div>

                {/* نقطة التصويب الحمراء المضيئة بالمنتصف */}
                <div className="absolute w-2 h-2 bg-red-600 rounded-full shadow-[0_0_10px_#ef4444] z-20" />
                
                {/* علامات مخصصة لتقدير المسافات */}
                <div className="absolute right-12 top-1/2 -translate-y-1/2 text-[8px] text-cyan-400 font-mono tracking-widest bg-black/60 px-1.5 py-0.5 rounded border border-cyan-500/10 scale-90 z-10 select-none">
                  RANGE: DYNAMIC M
                </div>
                <div className="absolute left-12 top-1/2 -translate-y-1/2 text-[8px] text-white/50 font-mono tracking-wider scale-90 z-10 select-none">
                  WINDAGE: 0.0
                </div>

                {/* حجب كامل للأركان الجانبية لإبراز Scope */}
                <div className="fixed inset-y-0 left-0 bg-[#020202]/95" style={{ right: "calc(50% + 37.5vh)" }} />
                <div className="fixed inset-y-0 right-0 bg-[#020202]/95" style={{ left: "calc(50% + 37.5vh)" }} />
              </div>
            ) : (
              // 2. منظار الهولوغراف الرد دوت السريع للأسلحة الأخرى (Neon Red-Dot / Holographic Reflex Sight)
              <div className="w-52 h-52 rounded-full border-[1.5px] border-cyan-500/25 relative flex justify-center items-center backdrop-blur-[0.5px]">
                {/* مؤشر العدسة الخارجية */}
                <div className="absolute inset-1 border-[1px] border-dashed border-cyan-500/10 rounded-full animate-pulse" />
                
                {/* حلقة التوجيه الهولوجرامية */}
                <div className="absolute w-14 h-14 rounded-full border-2 border-red-500/40 flex justify-center items-center shadow-[0_0_8px_rgba(239,68,68,0.2)]">
                  {/* أربع شرط تفتيت هولد */}
                  <div className="absolute top-0 w-2.5 h-0.5 bg-red-500/80" />
                  <div className="absolute bottom-0 w-2.5 h-0.5 bg-red-500/80" />
                  <div className="absolute left-0 w-0.5 h-2.5 bg-red-500/80" />
                  <div className="absolute right-0 w-0.5 h-2.5 bg-red-500/80" />
                </div>
                
                {/* الليزر المضيء بالمنتصف */}
                <div className="absolute w-1 h-1 bg-red-500 rounded-full shadow-[0_0_6px_#ef4444] z-10 animate-ping" />
                <div className="absolute w-1 h-1 bg-red-500 rounded-full shadow-[0_0_6px_#ef4444] z-10" />
              </div>
            )}
          </div>
        )}

        {/* مؤشر التصويب لمنتصف الشاشة - يختفي عند التصويب الكامل */}
        {!isAds && (
          <div className="absolute inset-0 flex justify-center items-center pointer-events-none">
            <div className="w-11 h-11 relative opacity-45">
              <div className="absolute left-1/2 top-0 bottom-0 w-[1.5px] bg-[#d5cfc5] transform -translate-x-1/2" />
              <div className="absolute top-1/2 left-0 right-0 h-[1.5px] bg-[#d5cfc5] transform -translate-y-1/2" />
              <div className="absolute top-1/2 left-1/2 w-4 h-4 rounded-full border-[1.5px] border-[#d5cfc5] transform -translate-y-1/2 -translate-x-1/2" />
            </div>
          </div>
        )}

        {/* رادار الملاحة الحربية العسكري */}
        <div className="self-end flex flex-col items-end gap-1.5 bg-[#1a1815]/40 border border-white/10 p-2.5 rounded-2xl backdrop-blur-md shadow-2xl">
          <div className="text-[9px] tracking-widest text-cyan-400 flex items-center gap-1 font-bold font-sans">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse" />
            📍 رادار الجبهة والجنود الخريطة
          </div>
          
          <div className="w-24 h-24 bg-white/5 rounded-full border border-white/10 overflow-hidden relative flex justify-center items-center">
            {/* الدوائر الحربية بالرادار */}
            <div className="absolute inset-1 border border-white/5 rounded-full border-dashed" />
            <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-white/5" />
            <div className="absolute top-1/2 left-0 right-0 h-[1px] bg-white/5" />
            
            {/* نقاط انتشار الأعلام */}
            {objectives.map((obj) => {
              const rx = (obj.x / MAP_SIZE) * 75 + 48;
              const rz = (obj.z / MAP_SIZE) * 75 + 48;
              const isAlly = obj.controllingTeam === 'Allies';
              const isEn = obj.controllingTeam === 'Enemies';
              const markerTheme = isAlly 
                ? 'bg-cyan-500 text-black font-black border-cyan-400' 
                : isEn 
                  ? 'bg-red-500 text-white font-black border-red-400' 
                  : 'bg-white/10 text-white/55 border-white/10';

              return (
                <div
                  key={obj.id}
                  className={`absolute w-3.5 h-3.5 rounded-full flex justify-center items-center font-bold text-[7.5px] font-mono border ${markerTheme}`}
                  style={{ left: `${rx - 7}px`, top: `${rz - 7}px` }}
                >
                  {obj.id}
                </div>
              );
            })}

            {/* نقاط انتشار الجنود الآخرين */}
            {soldiers.filter(s => s.id !== player.id && !s.isDead).map((sol) => {
              const sx = (sol.x / MAP_SIZE) * 75 + 48;
              const sz = (sol.z / MAP_SIZE) * 75 + 48;
              const isAlly = sol.team === 'Allies';
              const markerColor = isAlly ? 'bg-cyan-450 border-cyan-300' : 'bg-red-500 border-red-400 animate-pulse';

              return (
                <div
                  key={sol.id}
                  className={`absolute w-1.5 h-1.5 rounded-full border ${markerColor} z-20`}
                  style={{ left: `${sx - 3}px`, top: `${sz - 3}px` }}
                  title={`${sol.name} (${sol.classType})`}
                />
              );
            })}

            {/* نقطة الصفر الديناميكية (اللاعب) */}
            {(() => {
              const px = (player.x / MAP_SIZE) * 75 + 48;
              const pz = (player.z / MAP_SIZE) * 75 + 48;
              return (
                <div 
                  className="absolute w-2 h-2 bg-cyan-400 rounded-full border border-white shadow-lg shadow-cyan-500 z-30"
                  style={{ left: `${px - 4}px`, top: `${pz - 4}px` }}
                />
              );
            })()}
          </div>
        </div>
      </section>

      {/* شريط التحكم السفلي: الصحة، القوات، الأسلحة المتوفرة، الجويستيك */}
      {showMobileControls ? (
        <>
          {/* الجبهة اليسرى: جويستيك الحركة + مجس الصحة والدرع بالكامل بالجنب */}
          <div className="absolute bottom-6 left-6 flex flex-col items-start gap-4 pointer-events-auto z-40 select-none">
            {/* طاقة الصحة والمقاومة للجنود */}
            <div className="bg-[#1a1815]/85 border-2 border-white/10 p-3.5 rounded-2xl backdrop-blur-md flex items-center gap-3 w-52 shadow-2xl">
              <Heart className={`w-4 h-4 shrink-0 ${isLowHealth ? 'text-red-500 animate-pulse' : 'text-cyan-400'}`} />
              <div className="flex-1 select-none">
                <div className="flex justify-between items-baseline text-[9.5px] leading-none mb-1 font-sans">
                  <span className="text-white/50 tracking-wider">طاقة الجسد والصحة</span>
                  <span className="text-white font-black text-sm">{Math.round(player.health)}%</span>
                </div>
                <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden border border-white/5">
                  <div 
                    className={`h-full rounded-full transition-all duration-200 ${
                      player.health < 35 ? 'bg-red-500 animate-pulse' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${player.health}%` }}
                  />
                </div>
              </div>
            </div>

            {/* جويستيك الحركة الأيسر */}
            <div
              ref={joystickRef}
              onTouchStart={handleJoystickStart}
              onTouchMove={handleJoystickMove}
              onTouchEnd={handleJoystickEnd}
              onMouseDown={handleJoystickStart}
              onMouseMove={handleJoystickMove}
              onMouseUp={handleJoystickEnd}
              onMouseLeave={handleJoystickEnd}
              className="w-36 h-36 rounded-full bg-black/65 border-2 border-cyan-500/40 relative flex justify-center items-center select-none cursor-grab shrink-0 backdrop-blur-md shadow-2xl"
              title="جويستيك التحرك اللمسي"
            >
              {/* مؤشرات الجهات الأربعة */}
              <div className="absolute top-1 text-[8px] text-white/35 select-none font-bold font-sans">أمَام</div>
              <div className="absolute bottom-1 text-[8px] text-white/35 select-none font-bold font-sans">خَلْف</div>
              <div className="absolute left-1.5 text-[8px] text-white/35 select-none font-bold font-sans">يَمِين</div>
              <div className="absolute right-1.5 text-[8px] text-white/35 select-none font-bold font-sans">يَسَار</div>

              <div
                className="w-16 h-16 rounded-full bg-cyan-500/60 border border-white/90 absolute transition-transform shadow-2xl backdrop-blur-md flex justify-center items-center pointer-events-none"
                style={{
                  transform: `translate(${joystickOffset.x}px, ${joystickOffset.y}px)`,
                }}
              >
                <div className="w-5 h-5 rounded-full bg-white" />
              </div>
            </div>
          </div>

          {/* المنتصف السفلي: كارت الذخيرة والتسليح (متوازن وغير مانع للمس) */}
          <div
            onClick={cyclePlayerWeapon}
            className="absolute bottom-6 left-1/2 transform -translate-x-1/2 bg-[#1a1815]/85 p-3.5 rounded-2xl border-2 border-white/15 backdrop-blur-md shadow-2xl flex flex-col justify-between w-40 cursor-pointer hover:border-white/30 transition pointer-events-auto select-none z-35"
            title="انقر هنا السريع لتبديل السلاح"
          >
            <div className="text-[8px] text-[#a39a8c] uppercase tracking-wider mb-1 font-extrabold font-sans">
              {player.activeWeaponIndex === 0 ? 'السلاح الأساسي' : 'السلاح الاحتياطي'}
            </div>
            
            <h4 className="text-[11px] font-black text-white uppercase tracking-tight truncate leading-normal">
              {activeWeapon.name === 'M1911 Colt Pistol' ? 'colt m1911 مسدس' : activeWeapon.name}
            </h4>

            {/* الذخيرة والرصاص الجاري */}
            <div className="flex justify-between items-baseline text-lg font-bold tracking-tight text-white mt-1" dir="ltr">
              <span>{activeWeapon.ammoInClip}</span>
              <span className="text-xs text-white/40 font-mono font-normal">/ {activeWeapon.ammoMax}</span>
            </div>

            <div className="text-[8.5px] text-cyan-400 mt-1 font-bold leading-normal font-sans">
              القنابل: {player.grenadesCount} • تبديل 🔄
            </div>
          </div>

          {/* الجبهة اليمنى: لوحة اللمس وتوجيه الهدف + أزرار التفاعل والإطلاق كاملة بالجنب */}
          <div className="absolute bottom-6 right-6 flex flex-col items-end gap-3 pointer-events-auto z-40 select-none">
            
            {/* لوحة اللمس التكتيكية الشفافة - تصميم زجاجي منخفض الارتفاع لا يعيق الرؤية */}
            <div 
              onTouchStart={handleLookStart}
              onTouchMove={handleLookMove}
              onTouchEnd={handleLookEnd}
              onMouseDown={handleLookStart}
              onMouseMove={handleLookMove}
              onMouseUp={handleLookEnd}
              onMouseLeave={handleLookEnd}
              className="w-[288px] h-28 bg-cyan-500/[0.04] border border-cyan-400/20 hover:border-cyan-400/40 backdrop-blur-[1px] rounded-2xl cursor-crosshair flex flex-col justify-center items-center select-none shadow-lg text-center p-2 relative overflow-hidden transition-all duration-150 active:bg-cyan-500/[0.08]"
              id="transparent_touchpad"
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.05)_0%,transparent_80%)] pointer-events-none" />
              <div className="flex items-center gap-1.5 mb-1 text-cyan-400 animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span className="text-[10px] font-black tracking-widest uppercase font-mono">لوحة اللمس وتوجيه النظرة (شفافة 🎯)</span>
              </div>
              <div className="text-[8.5px] text-[#d6cdbe] leading-tight font-black font-sans px-2">اسحب إصبعك هنا بحرية تامة للنظر وتوجيه وتعديل مسار السلاح بالملي تفادياً للتصادم</div>
            </div>

            {/* أزرار المواجهة التفاعلية (مرتبة كشبكة مدمجة مريحة للإبهام) */}
            <div className="grid grid-cols-4 gap-2 justify-end w-[288px]">
              {/* 1. تصويب ودخول العين ADS - تصميم تفاعلي تلمسي مميز */}
              <button
                onClick={() => togglePlayerAds(!isAds)}
                className={`w-[65px] h-[65px] rounded-2xl border-2 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none shadow-md text-[10px] font-black leading-tight ${
                  isAds
                    ? 'bg-cyan-600/80 border-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.45)]'
                    : 'bg-black/40 hover:bg-black/50 border-cyan-400/30'
                }`}
                title="تصويب كامل (تفعيل/إلغاء)"
              >
                <Crosshair className={`w-5 h-5 mb-0.5 ${isAds ? 'text-cyan-200 animate-pulse' : 'text-cyan-300'}`} />
                تصويب {isAds ? '✓' : ''}
              </button>

              {/* 2. تعبئة السلاح وتلقيم الخزنة */}
              <button
                onClick={playerReload}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="تلقيم السلاح"
              >
                <RefreshCw className="w-5 h-5 text-white/90 mb-0.5" />
                تلقيم
              </button>

              {/* 3. ركض سريع تلمسي */}
              <button
                onClick={() => playerSprintToggle(!player.isSprinting)}
                className={`w-[65px] h-[65px] rounded-2xl border-2 backdrop-blur-md flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black leading-tight ${
                  player.isSprinting
                    ? 'bg-orange-600/75 border-orange-400 text-orange-200 shadow-[0_0_15px_rgba(245,158,11,0.4)] animate-pulse'
                    : 'bg-black/40 hover:bg-black/50 border-white/20 text-white'
                }`}
                title="تفعيل الجري السريع"
              >
                <Flame className="w-5 h-5 text-orange-400 mb-0.5" />
                ركض
              </button>

              {/* 4. تبديل الأسلحة الخفيفة والأساسية */}
              <button
                onClick={cyclePlayerWeapon}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="تبديل السلاح الميداني"
              >
                <RotateCw className="w-5 h-5 text-white/90 mb-0.5" />
                تبديل
              </button>

              {/* 5. القفز */}
              <button
                onClick={playerJump}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="القفز التكتيكي"
              >
                <ArrowUp className="w-5 h-5 text-white/90 mb-0.5" />
                قفز
              </button>

              {/* 6. قنبلة يدوية هجومية */}
              <button
                onClick={playerThrowGrenade}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="إلقاء قنبلة"
              >
                <Bomb className="w-5 h-5 text-[#ff5757] mb-0.5" />
                قنبلة
              </button>

              {/* 7. الانحناء التكتيكي */}
              <button
                onClick={playerCrouchToggle}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="الانحناء"
              >
                <Footprints className="w-5 h-5 text-white/90 mb-0.5" />
                انحناء
              </button>

              {/* 8. الانبطاح الأرضي */}
              <button
                onClick={playerProneToggle}
                className="w-[65px] h-[65px] bg-black/40 hover:bg-black/50 rounded-2xl border-2 border-white/20 backdrop-blur-md text-white flex flex-col justify-center items-center cursor-pointer transition-all duration-150 active:scale-90 select-none text-[10px] font-black"
                title="الانبطاح الأرضي"
              >
                <Zap className="w-5 h-5 text-[#e2dfd9] mb-0.5" />
                بطح
              </button>
            </div>

            {/* زر إطلاق النار الرئيسي الممتد المريح للإبهام وذو لون ناري مذهل مع أنيميشن نبضي */}
            <button
              onMouseDown={() => { playerShoot(); }}
              onTouchStart={() => { playerShoot(); }}
              className="w-[288px] h-[72px] bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 rounded-2xl border-2 border-orange-400 text-white flex justify-center items-center gap-2 cursor-pointer transition-all duration-150 active:scale-95 shadow-[0_0_25px_rgba(239,68,68,0.51)] select-none text-base font-black uppercase text-center shadow-2xl"
              title="إطلاق النار الفوري"
            >
              <Swords className="w-5 h-5 text-amber-200 animate-bounce" />
              أطلق النار الآن! 🔥
            </button>
          </div>
        </>
      ) : (
        /* شريط التحكم الكلاسيكي لأجهزة الكمبيوتر المكتبي PC */
        <section className="w-full flex flex-col md:flex-row justify-between items-stretch md:items-end gap-3 pointer-events-auto">
          {/* اليسار: مجس الصحة والدرع الكلاسيكي */}
          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="flex-1 md:flex-initial bg-[#1a1815]/50 border border-white/10 p-3.5 rounded-2xl backdrop-blur-md flex items-center gap-3 w-full md:w-52 shadow-2xl">
              <Heart className={`w-4 h-4 shrink-0 ${isLowHealth ? 'text-red-500 animate-pulse' : 'text-cyan-400'}`} />
              <div className="flex-1 select-none">
                <div className="flex justify-between items-baseline text-[9.5px] leading-none mb-1 font-sans">
                  <span className="text-white/50 tracking-wider">الحالة والمقاومة التكتيكية</span>
                  <span className="text-white font-black text-sm">{Math.round(player.health)}%</span>
                </div>
                <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden border border-white/5">
                  <div 
                    className={`h-full rounded-full transition-all duration-200 ${
                      player.health < 35 ? 'bg-red-500 animate-pulse' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${player.health}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* اليمين: معلومات التحكم والمفاتيح مع كارت السلاح للحاسوب */}
          <div className="flex items-center gap-2 w-full md:w-auto justify-end">
            <div className="hidden lg:flex flex-col items-start gap-1 bg-[#1a1815]/50 border border-white/10 p-3 rounded-2xl text-[9.5px] text-white/70 backdrop-blur-md leading-relaxed select-none shadow max-w-sm" dir="rtl">
              <div className="flex items-center gap-1 font-bold text-cyan-400">
                <Info className="w-3.5 h-3.5" />
                <span>إرشادات التحكم ومفاتيح الكيبورد لوحة التحكم (PC)</span>
              </div>
              <span className="text-white/60">
                <strong>الحركة والاتجاهات</strong>: WASD • <strong>إطلاق النار والتحكم بالماوس</strong>: يسار الماوس • <strong>التصويب (ADS)</strong>: يمين الماوس • <strong>الجري السريع</strong>: Shift اليسار • <strong>القفز</strong>: Space • <strong>إعادة التلقيم</strong>: R • <strong>الانحناء</strong>: C • <strong>الانبطاح الأرضي</strong>: Z • <strong>القنابل</strong>: G • <strong>تبديل السلاح</strong>: 1 أو 2
              </span>
            </div>

            {/* كارت التسلح الفعال والتلقيم الفردي */}
            <div
              onClick={cyclePlayerWeapon}
              className="bg-[#1a1815]/60 hover:bg-[#1a1815]/75 p-3.5 rounded-2xl border border-white/15 backdrop-blur-md shadow-2xl flex flex-col justify-between w-36 md:w-44 cursor-pointer hover:border-white/30 transition shrink-0 pointer-events-auto select-none"
              title="انقر هنا السريع لتبديل السلاح"
            >
              <div className="text-[8px] text-[#a39a8c] uppercase tracking-wider mb-1 font-extrabold font-sans">
                {player.activeWeaponIndex === 0 ? 'السلاح الأساسي' : 'السلاح الاحتياطي'}
              </div>
              
              <h4 className="text-[11.5px] font-black text-white uppercase tracking-tight truncate leading-normal">
                {activeWeapon.name === 'M1911 Colt Pistol' ? 'colt m1911 مسدس' : activeWeapon.name}
              </h4>

              {/* الذخيرة والرصاص الجاري */}
              <div className="flex justify-between items-baseline text-xl font-bold tracking-tight text-white mt-0.5" dir="ltr">
                <span>{activeWeapon.ammoInClip}</span>
                <span className="text-xs text-white/40 font-mono font-normal">/ {activeWeapon.ammoMax}</span>
              </div>

              <div className="text-[8.5px] text-cyan-400 mt-1 font-bold leading-normal font-sans">
                القنابل: {player.grenadesCount} • الذخيرة: كافية
              </div>
            </div>
          </div>
        </section>
      )}

      {/* لوحة النتائج التكتيكية بالكامل (Scoreboard) */}
      {showScoreboard && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-xl p-5 md:p-10 z-50 overflow-y-auto pointer-events-auto flex flex-col border-4 border-white/10 rounded-2xl select-none" dir="rtl">
          <div className="flex justify-between items-center border-b border-white/10 pb-3 mb-4">
            <div>
              <h2 className="text-2xl font-black uppercase tracking-wide text-white italic font-sans text-amber-200">جدول الأداء العسكري في الجبهة العالمية</h2>
              <p className="text-[10px] text-cyan-400 uppercase tracking-widest font-mono mt-0.5 font-bold">
                قطاع غور الأردن التكتيكي العريق • مناوشات 11 ضد 11 طاحنة
              </p>
            </div>
            <button
              onClick={() => setShowScoreboard(false)}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] text-white font-bold cursor-pointer rounded-full transition font-sans"
            >
              إغلاق لوحة الأرقام
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 flex-1 max-w-5xl mx-auto w-full">
            {/* فيلق كتيبة الحلفاء الاستكشافية */}
            <div className="flex flex-col">
              <h3 className="text-cyan-400 font-black uppercase tracking-wider text-[11.5px] border-b border-white/10 pb-1 mb-2 font-sans">
                كتيبة الحلفاء الميدانية الاستكشافية (الأزرق)
              </h3>
              <table className="w-full text-right text-[11px] text-slate-300">
                <thead>
                  <tr className="border-b border-white/5 text-[9px] text-[#a39a8c] uppercase">
                    <th className="py-1">اسم الجندي الفدائي</th>
                    <th>فئة السلاح/التخصص</th>
                    <th>التصفيات (K)</th>
                    <th>السقوط (D)</th>
                    <th>مجموع النقاط</th>
                  </tr>
                </thead>
                <tbody>
                  {soldiers
                    .filter((s) => s.team === 'Allies')
                    .sort((a, b) => b.score - a.score)
                    .map((s) => {
                      let classAr = s.classType;
                      if (classAr === 'Assault') classAr = 'مهاجم' as any;
                      else if (classAr === 'Support') classAr = 'دفاع ودعم' as any;
                      else if (classAr === 'Medic') classAr = 'مسعف ميداني' as any;
                      else if (classAr === 'Sniper') classAr = 'قناص أخصائي' as any;

                      return (
                        <tr key={s.id} className={`border-b border-white/5 hover:bg-white/5 ${s.id === 'player' ? 'bg-cyan-950/30 font-bold' : ''}`}>
                          <td className="py-2.5 flex items-center gap-1">
                            {s.id === 'player' && '⭐️ '}
                            {s.name}
                          </td>
                          <td>{classAr}</td>
                          <td>{s.kills}</td>
                          <td>{s.deaths}</td>
                          <td className="text-cyan-300 font-semibold">{s.score}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* قوات القيصرية الألمانية المتحدية */}
            <div className="flex flex-col">
              <h3 className="text-red-400 font-black uppercase tracking-wider text-[11.5px] border-b border-white/10 pb-1 mb-2 font-sans">
                قوات القيصرية الإمبراطورية الألمانية (الأحمر)
              </h3>
              <table className="w-full text-right text-[11px] text-stone-300">
                <thead>
                  <tr className="border-b border-white/5 text-[9px] text-[#a39a8c] uppercase">
                    <th className="py-1">اسم جندي الإمبراطورية</th>
                    <th>فئة السلاح/التخصص</th>
                    <th>التصفيات (K)</th>
                    <th>السقوط (D)</th>
                    <th>مجموع النقاط</th>
                  </tr>
                </thead>
                <tbody>
                  {soldiers
                    .filter((s) => s.team === 'Enemies')
                    .sort((a, b) => b.score - a.score)
                    .map((s) => {
                      let classAr = s.classType;
                      if (classAr === 'Assault') classAr = 'مهاجم' as any;
                      else if (classAr === 'Support') classAr = 'دفاع ودعم' as any;
                      else if (classAr === 'Medic') classAr = 'مسعف ميداني' as any;
                      else if (classAr === 'Sniper') classAr = 'قناص أخصائي' as any;

                      return (
                        <tr key={s.id} className="border-b border-white/5 hover:bg-white/5">
                          <td className="py-2.5">{s.name}</td>
                          <td>{classAr}</td>
                          <td>{s.kills}</td>
                          <td>{s.deaths}</td>
                          <td className="text-red-300 font-semibold">{s.score}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

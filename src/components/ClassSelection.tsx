import React, { useState, useEffect, useRef } from 'react';
import { SoldierClass } from '../types';
import { startSpawnScreenMusic, stopSpawnScreenMusic, initAudioContext, playNarratorFallbackChirp } from '../audioSynth';
import { 
  Shield, 
  Heart, 
  Eye, 
  Bomb, 
  Sparkles, 
  CloudRain, 
  Sun, 
  CloudFog, 
  ChevronLeft, 
  ChevronRight, 
  Volume2, 
  VolumeX, 
  Music, 
  BookOpen, 
  Compass,
  Play, 
  Headphones,
  FileText
} from 'lucide-react';

interface SpawnProps {
  onStartGame: (setup: {
    className: SoldierClass;
    weather: 'rainy_mist' | 'mud_storm' | 'clear_sunset';
    spawnLocation: string;
  }) => void;
}

type MenuStep = 'welcome' | 'silent_song' | 'history' | 'narration' | 'selection';

export default function ClassSelection({ onStartGame }: SpawnProps) {
  const [menuStep, setMenuStep] = useState<MenuStep>('welcome');
  const [selectedClass, setSelectedClass] = useState<SoldierClass>('Assault');
  const [weather, setWeather] = useState<'rainy_mist' | 'mud_storm' | 'clear_sunset'>('rainy_mist');
  const [spawnLoc, setSpawnLoc] = useState<string>('western_trench');
  const [musicStarted, setMusicStarted] = useState<boolean>(false);
  const [narratorSpeaking, setNarratorSpeaking] = useState<boolean>(false);
  
  // History Slider index
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Silent song verses
  const verses = [
    "صمت مطبق يغمر السهول الخضراء... التي سقتها الدماء الحارة.",
    "توقفت المدافع عن الهتاف.. وبقيت الخوذات ملقاة في الطين البارد تحت المطر المنسي.",
    "ملايين الشبان تلاشت أحلامهم.. خلف سواتر من تراب وحزن أبدي.",
    "في خنادق سيف رويال.. يعود التاريخ صامتاً، ليذكر العالم بما تلاشى."
  ];
  const [verseIndex, setVerseIndex] = useState<number>(0);

  // WWI History Slides
  const historySlides = [
    {
      title: "١٩١٤ - اندلاع الكارثة العظمى",
      desc: "أشعل اغتيال الأرشيدوق النمساوي فرانز فرديناند في سراييفو فوضى عارمة. انقسم العالم سريعاً إلى تحالفات حديدية، ودقّت طبول معركة شاملة حشدت فيها الإمبراطوريات ملايين الجنود إلى جبهات غير واضحة المعالم، لتبدأ الحرب العالمية الأولى بمأساة غير مسبوقة.",
      stat: "الجنود الذين تم تعبئتهم: 70 مليون إنسان"
    },
    {
      title: "جحيم الخنادق الطينية المستمرة",
      desc: "تمترست الجيوش في خنادق ضيقة عميقة ممتدة لمئات الأميال وصار الطين والماء الملوث رفيق الجنود اليومي. التقدم الميداني كان يقاس بسنتيمترات تكلف آلاف الأرواح تحت الهجمات السامة بالقنابل والرشاشات الآلية والغازات القاتلة الحارقة.",
      stat: "حياة الخندق: برد شديد، رطوبة، أمراض مرعبة"
    },
    {
      title: "١٩١٨ - فاتورة الدم وانهيار الإمبراطوريات",
      desc: "انتهى الصراع المرير في نوفمبر ١٩١٨ بعد استنزاف كلي لكافة الأطراف واستسلام ألمانيا وسقوط ثلاث إمبراطوريات عظمى جرى تقسيمها. خلفت الحرب أرقاماً مهولة من الضحايا المنسيين، تاركةً ندوباً لا تُمحى في وعي وحضارة الإنسانية بأكملها.",
      stat: "الضحايا والمصابين: أكثر من 40 مليون قتيل وجريح"
    }
  ];

  // Spoken Arabic Narration Text
  const spokenNarrationText = "مرحباً بك في سيف رويال. هنا نروي قصص الأبطال والمنسيين في خنادق الجبهات في الحرب العالمية الأولى. حيث دمرت قذائف المدافع وعواصف الرصاص جبهات الفداء تحت المطر والتراب. ارفع كافّة الأصوات، واستمع لقصة الخنادق الطينية وملاحم الجنود البواسل. استعد لتختار سلاحك وتدخل الجبهة التاريخية للقتال والصمود مع رفاقك الحلفاء.";

  // Controls music playing
  useEffect(() => {
    if (musicStarted) {
      startSpawnScreenMusic();
    }
    return () => {
      stopSpawnScreenMusic();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [musicStarted]);

  // Turn on music and handle initial speech on narration step
  useEffect(() => {
    if (menuStep !== 'narration') {
      // Cancel voicing if we exit narration page
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setNarratorSpeaking(false);
    }
  }, [menuStep]);

  // Continuous loop of silent song lyrics
  useEffect(() => {
    let interval: any;
    if (menuStep === 'silent_song') {
      interval = setInterval(() => {
        setVerseIndex((prev) => (prev + 1) % verses.length);
      }, 5500);
    }
    return () => clearInterval(interval);
  }, [menuStep]);

  const speakVoice = (text: string) => {
    // Play active radio morse chirp for immediate feedback
    playNarratorFallbackChirp();

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      
      const doSpeak = () => {
        const voices = window.speechSynthesis.getVoices();
        const arabicVoice = voices.find(v => v.lang.startsWith('ar') || v.lang.includes('ar-'));
        if (arabicVoice) {
          utterance.voice = arabicVoice;
        }
        utterance.lang = 'ar-SA';
        utterance.pitch = 0.88; // Deep professional narrator voice
        utterance.rate = 0.82;  // Solemn slow pace
        
        utterance.onstart = () => setNarratorSpeaking(true);
        utterance.onend = () => setNarratorSpeaking(false);
        utterance.onerror = (e) => {
          console.warn("TTS Error:", e);
          setNarratorSpeaking(false);
        };

        window.speechSynthesis.speak(utterance);
      };

      if (window.speechSynthesis.getVoices().length === 0) {
        window.speechSynthesis.onvoiceschanged = () => {
          doSpeak();
        };
        // Fallback speak in case event doesn't fire
        setTimeout(doSpeak, 300);
      } else {
        doSpeak();
      }
    }
  };

  const handleStartMusic = () => {
    initAudioContext();
    startSpawnScreenMusic();
    setMusicStarted(true);
  };

  const deploy = () => {
    stopSpawnScreenMusic();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    onStartGame({
      className: selectedClass,
      weather,
      spawnLocation: spawnLoc,
    });
  };

  const classesConfig = [
    {
      id: 'Assault' as SoldierClass,
      title: 'مهاجم (أخصائي اقتحام)',
      primary: 'رشاش قصير MP18',
      secondary: 'مسدس M1911',
      perk: '3 قنابل مضادة للدروع ومضرب خنادق',
      desc: 'سرعة حركة عالية، فتاك للغاية في اقتحام الخنادق والقتال القريب والمباشر. مجهز بمتفجرات ثقيلة لتطهير التحصينات وحقول الخنادق.',
      combatStyle: 'اقتحام واشتباك قريب عدواني',
      statRange: 40,
      statSpeed: 95,
      Icon: Bomb,
      color: 'from-orange-500/10 to-amber-600/10 border-orange-500/20 text-orange-400',
    },
    {
      id: 'Medic' as SoldierClass,
      title: 'مسعف (طبيب ميداني)',
      primary: 'بندقية نصف آلية M1907',
      secondary: 'مسدس M1911',
      perk: 'حقنة إسعاف سريعة للإحياء الفوري وحقائب طبية',
      desc: 'حافظ على جاهزية خطوط الجبهة. تعقب زملائك الجرحى على الخريطة وسارع لإحيائهم بالإبرة الطبية وعلاج جراحهم مع تقديم دعم ناري متوسط المدى.',
      combatStyle: 'دعم الفريق والإحياء التكتيكي الميداني',
      statRange: 75,
      statSpeed: 70,
      Icon: Heart,
      color: 'from-emerald-500/10 to-teal-600/10 border-emerald-500/20 text-emerald-400',
    },
    {
      id: 'Support' as SoldierClass,
      title: 'دعم ناري (مدافع ثقيل)',
      primary: 'رشاش لويس الخفيف',
      secondary: 'مسدس M1911',
      perk: 'تثبيت الأهداف بالرشاش وصناديق إمداد ذخيرة كاملة',
      desc: 'نيران ممتدة وقاتلة برعاية رشاش لويس المبرد بالماء. ابنِ متاريس وأكياس رميلة دفاعية، وزود حلفاءك بالذخيرة لتأمين الأجنحة.',
      combatStyle: 'تأمين الغطاء الناري وإمداد الذخيرة',
      statRange: 60,
      statSpeed: 50,
      Icon: Shield,
      color: 'from-blue-500/10 to-indigo-600/10 border-blue-500/20 text-blue-400',
    },
    {
      id: 'Sniper' as SoldierClass,
      title: 'قناص (مستطلع خبير)',
      primary: 'بندقية الترباس Gewehr 98',
      secondary: 'مسدس M1911',
      perk: 'قنبلة ضوئية كاشفة ومنظار قنص ذو تقريب 6x',
      desc: 'سيد بندقية الترباس ذات التأثير القاتل البعيد. أطلق قذائف التنوير لإظهار الأعداء وتحديد مخابئهم على الخريطة المصغرة واقضِ عليهم من مسافات آمنة.',
      combatStyle: 'قناص متخفّي ومستطلع ميداني',
      statRange: 100,
      statSpeed: 40,
      Icon: Eye,
      color: 'from-slate-500/10 to-stone-600/15 border-slate-400/20 text-slate-300',
    },
  ];

  return (
    <div className="absolute inset-0 z-50 bg-[#0f0e0d] text-white font-sans flex flex-col justify-between overflow-y-auto select-none border-4 border-amber-900/15" dir="rtl">
      {/* Immersive background image with movie aspect ratio tinting */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#020202] via-[#0d0c0a] to-[#151311]" />
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_center,rgba(139,92,26,0.06)_0%,transparent_80%)]" />
      
      {/* Film grain effect */}
      <div className="absolute inset-0 pointer-events-none bg-radial from-transparent to-black/95 mix-blend-multiply opacity-90" />

      {/* ──────────────────────────────────────────────────────── */}
      {/* ──────────────────────────────────────────────────────── */}
      {/* STEP 1: WELCOME INTRO MENU ("دخول اللعبة" + "سيف رويال") */}
      {/* ──────────────────────────────────────────────────────── */}
      {menuStep === 'welcome' && (
        <div className="flex-1 flex flex-col justify-center items-center px-6 relative py-12 text-center" id="welcome_screen">
          <div className="absolute top-[20%] text-[10px] tracking-[0.3em] text-[#d9a05b] font-black uppercase mb-1 font-mono animate-pulse">
            محاكي المعارك التاريخية الكبرى
          </div>
          
          <div className="mb-6 mt-12">
            <h1 className="text-6xl md:text-8xl font-black tracking-widest text-[#d9a05b] filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] font-display uppercase italic">
              سيف رويال
            </h1>
            <div className="text-sm font-bold tracking-widest text-white/50 uppercase mt-2 font-mono italic">
              — SAIF ROYALE —
            </div>
          </div>

          <p className="max-w-md text-sm text-[#ebd6b8]/70 leading-relaxed mb-6">
            محاكاة ثلاثية الأبعاد تفاعلية تعيد تمثيل معارك الخنادق الملحمية للحرب العالمية الأولى (11 ضد 11) بأسلحة واقعية وتعديلات واقعية فائقة الدقة.
          </p>

          <div className="flex flex-col gap-4 items-center">
            <button
              onClick={() => {
                initAudioContext();
                startSpawnScreenMusic();
                setMusicStarted(true);
                setMenuStep('silent_song');
              }}
              className="group px-16 py-5 bg-gradient-to-r from-[#d9a05b] to-[#b38854] hover:from-[#e5c090] hover:to-[#d9a05b] text-black rounded-full font-black text-lg shadow-[0_5px_30px_rgba(217,160,91,0.35)] hover:shadow-[0_5px_45px_rgba(217,160,91,0.5)] transform hover:scale-[1.04] active:scale-95 transition-all duration-200 cursor-pointer flex items-center gap-3 border border-amber-300/30"
            >
              <Play className="w-5 h-5 fill-black text-black" />
              دخول واستماع الأغنية
            </button>

            <button
              onClick={() => {
                initAudioContext();
                startSpawnScreenMusic();
                setMusicStarted(true);
                setMenuStep('selection');
              }}
              className="px-10 py-3 bg-neutral-900 hover:bg-neutral-800 border-2 border-[#d9a05b]/60 text-[#ebd6b8] hover:text-white rounded-full font-bold text-xs tracking-wider transition duration-200 cursor-pointer flex items-center gap-2"
            >
              ⚡ تخطي التقديم وبدء اللعبة فوراً
            </button>
          </div>

          <div className="absolute bottom-8 text-[9px] text-white/30 tracking-widest uppercase font-mono">
            CRAFTED EDITION • NO PLUGINS NEEDED • STABLE 60 FPS OPTIMIZED
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────── */}
      {/* STEP 2: SILENT TRAGIC LYRICS SONG SCREEN ("اغنيه غير مسموعه حزينه") */}
      {/* ──────────────────────────────────────────────────────── */}
      {menuStep === 'silent_song' && (
        <div className="flex-1 flex flex-col justify-center items-center px-6 relative py-12 text-center bg-[#070605]" id="silent_song_screen">
          <div className="absolute top-12 text-[#ebd6b8]/40 text-xs tracking-widest flex items-center gap-2 font-mono">
            <Music className="w-4 h-4 text-[#d9a05b] animate-pulse" />
            أغنية الحرب الحزينة الصامتة والموسيقية المصاحبة
          </div>

          {/* Animated hollow music waves representing the silent song visually */}
          <div className="flex gap-1.5 justify-center items-end h-16 mb-12">
            {[...Array(12)].map((_, i) => (
              <div 
                key={i} 
                className="w-1 bg-[#d9a05b]/50 rounded-full animate-pulse"
                style={{
                  height: `${20 + Math.random() * 80}%`,
                  animationDelay: `${i * 120}ms`,
                  animationDuration: `${0.8 + Math.random() * 1.5}s`
                }}
              />
            ))}
          </div>

          <div className="min-h-[140px] flex justify-center items-center max-w-xl">
            <h2 className="text-xl md:text-3xl font-bold text-[#f9dfbf] leading-relaxed font-sans transition-all duration-500 tracking-wide animate-pulse">
              "{verses[verseIndex]}"
            </h2>
          </div>

          {/* Verses indicator bar */}
          <div className="flex gap-2.5 mt-6 mb-12">
            {verses.map((_, i) => (
              <div 
                key={i}
                className={`h-1.5 transition-all duration-300 rounded-full ${i === verseIndex ? 'w-8 bg-[#d9a05b]' : 'w-2.5 bg-white/10'}`}
              />
            ))}
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-center justify-center max-w-md w-full">
            <button
              onClick={() => {
                initAudioContext();
                setMenuStep('history');
              }}
              className="w-full px-8 py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-[#ebd6b8] rounded-xl font-bold cursor-pointer transition flex items-center justify-center gap-2"
            >
              كيف بدأت الحرب العظمى؟ <BookOpen className="w-4 h-4 text-[#d9a05b]" />
            </button>

            <button
              onClick={() => {
                initAudioContext();
                startSpawnScreenMusic();
                setMusicStarted(true);
                setMenuStep('selection');
              }}
              className="w-full px-8 py-3.5 bg-gradient-to-r from-[#d9a05b] to-[#b38854] hover:brightness-110 text-black rounded-xl font-black text-xs cursor-pointer transition flex items-center justify-center gap-2 shadow-lg"
            >
              بدء اللعب الفوري المباشر 🎮
            </button>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────── */}
      {/* STEP 3: WORLD WAR I HISTORICAL INFORMATION SCREEN */}
      {/* ──────────────────────────────────────────────────────── */}
      {menuStep === 'history' && (
        <div className="flex-1 flex flex-col justify-between px-6 md:px-12 py-10 max-w-4xl mx-auto w-full" id="history_screen">
          <header className="text-center pb-4 border-b border-white/10">
            <span className="text-[10px] uppercase font-mono text-[#d9a05b] tracking-wider font-extrabold">الموسوعة الميدانية</span>
            <h2 className="text-2xl font-black text-white mt-1">تاريخ الحرب العالمية الأولى (عاصفة الفناء)</h2>
          </header>

          <main className="my-8 flex-1 flex flex-col justify-center">
            <div className="bg-[#151311] border-2 border-amber-900/20 p-8 rounded-3xl relative overflow-hidden shadow-2xl transition duration-300">
              <div className="absolute top-0 left-0 p-3 bg-amber-900/10 text-[#d9a05b] text-[10px] font-mono border-br-2 border-amber-900/20">
                شريحة {historyIndex + 1} / {historySlides.length}
              </div>

              <h3 className="text-xl md:text-2xl font-black text-[#f9dfbf] mb-4 font-sans border-r-4 border-[#d9a05b] pr-3">
                {historySlides[historyIndex].title}
              </h3>
              
              <p className="text-sm text-white/70 leading-relaxed select-text pr-3 mb-6">
                {historySlides[historyIndex].desc}
              </p>

              <div className="p-3 bg-amber-950/20 border border-amber-900/20 rounded-xl text-xs font-mono text-[#ebd6b8] inline-block">
                📊 {historySlides[historyIndex].stat}
              </div>
            </div>

            {/* Slide Navigation Controllers */}
            <div className="flex justify-between items-center mt-6">
              <button
                onClick={() => setHistoryIndex((prev) => (prev - 1 + historySlides.length) % historySlides.length)}
                className="p-3 bg-white/5 hover:bg-white/10 rounded-full border border-white/10 text-[#ebd6b8] hover:text-white transition cursor-pointer"
                title="السابق"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <div className="flex gap-2">
                {historySlides.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setHistoryIndex(i)}
                    className={`h-2 rounded-full transition-all duration-300 ${i === historyIndex ? 'w-6 bg-[#d9a05b]' : 'w-2 bg-white/20'}`}
                  />
                ))}
              </div>

              <button
                onClick={() => setHistoryIndex((prev) => (prev + 1) % historySlides.length)}
                className="p-3 bg-white/5 hover:bg-white/10 rounded-full border border-white/10 text-[#ebd6b8] hover:text-white transition cursor-pointer"
                title="التالي"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>
          </main>

          <footer className="text-center pt-2 flex flex-col sm:flex-row gap-4 justify-center items-center">
            <button
              onClick={() => {
                initAudioContext();
                startSpawnScreenMusic();
                setMusicStarted(true);
                // Trigger voice directly in synchronous gesture context
                speakVoice(spokenNarrationText);
                setMenuStep('narration');
              }}
              className="px-8 py-4 bg-[#d9a05b] text-black hover:bg-[#e5c090] rounded-full font-black text-sm tracking-widest shadow-lg transform hover:scale-[1.03] transition duration-200 cursor-pointer flex items-center gap-2"
            >
              <Headphones className="w-4 h-4 fill-black text-black" />
              التالي: استمع إلى القاص الصوتي 🎙️
            </button>

            <button
              onClick={() => {
                initAudioContext();
                startSpawnScreenMusic();
                setMusicStarted(true);
                setMenuStep('selection');
              }}
              className="px-8 py-4 bg-neutral-900 hover:bg-neutral-800 border-2 border-[#d9a05b]/60 text-[#ebd6b8] hover:text-white rounded-full font-bold text-xs tracking-wider transition duration-200 cursor-pointer flex items-center gap-2"
            >
              ⚡ تخطي وبدء اللعب فوراً
            </button>
          </footer>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────── */}
      {/* STEP 4: REALISTIC SPOKEN VOICE NARRATOR */}
      {/* ──────────────────────────────────────────────────────── */}
      {menuStep === 'narration' && (
        <div className="flex-1 flex flex-col justify-between px-6 md:px-12 py-10 max-w-3xl mx-auto w-full" id="narration_screen">
          <header className="text-center pb-4 border-b border-white/10">
            <span className="text-[10px] uppercase font-mono text-[#d9a05b] tracking-wider font-extrabold flex items-center justify-center gap-1.5 animate-pulse">
              <span className="w-2 h-2 rounded-full bg-red-500" /> البث المباشر - القاص الصوتي والتاريخي
            </span>
            <h2 className="text-2xl font-black text-white mt-1">القاص الميداني الناطق (صوت واقعي ومؤلف)</h2>
          </header>

          <main className="my-8 flex-1 flex flex-col justify-center items-center text-center">
            
            {/* Animated voice capture graphics */}
            <div className="relative mb-10 w-24 h-24 rounded-full bg-amber-950/20 border-2 border-[#d9a05b]/40 flex justify-center items-center">
              <div className={`absolute inset-0 rounded-full bg-[#d9a05b]/10 border border-[#d9a05b]/25 ${narratorSpeaking ? 'animate-ping' : ''}`} />
              <Volume2 className={`w-8 h-8 text-[#d9a05b] ${narratorSpeaking ? 'animate-bounce' : ''}`} />
            </div>

            <p className="text-base select-text font-serif italic text-[#ebd6b8] leading-loose max-w-xl pr-3 bg-white/[0.02] border border-white/5 p-6 rounded-2xl">
              "{spokenNarrationText}"
            </p>

            <div className="flex gap-4 mt-6">
              <button
                onClick={() => {
                  initAudioContext();
                  speakVoice(spokenNarrationText);
                }}
                className="px-5 py-2.5 bg-[#d9a05b]/20 hover:bg-[#d9a05b]/30 border border-[#d9a05b]/40 text-[#ebd6b8] text-xs font-bold rounded-lg transition overflow-hidden cursor-pointer"
              >
                🔄 إعادة نطق النص
              </button>
              
              <button
                onClick={() => {
                  if ('speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                    setNarratorSpeaking(false);
                  }
                }}
                className="px-5 py-2.5 bg-red-950/20 hover:bg-red-950/30 border border-red-900/40 text-red-300 text-xs font-bold rounded-lg transition cursor-pointer"
              >
                🔇 إيقاف الصوت مؤقتاً
              </button>
            </div>
          </main>

          <footer className="text-center pt-2">
            <button
              onClick={() => {
                if ('speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
                setMenuStep('selection');
              }}
              className="px-12 py-4 bg-white text-black hover:bg-[#ebd6b8] rounded-full font-black text-sm tracking-widest shadow-xl transform hover:scale-[1.03] transition duration-200 cursor-pointer"
            >
              التالي: شاشة التجهيز واختيار السلاح 🔫
            </button>
          </footer>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────── */}
      {/* STEP 5: LOADOUT AND CLASS SELECTION SCREENS */}
      {/* ──────────────────────────────────────────────────────── */}
      {menuStep === 'selection' && (
        <>
          {/* Header Bar */}
          <header className="relative w-full border-b border-white/10 bg-black/40 backdrop-blur-md py-6 px-6 md:px-12 flex flex-col md:flex-row justify-between items-center z-10">
            <div>
              <div className="text-[10px] tracking-[0.2em] text-[#d9a05b] uppercase font-black mb-1 font-mono">
                جبهة القتال - معركة الفرق 11 ضد 11
              </div>
              <h1 className="text-3xl md:text-4xl font-display font-black tracking-tight uppercase italic text-white pl-2">
                سيف رويال <span className="text-transparent bg-clip-text bg-gradient-to-l from-amber-200 to-[#d9a05b] font-black italic">محاكي قتالي FPS</span>
              </h1>
            </div>
            
            {!musicStarted ? (
              <button
                onClick={handleStartMusic}
                className="mt-4 md:mt-0 px-5 py-2.5 bg-white/5 hover:bg-white/10 border border-white/20 text-xs uppercase tracking-widest rounded-full font-bold text-white cursor-pointer transition backdrop-blur-sm shadow-[0_0_15px_rgba(255,255,255,0.05)] flex items-center gap-1.5"
              >
                🔊 تشغيل الموسيقى الحزينة الحماسية
              </button>
            ) : (
              <div className="text-xs font-mono tracking-wider italic text-amber-200 bg-amber-950/15 border border-amber-900/25 px-3 py-1.5 rounded-full backdrop-blur-sm flex items-center gap-1.5">
                🎶 يعزف الآن: ترانيم الجبهة الحزينة...
              </div>
            )}
          </header>

          {/* Main Selection Area */}
          <main className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 px-6 md:px-12 py-6 z-10 flex-1 max-w-7xl mx-auto w-full">
            {/* Class Grid Selector */}
            <section className="lg:col-span-8 flex flex-col gap-6">
              <h2 className="text-xs font-mono uppercase tracking-[0.15em] text-[#d6cdbe]/60 border-b border-amber-900/10 pb-2 flex items-center gap-1.5">
                🗡️ اختر عتاد الطراز والفئة العسكرية الحليفة
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {classesConfig.map((cls) => {
                  const ClsIcon = cls.Icon;
                  const isSelected = selectedClass === cls.id;
                  return (
                    <div
                      key={cls.id}
                      onClick={() => {
                        setSelectedClass(cls.id);
                        initAudioContext();
                      }}
                      className={`p-5 rounded-2xl border cursor-pointer select-none transition duration-200 flex flex-col justify-between h-48 ${
                        isSelected
                          ? 'bg-gradient-to-br ' + cls.color + ' border-[#d9a05b]/60 shadow-[0_0_20px_rgba(217,160,91,0.15)] scale-[1.02] backdrop-blur-md animate-pulse'
                          : 'bg-black/35 hover:bg-black/45 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <div className="p-2.5 bg-white/5 rounded-xl border border-white/15 backdrop-blur-sm">
                          <ClsIcon className="w-5 h-5 text-white" />
                        </div>
                        {isSelected && (
                          <span className="px-3 py-1 text-[9px] font-mono uppercase font-black text-[#ebd6b8] bg-[#d9a05b]/20 border border-[#d9a05b]/40 rounded-full tracking-widest backdrop-blur-sm">
                            مُجهز
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-lg font-black font-display uppercase tracking-wide text-white">
                          {cls.title}
                        </h3>
                        <p className="text-xs text-[#ebd6b8]/70 font-mono mt-1 line-clamp-2">
                          السلاح الأساسي: {cls.primary}
                        </p>
                      </div>

                      <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden flex gap-0.5 border border-white/5">
                        <div 
                          className="bg-[#d9a05b]/80 h-full rounded-full" 
                          style={{ width: `${cls.statRange}%` }} 
                          title="المدى الفعال للمواجهة"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Loadout Specifications Description Card */}
              {selectedClass && (
                <div className="p-6 bg-[#161412] border border-amber-900/20 rounded-2xl backdrop-blur-md flex flex-col md:flex-row gap-6 mt-2 relative">
                  <div className="flex-1">
                    <div className="text-[10px] uppercase tracking-[0.2em] text-[#e0cfb3]/50 font-mono font-bold mb-1">
                      تفاصيل عتاد ومميزات الفئة
                    </div>
                    <h4 className="text-xl font-black text-white font-display uppercase tracking-wide">
                      {classesConfig.find((o) => o.id === selectedClass)?.title}
                    </h4>
                    <p className="text-xs text-white/70 mt-2 leading-relaxed">
                      {classesConfig.find((o) => o.id === selectedClass)?.desc}
                    </p>
                    <div className="grid grid-cols-2 gap-4 mt-4 text-xs font-mono">
                      <div>
                        <span className="text-white/45">السلاح الأساسي:</span>
                        <p className="text-white font-semibold mt-0.5">
                          {classesConfig.find((o) => o.id === selectedClass)?.primary}
                        </p>
                      </div>
                      <div>
                        <span className="text-white/45">المعدات الميدانية:</span>
                        <p className="text-[#ebd6b8] font-semibold mt-0.5">
                          {classesConfig.find((o) => o.id === selectedClass)?.perk}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Global Weather and Spawn Point Options */}
            <section className="lg:col-span-4 flex flex-col gap-6">
              {/* Weather Settings */}
              <div>
                <h2 className="text-xs font-mono uppercase tracking-[0.15em] text-[#d6cdbe]/60 border-b border-amber-900/10 pb-2 mb-4 flex items-center gap-1">
                  🌦️ الطقس والمناخ الميداني
                </h2>
                <div className="flex flex-col gap-2">
                  {[
                    {
                      id: 'rainy_mist',
                      label: 'ضباب خنادق ممطر ووحل رطب',
                      desc: 'أمطار مستمرة وضباب خنادق رمادي يعيق المواجهة البصرية البعيدة.',
                      Icon: CloudRain,
                    },
                    {
                      id: 'mud_storm',
                      label: 'عاصفة تراب ووحل حديدية تكتيكية',
                      desc: 'رؤية شبه منعدمة، وترسبات ترابية داكنة تعيق الاستطلاع البعيد.',
                      Icon: CloudFog,
                    },
                    {
                      id: 'clear_sunset',
                      label: 'الغروب الذهبي الجذاب الهادي',
                      desc: 'أشعة شمس منخفضة، وظلال ممتدة ومستويات رؤية فائقة المدى.',
                      Icon: Sun,
                    },
                  ].map((wt) => {
                    const WIcon = wt.Icon;
                    return (
                      <button
                        key={wt.id}
                        onClick={() => setWeather(wt.id as any)}
                        className={`w-full p-3.5 border rounded-xl text-right flex items-center gap-3 transition cursor-pointer backdrop-blur-sm ${
                          weather === wt.id
                            ? 'bg-[#d9a05b]/10 border-[#d9a05b]/60 text-white shadow-lg shadow-[#d9a05b]/5'
                            : 'bg-black/20 hover:bg-black/35 border-white/10 text-white/55'
                        }`}
                      >
                        <div className="p-2 bg-white/5 border border-white/10 rounded-lg ml-3">
                          <WIcon className="w-5 h-5 text-[#ebd6b8]" />
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-bold font-mono tracking-wide">{wt.label}</div>
                          <div className="text-[10px] text-white/45 font-mono mt-0.5">{wt.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Spawn Coordinates selector */}
              <div>
                <h2 className="text-xs font-mono uppercase tracking-[0.15em] text-[#d6cdbe]/60 border-b border-amber-900/10 pb-2 mb-4 flex items-center gap-1.5">
                  📍 موقع الانتشار ونزول الفصيل
                </h2>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { id: 'western_trench', label: 'خط خنادق الحلفاء الغربي (الامتداد الرئيسي)' },
                    { id: 'mill_a', label: 'الهدف (أ): طاحونة المياه المدمرة الأثرية' },
                    { id: 'trenches_b', label: 'الهدف (ب): مواجهة خنادق السد الوسطى (صراع!)' },
                  ].map((loc) => (
                    <button
                      key={loc.id}
                      onClick={() => setSpawnLoc(loc.id)}
                      className={`p-3.5 text-xs font-mono text-right rounded-xl border transition cursor-pointer backdrop-blur-sm ${
                        spawnLoc === loc.id
                          ? 'bg-[#d9a05b]/10 border-[#d9a05b]/60 text-[#d9a05b]'
                          : 'bg-black/20 hover:bg-black/35 border-white/10 text-white/45'
                      }`}
                    >
                      📍 {loc.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </main>

          {/* Deploy footer buttons layout */}
          <footer className="relative w-full py-8 px-6 md:px-12 border-t border-white/10 bg-black/45 backdrop-blur-md text-center z-10 flex flex-col justify-center items-center">
            <button
              onClick={deploy}
              className="px-16 py-4 bg-gradient-to-r from-[#d9a05b] to-[#b38854] hover:from-[#e5c090] hover:to-[#d9a05b] text-black hover:text-black border-2 border-amber-300 rounded-full font-display uppercase tracking-[0.2em] text-sm shadow-[0_4px_25px_rgba(217,160,91,0.25)] hover:shadow-[0_4px_35px_rgba(217,160,91,0.4)] font-black transform hover:scale-[1.03] transition duration-200 cursor-pointer"
            >
              النزول الميداني والقتال
            </button>
            <p className="text-[9px] uppercase font-mono tracking-[0.21em] text-white/40 mt-3">
              محاكاة جبهات سيف رويال الكبرى • حركات المعارك WASD + الماوس للتصويب السريع • منصات التابلت والجوال تعمل بالكامل عن طريق الجويستيك اللمسي
            </p>
          </footer>
        </>
      )}
    </div>
  );
}

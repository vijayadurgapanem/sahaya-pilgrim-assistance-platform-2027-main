import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Info,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import {
  createCentralBooking,
  trackBookingByIdAndPin,
} from '../services/bookingEngine';
import type {
  BookingRecord,
  BookingTrackerRecord,
  CompanionPreference,
  LanguageCode,
  SessionType,
} from '../types/sahaya';
import { QrCodeBox } from './QrCodeBox';

type IvrStep =
  | 'idle'
  | 'lang'
  | 'main'
  | 'date_part1'
  | 'date_part2'
  | 'session'
  | 'ghat'
  | 'count'
  | 'wheelchair'
  | 'mobility'
  | 'companion'
  | 'mobile_digits'
  | 'emergency_digits'
  | 'review_confirm'
  | 'confirm_result'
  | 'track_lookup'
  | 'safety_brief';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function getBcp47(lang: LanguageCode): string {
  if (lang === 'te') return 'te-IN';
  if (lang === 'hi') return 'hi-IN';
  return 'en-IN';
}

function formatCallDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildEventDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return ['2027-07-23'];
  }
  const cur = new Date(start);
  while (cur <= end && dates.length < 16) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates.length > 0 ? dates : ['2027-07-23'];
}

const MOBILITY_CHOICES: Record<string, { en: string; te: string; hi: string }> = {
  '1': {
    en: 'Difficulty walking or climbing steps',
    te: 'నడక లేదా మెట్లు ఎక్కడం కష్టం',
    hi: 'चलने या सीढ़ियां चढ़ने में कठिनाई',
  },
  '2': {
    en: 'Vision or hearing support needed',
    te: 'దృష్టి లేదా వినికిడి సహాయం అవసరం',
    hi: 'दृष्टि या सुनने में सहायता आवश्यक',
  },
  '3': {
    en: 'Elderly guided escort support',
    te: 'వృద్ధుల మార్గదర్శక సహాయం',
    hi: 'वरिष्ठ नागरिक मार्गदर्शन सहायता',
  },
  '4': {
    en: 'Other mobility or assisted bathing support',
    te: 'ఇతర కదలిక లేదా స్నాన సహాయం',
    hi: 'अन्य गतिशीलता या स्नान सहायता',
  },
};

export const IvrKeypadSimulator: React.FC = () => {
  const { t, ghats, advisories, eventSettings, language, setLanguage } = useSahaya();

  const [callActive, setCallActive] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [step, setStep] = useState<IvrStep>('idle');
  const [ivrLang, setIvrLang] = useState<LanguageCode>(language);
  const [demoMode, setDemoMode] = useState(false);

  // Collected booking selections (ALL fillable purely via numeric keypad!)
  const eventDates = useMemo(
    () => buildEventDates(eventSettings.startDate, eventSettings.endDate),
    [eventSettings.startDate, eventSettings.endDate]
  );
  const [visitDate, setVisitDate] = useState(eventDates[0] || '2027-07-23');
  const [session, setSession] = useState<SessionType>('morning');
  const [preferredGhatId, setPreferredGhatId] = useState<string>('');
  const [pilgrimsCount, setPilgrimsCount] = useState<number>(1);
  const [wheelchairRequired, setWheelchairRequired] = useState<boolean>(true);
  const [mobilityKey, setMobilityKey] = useState<string>('1');
  const [companion, setCompanion] = useState<CompanionPreference>('sahaya_volunteer');
  const [callerMobile, setCallerMobile] = useState('');
  const [optionalCallerName, setOptionalCallerName] = useState('');
  const [emergPhone, setEmergPhone] = useState('');
  const [emergConsent, setEmergConsent] = useState(true);

  // Status lookup via numeric keypad (6-digit suffix + 4-digit PIN)
  const [lookupSuffix, setLookupSuffix] = useState('');
  const [lookupPin, setLookupPin] = useState('');
  const [lookupField, setLookupField] = useState<'id' | 'pin'>('id');
  const [tracked, setTracked] = useState<BookingTrackerRecord | null>(null);

  const [bookingResult, setBookingResult] = useState<BookingRecord | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [keyLog, setKeyLog] = useState<string[]>([]);

  // Voice synthesis & recognition states
  const [audioMuted, setAudioMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceStatusNote, setVoiceStatusNote] = useState('');
  const [speechSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );
  const [recognitionSupported] = useState<boolean>(
    () => getSpeechRecognitionCtor() !== null
  );

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const requestIdempotencyRef = useRef<string>('');

  const eligibleGhats = useMemo(
    () =>
      ghats.filter(
        (g) =>
          !g.bookingsSuspended &&
          g.status !== 'Closed' &&
          g.status !== 'Restricted' &&
          g.status !== 'Safety Alert'
      ),
    [ghats]
  );

  const preferredGhat = useMemo(
    () => ghats.find((g) => g.ghatId === preferredGhatId) || null,
    [ghats, preferredGhatId]
  );

  useEffect(() => {
    if (!callActive) return;
    const timer = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callActive]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakPrompt = useCallback(
    (text: string, langOverride?: LanguageCode) => {
      if (audioMuted || !speechSupported || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        const targetLang = getBcp47(langOverride || ivrLang);
        utter.lang = targetLang;
        utter.rate = 0.92;
        utter.pitch = 1;

        const voices = window.speechSynthesis.getVoices();
        const prefix = targetLang.split('-')[0].toLowerCase();
        const matchedVoice =
          voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
        if (matchedVoice) {
          utter.voice = matchedVoice;
        }

        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    [audioMuted, ivrLang, speechSupported]
  );

  const buildSpokenScript = useCallback(
    (targetStep: IvrStep, lang: LanguageCode): string => {
      if (targetStep === 'lang') {
        return 'Welcome to SAHAYA Godavari Pushkaralu 2027 Pilgrim Assistance. Press 1 for English. Telugu kosam 2 nokkandi. Hindi ke liye 3 dabayein. Press 9 to repeat, or 0 to exit.';
      }

      if (targetStep === 'main') {
        if (lang === 'te') {
          return 'సహాయ ప్రధాన మెనూ. ముందస్తు సహాయ బుకింగ్ కోసం 1 నొక్కండి. మీ బుకింగ్ స్థితి తెలుసుకోవడానికి 2 నొక్కండి. భద్రత మరియు సహాయ సూచనల కోసం 3 నొక్కండి. మళ్లీ వినడానికి 9, వెనుకకు స్టార్, కాల్ ముగించడానికి 0 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'सहाया मुख्य मेनू। अग्रिम सहायता बुकिंग के लिए 1 दबाएं। अपनी बुकिंग स्थिति जानने के लिए 2 दबाएं। सुरक्षा और सहायता निर्देशों के लिए 3 दबाएं। दोहराने के लिए 9, वापस जाने के लिए स्टार या कॉल समाप्त करने के लिए 0 दबाएं।';
        }
        return 'SAHAYA Main Menu. Press 1 to request Advance Pilgrim Assistance. Press 2 to Check Booking Status. Press 3 for Safety and Assistance Instructions. Press 9 to repeat, star to go back, or 0 to end the call.';
      }

      if (targetStep === 'date_part1') {
        const firstSix = eventDates
          .slice(0, 6)
          .map((d, i) => `Press ${i + 1} for ${d}`)
          .join('. ');
        if (lang === 'te') {
          return `మీ సందర్శన తేదీని ఎంచుకోండి. ${firstSix}. తర్వాతి తేదీల కోసం 7 నొక్కండి. మళ్లీ వినడానికి 9, వెనుకకు స్టార్ నొక్కండి.`;
        }
        if (lang === 'hi') {
          return `अपनी यात्रा की तारीख चुनें। ${firstSix}. आगे की तारीखों के लिए 7 दबाएं। दोहराने के लिए 9, वापस जाने के लिए स्टार दबाएं।`;
        }
        return `Select your Pushkaralu visit date. ${firstSix}. Press 7 for later dates. Press 9 to repeat, or star to go back.`;
      }

      if (targetStep === 'date_part2') {
        const nextSix = eventDates
          .slice(6, 12)
          .map((d, i) => `Press ${i + 1} for ${d}`)
          .join('. ');
        if (lang === 'te') {
          return `తర్వాతి తేదీలు. ${nextSix}. మొదటి తేదీలకు వెళ్లడానికి స్టార్ నొక్కండి.`;
        }
        if (lang === 'hi') {
          return `आगे की तारीखें। ${nextSix}. पहले की तारीखों के लिए स्टार दबाएं।`;
        }
        return `Later Pushkaralu dates. ${nextSix}. Press star to return to earlier dates.`;
      }

      if (targetStep === 'session') {
        if (lang === 'te') {
          return 'సెషన్ ఎంచుకోండి. ఉదయం కోసం 1 నొక్కండి. మధ్యాహ్నం కోసం 2 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'सत्र चुनें। सुबह के सत्र के लिए 1 दबाएं। दोपहर के सत्र के लिए 2 दबाएं।';
        }
        return 'Select your preferred session. Press 1 for Morning, 6 AM to 12 noon. Press 2 for Afternoon, 2 PM to 7 PM.';
      }

      if (targetStep === 'ghat') {
        const list = eligibleGhats
          .slice(0, 4)
          .map((g, i) => `Press ${i + 1} for ${g.name.split('(')[0].trim()}`)
          .join('. ');
        if (lang === 'te') {
          return `ఘాట్ ప్రాధాన్యత ఎంచుకోండి. ${list}. స్వయంచాలక సురక్షిత ఘాట్ కోసం 5 నొక్కండి.`;
        }
        if (lang === 'hi') {
          return `पसंदीदा घाट चुनें। ${list}. स्वचालित सुरक्षित घाट के लिए 5 दबाएं।`;
        }
        return `Select your preferred Ghat, or press 5 for automatic safest Ghat allocation. ${list}.`;
      }

      if (targetStep === 'count') {
        if (lang === 'te') {
          return 'యాత్రికుల సంఖ్యను ఎంచుకోండి. 1, 2, 3 లేదా 4 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'यात्रियों की संख्या चुनें। 1, 2, 3 या 4 दबाएं।';
        }
        return 'How many pilgrims are in your group? Press 1, 2, 3, or 4 on the keypad.';
      }

      if (targetStep === 'wheelchair') {
        if (lang === 'te') {
          return 'వీల్‌చైర్ అవసరమా? అవును అయితే 1, అవసరం లేకపోతే 2 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'क्या आपको व्हीलचेयर चाहिए? हां के लिए 1 दबाएं। नहीं के लिए 2 दबाएं।';
        }
        return 'Do you need a wheelchair? Press 1 for Yes, wheelchair required. Press 2 for No wheelchair needed.';
      }

      if (targetStep === 'mobility') {
        if (lang === 'te') {
          return 'సహాయ అవసరాన్ని ఎంచుకోండి. నడక కష్టం కోసం 1, దృష్టి లేదా వినికిడి కోసం 2, వృద్ధుల సహాయం కోసం 3, ఇతర సహాయం కోసం 4 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'सहायता आवश्यकता चुनें। चलने में कठिनाई के लिए 1, दृष्टि या सुनने के लिए 2, वरिष्ठ नागरिक मार्गदर्शन के लिए 3, अन्य सहायता के लिए 4 दबाएं।';
        }
        return 'Select mobility support type. Press 1 for difficulty walking or steps. Press 2 for vision or hearing support. Press 3 for elderly guided escort. Press 4 for other mobility aid.';
      }

      if (targetStep === 'companion') {
        if (lang === 'te') {
          return 'సహాయకుని ఎంచుకోండి. కుటుంబ సహాయకుని కోసం 1 నొక్కండి. సహాయ వాలంటీర్ కోసం 2 నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'साथी का विकल्प चुनें। एक पारिवारिक सहयोगी के लिए 1 दबाएं। सहाया स्वयंसेवक के लिए 2 दबाएं।';
        }
        return 'Select your companion option. Press 1 for One Family Companion. Press 2 for a SAHAYA Volunteer Escort.';
      }

      if (targetStep === 'mobile_digits') {
        if (lang === 'te') {
          return 'కీప్యాడ్ ద్వారా మీ 10 అంకెల మొబైల్ నంబర్ నొక్కండి, ఆపై హాష్ నొక్కండి. పేరు టైప్ చేయడం తప్పనిసరి కాదు; హెల్ప్ డెస్క్ వద్ద పూర్తి చేస్తాము.';
        }
        if (lang === 'hi') {
          return 'कीपैड से अपना 10 अंकों का मोबाइल नंबर दर्ज करें, फिर हैश दबाएं। नाम टाइप करना आवश्यक नहीं है; हेल्प डेस्क पर नाम पूरा किया जाएगा।';
        }
        return 'Using the numeric keypad, enter your 10-digit mobile number, then press hash to continue. Typing your name is NOT required; the Help Desk will complete it when you arrive.';
      }

      if (targetStep === 'emergency_digits') {
        if (lang === 'te') {
          return 'అత్యవసర కుటుంబ ఫోన్ నంబర్ కోసం 10 అంకెలు నొక్కి హాష్ నొక్కండి. లేదా ఇప్పుడే వదిలివేయడానికి నేరుగా హాష్ నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'आपातकालीन पारिवारिक नंबर के 10 अंक दर्ज करें और हैश दबाएं, या इसे अभी छोड़ने के लिए सीधे हैश दबाएं।';
        }
        return 'Optionally enter a 10-digit emergency family phone number using the keypad, then press hash. Or press hash right now to skip and provide it at the Help Desk.';
      }

      if (targetStep === 'review_confirm') {
        const ghatText = preferredGhat ? preferredGhat.name.split('(')[0].trim() : 'Automatic safest Ghat';
        const wcText = wheelchairRequired ? 'Wheelchair requested' : 'No wheelchair';
        const compText = companion === 'sahaya_volunteer' ? 'SAHAYA Volunteer' : 'Family Companion';
        const spacedMobile = callerMobile.split('').join(' ');
        if (lang === 'te') {
          return `మీ అభ్యర్థన సారాంశం. తేదీ ${visitDate}, ${session === 'morning' ? 'ఉదయం' : 'మధ్యాహ్నం'}, ఘాట్ ${ghatText}, ${pilgrimsCount} మంది యాత్రికులు, ${wheelchairRequired ? 'వీల్‌చైర్ అవసరం' : 'వీల్‌చైర్ వద్దు'}, మొబైల్ ${spacedMobile}. నిర్ధారించి సమర్పించడానికి 1 నొక్కండి. మార్చడానికి 2 నొక్కండి. మళ్లీ వినడానికి 9 నొక్కండి.`;
        }
        if (lang === 'hi') {
          return `आपके अनुरोध का सारांश। तारीख ${visitDate}, ${session === 'morning' ? 'सुबह' : 'दोपहर'}, घाट ${ghatText}, ${pilgrimsCount} यात्री, ${wheelchairRequired ? 'व्हीलचेयर चाहिए' : 'व्हीलचेयर नहीं'}, मोबाइल ${spacedMobile}। पुष्टि करने के लिए 1 दबाएं। बदलने के लिए 2 दबाएं। दोहराने के लिए 9 दबाएं।`;
        }
        return `Please review your request. Visit date ${visitDate}, ${session} session, ${ghatText}, ${pilgrimsCount} pilgrim, ${wcText}, ${compText}, mobile number ${spacedMobile}. Press 1 to confirm and submit. Press 2 to edit. Press 9 to repeat. Press 0 to cancel.`;
      }

      if (targetStep === 'track_lookup') {
        if (lang === 'te') {
          return 'మీ బుకింగ్ ఐడి చివరి 6 అంకెలు మరియు 4 అంకెల పిన్ నొక్కి హాష్ నొక్కండి.';
        }
        if (lang === 'hi') {
          return 'अपनी बुकिंग आईडी के अंतिम 6 अंक और 4 अंकों का पिन दर्ज करें, फिर हैश दबाएं।';
        }
        return 'Enter the 6 digits of your Booking ID using the keypad, press hash, then enter your 4-digit PIN and press hash to hear your booking status.';
      }

      if (targetStep === 'safety_brief') {
        const helplineVoice =
          eventSettings.helplineVerified && eventSettings.helplineNumber
            ? `Official SAHAYA helpline number is ${eventSettings.helplineNumber}.`
            : 'Official helpline number will be published by event organisers.';
        const restrictedList = advisories
          .filter((a) => a.status === 'Restricted' || a.status === 'Closed' || a.status === 'Safety Alert')
          .map((a) => `${a.ghatName.split('(')[0]} is ${a.status}`)
          .join('. ');
        if (lang === 'te') {
          return `సహాయ భద్రత సూచనలు. మీ కేటాయించిన 30 నిమిషాల సమయంలో ఘాట్ హెల్ప్ డెస్క్‌కు చేరుకోండి. నది బారికేడ్లు దాటకండి. ${helplineVoice} ప్రధాన మెనూ కోసం స్టార్, మళ్లీ వినడానికి 9 నొక్కండి.`;
        }
        if (lang === 'hi') {
          return `सहाया सुरक्षा निर्देश। अपने आवंटित 30 मिनट के समय पर घाट हेल्प डेस्क पर पहुंचें। नदी बैरिकेड पार न करें। ${helplineVoice} मुख्य मेनू के लिए स्टार और दोहराने के लिए 9 दबाएं।`;
        }
        return `SAHAYA River Safety Instructions. Report to your assigned Ghat Help Desk during your 30-minute arrival window. Stay inside marked safety barricades and bathe only with your companion or SAHAYA volunteer. ${restrictedList} ${helplineVoice} Press 9 to repeat or star for main menu.`;
      }

      return '';
    },
    [
      advisories,
      callerMobile,
      companion,
      eligibleGhats,
      eventDates,
      eventSettings.helplineNumber,
      eventSettings.helplineVerified,
      pilgrimsCount,
      preferredGhat,
      session,
      visitDate,
      wheelchairRequired,
    ]
  );

  useEffect(() => {
    if (!callActive || step === 'idle' || step === 'confirm_result') return;
    const script = buildSpokenScript(step, ivrLang);
    if (script) {
      speakPrompt(script, ivrLang);
    }
  }, [callActive, step, ivrLang, buildSpokenScript, speakPrompt]);

  const startDemoCall = () => {
    setCallActive(true);
    setCallSeconds(0);
    setBookingResult(null);
    setTracked(null);
    setStatusMessage('');
    setVoiceTranscript('');
    setVoiceStatusNote('');
    setKeyLog([]);
    setCallerMobile('');
    setOptionalCallerName('');
    setEmergPhone('');
    setLookupSuffix('');
    setLookupPin('');
    setLookupField('id');
    requestIdempotencyRef.current = `ivr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setStep('lang');
  };

  const endDemoCall = useCallback(() => {
    stopSpeaking();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
    setCallActive(false);
    setStep('idle');
    setVoiceStatusNote('Simulated IVR call ended.');
  }, [stopSpeaking]);

  const handleSubmitIvrBooking = useCallback(async () => {
    setStatusMessage('');
    const cleanMobile = callerMobile.replace(/\D/g, '');
    if (cleanMobile.length < 10) {
      const msg = 'Please enter a valid 10-digit mobile number first.';
      setStatusMessage(msg);
      speakPrompt(msg, ivrLang);
      setStep('mobile_digits');
      return;
    }

    setBusy(true);
    speakPrompt(
      ivrLang === 'te'
        ? 'ధన్యవాదాలు. మీ అభ్యర్థనను కేంద్ర సహాయ వ్యవస్థకు పంపుతున్నాము.'
        : ivrLang === 'hi'
          ? 'धन्यवाद। आपका अनुरोध केंद्रीय सहाया प्रणाली को भेजा जा रहा है।'
          : 'Thank you. Submitting your request to the central SAHAYA allocation engine now.',
      ivrLang
    );

    try {
      const mobDesc = MOBILITY_CHOICES[mobilityKey]?.en || 'IVR mobility assistance';
      const res = await createCentralBooking(
        {
          bookingType: 'ivr',
          channel: 'ivr',
          idempotencyKey: requestIdempotencyRef.current || undefined,
          pilgrimName: optionalCallerName.trim(), // Intentionally optional for non-literate callers!
          mobile: cleanMobile,
          age: 68,
          preferredLanguage: ivrLang,
          visitDate,
          session,
          preferredGhatId: preferredGhatId || undefined,
          pilgrimsCount,
          mobilityRequirements: `IVR Keypad Request: ${mobDesc}`,
          wheelchairRequired,
          companionPreference: companion,
          emergencyContactName: emergPhone.replace(/\D/g, '').length >= 10 ? 'Family Emergency Contact (IVR)' : '',
          emergencyContactPhone: emergPhone.replace(/\D/g, ''),
          emergencyContactConsent: emergConsent,
          allowWaitlist: true,
          demoMode,
        },
        ghats,
        eventSettings
      );

      if (res.ok && res.booking) {
        setBookingResult(res.booking);
        setStep('confirm_result');
        const b = res.booking;
        const spacedId = b.bookingId.split('').join(' ');
        const spacedPin = b.bookingPin.split('').join(' ');
        const isConfirmed =
          b.status === 'Ready for Arrival' ||
          b.status === 'Booking Confirmed' ||
          b.status === 'Confirmed';

        let spokenConfirm = '';
        if (b.status === 'Pending Allocation') {
          spokenConfirm = `Your request is saved and pending final 3-day confirmation. Your Booking Reference is ${spacedId}. Your 4-digit PIN is ${spacedPin}. Tentative Ghat is ${b.ghatName.split('(')[0]} on ${b.visitDate}, reporting window ${b.arrivalWindow}. Final confirmation and your QR pass will be issued 3 days before your visit date.${
            b.profileIncomplete
              ? ' Because you booked by keypad without typing a name, the Help Desk will complete your name when you arrive.'
              : ''
          }`;
        } else if (isConfirmed) {
          spokenConfirm = `Your SAHAYA booking is confirmed${b.isDemo ? ' in Demo Mode' : ''}. Booking Reference ${spacedId}. Four digit PIN ${spacedPin}. Assigned Ghat is ${b.ghatName.split('(')[0]} on ${b.visitDate}, reporting window ${b.arrivalWindow}.`;
        } else {
          spokenConfirm = `Your SAHAYA request ${spacedId} is recorded with status ${b.status}. Your 4-digit PIN is ${spacedPin}. Check Track My Booking or contact the Help Desk for updates.`;
        }
        speakPrompt(spokenConfirm, ivrLang);
      } else {
        const errText =
          res.reason || 'Booking request could not be allocated automatically.';
        setStatusMessage(errText);
        speakPrompt(errText, ivrLang);
      }
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : 'Central booking engine error.';
      setStatusMessage(errText);
      speakPrompt(errText, ivrLang);
    } finally {
      setBusy(false);
    }
  }, [
    callerMobile,
    companion,
    demoMode,
    emergConsent,
    emergPhone,
    eventSettings,
    ghats,
    ivrLang,
    mobilityKey,
    optionalCallerName,
    pilgrimsCount,
    preferredGhatId,
    session,
    speakPrompt,
    visitDate,
    wheelchairRequired,
  ]);

  const handleIvrTrack = useCallback(async () => {
    setStatusMessage('');
    setTracked(null);
    const fullId = lookupSuffix.toUpperCase().startsWith('SHY-')
      ? lookupSuffix.trim().toUpperCase()
      : `SHY-2027-${lookupSuffix.replace(/\D/g, '')}`;
    if (fullId.length < 10 || lookupPin.replace(/\D/g, '').length < 4) {
      const msg = 'Enter the 6-digit booking number and 4-digit PIN first.';
      setStatusMessage(msg);
      speakPrompt(msg, ivrLang);
      return;
    }
    setBusy(true);
    try {
      const res = await trackBookingByIdAndPin(fullId, lookupPin);
      if (res) {
        setTracked(res);
        speakPrompt(
          `Booking ${res.bookingId} is currently ${res.status}. Ghat ${res.ghatName.split('(')[0]}, date ${res.visitDate}, window ${res.arrivalWindow}. ${res.nextSteps || ''}`,
          ivrLang
        );
      } else {
        const msg = 'No booking matched that Booking ID and 4-digit PIN.';
        setStatusMessage(msg);
        speakPrompt(msg, ivrLang);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lookup failed.';
      setStatusMessage(msg);
      speakPrompt(msg, ivrLang);
    } finally {
      setBusy(false);
    }
  }, [ivrLang, lookupPin, lookupSuffix, speakPrompt]);

  const isDigitEntryStep =
    step === 'mobile_digits' ||
    step === 'emergency_digits' ||
    step === 'track_lookup';

  const handleKeyPress = useCallback(
    (key: string) => {
      if (!callActive) {
        startDemoCall();
        return;
      }
      setKeyLog((prev) => [...prev.slice(-11), key]);
      setStatusMessage('');

      // During numeric digit entry steps, 0-9 enter digits, * backspaces/goes back, # advances
      if (step === 'mobile_digits') {
        if (/^[0-9]$/.test(key)) {
          setCallerMobile((prev) => (prev.length < 10 ? prev + key : prev));
          return;
        }
        if (key === '*') {
          if (callerMobile.length > 0) {
            setCallerMobile((prev) => prev.slice(0, -1));
          } else {
            setStep('companion');
          }
          return;
        }
        if (key === '#') {
          if (callerMobile.replace(/\D/g, '').length < 10) {
            const msg = `Entered ${callerMobile.length} digits. Please enter all 10 digits of your mobile number.`;
            setStatusMessage(msg);
            speakPrompt(msg, ivrLang);
          } else {
            setStep('emergency_digits');
          }
          return;
        }
        return;
      }

      if (step === 'emergency_digits') {
        if (/^[0-9]$/.test(key)) {
          setEmergPhone((prev) => (prev.length < 10 ? prev + key : prev));
          return;
        }
        if (key === '*') {
          if (emergPhone.length > 0) {
            setEmergPhone((prev) => prev.slice(0, -1));
          } else {
            setStep('mobile_digits');
          }
          return;
        }
        if (key === '#') {
          if (emergPhone.length > 0 && emergPhone.length < 10) {
            const msg =
              'Please complete all 10 digits of the emergency phone, or clear with star and press hash to skip.';
            setStatusMessage(msg);
            speakPrompt(msg, ivrLang);
          } else {
            setStep('review_confirm');
          }
          return;
        }
        return;
      }

      if (step === 'track_lookup') {
        if (/^[0-9]$/.test(key)) {
          if (lookupField === 'id') {
            setLookupSuffix((prev) => (prev.length < 6 ? prev + key : prev));
          } else {
            setLookupPin((prev) => (prev.length < 4 ? prev + key : prev));
          }
          return;
        }
        if (key === '*') {
          if (lookupField === 'pin') {
            if (lookupPin.length > 0) setLookupPin((p) => p.slice(0, -1));
            else setLookupField('id');
          } else if (lookupSuffix.length > 0) {
            setLookupSuffix((p) => p.slice(0, -1));
          } else {
            setStep('main');
          }
          return;
        }
        if (key === '#') {
          if (lookupField === 'id' && lookupSuffix.length >= 6) {
            setLookupField('pin');
            speakPrompt('Now enter your 4-digit PIN and press hash.', ivrLang);
          } else {
            void handleIvrTrack();
          }
          return;
        }
        return;
      }

      // Global menu controls on all menu steps
      if (key === '0') {
        endDemoCall();
        return;
      }
      if (key === '9') {
        const script = buildSpokenScript(step, ivrLang);
        if (script) speakPrompt(script, ivrLang);
        return;
      }

      if (key === '*') {
        if (step === 'main') setStep('lang');
        else if (step === 'date_part1' || step === 'safety_brief') setStep('main');
        else if (step === 'date_part2') setStep('date_part1');
        else if (step === 'session') setStep('date_part1');
        else if (step === 'ghat') setStep('session');
        else if (step === 'count') setStep('ghat');
        else if (step === 'wheelchair') setStep('count');
        else if (step === 'mobility') setStep('wheelchair');
        else if (step === 'companion') setStep('mobility');
        else if (step === 'review_confirm') setStep('emergency_digits');
        else if (step === 'confirm_result') setStep('main');
        return;
      }

      if (step === 'lang') {
        if (key === '1') {
          setIvrLang('en');
          setLanguage('en');
          setStep('main');
        } else if (key === '2') {
          setIvrLang('te');
          setLanguage('te');
          setStep('main');
        } else if (key === '3') {
          setIvrLang('hi');
          setLanguage('hi');
          setStep('main');
        }
        return;
      }

      if (step === 'main') {
        if (key === '1') {
          requestIdempotencyRef.current = `ivr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          setStep('date_part1');
        } else if (key === '2') {
          setLookupField('id');
          setStep('track_lookup');
        } else if (key === '3') {
          setStep('safety_brief');
        }
        return;
      }

      if (step === 'date_part1') {
        if (key === '7' && eventDates.length > 6) {
          setStep('date_part2');
          return;
        }
        const idx = Number(key) - 1;
        if (idx >= 0 && idx < Math.min(6, eventDates.length)) {
          setVisitDate(eventDates[idx]);
          setStep('session');
        }
        return;
      }

      if (step === 'date_part2') {
        const idx = Number(key) - 1 + 6;
        if (idx >= 6 && idx < eventDates.length) {
          setVisitDate(eventDates[idx]);
          setStep('session');
        }
        return;
      }

      if (step === 'session') {
        if (key === '1') {
          setSession('morning');
          setStep('ghat');
        } else if (key === '2') {
          setSession('afternoon');
          setStep('ghat');
        }
        return;
      }

      if (step === 'ghat') {
        if (key === '5') {
          setPreferredGhatId('');
          setStep('count');
          return;
        }
        const idx = Number(key) - 1;
        if (idx >= 0 && idx < eligibleGhats.length) {
          setPreferredGhatId(eligibleGhats[idx].ghatId);
          setStep('count');
        }
        return;
      }

      if (step === 'count') {
        if (['1', '2', '3', '4'].includes(key)) {
          setPilgrimsCount(Number(key));
          setStep('wheelchair');
        }
        return;
      }

      if (step === 'wheelchair') {
        if (key === '1') {
          setWheelchairRequired(true);
          setStep('mobility');
        } else if (key === '2') {
          setWheelchairRequired(false);
          setStep('mobility');
        }
        return;
      }

      if (step === 'mobility') {
        if (['1', '2', '3', '4'].includes(key)) {
          setMobilityKey(key);
          setStep('companion');
        }
        return;
      }

      if (step === 'companion') {
        if (key === '1') {
          setCompanion('family_companion');
          setStep('mobile_digits');
        } else if (key === '2') {
          setCompanion('sahaya_volunteer');
          setStep('mobile_digits');
        }
        return;
      }

      if (step === 'review_confirm') {
        if (key === '1' || key === '#') {
          void handleSubmitIvrBooking();
        } else if (key === '2') {
          setStep('date_part1');
        }
      }
    },
    [
      buildSpokenScript,
      callActive,
      callerMobile,
      eligibleGhats,
      emergPhone,
      endDemoCall,
      eventDates,
      handleIvrTrack,
      handleSubmitIvrBooking,
      ivrLang,
      lookupField,
      lookupPin,
      lookupSuffix,
      setLanguage,
      speakPrompt,
      step,
    ]
  );

  const handleSpokenCommand = useCallback(
    (rawTranscript: string) => {
      const text = rawTranscript.trim().toLowerCase();
      setVoiceTranscript(rawTranscript.trim());

      if (!isDigitEntryStep) {
        if (/\b(exit|end|cancel|hang up|bye|zero|0)\b/.test(text)) {
          handleKeyPress('0');
          return;
        }
        if (/\b(repeat|again|replay|nine|9)\b/.test(text)) {
          handleKeyPress('9');
          return;
        }
        if (/\b(back|previous|star)\b/.test(text)) {
          handleKeyPress('*');
          return;
        }
      }

      if (isDigitEntryStep) {
        const digits = text.replace(/\D/g, '');
        if (digits.length > 0) {
          for (const d of digits) handleKeyPress(d);
          return;
        }
        if (/\b(done|submit|next|skip|hash)\b/.test(text)) {
          handleKeyPress('#');
          return;
        }
      }

      if (/\b(1|one|english|morning|yes|wheelchair|family|confirm|book)\b/.test(text)) {
        handleKeyPress('1');
      } else if (/\b(2|two|telugu|afternoon|no|volunteer|status|edit)\b/.test(text)) {
        handleKeyPress('2');
      } else if (/\b(3|three|hindi|safety)\b/.test(text)) {
        handleKeyPress('3');
      } else if (/\b(4|four)\b/.test(text)) {
        handleKeyPress('4');
      } else if (/\b(5|five|auto|any)\b/.test(text)) {
        handleKeyPress('5');
      } else if (/\b(6|six)\b/.test(text)) {
        handleKeyPress('6');
      } else if (/\b(7|seven|more|later)\b/.test(text)) {
        handleKeyPress('7');
      } else {
        setVoiceStatusNote(
          `Heard "${rawTranscript}". Say a number or tap the large keypad buttons.`
        );
      }
    },
    [handleKeyPress, isDigitEntryStep]
  );

  const toggleVoiceListening = () => {
    if (!callActive) return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceStatusNote(
        'Voice input is not supported in this browser. The numeric keypad works for every single step.'
      );
      return;
    }

    stopSpeaking();
    setVoiceStatusNote('');
    try {
      const recognition = new Ctor();
      recognition.lang = getBcp47(ivrLang);
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceStatusNote('Listening... Speak a digit or choice.');
      };
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => {
        setIsListening(false);
        setVoiceStatusNote(
          'Microphone unavailable or no speech heard. Use the numeric keypad anytime.'
        );
      };
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) handleSpokenCommand(transcript);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatusNote('Microphone could not start. Please use the keypad.');
    }
  };

  const renderPromptScript = () => {
    if (!callActive || step === 'idle') {
      return (
        <div className="space-y-4 py-4">
          <p className="text-xl font-bold text-[#0F2B46]">
            {t.ivr.readyHeading}
          </p>
          <p className="text-base text-[#334E68] leading-relaxed">
            {t.ivr.readyBody}
          </p>
          <button
            type="button"
            onClick={startDemoCall}
            className="inline-flex items-center gap-2.5 px-6 py-4 min-h-[54px] rounded-xl bg-[#15803D] text-white font-bold text-base hover:bg-[#166534] transition-colors cursor-pointer"
          >
            <PhoneCall className="w-5 h-5" />
            <span>{t.ivr.startCall}</span>
          </button>
        </div>
      );
    }

    switch (step) {
      case 'lang':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              1. Select Language / భాష ఎంచుకోండి / भाषा चुनें
            </p>
            <ul className="space-y-2 text-base text-[#334E68] font-mono">
              <li>Press 1 — English</li>
              <li>Press 2 — తెలుగు (Telugu)</li>
              <li>Press 3 — हिन्दी (Hindi)</li>
              <li className="text-xs text-[#627D98] pt-1">
                9 Repeat · 0 End Call
              </li>
            </ul>
          </div>
        );

      case 'main':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">Main Menu</p>
            <ul className="space-y-2 text-base text-[#334E68] font-mono">
              <li>Press 1 — Advance Pilgrim Assistance Booking (No typing needed)</li>
              <li>Press 2 — Check Booking Status (Keypad ID &amp; PIN)</li>
              <li>Press 3 — Spoken Safety &amp; Assistance Instructions</li>
              <li className="text-xs text-[#627D98] pt-1">
                9 Repeat · * Back · 0 End Call
              </li>
            </ul>
          </div>
        );

      case 'date_part1':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 1/9 — Choose Pushkaralu Visit Date (Days 1–6)
            </p>
            <ul className="space-y-1.5 text-base text-[#334E68] font-mono">
              {eventDates.slice(0, 6).map((d, idx) => (
                <li key={d}>
                  Press {idx + 1} — {d}
                </li>
              ))}
              {eventDates.length > 6 && (
                <li className="font-bold text-[#0D6E6E]">
                  Press 7 — Later dates (Days 7–{eventDates.length})
                </li>
              )}
            </ul>
          </div>
        );

      case 'date_part2':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 1/9 — Choose Pushkaralu Visit Date (Days 7–{eventDates.length})
            </p>
            <ul className="space-y-1.5 text-base text-[#334E68] font-mono">
              {eventDates.slice(6, 12).map((d, idx) => (
                <li key={d}>
                  Press {idx + 1} — {d}
                </li>
              ))}
              <li className="text-xs text-[#627D98] pt-1">Press * for earlier dates</li>
            </ul>
          </div>
        );

      case 'session':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 2/9 — Choose Session ({visitDate})
            </p>
            <ul className="space-y-2 text-base text-[#334E68] font-mono">
              <li>Press 1 — Morning Session (06:00 – 12:00)</li>
              <li>Press 2 — Afternoon Session (14:00 – 19:00)</li>
            </ul>
          </div>
        );

      case 'ghat':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 3/9 — Preferred Accessible Ghat
            </p>
            <p className="text-xs text-[#486581]">
              Central allocation automatically assigns your 30-minute reporting window based on safety and wheelchair pool.
            </p>
            <ul className="space-y-1.5 text-base text-[#334E68] font-mono">
              {eligibleGhats.slice(0, 4).map((g, i) => (
                <li key={g.ghatId}>
                  Press {i + 1} — {g.name.split('(')[0].trim()}
                </li>
              ))}
              <li className="font-bold text-[#0D6E6E]">
                Press 5 — Auto-select safest Ghat
              </li>
            </ul>
          </div>
        );

      case 'count':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 4/9 — Number of Pilgrims (1 to 4)
            </p>
            <ul className="space-y-1.5 text-base text-[#334E68] font-mono">
              <li>Press 1 — 1 Pilgrim</li>
              <li>Press 2 — 2 Pilgrims</li>
              <li>Press 3 — 3 Pilgrims</li>
              <li>Press 4 — 4 Pilgrims</li>
            </ul>
          </div>
        );

      case 'wheelchair':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 5/9 — Wheelchair Required?
            </p>
            <ul className="space-y-2 text-base text-[#334E68] font-mono">
              <li>Press 1 — Yes, Reserve Wheelchair</li>
              <li>Press 2 — No Wheelchair Needed</li>
            </ul>
          </div>
        );

      case 'mobility':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 6/9 — Mobility &amp; Support Need
            </p>
            <ul className="space-y-1.5 text-base text-[#334E68] font-mono">
              {Object.entries(MOBILITY_CHOICES).map(([k, label]) => (
                <li key={k}>
                  Press {k} — {label[ivrLang] || label.en}
                </li>
              ))}
            </ul>
          </div>
        );

      case 'companion':
        return (
          <div className="space-y-3">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 7/9 — Companion Preference
            </p>
            <ul className="space-y-2 text-base text-[#334E68] font-mono">
              <li>Press 1 — One Family Companion</li>
              <li>Press 2 — SAHAYA Volunteer Escort</li>
            </ul>
          </div>
        );

      case 'mobile_digits':
        return (
          <div className="space-y-4">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 8/9 — Enter 10-Digit Mobile Number via Keypad
            </p>
            <div className="p-4 rounded-xl bg-white border-2 border-[#0D6E6E] font-mono text-2xl tracking-widest text-center text-[#0F2B46]">
              {callerMobile ? callerMobile : '_ _ _ _ _ _ _ _ _ _'}
              <span className="block text-xs font-sans tracking-normal text-[#486581] mt-1">
                {callerMobile.length}/10 digits · Press * to delete · Press # to continue
              </span>
            </div>
            <div className="pt-1">
              <label className="block text-xs font-semibold text-[#486581] mb-1">
                Pilgrim Name (Completely Optional — Non-literate callers can leave blank)
              </label>
              <input
                type="text"
                value={optionalCallerName}
                onChange={(e) => setOptionalCallerName(e.target.value)}
                placeholder="Optional — Help Desk completes at check-in if left blank"
                className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              />
            </div>
          </div>
        );

      case 'emergency_digits':
        return (
          <div className="space-y-4">
            <p className="text-lg font-bold text-[#0F2B46]">
              Step 9/9 — Emergency Family Phone (Optional via Keypad)
            </p>
            <div className="p-4 rounded-xl bg-white border-2 border-[#0F2B46] font-mono text-2xl tracking-widest text-center text-[#0F2B46]">
              {emergPhone ? emergPhone : '(Optional — Press # to skip)'}
              <span className="block text-xs font-sans tracking-normal text-[#486581] mt-1">
                {emergPhone.length}/10 digits · Press * to delete · Press # to review
              </span>
            </div>
            <label className="flex items-center gap-2 text-sm text-[#334E68]">
              <input
                type="checkbox"
                checked={emergConsent}
                onChange={(e) => setEmergConsent(e.target.checked)}
                className="w-4 h-4 accent-[#0D6E6E]"
              />
              <span>Emergency contact consent confirmed (can also be verified at Help Desk)</span>
            </label>
          </div>
        );

      case 'review_confirm':
        return (
          <div className="space-y-4">
            <p className="text-lg font-bold text-[#0F2B46]">
              Review &amp; Confirm Spoken Summary
            </p>
            <dl className="grid grid-cols-2 gap-2.5 text-sm bg-white border border-[#D8E2EC] rounded-lg p-4">
              <div>
                <dt className="text-xs text-[#627D98]">Date &amp; Session</dt>
                <dd className="font-bold text-[#0F2B46] capitalize">
                  {visitDate} · {session}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#627D98]">Ghat Preference</dt>
                <dd className="font-bold text-[#0F2B46]">
                  {preferredGhat ? preferredGhat.name.split('(')[0] : 'Automatic Safest'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#627D98]">Pilgrims &amp; Wheelchair</dt>
                <dd className="font-bold text-[#0F2B46]">
                  {pilgrimsCount} pilgrim(s) · {wheelchairRequired ? 'Wheelchair' : 'No Wheelchair'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#627D98]">Companion</dt>
                <dd className="font-bold text-[#0F2B46]">
                  {companion === 'sahaya_volunteer' ? 'SAHAYA Volunteer' : 'Family Companion'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#627D98]">Mobile</dt>
                <dd className="font-mono font-bold text-[#0F2B46]">{callerMobile}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#627D98]">Pilgrim Name</dt>
                <dd className="font-semibold text-[#334E68]">
                  {optionalCallerName.trim() || 'To be completed at Help Desk'}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitIvrBooking()}
                className="flex-1 py-3 px-4 rounded-lg bg-[#15803D] text-white font-bold text-sm hover:bg-[#166534] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Submitting...' : 'Press 1 — Confirm & Submit'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep('date_part1')}
                className="py-3 px-4 rounded-lg border border-[#BCCCDC] bg-white text-[#0F2B46] font-semibold text-sm hover:bg-[#F0F4F8] cursor-pointer"
              >
                Press 2 — Edit
              </button>
            </div>
          </div>
        );

      case 'confirm_result':
        return bookingResult ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              {bookingResult.status === 'Ready for Arrival' ||
              bookingResult.status === 'Booking Confirmed' ||
              bookingResult.status === 'Confirmed' ? (
                <CheckCircle2 className="w-6 h-6 text-[#15803D]" />
              ) : (
                <Clock className="w-6 h-6 text-[#B45309]" />
              )}
              <p className="text-lg font-bold text-[#0F2B46]">
                IVR Status: {bookingResult.status}
              </p>
              {bookingResult.isDemo && (
                <span className="px-2 py-0.5 text-xs font-bold rounded bg-purple-100 text-purple-900">
                  Demo Mode
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 p-4 rounded-lg bg-white border border-[#D8E2EC] font-mono">
              <div>
                <p className="text-xs text-[#627D98]">Booking Reference</p>
                <p className="text-lg font-bold text-[#0F2B46]">
                  {bookingResult.bookingId}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#627D98]">4-Digit PIN</p>
                <p className="text-lg font-bold text-[#0D6E6E]">
                  {bookingResult.bookingPin}
                </p>
              </div>
            </div>

            <p className="text-sm text-[#334E68]">
              Assigned Ghat: <strong>{bookingResult.ghatName}</strong> · Date &amp; Window:{' '}
              <strong>
                {bookingResult.visitDate} ({bookingResult.arrivalWindow})
              </strong>
            </p>

            {bookingResult.profileIncomplete && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                <strong>Help Desk Profile Completion Pending:</strong> Because no typed name or emergency contact was entered on the keypad, a Help Desk officer will complete your details using this same Booking ID when you arrive.
              </div>
            )}

            {bookingResult.status === 'Pending Allocation' && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
                <strong>3-Day Advance Confirmation Policy:</strong> Your slot is reserved. Final confirmation and your signed QR pass will be issued 3 days before {bookingResult.visitDate} after safety revalidation.
              </div>
            )}

            {(bookingResult.status === 'Ready for Arrival' ||
              bookingResult.status === 'Booking Confirmed' ||
              bookingResult.status === 'Confirmed') &&
              bookingResult.qrToken && (
                <div className="max-w-[230px]">
                  <QrCodeBox
                    value={bookingResult.qrToken}
                    label={bookingResult.bookingId}
                  />
                </div>
              )}
          </div>
        ) : null;

      case 'track_lookup':
        return (
          <div className="space-y-4">
            <p className="text-lg font-bold text-[#0F2B46]">
              Keypad Booking Status Check
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onClick={() => setLookupField('id')}
                className={`p-3 rounded-lg border-2 cursor-pointer bg-white ${
                  lookupField === 'id' ? 'border-[#0D6E6E]' : 'border-[#D8E2EC]'
                }`}
              >
                <p className="text-xs text-[#627D98]">1. 6-Digit Booking Number</p>
                <p className="font-mono text-lg font-bold text-[#0F2B46]">
                  SHY-2027-{lookupSuffix || '______'}
                </p>
              </div>
              <div
                onClick={() => setLookupField('pin')}
                className={`p-3 rounded-lg border-2 cursor-pointer bg-white ${
                  lookupField === 'pin' ? 'border-[#0D6E6E]' : 'border-[#D8E2EC]'
                }`}
              >
                <p className="text-xs text-[#627D98]">2. 4-Digit PIN</p>
                <p className="font-mono text-lg font-bold text-[#0D6E6E]">
                  {lookupPin ? '•'.repeat(lookupPin.length) : '_ _ _ _'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleIvrTrack()}
              className="px-5 py-2.5 rounded-lg bg-[#0F2B46] text-white font-semibold text-sm hover:bg-[#173D63] cursor-pointer"
            >
              {busy ? 'Retrieving...' : 'Check & Read Aloud Status (or press #)'}
            </button>
            {tracked && (
              <div className="p-4 rounded-lg bg-white border border-[#D8E2EC] text-sm space-y-1">
                <p className="font-bold text-[#0F2B46]">
                  {tracked.bookingId} — {tracked.status}
                </p>
                <p>
                  {tracked.ghatName} · {tracked.visitDate} ({tracked.arrivalWindow})
                </p>
                <p className="text-[#0D6E6E] font-medium">{tracked.nextSteps}</p>
              </div>
            )}
          </div>
        );

      case 'safety_brief':
        return (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[#0D6E6E]">
              <ShieldAlert className="w-5 h-5" />
              <p className="text-lg font-bold text-[#0F2B46]">
                Spoken Safety &amp; River Assistance Instructions
              </p>
            </div>
            <ul className="space-y-2 text-sm text-[#334E68] list-disc pl-5">
              <li>
                Report to your assigned Ghat Help Desk during your 30-minute arrival window (check-in window only, not a bathing duration limit).
              </li>
              <li>
                Stay strictly inside marked safety barricades and use non-slip wheelchair ramps with handrails.
              </li>
              <li>
                Elderly and differently abled pilgrims should bathe only with a trained SAHAYA volunteer or registered family companion.
              </li>
              <li>
                Helpline:{' '}
                {eventSettings.helplineVerified && eventSettings.helplineNumber
                  ? eventSettings.helplineNumber
                  : 'Official helpline number will be published by event organisers.'}
              </li>
            </ul>
            <p className="text-xs font-mono text-[#627D98]">
              Press 9 to repeat · Press * for Main Menu · Press 0 to End Call
            </p>
          </div>
        );
    }
  };

  const keys = [
    { digit: '1', sub: isDigitEntryStep ? '' : 'OPT 1' },
    { digit: '2', sub: isDigitEntryStep ? '' : 'OPT 2' },
    { digit: '3', sub: isDigitEntryStep ? '' : 'OPT 3' },
    { digit: '4', sub: isDigitEntryStep ? '' : 'OPT 4' },
    { digit: '5', sub: isDigitEntryStep ? '' : 'AUTO' },
    { digit: '6', sub: '' },
    { digit: '7', sub: '' },
    { digit: '8', sub: '' },
    { digit: '9', sub: isDigitEntryStep ? '' : 'REPEAT' },
    { digit: '*', sub: isDigitEntryStep ? 'DEL' : t.ivr.backKey },
    { digit: '0', sub: isDigitEntryStep ? '' : 'EXIT' },
    { digit: '#', sub: isDigitEntryStep ? 'NEXT' : 'OK' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-blue-50 border border-blue-200 text-xs font-bold text-blue-900">
          <Info className="w-3.5 h-3.5" />
          Simulated Browser Voice &amp; Keypad IVR (Not a Telecom Line) · Uses Live SAHAYA Allocation Engine
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2B46]">
          {t.ivr.title}
        </h1>
        <p className="text-base sm:text-lg text-[#486581]">{t.ivr.subtitle}</p>
      </div>

      {/* Clearly separated optional Demo Mode toggle */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-700">
          <strong className="text-slate-900">Production Policy (Default):</strong>{' '}
          Advance requests more than 3 days ahead receive a reserved slot and stay{' '}
          <em>Pending 3-Day Confirmation</em> until 3 days prior.
        </div>
        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={demoMode}
            onChange={(e) => setDemoMode(e.target.checked)}
            className="w-4 h-4 accent-purple-700"
          />
          <span>Demo Mode (Immediate Signed QR — Tagged as Demo)</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Voice Prompt Screen */}
        <div className="lg:col-span-7 bg-[#F8FAFC] border border-[#D8E2EC] rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6EDF3]">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-3 h-3 rounded-full ${
                  callActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
                }`}
              />
              <span className="font-bold text-sm text-[#0F2B46]">
                {callActive
                  ? `Simulated Call Active · ${formatCallDuration(callSeconds)}`
                  : 'Simulated IVR Standby'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !audioMuted;
                  setAudioMuted(next);
                  if (next) stopSpeaking();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#BCCCDC] bg-white text-xs font-semibold text-[#0F2B46] hover:bg-[#F0F4F8] cursor-pointer"
              >
                {audioMuted ? (
                  <>
                    <VolumeX className="w-4 h-4 text-red-600" />
                    Muted
                  </>
                ) : (
                  <>
                    <Volume2
                      className={`w-4 h-4 ${
                        isSpeaking ? 'text-emerald-600' : 'text-[#0D6E6E]'
                      }`}
                    />
                    {isSpeaking ? 'Speaking...' : 'Voice On'}
                  </>
                )}
              </button>

              {callActive && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const script = buildSpokenScript(step, ivrLang);
                      if (script) speakPrompt(script, ivrLang);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#BCCCDC] bg-white text-xs font-semibold text-[#0F2B46] hover:bg-[#F0F4F8] cursor-pointer"
                    title="Repeat spoken prompt (Key 9)"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Repeat
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoiceListening}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      isListening
                        ? 'bg-red-600 text-white'
                        : 'border border-[#BCCCDC] bg-white text-[#0F2B46] hover:bg-[#F0F4F8]'
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        Stop Mic
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-[#0D6E6E]" />
                        {recognitionSupported ? 'Speak' : 'Mic N/A'}
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>

          {renderPromptScript()}

          {statusMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm font-semibold text-red-800"
            >
              {statusMessage}
            </div>
          )}

          {(voiceTranscript || voiceStatusNote) && (
            <div className="p-3 rounded-lg bg-white border border-[#E6EDF3] text-xs text-[#486581] space-y-1">
              {voiceTranscript && (
                <p>
                  Heard: <strong className="text-[#0F2B46]">{voiceTranscript}</strong>
                </p>
              )}
              {voiceStatusNote && <p>{voiceStatusNote}</p>}
            </div>
          )}
        </div>

        {/* Right: Large Accessible Telephone Keypad */}
        <div className="lg:col-span-5 bg-[#0F2B46] text-white rounded-2xl p-6 space-y-5 shadow-md">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Phone className="w-5 h-5 text-teal-300" />
              <span className="font-bold text-base">Accessible Keypad</span>
            </div>
            <span className="font-mono text-xs text-slate-300">
              {keyLog.length > 0 ? `Keys: ${keyLog.join(' ')}` : 'Ready'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {keys.map((k) => (
              <button
                key={k.digit}
                type="button"
                onClick={() => handleKeyPress(k.digit)}
                className="min-h-[68px] rounded-xl bg-white/10 hover:bg-white/20 active:bg-teal-600 border border-white/15 flex flex-col items-center justify-center transition-colors cursor-pointer"
                aria-label={`Key ${k.digit} ${k.sub}`}
              >
                <span className="text-2xl font-extrabold leading-none">
                  {k.digit}
                </span>
                {k.sub && (
                  <span className="text-[10px] font-semibold tracking-wider text-teal-200 mt-1">
                    {k.sub}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="pt-2 flex gap-3">
            {!callActive ? (
              <button
                type="button"
                onClick={startDemoCall}
                className="flex-1 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                Start Call
              </button>
            ) : (
              <button
                type="button"
                onClick={endDemoCall}
                className="flex-1 py-3.5 rounded-xl bg-red-600 hover:bg-red-700 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                End / Cancel Call
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

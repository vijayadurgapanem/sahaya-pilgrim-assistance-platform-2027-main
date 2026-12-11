import type { LanguageCode } from '../types/sahaya';

export interface TranslationBundle {
  brandName: string;
  fullTitle: string;
  eventSubtitle: string;
  heroHeadline: string;
  heroIntro: string;
  nav: {
    home: string;
    book: string;
    track: string;
    ghats: string;
    safety: string;
    ivr: string;
    staffLogin: string;
    staffPortal: string;
  };
  actions: {
    bookAssistance: string;
    bookAssistanceDesc: string;
    trackBooking: string;
    trackBookingDesc: string;
    viewGhats: string;
    viewGhatsDesc: string;
    safetyGuidelines: string;
    safetyGuidelinesDesc: string;
    ivrKeypad: string;
    ivrKeypadDesc: string;
    emergencyHelp: string;
    emergencyHelpDesc: string;
  };
  booking: {
    title: string;
    subtitle: string;
    advanceTab: string;
    walkInTab: string;
    advanceNote: string;
    walkInNote: string;
    fullName: string;
    mobile: string;
    age: string;
    preferredLanguage: string;
    visitDate: string;
    session: string;
    morning: string;
    afternoon: string;
    arrivalWindow: string;
    pilgrimsCount: string;
    mobilityRequirements: string;
    wheelchairRequired: string;
    yesWheelchair: string;
    noWheelchair: string;
    preferredGhat: string;
    companionTitle: string;
    companionExclusiveHint: string;
    familyCompanion: string;
    familyCompanionDesc: string;
    volunteerSquad: string;
    volunteerSquadDesc: string;
    companionName: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    emergencyConsent: string;
    submitAdvance: string;
    submitWalkIn: string;
    submitting: string;
    pendingTitle: string;
    confirmedTitle: string;
    waitlistTitle: string;
    savePinNotice: string;
    bookingIdLabel: string;
    bookingPinLabel: string;
    reportingLocationLabel: string;
    qrPassTitle: string;
    bookAnother: string;
    waitlistOffer: string;
    joinWaitlist: string;
  };
  tracker: {
    title: string;
    subtitle: string;
    bookingIdPlaceholder: string;
    pinPlaceholder: string;
    checkStatus: string;
    privacyNote: string;
    notFound: string;
  };
  ghatSafety: {
    sectionTitle: string;
    sectionSubtitle: string;
    sampleBannerTitle: string;
    sampleBannerBody: string;
    facilitiesHeading: string;
    conditionsHeading: string;
    precautionsHeading: string;
    emergencyHeading: string;
    beforeVisiting: string;
    atTheGhat: string;
    forElderly: string;
    forDifferentlyAbled: string;
    beforeList: string[];
    atGhatList: string[];
    elderlyList: string[];
    disabledList: string[];
    facilityLabels: Record<string, string>;
    emergencyDisclaimer: string;
  };
  ivr: {
    title: string;
    subtitle: string;
    simNotice: string;
    screenHeader: string;
    pressKeyPrompt: string;
    resetCall: string;
    backKey: string;
    readyHeading: string;
    readyBody: string;
    startCall: string;
  };
  home: {
    sectionHeading: string;
    sectionSubtitle: string;
    openLabel: string;
    heroHighlights: [string, string, string];
    heroCaption: string;
    careEyebrow: string;
    careTitle: string;
    careBody: string;
    safetyEmergencyTitle: string;
    safetyEmergencyDesc: string;
    voiceKeypadTitle: string;
    voiceKeypadDesc: string;
    ghatInfoTitle: string;
    ghatInfoDesc: string;
  };
  helpline: {
    label: string;
    verifiedDesk: string;
    placeholderNotice: string;
    callPrefix: string;
  };
  footer: {
    tagline: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  en: {
    brandName: 'SAHAYA',
    fullTitle: 'Unified Pilgrim Assistance & Accessibility Network',
    eventSubtitle: 'Godavari Pushkaralu 2027',
    heroHeadline: 'Safe, accessible, and dignified pilgrimage assistance at every Ghat.',
    heroIntro:
      'SAHAYA coordinates wheelchair support, trained volunteer squads, 30-minute arrival windows, and verified safety guidance for elderly and differently abled pilgrims attending Godavari Pushkaralu 2027.',
    nav: {
      home: 'Home',
      book: 'Book Assistance',
      track: 'Track Booking',
      ghats: 'Ghat Information',
      safety: 'Safety Guidelines',
      ivr: 'Voice / Keypad',
      staffLogin: 'Staff Login',
      staffPortal: 'Staff Portal',
    },
    actions: {
      bookAssistance: 'Book Assistance',
      bookAssistanceDesc: 'Reserve advance pre-booking or check on-the-spot walk-in availability.',
      trackBooking: 'Track My Booking',
      trackBookingDesc: 'Check status, arrival window, wheelchair, and check-in with Booking ID & PIN.',
      viewGhats: 'View Accessible Ghats',
      viewGhatsDesc: 'Inspect ramps, handrails, toilets, medical posts, and Ghat status.',
      safetyGuidelines: 'Safety Guidelines',
      safetyGuidelinesDesc: 'Essential precautions for elderly and differently abled pilgrims.',
      ivrKeypad: 'IVR Keypad',
      ivrKeypadDesc: 'Interactive telephone-style menu connected to the central booking system.',
      emergencyHelp: 'Emergency Assistance',
      emergencyHelpDesc: 'Verified medical centres, first-aid stations, Help Desks, and emergency exits.',
    },
    booking: {
      title: 'Pilgrim Assistance Registration',
      subtitle: 'No account required. Register with basic details and receive a Booking ID and private PIN.',
      advanceTab: 'Advance Pre-Booking',
      walkInTab: 'On-the-Spot Walk-In',
      advanceNote: 'Reserve your preferred Ghat, session, wheelchair, and companion option ahead of your visit.',
      walkInNote: 'Dedicated walk-in quota check for same-day arrival. Waitlist or next slot offered if full.',
      fullName: 'Full Name of Pilgrim',
      mobile: 'Mobile Number (10 digits)',
      age: 'Age (Years)',
      preferredLanguage: 'Preferred Language',
      visitDate: 'Visit Date',
      session: 'Preferred Session',
      morning: 'Morning Session (06:00 – 12:00)',
      afternoon: 'Afternoon Session (14:00 – 19:00)',
      arrivalWindow: '30-Minute Arrival Window',
      pilgrimsCount: 'Pilgrims Requiring Assistance',
      mobilityRequirements: 'Mobility & Assistance Requirements',
      wheelchairRequired: 'Wheelchair Requirement',
      yesWheelchair: 'Yes, reserve a wheelchair',
      noWheelchair: 'No wheelchair needed',
      preferredGhat: 'Preferred Accessible Ghat',
      companionTitle: 'Companion Preference (Choose One)',
      companionExclusiveHint:
        'For safe crowd management on ramps, family companion and SAHAYA volunteer squad are mutually exclusive.',
      familyCompanion: 'One Family Companion',
      familyCompanionDesc: 'Bring one designated family member to accompany the pilgrim.',
      volunteerSquad: 'SAHAYA Volunteer Assistance Squad',
      volunteerSquadDesc: 'Request a trained SAHAYA volunteer assigned to escort and assist.',
      companionName: 'Family Companion Name (Optional)',
      emergencyContactName: 'Emergency Contact Name',
      emergencyContactPhone: 'Emergency Contact Phone',
      emergencyConsent:
        'I consent to SAHAYA staff contacting this emergency contact if medical or mobility assistance is needed.',
      submitAdvance: 'Submit Advance Booking Request',
      submitWalkIn: 'Check Walk-In Quota & Register',
      submitting: 'Verifying Capacity & Reserving...',
      pendingTitle: 'Initial Acknowledgement: Pending Allocation',
      confirmedTitle: 'Booking Confirmed — Capacity & Resources Reserved',
      waitlistTitle: 'Added to Waitlist',
      savePinNotice: 'Please note down both your Booking ID and 4-digit PIN to track your booking securely.',
      bookingIdLabel: 'Booking ID',
      bookingPinLabel: 'Private Tracking PIN',
      reportingLocationLabel: 'Reporting Location',
      qrPassTitle: 'Check-In QR Pass',
      bookAnother: 'Make Another Registration',
      waitlistOffer: 'Selected arrival window is full. You may join the waitlist or pick another open 30-minute window.',
      joinWaitlist: 'Join Waitlist for Selected Slot',
    },
    tracker: {
      title: 'Track My Booking',
      subtitle: 'Enter your Booking ID and 4-digit PIN to view live booking, wheelchair, and check-in status.',
      bookingIdPlaceholder: 'e.g. SHY-2027-4821',
      pinPlaceholder: '4-digit PIN',
      checkStatus: 'View Booking Status',
      privacyNote:
        'Personal details such as mobile numbers and emergency contacts are protected and never shown publicly.',
      notFound: 'No matching booking found. Please double-check both your Booking ID and 4-digit PIN.',
    },
    ghatSafety: {
      sectionTitle: 'Ghat Information & Safety',
      sectionSubtitle:
        'Accessible infrastructure, water & crowd advisories, safety precautions, and verified emergency stations.',
      sampleBannerTitle: 'Official Advisory Notice',
      sampleBannerBody:
        'Items marked SAMPLE DATA are demonstration placeholders until authorised Irrigation, Police, and District Control Room feeds are configured by Main Admin.',
      facilitiesHeading: 'A. Accessible Ghat Facilities',
      conditionsHeading: 'B. Water and Crowd Conditions',
      precautionsHeading: 'C. Pilgrim Safety Precautions',
      emergencyHeading: 'D. Emergency Information',
      beforeVisiting: 'Before Visiting',
      atTheGhat: 'At the Ghat',
      forElderly: 'For Elderly Pilgrims',
      forDifferentlyAbled: 'For Differently Abled Pilgrims',
      beforeList: [
        'Check official Ghat advisories before starting your journey.',
        'Follow your allocated 30-minute arrival window strictly.',
        'Carry necessary prescribed medicines, water, and identification.',
        'Inform the assistance team clearly about mobility or hearing/vision requirements.',
        'Avoid all restricted bathing areas and unbarricaded riverbanks.',
      ],
      atGhatList: [
        'Use only designated accessible entrances, ramps, and exits.',
        'Follow instructions given by authorised SAHAYA volunteers and lifeguards.',
        'Avoid deep water and strong river currents at all times.',
        'Do not attempt unsupported transfers from wheelchairs.',
        'Use approved bathing assistance facilities and handrail zones.',
        'Avoid wet or slippery surfaces outside non-slip pathways.',
        'Do not rush through crowded areas or queues.',
      ],
      elderlyList: [
        'Take regular rest breaks in shaded waiting pavilions.',
        'Avoid walking through dense crowds unnecessarily.',
        'Stay continuously with your family companion or assigned SAHAYA volunteer.',
        'Report dizziness, breathlessness, or discomfort to staff immediately.',
      ],
      disabledList: [
        'Use only suitable wheelchair-friendly and accessible pathways.',
        'Request trained volunteer assistance before any transfer.',
        'Inform desk staff and volunteers about specific mobility or transfer requirements.',
        'Never enter unsafe or unguarded bathing areas independently.',
      ],
      facilityLabels: {
        accessibleEntrances: 'Accessible Entrances',
        ramps: 'Gentle Ramps',
        handrails: 'Continuous Handrails',
        nonSlipPathways: 'Non-Slip Pathways',
        wheelchairFriendlyRoutes: 'Wheelchair Routes',
        accessibleToilets: 'Accessible Toilets',
        restingWaitingAreas: 'Resting & Waiting Areas',
        drinkingWater: 'Drinking Water',
        changingFacilities: 'Changing Facilities',
        wheelchairStations: 'Wheelchair Stations',
        medicalCentres: 'Medical Centres',
        emergencyExits: 'Emergency Exits',
      },
      emergencyDisclaimer:
        'SAHAYA does not display unverified or placeholder emergency phone numbers. Follow on-site signage or report immediately to the nearest Help Desk, First-Aid Station, or Medical Centre listed below.',
    },
    ivr: {
      title: 'Voice & Keypad Assistance (Simulated Browser IVR)',
      subtitle: 'Numeric keypad booking designed for pilgrims who prefer listening and pressing numbers.',
      simNotice:
        'Simulated Browser IVR Only: No real telephone call is connected and no SMS is sent. Requests write directly to the shared SAHAYA booking system.',
      screenHeader: 'SAHAYA Voice & Keypad Menu (Simulated Browser IVR)',
      pressKeyPrompt: 'Press a key on the keypad below or use your keyboard digits.',
      resetCall: 'Restart Menu',
      backKey: 'Back',
      readyHeading: 'Need Help Booking Without Reading Long Forms?',
      readyBody:
        'Start the guided voice menu in English, Telugu, or Hindi. Press simple numbers on the keypad to request assistance at your preferred Ghat.',
      startCall: 'Start Voice & Keypad Assistance',
    },
    home: {
      sectionHeading: 'Choose a Service',
      sectionSubtitle: 'Five clear public services designed for elderly and differently abled pilgrims.',
      openLabel: 'Open',
      heroHighlights: [
        'No account required for pilgrims',
        '30-minute arrival windows',
        'Wheelchair & volunteer assistance',
      ],
      heroCaption: 'Accessible Ghats · Ramps, Handrails & Shaded Waiting Areas',
      careEyebrow: 'Dignified Pilgrimage Support',
      careTitle: 'Wheelchair Stations & Trained Volunteer Squads',
      careBody:
        'Bring one family companion or request a trained SAHAYA volunteer escort. Every wheelchair is tracked cleanly from booking through return and sanitization.',
      safetyEmergencyTitle: 'Safety & Emergency Information',
      safetyEmergencyDesc:
        'Safety precautions for elderly and differently abled pilgrims, medical posts, and emergency exits.',
      voiceKeypadTitle: 'Voice / Keypad Assistance',
      voiceKeypadDesc:
        'Guided telephone-style voice and keypad booking in English, Telugu, and Hindi — no typing needed.',
      ghatInfoTitle: 'Ghat Information',
      ghatInfoDesc:
        'View accessible ramps, handrails, toilets, shaded waiting areas, and current Ghat advisories.',
    },
    helpline: {
      label: 'Help & Helpline:',
      verifiedDesk: 'Authorised Godavari Pushkaralu 2027 Assistance Desk',
      placeholderNotice: 'Official helpline number will be published by event organisers.',
      callPrefix: 'Call',
    },
    footer: {
      tagline: 'Safe, accessible, and dignified assistance for elderly and differently abled pilgrims.',
    },
  },
  te: {
    brandName: 'సహాయ (SAHAYA)',
    fullTitle: 'ఏకీకృత యాత్రికుల సహాయ మరియు ప్రాప్యత నెట్‌వర్క్',
    eventSubtitle: 'గోదావరి పుష్కరాలు 2027',
    heroHeadline: 'ప్రతి ఘాట్‌లో వృద్ధులు మరియు దివ్యాంగులకు సురక్షిత, గౌరవప్రదమైన పుష్కర సహాయం.',
    heroIntro:
      'గోదావరి పుష్కరాలు 2027 లో వృద్ధులు మరియు దివ్యాంగుల కోసం వీల్‌చైర్ సేవలు, శిక్షణ పొందిన వాలంటీర్లు, 30 నిమిషాల ఆగమన సమయాలు మరియు అధికారిక భద్రతా సూచనలను SAHAYA సమన్వయం చేస్తుంది.',
    nav: {
      home: 'హోమ్',
      book: 'సహాయం బుక్ చేయండి',
      track: 'బుకింగ్ స్థితి',
      ghats: 'ఘాట్ సమాచారం',
      safety: 'భద్రతా సూచనలు',
      ivr: 'వాయిస్ / కీప్యాడ్',
      staffLogin: 'సిబ్బంది లాగిన్',
      staffPortal: 'సిబ్బంది పోర్టల్',
    },
    actions: {
      bookAssistance: 'సహాయం బుక్ చేయండి',
      bookAssistanceDesc: 'ముందస్తు బుకింగ్ లేదా అప్పటికప్పుడు వాక్-ఇన్ లభ్యతను నమోదు చేయండి.',
      trackBooking: 'నా బుకింగ్ స్థితి',
      trackBookingDesc: 'బుకింగ్ ID మరియు PIN తో స్థితి, సమయం, వీల్‌చైర్ వివరాలు చూడండి.',
      viewGhats: 'అందుబాటు ఘాట్లు చూడండి',
      viewGhatsDesc: 'ర్యాంపులు, హ్యాండ్‌రైల్స్, మరుగుదొడ్లు, వైద్య కేంద్రాలు మరియు ఘాట్ స్థితి.',
      safetyGuidelines: 'భద్రతా సూచనలు',
      safetyGuidelinesDesc: 'వృద్ధులు మరియు దివ్యాంగ యాత్రికుల కోసం ముఖ్యమైన జాగ్రత్తలు.',
      ivrKeypad: 'IVR కీప్యాడ్',
      ivrKeypadDesc: 'కేంద్రీయ బుకింగ్ వ్యవస్థతో అనుసంధానించబడిన నంబర్ కీప్యాడ్ మెనూ.',
      emergencyHelp: 'అత్యవసర సహాయం',
      emergencyHelpDesc: 'వైద్య కేంద్రాలు, ప్రథమ చికిత్స, హెల్ప్ డెస్క్ మరియు అత్యవసర నిష్క్రమణలు.',
    },
    booking: {
      title: 'యాత్రికుల సహాయ నమోదు',
      subtitle: 'ప్రత్యేక ఖాతా అవసరం లేదు. ప్రాథమిక వివరాలతో నమోదు చేసుకుని బుకింగ్ ID & PIN పొందండి.',
      advanceTab: 'ముందస్తు ప్రీ-బుకింగ్',
      walkInTab: 'అప్పటికప్పుడు (వాక్-ఇన్)',
      advanceNote: 'మీ పర్యటనకు ముందే ఘాట్, సెషన్, వీల్‌చైర్ మరియు సహాయకుని ఎంపికను రిజర్వ్ చేసుకోండి.',
      walkInNote: 'అదే రోజు వచ్చే యాత్రికుల కోసం ప్రత్యేక వాక్-ఇన్ కోటా తనిఖీ.',
      fullName: 'యాత్రికుని పూర్తి పేరు',
      mobile: 'మొబైల్ నంబర్ (10 అంకెలు)',
      age: 'వయస్సు (సంవత్సరాలు)',
      preferredLanguage: 'ఇష్టమైన భాష',
      visitDate: 'సందర్శన తేదీ',
      session: 'సెషన్ ఎంపిక',
      morning: 'ఉదయం సెషన్ (06:00 – 12:00)',
      afternoon: 'మధ్యాహ్నం సెషన్ (14:00 – 19:00)',
      arrivalWindow: '30 నిమిషాల ఆగమన సమయం',
      pilgrimsCount: 'సహాయం అవసరమైన యాత్రికుల సంఖ్య',
      mobilityRequirements: 'కదలిక మరియు సహాయ అవసరాలు',
      wheelchairRequired: 'వీల్‌చైర్ అవసరం',
      yesWheelchair: 'అవును, వీల్‌చైర్ రిజర్వ్ చేయండి',
      noWheelchair: 'వీల్‌చైర్ అవసరం లేదు',
      preferredGhat: 'అందుబాటు ఘాట్ ఎంచుకోండి',
      companionTitle: 'సహాయకుని ఎంపిక (ఒకటి మాత్రమే)',
      companionExclusiveHint: 'ర్యాంపులపై రద్దీ నియంత్రణ కోసం కుటుంబ సహాయకుడు లేదా SAHAYA వాలంటీర్ — ఒకటి మాత్రమే ఎంచుకోవచ్చు.',
      familyCompanion: 'ఒక కుటుంబ సహాయకుడు',
      familyCompanionDesc: 'యాత్రికునితో పాటు ఒక కుటుంబ సభ్యుడు వెంట రావచ్చు.',
      volunteerSquad: 'SAHAYA వాలంటీర్ సహాయ బృందం',
      volunteerSquadDesc: 'శిక్షణ పొందిన SAHAYA వాలంటీర్ సహాయాన్ని అభ్యర్థించండి.',
      companionName: 'కుటుంబ సహాయకుని పేరు (ఐచ్ఛికం)',
      emergencyContactName: 'అత్యవసర సంప్రదింపు వ్యక్తి పేరు',
      emergencyContactPhone: 'అత్యవసర సంప్రదింపు ఫోన్ నంబర్',
      emergencyConsent: 'వైద్య లేదా కదలిక సహాయం అవసరమైతే ఈ నంబర్‌ను సంప్రదించడానికి నా సమ్మతి ఉంది.',
      submitAdvance: 'ముందస్తు బుకింగ్ సమర్పించండి',
      submitWalkIn: 'వాక్-ఇన్ కోటా తనిఖీ చేసి నమోదు చేయండి',
      submitting: 'లభ్యతను తనిఖీ చేస్తోంది...',
      pendingTitle: 'ప్రాథమిక రసీదు: కేటాయింపు పెండింగ్',
      confirmedTitle: 'బుకింగ్ నిర్ధారించబడింది — వనరులు రిజర్వ్ చేయబడ్డాయి',
      waitlistTitle: 'వెయిట్‌లిస్ట్‌లో చేర్చబడింది',
      savePinNotice: 'మీ బుకింగ్ స్థితిని చూసుకోవడానికి బుకింగ్ ID మరియు 4-అంకెల PIN ను జాగ్రత్తగా రాసుకోండి.',
      bookingIdLabel: 'బుకింగ్ ID',
      bookingPinLabel: 'రహస్య PIN',
      reportingLocationLabel: 'నివేదించవలసిన ప్రదేశం',
      qrPassTitle: 'చెక్-ఇన్ QR పాస్',
      bookAnother: 'మరొక నమోదు చేయండి',
      waitlistOffer: 'ఎంచుకున్న సమయం నిండిపోయింది. మీరు వెయిట్‌లిస్ట్‌లో చేరవచ్చు లేదా తదుపరి సమయాన్ని ఎంచుకోవచ్చు.',
      joinWaitlist: 'ఈ సమయానికి వెయిట్‌లిస్ట్‌లో చేరండి',
    },
    tracker: {
      title: 'నా బుకింగ్ స్థితి చూడండి',
      subtitle: 'మీ బుకింగ్ ID మరియు 4-అంకెల PIN నమోదు చేసి తాజా స్థితిని తెలుసుకోండి.',
      bookingIdPlaceholder: 'ఉదా: SHY-2027-4821',
      pinPlaceholder: '4-అంకెల PIN',
      checkStatus: 'స్థితి చూడండి',
      privacyNote: 'మొబైల్ నంబర్ మరియు వ్యక్తిగత వివరాలు రక్షించబడతాయి, బహిరంగంగా కనిపించవు.',
      notFound: 'సరిపోయే బుకింగ్ కనుగొనబడలేదు. దయచేసి బుకింగ్ ID మరియు PIN సరిచూసుకోండి.',
    },
    ghatSafety: {
      sectionTitle: 'ఘాట్ సమాచారం & భద్రత',
      sectionSubtitle: 'అందుబాటు సౌకర్యాలు, నీటి మట్టం మరియు రద్దీ సూచనలు, భద్రతా జాగ్రత్తలు మరియు అత్యవసర కేంద్రాలు.',
      sampleBannerTitle: 'అధికారిక సమాచార ప్రకటన',
      sampleBannerBody:
        'SAMPLE DATA గా గుర్తించబడిన వివరాలు ప్రదర్శన కోసం మాత్రమే. అధికారిక జిల్లా నియంత్రణ కేంద్రం సమాచారం అనుసంధానించబడిన తర్వాత తాజా వివరాలు కనిపిస్తాయి.',
      facilitiesHeading: 'A. అందుబాటు ఘాట్ సౌకర్యాలు',
      conditionsHeading: 'B. నీటి మట్టం మరియు రద్దీ పరిస్థితులు',
      precautionsHeading: 'C. యాత్రికుల భద్రతా జాగ్రత్తలు',
      emergencyHeading: 'D. అత్యవసర సమాచారం',
      beforeVisiting: 'సందర్శనకు ముందు',
      atTheGhat: 'ఘాట్ వద్ద',
      forElderly: 'వృద్ధ యాత్రికుల కోసం',
      forDifferentlyAbled: 'దివ్యాంగ యాత్రికుల కోసం',
      beforeList: [
        'బయలుదేరే ముందు అధికారిక ఘాట్ సూచనలను తనిఖీ చేయండి.',
        'మీకు కేటాయించిన 30 నిమిషాల ఆగమన సమయాన్ని పాటించండి.',
        'అవసరమైన మందులు మరియు త్రాగునీరు వెంట ఉంచుకోండి.',
        'కదలిక అవసరాల గురించి సహాయ బృందానికి ముందుగా తెలియజేయండి.',
        'నిషేధిత స్నాన ప్రాంతాలకు దూరంగా ఉండండి.',
      ],
      atGhatList: [
        'నిర్దేశించిన అందుబాటు ప్రవేశ మరియు నిష్క్రమణ మార్గాలనే ఉపయోగించండి.',
        'అధికారిక SAHAYA వాలంటీర్ల సూచనలను పాటించండి.',
        'లోతైన నీరు మరియు బలమైన ప్రవాహాలకు దూరంగా ఉండండి.',
        'సహాయం లేకుండా వీల్‌చైర్ నుండి స్వయంగా మారడానికి ప్రయత్నించవద్దు.',
        'ఆమోదించబడిన స్నాన సహాయ సౌకర్యాలనే ఉపయోగించండి.',
        'జారుడు నేలపై జాగ్రత్తగా ఉండండి.',
        'రద్దీ ప్రదేశాలలో తొందరపడవద్దు.',
      ],
      elderlyList: [
        'నీడ గల విశ్రాంతి మండపాలలో తరచుగా విశ్రాంతి తీసుకోండి.',
        'అవసరం లేకుండా అధిక రద్దీలో నడవకండి.',
        'మీ కుటుంబ సహాయకుడు లేదా వాలంటీర్‌తోనే ఉండండి.',
        'తలతిరగడం లేదా అసౌకర్యం అనిపిస్తే వెంటనే సిబ్బందికి తెలియజేయండి.',
      ],
      disabledList: [
        'వీల్‌చైర్ మరియు అందుబాటు మార్గాలనే ఉపయోగించండి.',
        'బదిలీ (ట్రాన్స్‌ఫర్) కోసం శిక్షణ పొందిన సహాయాన్ని అడగండి.',
        'ప్రత్యేక కదలిక అవసరాలను సిబ్బందికి స్పష్టంగా వివరించండి.',
        'సురక్షితం కాని స్నాన ప్రాంతాల్లోకి ఒంటరిగా వెళ్లవద్దు.',
      ],
      facilityLabels: {
        accessibleEntrances: 'అందుబాటు ప్రవేశాలు',
        ramps: 'ర్యాంపులు',
        handrails: 'హ్యాండ్‌రైల్స్',
        nonSlipPathways: 'జారని మార్గాలు',
        wheelchairFriendlyRoutes: 'వీల్‌చైర్ మార్గాలు',
        accessibleToilets: 'అందుబాటు మరుగుదొడ్లు',
        restingWaitingAreas: 'విశ్రాంతి ప్రదేశాలు',
        drinkingWater: 'త్రాగునీరు',
        changingFacilities: 'దుస్తులు మార్చుకునే గదులు',
        wheelchairStations: 'వీల్‌చైర్ కేంద్రాలు',
        medicalCentres: 'వైద్య కేంద్రాలు',
        emergencyExits: 'అత్యవసర నిష్క్రమణలు',
      },
      emergencyDisclaimer:
        'ధృవీకరించబడని అత్యవసర ఫోన్ నంబర్లు ఇక్కడ చూపబడవు. తక్షణ సహాయం కోసం దిగువ ఉన్న హెల్ప్ డెస్క్, ప్రథమ చికిత్స లేదా వైద్య కేంద్రాన్ని సంప్రదించండి.',
    },
    ivr: {
      title: 'వాయిస్ & కీప్యాడ్ సహాయం (బ్రౌజర్ IVR సిమ్యులేటర్)',
      subtitle: 'చదవకుండానే వింటూ, అంకెలు నొక్కి సహాయం బుక్ చేసుకునే సులభమైన కీప్యాడ్ సేవ.',
      simNotice:
        'బ్రౌజర్ IVR సిమ్యులేటర్ మాత్రమే: నిజమైన టెలిఫోన్ కాల్ కనెక్ట్ కాదు మరియు SMS పంపబడదు. మీ అభ్యర్థన నేరుగా SAHAYA కేంద్రీయ బుకింగ్ వ్యవస్థలో నమోదవుతుంది.',
      screenHeader: 'SAHAYA వాయిస్ & కీప్యాడ్ మెనూ (సిమ్యులేటర్)',
      pressKeyPrompt: 'దిగువ కీప్యాడ్‌లో సంఖ్యను నొక్కండి.',
      resetCall: 'మళ్ళీ ప్రారంభించండి',
      backKey: 'వెనుకకు',
      readyHeading: 'ఫారమ్ నింపకుండానే సహాయం బుక్ చేయాలా?',
      readyBody:
        'తెలుగు, ఇంగ్లీష్ లేదా హిందీలో వాయిస్ మార్గదర్శకాన్ని ప్రారంభించండి. సులభమైన అంకెలు నొక్కి మీకు నచ్చిన ఘాట్‌లో సహాయం బుక్ చేసుకోండి.',
      startCall: 'వాయిస్ & కీప్యాడ్ సహాయం ప్రారంభించండి',
    },
    home: {
      sectionHeading: 'మీకు కావలసిన సేవను ఎంచుకోండి',
      sectionSubtitle: 'వృద్ధులు మరియు దివ్యాంగ యాత్రికుల కోసం ఐదు స్పష్టమైన ప్రజా సేవలు.',
      openLabel: 'తెరవండి',
      heroHighlights: [
        'యాత్రికులకు ఖాతా అవసరం లేదు',
        '30 నిమిషాల ఆగమన సమయాలు',
        'వీల్‌చైర్ & వాలంటీర్ సహాయం',
      ],
      heroCaption: 'అందుబాటు ఘాట్లు · ర్యాంపులు, హ్యాండ్‌రైల్స్ & నీడ విశ్రాంతి ప్రాంతాలు',
      careEyebrow: 'గౌరవప్రదమైన పుష్కర సహాయం',
      careTitle: 'వీల్‌చైర్ కేంద్రాలు & శిక్షణ పొందిన వాలంటీర్ బృందాలు',
      careBody:
        'ఒక కుటుంబ సహాయకుడిని వెంట తీసుకురావచ్చు లేదా శిక్షణ పొందిన SAHAYA వాలంటీర్ సహాయాన్ని అభ్యర్థించవచ్చు. ప్రతి వీల్‌చైర్ శుభ్రత మరియు భద్రతతో ట్రాక్ చేయబడుతుంది.',
      safetyEmergencyTitle: 'భద్రత & అత్యవసర సమాచారం',
      safetyEmergencyDesc:
        'వృద్ధులు మరియు దివ్యాంగుల భద్రతా సూచనలు, వైద్య కేంద్రాలు, ప్రథమ చికిత్స మరియు అత్యవసర నిష్క్రమణలు.',
      voiceKeypadTitle: 'వాయిస్ / కీప్యాడ్ సహాయం',
      voiceKeypadDesc:
        'తెలుగు, ఇంగ్లీష్, హిందీలో వింటూ అంకెలు నొక్కి సహాయం బుక్ చేసుకునే సులభమైన వాయిస్ మెనూ.',
      ghatInfoTitle: 'ఘాట్ సమాచారం',
      ghatInfoDesc:
        'అందుబాటు ర్యాంపులు, హ్యాండ్‌రైల్స్, మరుగుదొడ్లు, నీడ విశ్రాంతి ప్రదేశాలు మరియు ప్రస్తుత ఘాట్ సూచనలు.',
    },
    helpline: {
      label: 'సహాయం & హెల్ప్‌లైన్:',
      verifiedDesk: 'అధికారిక గోదావరి పుష్కరాలు 2027 సహాయ కేంద్రం',
      placeholderNotice: 'అధికారిక హెల్ప్‌లైన్ నంబర్‌ను నిర్వాహకులు త్వరలో ప్రకటిస్తారు.',
      callPrefix: 'కాల్ చేయండి',
    },
    footer: {
      tagline: 'వృద్ధులు మరియు దివ్యాంగ యాత్రికులకు సురక్షిత, అందుబాటు మరియు గౌరవప్రదమైన సహాయం.',
    },
  },
  hi: {
    brandName: 'सहाय (SAHAYA)',
    fullTitle: 'एकीकृत तीर्थयात्री सहायता एवं सुगम्यता नेटवर्क',
    eventSubtitle: 'गोदावरी पुष्करालु 2027',
    heroHeadline: 'प्रत्येक घाट पर वरिष्ठ और दिव्यांग तीर्थयात्रियों के लिए सुरक्षित व सम्मानजनक सहायता।',
    heroIntro:
      'SAHAYA गोदावरी पुष्करालु 2027 में बुजुर्गों और दिव्यांग श्रद्धालुओं के लिए व्हीलचेयर सहायता, प्रशिक्षित स्वयंसेवक दल, 30-मिनट आगमन स्लॉट और आधिकारिक सुरक्षा जानकारी समन्वित करता है।',
    nav: {
      home: 'मुख्य पृष्ठ',
      book: 'सहायता बुक करें',
      track: 'बुकिंग स्थिति',
      ghats: 'घाट जानकारी',
      safety: 'सुरक्षा नियम',
      ivr: 'वॉइस / कीपैड',
      staffLogin: 'स्टाफ लॉगिन',
      staffPortal: 'स्टाफ पोर्टल',
    },
    actions: {
      bookAssistance: 'सहायता बुक करें',
      bookAssistanceDesc: 'अग्रिम बुकिंग करें या उसी दिन वॉक-इन उपलब्धता जांचें।',
      trackBooking: 'मेरी बुकिंग ट्रैक करें',
      trackBookingDesc: 'बुकिंग ID और PIN से स्थिति, समय और व्हीलचेयर जानकारी देखें।',
      viewGhats: 'सुगम घाट देखें',
      viewGhatsDesc: 'रैंप, रेलिंग, शौचालय, चिकित्सा केंद्र और घाट की स्थिति।',
      safetyGuidelines: 'सुरक्षा दिशानिर्देश',
      safetyGuidelinesDesc: 'वरिष्ठ और दिव्यांग तीर्थयात्रियों के लिए आवश्यक सावधानियां।',
      ivrKeypad: 'IVR कीपैड',
      ivrKeypadDesc: 'केंद्रीय बुकिंग सेवा से जुड़ा इंटरैक्टिव नंबर कीपैड मेनू।',
      emergencyHelp: 'आपातकालीन सहायता',
      emergencyHelpDesc: 'सत्यापित चिकित्सा केंद्र, प्राथमिक उपचार, हेल्प डेस्क और निकास मार्ग।',
    },
    booking: {
      title: 'तीर्थयात्री सहायता पंजीकरण',
      subtitle: 'कोई जटिल खाता आवश्यक नहीं। सामान्य जानकारी दर्ज करें और बुकिंग ID व निजी PIN प्राप्त करें।',
      advanceTab: 'अग्रिम प्री-बुकिंग',
      walkInTab: 'तत्काल वॉक-इन बुकिंग',
      advanceNote: 'अपनी यात्रा से पहले घाट, सत्र, व्हीलचेयर और सहायक विकल्प आरक्षित करें।',
      walkInNote: 'उसी दिन आगमन के लिए समर्पित वॉक-इन कोटा जांच।',
      fullName: 'तीर्थयात्री का पूरा नाम',
      mobile: 'मोबाइल नंबर (10 अंक)',
      age: 'आयु (वर्ष)',
      preferredLanguage: 'पसंदीदा भाषा',
      visitDate: 'यात्रा तिथि',
      session: 'पसंदीदा सत्र',
      morning: 'सुबह का सत्र (06:00 – 12:00)',
      afternoon: 'दोपहर का सत्र (14:00 – 19:00)',
      arrivalWindow: '30-मिनट आगमन समय',
      pilgrimsCount: 'सहायता हेतु तीर्थयात्रियों की संख्या',
      mobilityRequirements: 'आवागमन और सहायता आवश्यकताएं',
      wheelchairRequired: 'व्हीलचेयर आवश्यकता',
      yesWheelchair: 'हाँ, व्हीलचेयर आरक्षित करें',
      noWheelchair: 'व्हीलचेयर की आवश्यकता नहीं',
      preferredGhat: 'पसंदीदा सुगम घाट',
      companionTitle: 'सहायक विकल्प (कोई एक चुनें)',
      companionExclusiveHint: 'रैंप सुरक्षा के लिए पारिवारिक सहायक और SAHAYA स्वयंसेवक दल में से केवल एक चुनें।',
      familyCompanion: 'एक पारिवारिक सहायक',
      familyCompanionDesc: 'तीर्थयात्री के साथ परिवार का एक नामित सदस्य रह सकता है।',
      volunteerSquad: 'SAHAYA स्वयंसेवक सहायता दल',
      volunteerSquadDesc: 'प्रशिक्षित SAHAYA स्वयंसेवक की सहायता का अनुरोध करें।',
      companionName: 'पारिवारिक सहायक का नाम (वैकल्पिक)',
      emergencyContactName: 'आपातकालीन संपर्क व्यक्ति का नाम',
      emergencyContactPhone: 'आपातकालीन संपर्क फोन नंबर',
      emergencyConsent: 'चिकित्सा या आवागमन सहायता की आवश्यकता होने पर इस नंबर पर संपर्क करने की मैं सहमति देता/देती हूँ।',
      submitAdvance: 'अग्रिम बुकिंग अनुरोध सबमिट करें',
      submitWalkIn: 'वॉक-इन कोटा जांचें और पंजीकरण करें',
      submitting: 'क्षमता की जांच और आरक्षण हो रहा है...',
      pendingTitle: 'प्रारंभिक पावती: आवंटन लंबित',
      confirmedTitle: 'बुकिंग पुष्ट हुई — क्षमता और संसाधन आरक्षित',
      waitlistTitle: 'प्रतीक्षा सूची (वेटलिस्ट) में जोड़ा गया',
      savePinNotice: 'अपनी बुकिंग सुरक्षित रूप से ट्रैक करने के लिए बुकिंग ID और 4-अंक का PIN नोट कर लें।',
      bookingIdLabel: 'बुकिंग ID',
      bookingPinLabel: 'निजी ट्रैकिंग PIN',
      reportingLocationLabel: 'रिपोर्टिंग स्थान',
      qrPassTitle: 'चेक-इन QR पास',
      bookAnother: 'नया पंजीकरण करें',
      waitlistOffer: 'चयनित समय स्लॉट भरा है। आप प्रतीक्षा सूची में जुड़ सकते हैं या अगला उपलब्ध समय चुन सकते हैं।',
      joinWaitlist: 'इस स्लॉट की प्रतीक्षा सूची में जुड़ें',
    },
    tracker: {
      title: 'मेरी बुकिंग ट्रैक करें',
      subtitle: 'अपनी बुकिंग, व्हीलचेयर और चेक-इन स्थिति देखने के लिए बुकिंग ID और 4-अंक का PIN दर्ज करें।',
      bookingIdPlaceholder: 'उदा. SHY-2027-4821',
      pinPlaceholder: '4-अंक का PIN',
      checkStatus: 'बुकिंग स्थिति देखें',
      privacyNote: 'मोबाइल नंबर और व्यक्तिगत विवरण सुरक्षित रहते हैं और सार्वजनिक रूप से नहीं दिखाए जाते।',
      notFound: 'कोई मेल खाती बुकिंग नहीं मिली। कृपया बुकिंग ID और 4-अंक का PIN जांचें।',
    },
    ghatSafety: {
      sectionTitle: 'घाट जानकारी एवं सुरक्षा',
      sectionSubtitle: 'सुगम सुविधाएं, जल व भीड़ सलाह, सुरक्षा सावधानियां और सत्यापित आपातकालीन केंद्र।',
      sampleBannerTitle: 'आधिकारिक सूचना',
      sampleBannerBody:
        'SAMPLE DATA चिह्नित जानकारी केवल प्रदर्शन हेतु है जब तक जिला प्रशासन द्वारा आधिकारिक डेटा कॉन्फ़िगर न किया जाए।',
      facilitiesHeading: 'A. सुगम घाट सुविधाएं',
      conditionsHeading: 'B. जल स्तर और भीड़ की स्थिति',
      precautionsHeading: 'C. तीर्थयात्री सुरक्षा सावधानियां',
      emergencyHeading: 'D. आपातकालीन जानकारी',
      beforeVisiting: 'यात्रा से पहले',
      atTheGhat: 'घाट पर',
      forElderly: 'वरिष्ठ तीर्थयात्रियों के लिए',
      forDifferentlyAbled: 'दिव्यांग तीर्थयात्रियों के लिए',
      beforeList: [
        'यात्रा शुरू करने से पहले आधिकारिक घाट सलाह जांचें।',
        'आवंटित 30-मिनट आगमन समय का पालन करें।',
        'आवश्यक निर्धारित दवाइयां और पानी साथ रखें।',
        'सहायता दल को अपनी आवागमन आवश्यकताओं की जानकारी दें।',
        'प्रतिबंधित स्नान क्षेत्रों से दूर रहें।',
      ],
      atGhatList: [
        'केवल निर्धारित सुगम प्रवेश और निकास मार्गों का उपयोग करें।',
        'अधिकृत SAHAYA स्वयंसेवकों के निर्देशों का पालन करें।',
        'गहरे पानी और तेज धारा से दूर रहें।',
        'बिना सहायता व्हीलचेयर से स्वयं स्थानांतरण न करें।',
        'अनुमोदित स्नान सहायता सुविधाओं का उपयोग करें।',
        'फिसलन भरी सतहों से बचें।',
        'भीड़भाड़ वाले क्षेत्रों में जल्दबाजी न करें।',
      ],
      elderlyList: [
        'छायादार विश्राम मंडपों में नियमित विश्राम करें।',
        'अनावश्यक रूप से घनी भीड़ में न चलें।',
        'अपने सहायक या नियुक्त स्वयंसेवक के साथ रहें।',
        'चक्कर या असुविधा होने पर तुरंत स्टाफ को सूचित करें।',
      ],
      disabledList: [
        'केवल उपयुक्त व्हीलचेयर-अनुकूल मार्गों का उपयोग करें।',
        'स्थानांतरण के लिए प्रशिक्षित सहायता मांगें।',
        'स्टाफ को अपनी विशेष आवश्यकताओं की स्पष्ट जानकारी दें।',
        'असुरक्षित स्नान क्षेत्रों में अकेले प्रवेश न करें।',
      ],
      facilityLabels: {
        accessibleEntrances: 'सुगम प्रवेश द्वार',
        ramps: 'रैंप',
        handrails: 'रेलिंग (हैंडरेल)',
        nonSlipPathways: 'फिसलन-रोधी मार्ग',
        wheelchairFriendlyRoutes: 'व्हीलचेयर मार्ग',
        accessibleToilets: 'सुगम शौचालय',
        restingWaitingAreas: 'विश्राम एवं प्रतीक्षा क्षेत्र',
        drinkingWater: 'पेयजल',
        changingFacilities: 'वस्त्र बदलने के कक्ष',
        wheelchairStations: 'व्हीलचेयर स्टेशन',
        medicalCentres: 'चिकित्सा केंद्र',
        emergencyExits: 'आपातकालीन निकास',
      },
      emergencyDisclaimer:
        'SAHAYA असत्यापित आपातकालीन फोन नंबर प्रदर्शित नहीं करता। तत्काल सहायता के लिए नीचे सूचीबद्ध हेल्प डेस्क, प्राथमिक उपचार या चिकित्सा केंद्र पर संपर्क करें।',
    },
    ivr: {
      title: 'वॉइस एवं कीपैड सहायता (ब्राउज़र IVR सिम्युलेटर)',
      subtitle: 'लंबा फॉर्म भरे बिना सुनकर और अंक दबाकर सहायता बुक करने का सरल माध्यम।',
      simNotice:
        'केवल ब्राउज़र IVR सिम्युलेटर: कोई वास्तविक टेलीफोन कॉल नहीं जुड़ती और कोई SMS नहीं भेजा जाता। अनुरोध सीधे साझा SAHAYA बुकिंग सिस्टम में दर्ज होते हैं।',
      screenHeader: 'SAHAYA वॉइस एवं कीपैड मेनू (सिम्युलेटर)',
      pressKeyPrompt: 'नीचे दिए कीपैड पर अंक दबाएं।',
      resetCall: 'मेनू पुनः प्रारंभ करें',
      backKey: 'वापस',
      readyHeading: 'फॉर्म पढ़े बिना सहायता बुक करना चाहते हैं?',
      readyBody:
        'हिन्दी, तेलुगु या अंग्रेज़ी में वॉइस मेनू शुरू करें। सरल अंक दबाकर अपने पसंदीदा घाट पर सहायता का अनुरोध करें।',
      startCall: 'वॉइस एवं कीपैड सहायता शुरू करें',
    },
    home: {
      sectionHeading: 'सेवा चुनें',
      sectionSubtitle: 'वरिष्ठ और दिव्यांग तीर्थयात्रियों के लिए पांच सरल जन-सेवाएं।',
      openLabel: 'खोलें',
      heroHighlights: [
        'तीर्थयात्रियों के लिए खाता आवश्यक नहीं',
        '30-मिनट आगमन स्लॉट',
        'व्हीलचेयर और स्वयंसेवक सहायता',
      ],
      heroCaption: 'सुगम घाट · रैंप, रेलिंग और छायादार विश्राम क्षेत्र',
      careEyebrow: 'सम्मानजनक तीर्थ सहायता',
      careTitle: 'व्हीलचेयर स्टेशन एवं प्रशिक्षित स्वयंसेवक दल',
      careBody:
        'आप एक पारिवारिक सहायक साथ ला सकते हैं या प्रशिक्षित SAHAYA स्वयंसेवक का अनुरोध कर सकते हैं। प्रत्येक व्हीलचेयर की स्वच्छता और सुरक्षा के साथ निगरानी की जाती है।',
      safetyEmergencyTitle: 'सुरक्षा एवं आपातकालीन जानकारी',
      safetyEmergencyDesc:
        'वरिष्ठ और दिव्यांग तीर्थयात्रियों के लिए सुरक्षा नियम, चिकित्सा केंद्र और आपातकालीन निकास।',
      voiceKeypadTitle: 'वॉइस / कीपैड सहायता',
      voiceKeypadDesc:
        'हिन्दी, तेलुगु और अंग्रेज़ी में सुनकर और अंक दबाकर सहायता बुक करें — टाइपिंग आवश्यक नहीं।',
      ghatInfoTitle: 'घाट जानकारी',
      ghatInfoDesc:
        'सुगम रैंप, रेलिंग, शौचालय, विश्राम क्षेत्र और वर्तमान घाट सलाह देखें।',
    },
    helpline: {
      label: 'सहायता एवं हेल्पलाइन:',
      verifiedDesk: 'अधिकृत गोदावरी पुष्करालु 2027 सहायता डेस्क',
      placeholderNotice: 'आधिकारिक हेल्पलाइन नंबर आयोजकों द्वारा प्रकाशित किया जाएगा।',
      callPrefix: 'कॉल करें',
    },
    footer: {
      tagline: 'वरिष्ठ और दिव्यांग तीर्थयात्रियों के लिए सुरक्षित, सुगम और सम्मानजनक सहायता।',
    },
  },
};

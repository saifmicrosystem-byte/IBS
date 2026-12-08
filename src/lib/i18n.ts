export type LangCode = 'en' | 'hi' | 'bn' | 'as' | 'or' | 'ta' | 'te';

export const LANG_LABELS: Record<LangCode, string> = {
  hi: 'हिन्दी',
  en: 'English',
  bn: 'বাংলা',
  as: 'অসমীয়া',
  or: 'ଓଡ଼ିଆ',
  ta: 'தமிழ்',
  te: 'తెలుగు',
};

export const SPEECH_LOCALE_BY_LANG: Record<LangCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
  as: 'as-IN',
  or: 'or-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};

export const SPEECH_PHRASES: Record<
  LangCode,
  {
    questionNo: (n: number) => string;
    optionLabel: (letter: string) => string;
    anchorIntro: string;
    anchorTimerStart: string;
    listenLabel: string;
    lockedLabel: string;
    correctLabel: string;
    wrongLabel: string;
    maleVoiceLabel: string;
    languageLabel: string;
    voiceOn: string;
    voiceOff: string;
  }
> = {
  en: {
    questionNo: (n) => `Question number ${n}`,
    optionLabel: (l) => `Option ${l}`,
    anchorIntro: 'Here is your question',
    anchorTimerStart: 'Your time starts now.',
    listenLabel: 'Listen...',
    lockedLabel: 'Locked',
    correctLabel: 'Correct!',
    wrongLabel: 'Wrong',
    maleVoiceLabel: 'Male Anchor Voice',
    languageLabel: 'Language',
    voiceOn: 'ON',
    voiceOff: 'OFF',
  },
  hi: {
    questionNo: (n) => `सवाल नंबर ${n}`,
    optionLabel: (l) => {
      const map: Record<string, string> = { A: 'ए', B: 'बी', C: 'सी', D: 'डी' };
      return `विकल्प ${map[l] || l}`;
    },
    anchorIntro: 'आपका सवाल है',
    anchorTimerStart: 'आपका समय शुरू होता है अब।',
    listenLabel: 'सुनिए...',
    lockedLabel: 'लॉक',
    correctLabel: 'सही!',
    wrongLabel: 'गलत',
    maleVoiceLabel: 'मेल एंकर आवाज़',
    languageLabel: 'भाषा',
    voiceOn: 'चालू',
    voiceOff: 'बंद',
  },
  bn: {
    questionNo: (n) => `প্রশ্ন নম্বর ${n}`,
    optionLabel: (l) => `অপশন ${l}`,
    anchorIntro: 'আপনার প্রশ্ন হলো',
    anchorTimerStart: 'আপনার সময় শুরু হচ্ছে এখন।',
    listenLabel: 'শুনুন...',
    lockedLabel: 'লকড',
    correctLabel: 'সঠিক!',
    wrongLabel: 'ভুল',
    maleVoiceLabel: 'মেল অ্যাঙ্কর ভয়েস',
    languageLabel: 'ভাষা',
    voiceOn: 'চালু',
    voiceOff: 'বন্ধ',
  },
  as: {
    questionNo: (n) => `প্ৰশ্ন নম্বৰ ${n}`,
    optionLabel: (l) => `বিকল্প ${l}`,
    anchorIntro: 'আপোনাৰ প্ৰশ্ন হ’ল',
    anchorTimerStart: 'আপোনাৰ সময় আৰম্ভ হৈছে এতিয়া।',
    listenLabel: 'শুনক...',
    lockedLabel: 'লক',
    correctLabel: 'শুদ্ধ!',
    wrongLabel: 'ভুল',
    maleVoiceLabel: 'মেল এংকৰ কণ্ঠ',
    languageLabel: 'ভাষা',
    voiceOn: 'চালু',
    voiceOff: 'বন্ধ',
  },
  or: {
    questionNo: (n) => `ପ୍ରଶ୍ন ନମ୍ବର ${n}`,
    optionLabel: (l) => `ବିକଳ୍ପ ${l}`,
    anchorIntro: 'ଆପଣଙ୍କ ପ୍ରଶ୍ন ହେଉଛି',
    anchorTimerStart: 'ଆପଣଙ୍କ ସମୟ ଏବେ ଆରମ୍ଭ ହେଉଛି।',
    listenLabel: 'ଶୁଣନ୍ତୁ...',
    lockedLabel: 'ଲକ୍',
    correctLabel: 'ଠିକ୍!',
    wrongLabel: 'ଭୁଲ୍',
    maleVoiceLabel: 'ମେଲ୍ ଆଙ୍କର ଭଏସ୍',
    languageLabel: 'ଭାଷା',
    voiceOn: 'ଚାଲୁ',
    voiceOff: 'ବନ୍ଦ',
  },
  ta: {
    questionNo: (n) => `கேள்வி எண் ${n}`,
    optionLabel: (l) => `விருப்பம் ${l}`,
    anchorIntro: 'உங்கள் கேள்வி இதோ',
    anchorTimerStart: 'உங்கள் நேரம் இப்போது தொடங்குகிறது.',
    listenLabel: 'கேளுங்கள்...',
    lockedLabel: 'லாக்',
    correctLabel: 'சரி!',
    wrongLabel: 'தவறு',
    maleVoiceLabel: 'ஆண் தொகுப்பாளர் குரல்',
    languageLabel: 'மொழி',
    voiceOn: 'இயக்கம்',
    voiceOff: 'நிறுத்தம்',
  },
  te: {
    questionNo: (n) => `ప్రశ్న సంఖ్య ${n}`,
    optionLabel: (l) => `ఎంపిక ${l}`,
    anchorIntro: 'మీ ప్రశ్న ఇదిగో',
    anchorTimerStart: 'మీ సమయం ఇప్పుడు ప్రారంభమవుతుంది.',
    listenLabel: 'వినండి...',
    lockedLabel: 'లాక్',
    correctLabel: 'సరైనది!',
    wrongLabel: 'తప్పు',
    maleVoiceLabel: 'మేల్ యాంకర్ వాయిస్',
    languageLabel: 'భాష',
    voiceOn: 'ఆన్',
    voiceOff: 'ఆఫ్',
  },
};

export interface PreStartStrings {
  headline: string;
  subMessage: string;
  openingNow: string;
  secondsLabel: string;
  cameraLive: string;
  cameraDemo: string;
  soundLabel: string;
}

export const PRE_START_PHRASES: Record<LangCode, PreStartStrings> = {
  en: {
    headline: 'Your Test Is About To Start',
    subMessage:
      'Stay ready on this screen. As soon as the 1-minute timer finishes, the Question-Answer stage will open automatically.',
    openingNow: 'Opening Exam Stage...',
    secondsLabel: 'Seconds Left',
    cameraLive: 'Front Camera Active',
    cameraDemo: 'Demo Mode (Camera Off)',
    soundLabel: 'Studio Audio',
  },
  hi: {
    headline: 'आपका टेस्ट शुरू होने वाला है!',
    subMessage:
      'स्क्रीन पर तैयार रहें। 1 मिनट का टाइमर पूरा होते ही सवाल-जवाब स्टेज अपने आप खुल जाएगा और AI एंकर सवाल पढ़ेगा।',
    openingNow: 'एग्ज़ाम स्क्रीन खुल रही है...',
    secondsLabel: 'सेकंड बाकी',
    cameraLive: 'फ्रंट कैमरा चालू है',
    cameraDemo: 'डेमो मोड (कैमरा बंद)',
    soundLabel: 'स्टूडियो साउंड',
  },
  bn: {
    headline: 'আপনার পরীক্ষা শুরু হতে চলেছে!',
    subMessage:
      'স্ক্রিনে প্রস্তুত থাকুন। ১ মিনিটের টাইমার শেষ হলেই প্রশ্ন-উত্তর মঞ্চ স্বয়ংক্রিয়ভাবে খুলে যাবে।',
    openingNow: 'পরীক্ষার স্ক্রিন খুলছে...',
    secondsLabel: 'সেকেন্ড বাকি',
    cameraLive: 'ফ্রন্ট ক্যামেরা চালু',
    cameraDemo: 'ডেমো মোড',
    soundLabel: 'স্টুডিও সাউন্ড',
  },
  as: {
    headline: 'আপোনাৰ পৰীক্ষা আৰম্ভ হ’বলৈ গৈ আছে!',
    subMessage:
      'পৰ্দাত সাজু থাকক। ১ মিনিটৰ টাইমাৰ শেষ হোৱাৰ লগে লগে প্ৰশ্ন-উত্তৰ মঞ্চ নিজে নিজে খোল খাব।',
    openingNow: 'পৰীক্ষাৰ পৰ্দা খোল খাইছে...',
    secondsLabel: 'ছেকেণ্ড বাকী',
    cameraLive: 'ফ্ৰন্ট কেমেৰা সক্ৰিয়',
    cameraDemo: 'ডেমো ম’ড',
    soundLabel: 'ষ্টুডিঅ’ চাউণ্ড',
  },
  or: {
    headline: 'ଆପଣଙ୍କ ପରୀକ୍ଷା ଆରମ୍ଭ ହେବାକୁ ଯାଉଛି!',
    subMessage:
      'ସ୍କ୍ରିନ୍‌ରେ ପ୍ରସ୍ତୁତ ରୁହନ୍ତୁ। ୧ ମିନିଟ୍ ଟାଇମର୍ ଶେଷ ହେବା ମାତ୍ରେ ପ୍ରଶ୍ନ-ଉତ୍ତର ସ୍କ୍ରିନ୍ ଆପେଆପେ ଖୋଲିଯିବ।',
    openingNow: 'ପରୀକ୍ଷା ସ୍କ୍ରିନ୍ ଖୋଲୁଛି...',
    secondsLabel: 'ସେକେଣ୍ଡ ବାକି',
    cameraLive: 'ଫ୍ରଣ୍ଟ କ୍ୟାମେରା ଚାଲୁ ଅଛି',
    cameraDemo: 'ଡେମୋ ମୋଡ୍',
    soundLabel: 'ଷ୍ଟୁଡିଓ ସାଉଣ୍ଡ',
  },
  ta: {
    headline: 'உங்கள் தேர்வு தொடங்க உள்ளது!',
    subMessage:
      'திரையில் தயாராக இருங்கள். 1 நிமிட டைமர் முடிந்ததும் கேள்வி-பதில் திரை தானாகத் திறக்கும்.',
    openingNow: 'தேர்வு திரை திறக்கிறது...',
    secondsLabel: 'விநாடிகள் மீதம்',
    cameraLive: 'முன் கேமரா தயார்',
    cameraDemo: 'டெமோ நிலை',
    soundLabel: 'ஸ்டுடியோ ஒலி',
  },
  te: {
    headline: 'మీ పరీక్ష ప్రారంభం కాబోతోంది!',
    subMessage:
      'స్క్రీన్‌పై సిద్ధంగా ఉండండి. 1 నిమిషం టైమర్ పూర్తయిన వెంటనే ప్రశ్న-జవాబుల స్క్రీన్ ఆటోమేటిక్‌గా తెరుచుకుంటుంది.',
    openingNow: 'పరీక్ష స్క్రీన్ తెరుచుకుంటోంది...',
    secondsLabel: 'సెకన్లు మిగిలాయి',
    cameraLive: 'ఫ్రంట్ కెమెరా యాక్టివ్',
    cameraDemo: 'డెమో మోడ్',
    soundLabel: 'స్టూడియో సౌండ్',
  },
};

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Delhi',
  'Chandigarh',
  'Jammu and Kashmir',
  'Ladakh',
  'Puducherry',
];

export interface StageStrings {
  tagline: string;
  f1: string;
  f2: string;
  f3: string;
  selectLang: string;
  selectState: string;
  rule1: string;
  rule2: string;
  rule3: string;
  startFreeBtn: string;
  contestBtn: string;
  cameraCheckBtn: string;
  leaderboardBtn: string;
  analyticsBtn: string;
  adminLabel: string;
  tiersTitle: string;
  tiersSub: string;
  freeLabel: string;
  winPool: string;
  practiceSub: string;
  resultTitle: string;
  backHome: string;
  viewLb: string;
  camTitle: string;
  camStart: string;
  back: string;
  tabWarn: string;
  footerNote: string;
}

export const STAGE_I18N: Record<LangCode, StageStrings> = {
  en: {
    tagline: 'Think fast, choose right, win Merit Scholarships!',
    f1: 'Timed Rounds',
    f2: 'Live Camera',
    f3: 'Leaderboard',
    selectLang: 'Select Language',
    selectState: 'Select your state (optional)',
    rule1: '📷 Live camera check ensures fair proctored scholarship rounds.',
    rule2: '⏱ Every answer speed & accuracy score is tracked live on the leaderboard.',
    rule3: '🏆 Practice free anytime, or enter verified scholarship contests.',
    startFreeBtn: '⚡ Start Free Practice',
    contestBtn: '🎯 Scholarship Contests',
    cameraCheckBtn: '📷 Check Camera',
    leaderboardBtn: '🏆 View Leaderboard',
    analyticsBtn: '📊 Live Analytics',
    adminLabel: '⚙ Admin Panel',
    tiersTitle: '🎯 Scholarship & Practice Tiers',
    tiersSub: 'Practice free at ₹0 or enter verified contests to compete for merit scholarships.',
    freeLabel: 'FREE',
    winPool: 'Win Pool',
    practiceSub: 'Free Practice • Zero negative marking',
    resultTitle: 'Your Scoreboard',
    backHome: 'Back to Home',
    viewLb: 'View Leaderboard',
    camTitle: '📷 Camera Check',
    camStart: 'Start Camera Test',
    back: '⬅ Back',
    tabWarn: 'Switching tabs during an exam is logged as a proctoring warning!',
    footerNote: 'Right answer, fast answer • Server-verified',
  },
  hi: {
    tagline: 'जल्दी सोचो, सही चुनो, स्कॉलरशिप जीतो!',
    f1: 'टाइम्ड राउंड',
    f2: 'लाइव कैमरा',
    f3: 'लीडरबोर्ड',
    selectLang: 'भाषा चुनें',
    selectState: 'अपना राज्य चुनें (वैकल्पिक)',
    rule1: '📷 लाइव कैमरा जांच निष्पक्ष स्कॉलरशिप परीक्षा सुनिश्चित करती है।',
    rule2: '⏱ हर सवाल का समय और सटीकता रियल-टाइम में दर्ज होती है।',
    rule3: '🏆 फ्री में प्रैक्टिस करें या स्कॉलरशिप कॉन्टेस्ट में भाग लें।',
    startFreeBtn: '⚡ फ्री प्रैक्टिस शुरू करें',
    contestBtn: '🎯 स्कॉलरशिप कॉन्टेस्ट',
    cameraCheckBtn: '📷 कैमरा जांचें',
    leaderboardBtn: '🏆 लीडरबोर्ड देखें',
    analyticsBtn: '📊 लाइव एनालिटिक्स',
    adminLabel: '⚙ एडमिन पैनल',
    tiersTitle: '🎯 स्कॉलरशिप और प्रैक्टिस टियर',
    tiersSub: '₹0 में फ्री प्रैक्टिस करें या वेरिफाइड कॉन्टेस्ट में स्कॉलरशिप जीतें।',
    freeLabel: 'मुफ़्त',
    winPool: 'प्राइज़ पूल',
    practiceSub: 'फ्री प्रैक्टिस • कोई नेगेटिव मार्किंग नहीं',
    resultTitle: 'आपका परिणाम',
    backHome: 'होम पर वापस',
    viewLb: 'लीडरबोर्ड देखें',
    camTitle: '📷 कैमरा जांच',
    camStart: 'कैमरा टेस्ट शुरू करें',
    back: '⬅ पीछे',
    tabWarn: 'परीक्षा के दौरान टैब बदलना चीटिंग चेतावनी के रूप में दर्ज होता है!',
    footerNote: 'सही जवाब, तेज़ जवाब • सर्वर वेरिफाइड',
  },
  bn: {
    tagline: 'দ্রুত ভাবুন, সঠিক উত্তর দিন, স্কলারশিপ জিতুন!',
    f1: 'টাইমড রাউন্ড',
    f2: 'লাইভ ক্যামেরা',
    f3: 'লিডারবোর্ড',
    selectLang: 'ভাষা নির্বাচন করুন',
    selectState: 'আপনার রাজ্য নির্বাচন করুন',
    rule1: '📷 লাইভ ক্যামেরা যাচাইকরণ ন্যায্য পরীক্ষা নিশ্চিত করে।',
    rule2: '⏱ প্রতিটি উত্তরের গতি ও নির্ভুলতা লাইভ রেকর্ড হয়।',
    rule3: '🏆 বিনামূল্যে অনুশীলন করুন অথবা স্কলারশিপ কনটেস্টে অংশ নিন।',
    startFreeBtn: '⚡ ফ্রি প্র্যাকটিস শুরু করুন',
    contestBtn: '🎯 স্কলারশিপ কনটেস্ট',
    cameraCheckBtn: '📷 ক্যামেরা পরীক্ষা',
    leaderboardBtn: '🏆 লিডারবোর্ড দেখুন',
    analyticsBtn: '📊 লাইভ অ্যানালিটিক্স',
    adminLabel: '⚙ অ্যাডমিন প্যানেল',
    tiersTitle: '🎯 স্কলারশিপ ও প্র্যাকটিস',
    tiersSub: '₹0-এ ফ্রি প্র্যাকটিস করুন অথবা ভেরিফায়েড কনটেস্টে জিতুন।',
    freeLabel: 'ফ্রি',
    winPool: 'প্রাইজ পুল',
    practiceSub: 'ফ্রি প্র্যাকটিস • কোনো নেগেটিভ মার্কিং নেই',
    resultTitle: 'আপনার স্কোরবোর্ড',
    backHome: 'হোমে ফিরুন',
    viewLb: 'লিডারবোর্ড দেখুন',
    camTitle: '📷 ক্যামেরা চেক',
    camStart: 'ক্যামেরা টেস্ট শুরু করুন',
    back: '⬅ পেছনে',
    tabWarn: 'পরীক্ষার সময় ট্যাব পরিবর্তন করলে সতর্কতা হিসেবে নথিভুক্ত হয়!',
    footerNote: 'সঠিক উত্তর, দ্রুত উত্তর • সার্ভার ভেরিফায়েড',
  },
  or: {
    tagline: 'ଶୀଘ୍ର ଭାବ, ଠିକ୍ ବାଛ, ସ୍କଲାରଶିପ୍ ଜିତ!',
    f1: 'ଟାଇମ୍ ରାଉଣ୍ଡ',
    f2: 'ଲାଇଭ୍ କ୍ୟାମେରା',
    f3: 'ଲିଡରବୋର୍ଡ',
    selectLang: 'ଭାଷା ବାଛନ୍ତୁ',
    selectState: 'ଆପଣଙ୍କ ରାଜ୍ୟ ବାଛନ୍ତୁ',
    rule1: '📷 ଲାଇଭ୍ କ୍ୟାମେରା ଯାଞ୍ଚ ନିରପେକ୍ଷ ପରୀକ୍ଷା ସୁନିଶ୍ଚିତ କରେ।',
    rule2: '⏱ ପ୍ରତ୍ୟେକ ଉତ୍ତରର ସମୟ ଏବଂ ସଠିକତା ଲାଇଭ୍ ରେକର୍ଡ ହୁଏ।',
    rule3: '🏆 ମାଗଣାରେ ଅଭ୍ୟାସ କରନ୍ତୁ କିମ୍ବା ସ୍କଲାରଶିପ୍ କଣ୍ଟେଷ୍ଟରେ ଭାଗ ନିଅନ୍ତୁ।',
    startFreeBtn: '⚡ ମାଗଣା ଅଭ୍ୟାସ ଆରମ୍ଭ କରନ୍ତୁ',
    contestBtn: '🎯 ସ୍କଲାରଶିପ୍ କଣ୍ଟେଷ୍ଟ',
    cameraCheckBtn: '📷 କ୍ୟାମେରା ଯାଞ୍ଚ',
    leaderboardBtn: '🏆 ଲିଡରବୋର୍ଡ ଦେଖନ୍ତୁ',
    analyticsBtn: '📊 ଲାଇଭ୍ ଆନାଲିଟିକ୍ସ',
    adminLabel: '⚙ ଆଡମିନ୍ ପ୍ୟାନେଲ୍',
    tiersTitle: '🎯 ସ୍କଲାରଶିପ୍ ଓ ଅଭ୍ୟାସ',
    tiersSub: '₹0 ରେ ଅଭ୍ୟାସ କରନ୍ତୁ କିମ୍ବା ସ୍କଲାରଶିପ୍ ପାଇଁ ପ୍ରତିଯୋଗିତା କରନ୍ତୁ।',
    freeLabel: 'ମାଗଣା',
    winPool: 'ପୁରସ୍କାର ପୁଲ୍',
    practiceSub: 'ମାଗଣା ଅଭ୍ୟାସ • ନେଗେଟିଭ୍ ମାର୍କିଂ ନାହିଁ',
    resultTitle: 'ଆପଣଙ୍କ ଫଳାଫଳ',
    backHome: 'ହୋମକୁ ଫେରନ୍ତୁ',
    viewLb: 'ଲିଡରବୋର୍ଡ ଦେଖନ୍ତୁ',
    camTitle: '📷 କ୍ୟାମେରା ଯାଞ୍ଚ',
    camStart: 'କ୍ୟାମେରା ଟେଷ୍ଟ ଆରମ୍ଭ କରନ୍ତୁ',
    back: '⬅ ପଛକୁ',
    tabWarn: 'ପରୀକ୍ଷା ସମୟରେ ଟ୍ୟାବ୍ ବଦଳାଇବା ଚେତାବନୀ ଅଟେ!',
    footerNote: 'ସଠିକ୍ ଉତ୍ତର, ଦ୍ରୁତ ଉତ୍ତର • ସର୍ଭର ଭେରିଫାଇଡ୍',
  },
  as: {
    tagline: 'সোনকালে ভাবক, শুদ্ধ বাছক, স্কলাৰশ্বিপ জিকক!',
    f1: 'সময়বদ্ধ ৰাউণ্ড',
    f2: 'লাইভ কেমেৰা',
    f3: 'লীডাৰবৰ্ড',
    selectLang: 'ভাষা বাছক',
    selectState: 'আপোনাৰ ৰাজ্য বাছক',
    rule1: '📷 লাইভ কেমেৰা পৰীক্ষাই নিকা প্ৰতিযোগিতা নিশ্চিত কৰে।',
    rule2: '⏱ প্ৰতিটো উত্তৰৰ সময় আৰু সঠিকতা লাইভ সংৰক্ষিত হয়।',
    rule3: '🏆 বিনামূলীয়াকৈ অনুশীলন কৰক বা স্কলাৰশ্বিপ প্ৰতিযোগিতাত অংশগ্ৰহণ কৰক।',
    startFreeBtn: '⚡ বিনামূলীয়া অনুশীলন আৰম্ভ কৰক',
    contestBtn: '🎯 স্কলাৰশ্বিপ প্ৰতিযোগিতা',
    cameraCheckBtn: '📷 কেমেৰা পৰীক্ষা',
    leaderboardBtn: '🏆 লীডাৰবৰ্ড চাওক',
    analyticsBtn: '📊 লাইভ এনালাইটিক্স',
    adminLabel: '⚙ এডমিন পেনেল',
    tiersTitle: '🎯 স্কলাৰশ্বিপ আৰু অনুশীলন',
    tiersSub: '₹0 ত অনুশীলন কৰক বা স্কলাৰশ্বিপৰ বাবে প্ৰতিযোগিতা কৰক।',
    freeLabel: 'বিনামূলীয়া',
    winPool: 'পুৰস্কাৰ পুল',
    practiceSub: 'বিনামূলীয়া অনুশীলন • নিগেটিভ নম্বৰ নাই',
    resultTitle: 'আপোনাৰ ফলাফল',
    backHome: 'ঘৰলৈ উভতি যাওক',
    viewLb: 'লীডাৰবৰ্ড চাওক',
    camTitle: '📷 কেমেৰা পৰীক্ষা',
    camStart: 'কেমেৰা টেষ্ট আৰম্ভ কৰক',
    back: '⬅ উভতি যাওক',
    tabWarn: 'পৰীক্ষাৰ সময়ত টেব সলনি কৰাটো সতৰ্কবাণী হিচাপে ধৰা হয়!',
    footerNote: 'শুদ্ধ উত্তৰ, দ্ৰুত উত্তৰ • চাৰ্ভাৰ ভেৰিফাইড',
  },
  ta: {
    tagline: 'வேகமாக சிந்தியுங்கள், சரியாக தேர்ந்தெடுங்கள், உதவித்தொகை வெல்லுங்கள்!',
    f1: 'நேர சுற்று',
    f2: 'நேரலை கேமரா',
    f3: 'லீடர்போர்டு',
    selectLang: 'மொழியைத் தேர்ந்தெடுக்கவும்',
    selectState: 'உங்கள் மாநிலத்தைத் தேர்ந்தெடுக்கவும்',
    rule1: '📷 நேரலை கேமரா சரிபார்ப்பு நேர்மையான தேர்வை உறுதி செய்கிறது.',
    rule2: '⏱ ஒவ்வொரு பதிலின் நேரமும் துல்லியமும் நேரலையில் பதிவாகும்.',
    rule3: '🏆 இலவசமாகப் பயிற்சி செய்யுங்கள் அல்லது உதவித்தொகை போட்டிகளில் பங்கேற்கவும்.',
    startFreeBtn: '⚡ இலவச பயிற்சியைத் தொடங்குக',
    contestBtn: '🎯 உதவித்தொகை போட்டிகள்',
    cameraCheckBtn: '📷 கேமரா சரிபார்',
    leaderboardBtn: '🏆 லீடர்போர்டு பார்க்க',
    analyticsBtn: '📊 நேரலை பகுப்பாய்வு',
    adminLabel: '⚙ நிர்வாகி குழு',
    tiersTitle: '🎯 உதவித்தொகை & பயிற்சி',
    tiersSub: '₹0 இல் இலவசப் பயிற்சி அல்லது உதவித்தொகை போட்டியில் பங்கேற்கவும்.',
    freeLabel: 'இலவசம்',
    winPool: 'பரிசுத் தொகை',
    practiceSub: 'இலவசப் பயிற்சி • எதிர்மறை மதிப்பெண் இல்லை',
    resultTitle: 'உங்கள் முடிவு',
    backHome: 'முகப்புக்குத் திரும்பு',
    viewLb: 'லீடர்போர்டு பார்க்க',
    camTitle: '📷 கேமரா சரிபார்ப்பு',
    camStart: 'கேமரா சோதனை தொடங்கு',
    back: '⬅ பின்செல்',
    tabWarn: 'தேர்வின் போது தாவலை மாற்றுவது எச்சரிக்கையாகப் பதிவாகும்!',
    footerNote: 'சரியான பதில், வேகமான பதில்',
  },
  te: {
    tagline: 'వేగంగా ఆలోచించండి, సరిగ్గా ఎంచుకోండి, స్కాలర్‌షిప్ గెలవండి!',
    f1: 'టైమ్డ్ రౌండ్',
    f2: 'లైవ్ కెమెరా',
    f3: 'లీడర్‌బోర్డ్',
    selectLang: 'భాషను ఎంచుకోండి',
    selectState: 'మీ రాష్ట్రాన్ని ఎంచుకోండి',
    rule1: '📷 లైవ్ కెమెరా తనిఖీ న్యాయమైన పరీక్షను నిర్ధారిస్తుంది.',
    rule2: '⏱ ప్రతి సమాధాన సమయం మరియు ఖచ్చితత్వం లైవ్‌లో నమోదవుతుంది.',
    rule3: '🏆 ఉచితంగా ప్రాక్టీస్ చేయండి లేదా స్కాలర్‌షిప్ పోటీలలో పాల్గొనండి.',
    startFreeBtn: '⚡ ఉచిత ప్రాక్టీస్ ప్రారంభించండి',
    contestBtn: '🎯 స్కాలర్‌షిప్ పోటీలు',
    cameraCheckBtn: '📷 కెమెరా తనిఖీ',
    leaderboardBtn: '🏆 లీడర్‌బోర్డ్ చూడండి',
    analyticsBtn: '📊 లైవ్ అనలిటిక్స్',
    adminLabel: '⚙ అడ్మిన్ ప్యానెల్',
    tiersTitle: '🎯 స్కాలర్‌షిప్ & ప్రాక్టీస్',
    tiersSub: '₹0 తో ఉచిత ప్రాక్టీస్ లేదా స్కాలర్‌షిప్ పోటీలో పాల్గొనండి.',
    freeLabel: 'ఉచితం',
    winPool: 'ప్రైజ్ పూల్',
    practiceSub: 'ఉచిత ప్రాక్టీస్ • నెగటివ్ మార్కులు లేవు',
    resultTitle: 'మీ ఫలితం',
    backHome: 'హోమ్‌కు వెళ్ళండి',
    viewLb: 'లీడర్‌బోర్డ్ చూడండి',
    camTitle: '📷 కెమెరా తనిఖీ',
    camStart: 'కెమెరా టెస్ట్ ప్రారంభించండి',
    back: '⬅ వెనుకకు',
    tabWarn: 'పరీక్ష సమయంలో ట్యాబ్ మార్చడం హెచ్చరికగా నమోదవుతుంది!',
    footerNote: 'సరైన సమాధానం, వేగవంతమైన సమాధానం',
  },
};

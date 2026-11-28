'use strict';

/* Kisan Saathi - vanilla JS voice flow. No build step, no keys in the browser.
 *
 * State machine:
 *   idle -> followup_crop|followup_place -> confirm -> can_store -> result -> idle
 *   scheme/payment questions route to the knowledge base, no confirmation.
 *   Unclear input (empty, confidence<0.6, nothing understood) -> retry;
 *   after 2 consecutive failures -> tap-to-choose screen.
 *   Typed input and tap-to-choose always work; spoken + shown text are identical.
 */

const SPEECH_LANGS = { kn: 'kn-IN', te: 'te-IN', hi: 'hi-IN', mr: 'mr-IN', en: 'en-IN' };
const CONFIDENCE_THRESHOLD = 0.6;

// ------------------------------------------------------------------ i18n (minimal UI strings)
const STRINGS = {
  kn: {
    appName: 'ಕಿಸಾನ್ ಸಾಥಿ',
    greeting: 'ನಮಸ್ಕಾರ! ನಾನು ಕಿಸಾನ್ ಸಾಥಿ. ಟೊಮೆಟೊ ಬೆಲೆ, ಮಾರಾಟ, ಯೋಜನೆ ಅಥವಾ ಪಾವತಿ ಬಗ್ಗೆ ಕೇಳಿ.',
    hint: 'ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ',
    listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…',
    placeholder: 'ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…',
    send: 'ಕಳುಹಿಸಿ', speak: 'ಮಾತನಾಡಿ',
    retry: 'ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ, ದಯವಿಟ್ಟು ಫೋನ್‌ಗೆ ಹತ್ತಿರ ಮತ್ತೆ ಹೇಳಿ',
    retryBtn: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    askCrop: 'ಯಾವ ಬೆಳೆ? ಟೊಮೆಟೊ ಎಂದು ಹೇಳಿ ಅಥವಾ ಒತ್ತಿ.',
    askPlace: 'ಯಾವ ಮಂಡಿ? ಕೋಲಾರ್ ಎಂದು ಹೇಳಿ, ಅಥವಾ ಕೋಲಾರ್ ಒತ್ತಿ.',
    kolar: 'ಕೋಲಾರ್', tomato: 'ಟೊಮೆಟೊ',
    confirm: 'ನೀವು {place} ಹತ್ತಿರ {crop} ಬೆಲೆ ಕೇಳುತ್ತಿದ್ದೀರಾ? ಸರಿಯೇ?',
    quantity: 'ನೀವು {q} ಎಂದು ಹೇಳಿದ್ದೀರಿ.',
    yes: 'ಹೌದು', no: 'ಇಲ್ಲ',
    askStore: 'ಬೆಲೆ ಏರುತ್ತಿದೆ. ನೀವು 2-3 ದಿನ ಸಾಗಣೆ/ಶೀತ ಸಂಗ್ರಹದಲ್ಲಿ ಇಡಬಹುದೇ?',
    sellToday: 'ಇಂದೇ ಮಾರಿ', wait: '2-3 ದಿನ ಕಾಯಿರಿ', goTo: '{mandi} ಮಂಡಿಗೆ ಹೋಗಿ',
    today: 'ಇಂದಿನ ಬೆಲೆ', avg7: '7-ದಿನ ಸರಾಸರಿ', perQuintal: '₹/ಕ್ವಿಂಟಲ್',
    trendRising: 'ಬೆಲೆ ಏರುತ್ತಿದೆ', trendFalling: 'ಬೆಲೆ ಇಳಿಯುತ್ತಿದೆ', trendFlat: 'ಬೆಲೆ ಸ್ಥಿರ',
    top3: 'ಅತ್ಯುತ್ತಮ 3 ಮಂಡಿಗಳು', replay: 'ಮತ್ತೆ ಕೇಳಿ', share: 'ಪಠ್ಯ ನಕಲಿಸಿ / ಹಂಚಿಕೊಳ್ಳಿ',
    source: 'ಮೂಲ: {source}, ದಿನಾಂಕ: {date}', sampleData: 'ಮಾದರಿ ಡೇಟಾ',
    anythingElse: 'ಬೇರೇನಾದರೂ ಕೇಳಬೇಕೇ?', anythingBtn: 'ಹೊಸ ಪ್ರಶ್ನೆ',
    tapTitle: 'ಒತ್ತಿ ಆಯ್ಕೆಮಾಡಿ', noData: 'ಬೆಲೆ ಮಾಹಿತಿ ಸಿಗಲಿಲ್ಲ.',
    outOfScope: 'ನಾನು ಈಗ ಬೆಲೆ, ಯೋಜನೆ ಮತ್ತು ಪಾವತಿ ಸಮಸ್ಯೆಗಳಿಗೆ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.',
    helpline: 'ಕಿಸಾನ್ ಕಾಲ್ ಸೆಂಟರ್ 1800-180-1551',
    disclaimer: 'ಇದು ಮಾಹಿತಿ, ಕಾನೂನು ಸಲಹೆ ಅಲ್ಲ. ನಿಮ್ಮ ಪ್ರಕರಣಕ್ಕೆ ಕಿಸಾನ್ ಕಾಲ್ ಸೆಂಟರ್ 1800-180-1551 ಅಥವಾ ಸ್ಥಳೀಯ ರೈತ ಸಂಪರ್ಕ ಕೇಂದ್ರವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    voiceNotAvailable: 'voice not available on this device',
    demoMode: 'ಡೆಮೋ ಮೋಡ್, ಮಾದರಿ ಡೇಟಾ',
    shared: 'ನಕಲಿಸಲಾಗಿದೆ', verifyNote: 'ಅಧಿಕೃತ ತಾಣದಲ್ಲಿ ಪರಿಶೀಲಿಸಿ',
    reasonGoTo: '{mandi} ಇಂದಿನ ಬೆಲೆ {base} ಗಿಂತ {diff} ರೂಪಾಯಿ ಹೆಚ್ಚು; ಸಾಗಣೆ ಖರ್ಚುಗಿಂತ ಹೆಚ್ಚು, ಆದ್ದರಿಂದ {mandi} ಮಂಡಿಗೆ ಹೋಗಿ.',
    reasonSellStrong: 'ಇಂದಿನ ಬೆಲೆ {today} {base} 7-ದಿನ ಸರಾಸರಿ {avg} ಕ್ಕಿಂತ ಸಮ ಅಥವಾ ಹೆಚ್ಚು ಮತ್ತು ಏರಲಿಲ್ಲ; ಇಂದೇ ಮಾರಿ.',
    reasonWait: 'ಬೆಲೆ ಏರುತ್ತಿದೆ ({pct}% 3 ದಿನಗಳಲ್ಲಿ); ನೀವು ಸಂಗ್ರಹ ಮಾಡಬಹುದಾದರೆ 2-3 ದಿನ ಕಾಯಿರಿ.',
    reasonSellNoStorage: 'ಬೆಲೆ ಏರುತ್ತಿದೆ ಆದರೆ ನೀವು ಸಂಗ್ರಹ ಮಾಡಲಾಗುವುದಿಲ್ಲ; ಇಂದೇ ಮಾರಿ.',
    reasonSellWeak: 'ಬೆಲೆ ದುರ್ಬಲ; ಇಂದೇ ಮಾರಿ.', reasonNoData: 'ಬೆಲೆ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ.',
    askDistrict: 'ಯಾವ ಜಿಲ್ಲೆ? ಹೆಸರು ಹೇಳಿ ಅಥವಾ ಒತ್ತಿ.', district: 'ಜಿಲ್ಲೆ', savedLocation: 'ಉಳಿಸಲಾದ ಸ್ಥಳ: {district}',
    mspCheck: 'ಈ ಡೆಮೋ ಅಧಿಕೃತ MSP ಅನ್ನು ಹೊಂದಿಲ್ಲ; ಅಧಿಕೃತ MSP ಖರೀದಿ ಆಯ್ಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
    mspNear: 'ಇಂದಿನ ಬೆಲೆ MSP ಗೆ ಹತ್ತಿರ ಅಥವಾ ಕಡಿಮೆ; ಅಧಿಕೃತ ಖರೀದಿ ಆಯ್ಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
    mspAbove: 'ಇಂದಿನ ಬೆಲೆ MSP ಗಿಂತ ಹೆಚ್ಚು; ಅಧಿಕೃತ ಖರೀದಿ ನಿಯಮಗಳನ್ನೂ ಪರಿಶೀಲಿಸಬಹುದು.',
    noVoiceSupport: 'ಈ ಬ್ರೌಸರ್ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆಯನ್ನು ಬೆಂಬಲಿಸುವುದಿಲ್ಲ; ಟೈಪ್ ಅಥವಾ ಒತ್ತಿ.',
  },
  te: {
    appName: 'కిసాన్ సాథి',
    greeting: 'నమస్కారం! నేను కిసాన్ సాథి. టమాటా ధర, అమ్మకం, పథకాలు లేదా చెల్లింపు సమస్యల గురించి అడగండి.',
    hint: 'మైక్ నొక్కి మాట్లాడండి లేదా టైప్ చేయండి',
    listening: 'వింటున్నాను…', placeholder: 'ఇక్కడ టైప్ చేయండి…',
    send: 'పంపండి', speak: 'మాట్లాడండి',
    retry: 'నాకు స్పష్టంగా వినిపించలేదు, దయచేసి ఫోన్ దగ్గరగా మళ్లీ చెప్పండి',
    retryBtn: 'మళ్లీ ప్రయత్నించండి',
    askCrop: 'ఏ పంట? టమాటా అని చెప్పండి లేదా నొక్కండి.',
    askPlace: 'ఏ మండి? కోలార్ అని చెప్పండి, లేదా కోలార్ నొక్కండి.',
    kolar: 'కోలార్', tomato: 'టమాటా',
    confirm: 'మీరు {place} దగ్గర {crop} ధర అడుగుతున్నారా? సరియేనా?',
    quantity: 'మీరు {q} అని చెప్పారు.', yes: 'అవును', no: 'కాదు',
    askStore: 'ధర పెరుగుతోంది. మీరు 2-3 రోజులు నిల్వ చేసుకోవచ్చా?',
    sellToday: 'ఈరోజే అమ్మండి', wait: '2-3 రోజులు వేచి ఉండండి', goTo: '{mandi} మండికి వెళ్ళండి',
    today: 'ఈరోజు ధర', avg7: '7-రోజుల సగటు', perQuintal: '₹/క్వింటాల్',
    trendRising: 'ధర పెరుగుతోంది', trendFalling: 'ధర తగ్గుతుంది', trendFlat: 'ధర స్థిరంగా ఉంది',
    top3: 'అత్యుత్తమ 3 మండీలు', replay: 'మళ్లీ వినండి', share: 'టెక్స్ట్ కాపీ / షేర్',
    source: 'మూలం: {source}, తేదీ: {date}', sampleData: 'నమూనా డేటా',
    anythingElse: 'మరేమైనా అడగాలా?', anythingBtn: 'కొత్త ప్రశ్న', tapTitle: 'నొక్కి ఎంచుకోండి', noData: 'ధర సమాచారం అందలేదు.',
    outOfScope: 'ప్రస్తుతం నేను ధర, పథకాలు, చెల్లింపు సమస్యలకు మాత్రమే సహాయం చేయగలను.',
    helpline: 'కిసాన్ కాల్ సెంటర్ 1800-180-1551',
    disclaimer: 'ఇది సమాచారం, న్యాయపరమైన సలహా కాదు. మీ సందర్భానికి కిసాన్ కాల్ సెంటర్ 1800-180-1551 లేదా స్థానిక రైతు సంపర్క కేంద్రాన్ని సంప్రదించండి.',
    voiceNotAvailable: 'voice not available on this device',
    demoMode: 'డెమో మోడ్, నమూనా డేటా', shared: 'కాపీ చేయబడింది', verifyNote: 'అధికారిక సైట్‌లో ధృవీకరించండి',
    reasonGoTo: '{mandi} ఈరోజు ధర {base} కంటే {diff} రూపాయలు ఎక్కువ; రవాణా ఖర్చుకంటే ఎక్కువ, కాబట్టి {mandi} మండికి వెళ్ళండి.',
    reasonSellStrong: 'ఈరోజు ధర {today} {base} 7-రోజుల సగటు {avg} కంటే సమానం లేదా ఎక్కువ, పెరగలేదు; ఈరోజే అమ్మండి.',
    reasonWait: 'ధర పెరుగుతోంది (3 రోజుల్లో {pct}%); నిల్వ చేసుకోగలిగితే 2-3 రోజులు వేచి ఉండండి.',
    reasonSellNoStorage: 'ధర పెరుగుతోంది కానీ నిల్వ చేసుకోలేరు; ఈరోజే అమ్మండి.',
    reasonSellWeak: 'ధర బలహీనంగా ఉంది; ఈరోజే అమ్మండి.', reasonNoData: 'ధర సమాచారం అందుబాటులో లేదు.',
    askDistrict: 'ఏ జిల్లా? పేరు చెప్పండి లేదా నొక్కండి.', district: 'జిల్లా', savedLocation: 'భద్రపరిచిన స్థలం: {district}',
    mspCheck: 'ఈ డెమోలో అధికారిక MSP లేదు; అధికారిక MSP, కొనుగోలు ఎంపిక తనిఖీ చేయండి.',
    mspNear: 'ఈరోజు ధర MSP దగ్గర లేదా తక్కువ; అధికారిక కొనుగోలు ఎంపిక తనిఖీ చేయండి.',
    mspAbove: 'ఈరోజు ధర MSP కంటే ఎక్కువ; అధికారిక కొనుగోలు నిబంధనలు కూడా తనిఖీ చేయండి.',
    noVoiceSupport: 'ఈ బ్రౌజర్ వాయిస్ గుర్తింపుకు మద్దతు ఇవ్వదు; టైప్ చేయండి లేదా నొక్కండి.',
  },
  hi: {
    appName: 'किसान साथी',
    greeting: 'नमस्ते! मैं किसान साथी हूँ। टमाटर की कीमत, बेचना, योजना या भुगतान समस्या के बारे में पूछें।',
    hint: 'माइक दबाकर बोलें या टाइप करें', listening: 'सुन रहा हूँ…', placeholder: 'यहाँ टाइप करें…',
    send: 'भेजें', speak: 'बोलें',
    retry: 'मुझे साफ़ नहीं सुनाई दिया, कृपया फ़ोन के पास फिर से बोलें', retryBtn: 'फिर कोशिश करें',
    askCrop: 'कौन सी फसल? टमाटर कहें या दबाएँ।', askPlace: 'कौन सी मंडी? कोलार कहें, या कोलार दबाएँ।',
    kolar: 'कोलार', tomato: 'टमाटर',
    confirm: 'क्या आप {place} के पास {crop} की कीमत पूछ रहे हैं? सही है?',
    quantity: 'आपने {q} कहा।', yes: 'हाँ', no: 'नहीं',
    askStore: 'कीमत बढ़ रही है। क्या आप 2-3 दिन भंडारण कर सकते हैं?',
    sellToday: 'आज ही बेचें', wait: '2-3 दिन रुकें', goTo: '{mandi} मंडी जाएँ',
    today: 'आज की कीमत', avg7: '7-दिन औसत', perQuintal: '₹/क्विंटल',
    trendRising: 'कीमत बढ़ रही है', trendFalling: 'कीमत घट रही है', trendFlat: 'कीमत स्थिर है',
    top3: 'सर्वश्रेष्ठ 3 मंडियाँ', replay: 'फिर सुनें', share: 'टेक्स्ट कॉपी / शेयर',
    source: 'स्रोत: {source}, तारीख: {date}', sampleData: 'नमूना डेटा',
    anythingElse: 'कुछ और पूछना है?', anythingBtn: 'नया सवाल', tapTitle: 'दबाकर चुनें', noData: 'कीमत जानकारी नहीं मिली।',
    outOfScope: 'अभी मैं कीमत, योजना और भुगतान समस्याओं में ही मदद कर सकता हूँ।',
    helpline: 'किसान कॉल सेंटर 1800-180-1551',
    disclaimer: 'यह जानकारी है, कानूनी सलाह नहीं। अपने मामले के लिए किसान कॉल सेंटर 1800-180-1551 या स्थानीय रैता संपर्क केंद्र से संपर्क करें।',
    voiceNotAvailable: 'voice not available on this device',
    demoMode: 'डेमो मोड, नमूना डेटा', shared: 'कॉपी हो गया', verifyNote: 'आधिकारिक साइट पर जाँचें',
    reasonGoTo: '{mandi} की आज की कीमत {base} से {diff} रुपये ज़्यादा है; यात्रा खर्च से ज़्यादा, इसलिए {mandi} मंडी जाएँ।',
    reasonSellStrong: 'आज की कीमत {today} {base} के 7-दिन औसत {avg} से बराबर या ज़्यादा है और नहीं बढ़ी; आज ही बेचें।',
    reasonWait: 'कीमत बढ़ रही है (3 दिनों में {pct}%); अगर भंडारण कर सकें तो 2-3 दिन रुकें।',
    reasonSellNoStorage: 'कीमत बढ़ रही है लेकिन भंडारण नहीं कर सकते; आज ही बेचें।',
    reasonSellWeak: 'कीमत कमज़ोर है; आज ही बेचें।', reasonNoData: 'कीमत जानकारी उपलब्ध नहीं।',
    askDistrict: 'कौन सा ज़िला? नाम बोलें या दबाएँ।', district: 'ज़िला', savedLocation: 'सहेजा गया स्थान: {district}',
    mspCheck: 'इस डेमो में आधिकारिक MSP नहीं है; आधिकारिक MSP और खरीद विकल्प जाँचें।',
    mspNear: 'आज की कीमत MSP के पास या उससे कम है; आधिकारिक खरीद विकल्प जाँचें।',
    mspAbove: 'आज की कीमत MSP से ऊपर है; आधिकारिक खरीद शर्तें भी जाँचें।',
    noVoiceSupport: 'यह ब्राउज़र वॉइस पहचान का समर्थन नहीं करता; टाइप करें या दबाएँ।',
  },
  en: {
    appName: 'Kisan Saathi',
    greeting: 'Hello! I am Kisan Saathi. Ask me about tomato prices, selling, schemes, or payment problems.',
    hint: 'Press the mic and speak, or type', listening: 'Listening…', placeholder: 'Type here…',
    send: 'Send', speak: 'Speak',
    retry: "I couldn't hear clearly, please say it again closer to the phone", retryBtn: 'Try again',
    askCrop: 'Which crop? Say tomato, or press it.', askPlace: 'Which mandi? Say Kolar, or press Kolar.',
    kolar: 'Kolar', tomato: 'Tomato',
    confirm: 'You want {crop} prices near {place}, correct?', quantity: 'You said {q}.', yes: 'Yes', no: 'No',
    askStore: 'Prices are rising. Can you store for 2-3 days?',
    sellToday: 'SELL TODAY', wait: 'WAIT 2-3 DAYS', goTo: 'GO TO {mandi}',
    today: 'Today', avg7: '7-day average', perQuintal: '₹/quintal',
    trendRising: 'Prices rising', trendFalling: 'Prices falling', trendFlat: 'Prices flat',
    top3: 'Top 3 mandis', replay: 'Replay', share: 'Copy / share text',
    source: 'Source: {source}, date: {date}', sampleData: 'SAMPLE DATA',
    anythingElse: 'Anything else?', anythingBtn: 'New question', tapTitle: 'Tap to choose', noData: 'No price data available.',
    outOfScope: 'I can help with selling price, schemes and payment problems for now',
    helpline: 'Kisan Call Centre 1800-180-1551',
    disclaimer: 'This is information, not legal advice. For your case contact the Kisan Call Centre 1800-180-1551 or your local Raitha Samparka Kendra.',
    voiceNotAvailable: 'voice not available on this device',
    demoMode: 'Demo mode, sample data', shared: 'Copied', verifyNote: 'verify on the official site',
    reasonGoTo: '{mandi} pays {diff} rupees more per quintal than {base} today; above transport cost, so go to {mandi}.',
    reasonSellStrong: "Today's price {today} is at or above the 7-day average {avg} and not rising; sell today.",
    reasonWait: 'Prices are rising ({pct}% over 3 days); if you can store safely, wait 2-3 days.',
    reasonSellNoStorage: 'Prices are rising but you cannot store; sell today.',
    reasonSellWeak: 'Prices are weak; sell today.', reasonNoData: 'No price data available.',
    askDistrict: 'Which district? Say its name or tap one.', district: 'District', savedLocation: 'Saved location: {district}',
    mspCheck: 'This demo does not store the official MSP; check the official MSP and procurement option.',
    mspNear: "Today's price is near or below the official MSP; check the official procurement option.",
    mspAbove: "Today's price is above the official MSP; you may also check official procurement terms.",
    noVoiceSupport: 'Voice recognition is not supported in this browser; please type or tap.',
  },
  mr: {
    appName: 'किसान साथी',
    greeting: 'नमस्कार! मी किसान साथी आहे. टोमॅटो, गहू किंवा कांद्याचा भाव, विक्री, योजना किंवा देयक समस्येबद्दल विचारा.',
    hint: 'माइक दाबून बोला किंवा टाइप करा', listening: 'ऐकत आहे…', placeholder: 'येथे टाइप करा…',
    send: 'पाठवा', speak: 'बोला',
    retry: 'मला स्पष्ट ऐकू आले नाही, कृपया फोनजवळून पुन्हा बोला', retryBtn: 'पुन्हा प्रयत्न करा',
    askCrop: 'कोणते पीक? टोमॅटो, गहू किंवा कांदा बोला किंवा दाबा.',
    askPlace: 'कोणती मंडई? बोला किंवा दाबा.', kolar: 'कोलार', tomato: 'टोमॅटो',
    confirm: 'तुम्ही {place} जवळ {crop} चा भाव विचारत आहात? बरोबर?',
    quantity: 'तुम्ही {q} म्हटले.', yes: 'हो', no: 'नाही',
    askStore: 'भाव वाढत आहेत. तुम्ही 2-3 दिवस साठवू शकता?',
    sellToday: 'आजच विका', wait: '2-3 दिवस थांबा', goTo: '{mandi} मंडीत जा',
    today: 'आजचा भाव', avg7: '7-दिवस सरासरी', perQuintal: '₹/क्विंटल',
    trendRising: 'भाव वाढत आहेत', trendFalling: 'भाव घटत आहेत', trendFlat: 'भाव स्थिर आहेत',
    top3: 'अग्रक्रमाच्या 3 मंडया', replay: 'पुन्हा ऐका', share: 'मजकूर कॉपी / शेअर',
    source: 'स्रोत: {source}, तारीख: {date}', sampleData: 'नमूना डेटा',
    anythingElse: 'काहीतरी विचारायचे आहे?', anythingBtn: 'नवा प्रश्न', tapTitle: 'दाबून निवडा', noData: 'भाव माहिती मिळाली नाही.',
    outOfScope: 'सध्या मी भाव, योजना आणि देयक समस्यांमध्येच मदद करू शकतो.',
    helpline: 'किसान कॉल सेंटर 1800-180-1551',
    disclaimer: 'ही माहिती आहे, कायदेशीर सल्ला नाही. तुमच्या प्रकरणासाठी किसान कॉल सेंटर 1800-180-1551 किंवा स्थानिक शेतकरी संपर्क केंद्राशी संपर्क करा.',
    voiceNotAvailable: 'voice not available on this device',
    demoMode: 'डेमो मोड, नमूना डेटा', shared: 'कॉपी झाले', verifyNote: 'अधिकृत संकेतस्थळावर तपासा',
    reasonGoTo: '{mandi} चा आजचा भाव {base} पेक्षा {diff} रुपये जास्त आहे; वाहतूक खर्चापेक्षा जास्त, म्हणून {mandi} मंडीत जा.',
    reasonSellStrong: 'आजचा भाव {today}, {base} ची 7-दिवस सरासरी {avg} पेक्षा जास्त किंवा समान आहे आणि वाढत नाही; आजच विका.',
    reasonWait: 'भाव वाढत आहेत (3 दिवसांत {pct}%); साठवण शक्य असल्यास 2-3 दिवस थांबा.',
    reasonSellNoStorage: 'भाव वाढत आहेत पण साठवण शक्य नाही; आजच विका.',
    reasonSellWeak: 'भाव कमजोर आहेत; आजच विका.', reasonNoData: 'भाव माहिती उपलब्ध नाही.',
    askDistrict: 'कोणता जिल्हा? नाव सांगा किंवा दाबा.', district: 'जिल्हा', savedLocation: 'जतन केलेले ठिकाण: {district}',
    mspCheck: 'या डेमोमध्ये अधिकृत MSP जपलेला नाही; अधिकृत MSP व खरेदी पर्याय तपासा.',
    mspNear: 'आजचा भाव MSP जवळ किंवा कमी आहे; अधिकृत खरेदी पर्याय तपासा.',
    mspAbove: 'आजचा भाव MSP पेक्षा जास्त आहे; अधिकृत खरेदी अटीही तपासा.',
    noVoiceSupport: 'या ब्राउझरला वॉइस ओळख समर्थित नाही; टाइप करा किंवा दाबा.',
  },
};

// ------------------------------------------------------------------ state
let lang = localStorage.getItem('ks_lang') || 'kn';
if (!STRINGS[lang]) lang = 'kn';
let config = null;
let stage = 'idle';
let selectedState = localStorage.getItem('ks_state') || null;
let selectedDistrict = localStorage.getItem('ks_district') || null;
let pending = null;        // {crop, place, district, state, quantity, intent}
let askedFollowup = false; // exactly one follow-up question
let failures = 0;          // consecutive unclear attempts
let lastSpoken = '';
let lastResultSpoken = '';
let lastSummary = '';
let forceBrowserSpeech = false;
let listening = false;
let recognition = null;

const $ = (id) => document.getElementById(id);
const t = (key, vars) => {
  let s = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
  if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
};
const fmt = (n) => (typeof n === 'number' && isFinite(n)) ? (Math.round(n * 100) / 100).toString() : '—';
const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };

// ------------------------------------------------------------------ registries + browser-only location
function statesList() { return (config && config.states) || []; }
function cropsList() { return (config && config.crops) || []; }
function allDistricts() {
  const out = [];
  for (const s of statesList()) for (const d of (s.districts || [])) out.push({ state: s.name, district: d.name });
  return out;
}
function mandisForDistrict(stateName, districtName) {
  for (const s of statesList()) {
    if (stateName && s.name !== stateName) continue;
    for (const d of (s.districts || [])) {
      if (d.name === districtName) return d.mandis || [];
    }
  }
  return (config && config.mandis) || [];
}
function saveLocation(stateName, districtName) {
  selectedState = stateName; selectedDistrict = districtName;
  localStorage.setItem('ks_state', stateName); localStorage.setItem('ks_district', districtName);
}
function chooseLocation(stateName, districtName) {
  saveLocation(stateName, districtName);
  stage = 'idle'; $('schemeCard').hidden = true; $('hintText').textContent = t('hint');
  speak(t('greeting'));
  if (pending) finishPending(); // resume the price flow if this was the one follow-up
}
function cropLabel(crop) {
  const c = cropsList().find(x => x.name === crop);
  const syn = c && c.synonyms && c.synonyms[lang];
  return (syn && syn[0]) || crop || t('tomato');
}
function cropEmoji(crop) {
  const c = cropsList().find(x => x.name === crop);
  return (c && c.emoji) || '🌱';
}
function askDistrictQuestion() {
  stage = 'location';
  const msg = t('askDistrict'); $('hintText').textContent = msg; speak(msg);
  const choices = allDistricts().map(d => ({
    label: d.district + ' (' + d.state + ')', icon: '📍',
    onClick: () => chooseLocation(d.state, d.district),
  }));
  renderSimpleQuestion(msg, choices.length ? choices : [{ label: t('kolar'), icon: '📍', onClick: () => chooseLocation('Karnataka', 'Kolar') }]);
}

// ------------------------------------------------------------------ api
async function api(path, body) {
  const resp = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) { const e = new Error(data.detail || ('HTTP ' + resp.status)); e.status = resp.status; e.data = data; throw e; }
  return data;
}

// ------------------------------------------------------------------ speech output
function voiceFor(l) {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const prefix = (SPEECH_LANGS[l] || 'en-IN').split('-')[0].toLowerCase();
  return voices.find(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(prefix)) || null;
}

function showVoiceNote(show) {
  const b = $('voiceBanner'); if (!b) return;
  b.hidden = !show; b.textContent = show ? (t('voiceNotAvailable') + ' — ' + t('noVoiceSupport')) : '';
}

function browserSpeak(text) {
  if (!('speechSynthesis' in window)) { showVoiceNote(true); return; }
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = SPEECH_LANGS[lang] || 'en-IN';
    const v = voiceFor(lang);
    if (v) u.voice = v; else showVoiceNote(true); // text is shown prominently anyway
    window.speechSynthesis.speak(u); // queued; not cancelled, so sequences read in order
  } catch (e) { showVoiceNote(true); }
}

// speak + show same content; Sarvam TTS in live mode, automatic browser fallback
async function speak(text) {
  if (!text) return;
  lastSpoken = text;
  if (config && config.sarvam_active && !forceBrowserSpeech) {
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang }),
      });
      if (resp.ok) {
        const url = URL.createObjectURL(await resp.blob());
        await new Audio(url).play();
        URL.revokeObjectURL(url);
        showVoiceNote(false);
        return;
      }
    } catch (e) { /* fall through */ }
    forceBrowserSpeech = true; // Sarvam down -> browser speech fallback + visible note
    setBanner(t('demoMode') + ' (Sarvam voice unavailable)');
  }
  browserSpeak(text);
}

// ------------------------------------------------------------------ speech input
function setupRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.interimResults = false; r.maxAlternatives = 3; r.continuous = false;
  r.lang = SPEECH_LANGS[lang] || 'en-IN';
  r.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    const best = result[0] || { transcript: '', confidence: 0 };
    let transcript = (best.transcript || '').trim();
    let confidence = typeof best.confidence === 'number' ? best.confidence : 1;
    if (!transcript && result.length > 1) { transcript = (result[1].transcript || '').trim(); confidence = 1; }
    handleUserText(transcript, confidence);
  };
  r.onerror = () => { stopListening(); onUnclear(); };
  r.onend = () => stopListening();
  return r;
}

function stopListening() { listening = false; $('micBtn').classList.remove('listening'); }

function startBrowserListening() {
  if (!recognition) recognition = setupRecognition();
  if (!recognition) { // browser lacks SpeechRecognition: typed input + tap-to-choose always work
    const msg = t('noVoiceSupport');
    $('voiceBanner').hidden = false; $('voiceBanner').textContent = msg;
    $('hintText').textContent = msg; showTapChoose(); return;
  }
  try {
    recognition.lang = SPEECH_LANGS[lang] || 'en-IN';
    listening = true; $('micBtn').classList.add('listening');
    $('hintText').textContent = t('listening');
    recognition.start();
  } catch (e) { stopListening(); }
}

// live mode: record with MediaRecorder -> POST /api/stt (Sarvam); fallback to browser speech
let mediaRecorder = null, audioChunks = [], recording = false;
async function sarvamListen() {
  if (recording) {
    recording = false; $('micBtn').classList.remove('listening');
    if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(tr => tr.stop());
      const blob = new Blob(audioChunks, { type: (mediaRecorder.mimeType || 'audio/webm') });
      try {
        const fd = new FormData();
        fd.append('file', blob, 'audio.webm');
        fd.append('language_code', SPEECH_LANGS[lang] || 'kn-IN');
        const resp = await fetch('/api/stt', { method: 'POST', body: fd });
        if (!resp.ok) throw new Error('stt ' + resp.status);
        const data = await resp.json();
        handleUserText((data.transcript || '').trim(), 1);
      } catch (e) {
        forceBrowserSpeech = true; // Sarvam down -> browser speech fallback
        setBanner(t('demoMode') + ' (Sarvam voice unavailable)');
        startBrowserListening();
      }
    };
    mediaRecorder.start(); recording = true; $('micBtn').classList.add('listening');
  } catch (e) { startBrowserListening(); }
}

function onMicClick() {
  if (config && config.sarvam_active && !forceBrowserSpeech) { sarvamListen(); return; }
  if (listening) { try { recognition.stop(); } catch (e) {} stopListening(); return; }
  startBrowserListening();
}

// ------------------------------------------------------------------ confirmation words
function wordList(key) { return (config && config[key]) || []; }
function hasAny(text, list) { const n = text.toLowerCase(); return list.some(w => w && n.includes(String(w).toLowerCase())); }
function isNo(text) { return hasAny(text, wordList('confirmation_no')) || /\b(no|nope|not|wrong|illa|ille|illaa|alla|kadu|ledu|nahi|nahin|naa|galat)\b/i.test(text); }
function isYes(text) {
  if (isNo(text)) return false;
  return hasAny(text, wordList('confirmation_yes')) || /\b(yes|yeah|yep|ok|okay|correct|sari|sarri|houdu|houndu|hoo|haudu|hou|haan|han|ji|avunu|sare)\b/i.test(text);
}

// ------------------------------------------------------------------ unclear / retry + tap-to-choose
function onUnclear() {
  stopListening();
  failures += 1;
  clearResults(); $('schemeCard').hidden = true;
  const msg = t('retry');
  $('hintText').textContent = msg;
  speak(msg);
  $('retryArea').hidden = false; $('retryBtn').textContent = t('retryBtn');
  if (failures >= 2) showTapChoose();
}
function hideRetry() { $('retryArea').hidden = true; }

let tapCrop = 'tomato';
function showTapChoose() {
  const area = $('tapArea'); area.hidden = false;
  $('tapTitle').textContent = t('tapTitle');
  // crop icons come from data/crops.json via /api/config
  const cropGrid = $('tapCrops'); clear(cropGrid);
  for (const c of cropsList()) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tap crop';
    const icon = document.createElement('span'); icon.className = 'tap-icon'; icon.textContent = c.emoji || '🌱';
    const label = document.createElement('span'); label.className = 'tap-label'; label.textContent = cropLabel(c.name);
    b.appendChild(icon); b.appendChild(label);
    b.addEventListener('click', () => { tapCrop = c.name; b.style.outline = '4px solid #1a7f37'; });
    cropGrid.appendChild(b);
  }
  // mandi icons come from data/states.json for the remembered district
  const grid = $('tapMandis'); clear(grid);
  const mandis = mandisForDistrict(selectedState, selectedDistrict);
  for (const m of mandis) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tap';
    const icon = document.createElement('span'); icon.className = 'tap-icon'; icon.textContent = '🏪';
    const label = document.createElement('span'); label.className = 'tap-label'; label.textContent = m;
    b.appendChild(icon); b.appendChild(label);
    b.addEventListener('click', () => tapChoose(tapCrop, m));
    grid.appendChild(b);
  }
}

function tapChoose(crop, place) {
  failures = 0; hideRetry(); $('tapArea').hidden = true; $('schemeCard').hidden = true;
  pending = { crop, place, state: selectedState, district: selectedDistrict, quantity: null, intent: 'price' };
  goToConfirm();
}

// ------------------------------------------------------------------ reset / anything else
function resetConversation() {
  stage = 'idle'; pending = null; askedFollowup = false;
  ['confirmArea', 'storeArea', 'retryArea', 'tapArea', 'schemeCard', 'resultCard', 'anythingArea'].forEach(id => { $(id).hidden = true; });
  $('micBtn').classList.add('pulse'); $('hintText').textContent = t('hint');
}

function showAnythingElse() {
  stage = 'anything';
  $('anythingArea').hidden = false;
  $('anythingText').textContent = t('anythingElse'); $('anythingBtn').textContent = t('anythingBtn');
  $('micBtn').classList.add('pulse');
  speak(t('anythingElse'));
}

// ------------------------------------------------------------------ main handler
async function handleUserText(rawText, confidence) {
  const text = (rawText || '').trim();
  $('micBtn').classList.remove('listening'); $('hintText').textContent = t('hint');

  // empty transcript or low confidence -> retry flow
  if (!text) { onUnclear(); return; }
  if (typeof confidence === 'number' && confidence < CONFIDENCE_THRESHOLD) { onUnclear(); return; }

  // confirmation stages
  if (stage === 'confirm') { await handleConfirmation(text); return; }
  if (stage === 'can_store') { await handleCanStore(text); return; }

  let parsed;
  try { parsed = await api('/api/parse', { text, confidence, lang_hint: lang }); }
  catch (e) { onUnclear(); return; }

  // always reply in the language actually used (dominant script / romanised kn / mr)
  if (parsed.lang && STRINGS[parsed.lang] && parsed.lang !== lang) { lang = parsed.lang; applyLang(); }

  // location question asked once on open: answer by voice or tap (tap handled in askDistrictQuestion)
  if (stage === 'location') {
    if (parsed.district) { chooseLocation(parsed.state, parsed.district); return; }
    onUnclear(); return;
  }

  // answering our one follow-up question
  if (stage === 'followup_crop' || stage === 'followup_place') {
    const wasPlaceStage = stage === 'followup_place';
    stage = 'idle';
    $('schemeCard').hidden = true;
    if (wasPlaceStage && isYes(text) && !parsed.place) {
      const defaultMandis = mandisForDistrict(selectedState, selectedDistrict);
      parsed.place = defaultMandis[0] || 'Kolar'; // default to the remembered district's mandi
    }
    mergePending(parsed);
    await finishPending();
    return;
  }

  // scheme / payment-rights questions -> knowledge base only
  if (parsed.intent === 'scheme' || parsed.intent === 'payment_problem') {
    failures = 0; hideRetry(); clearResults();
    await answerScheme(text, parsed.lang || lang); return;
  }

  // out of scope
  if (parsed.intent === 'out_of_scope') {
    failures = 0; hideRetry(); clearResults();
    const msg = t('outOfScope') + ' ' + t('helpline');
    showSimpleCard(t('outOfScope'), [msg]);
    speak(msg); showAnythingElse(); return;
  }

  // nothing understood at all (garbage / noise / no intent + no entities) -> retry
  if (!parsed.understood || (parsed.intent === 'unknown' && !parsed.crop && !parsed.place)) { onUnclear(); return; }

  // price / sell_or_wait flow: start a fresh question (follow-up branch returned earlier)
  if (parsed.intent === 'price' || parsed.intent === 'sell_or_wait' || parsed.crop || parsed.place) {
    failures = 0; hideRetry();
    pending = { crop: null, place: null, district: parsed.district || selectedDistrict,
                state: parsed.state || selectedState, quantity: null, intent: parsed.intent };
    if (parsed.district) saveLocation(parsed.state, parsed.district);
    askedFollowup = false;
    mergePending(parsed);
    await finishPending(); return;
  }

  onUnclear();
}

function mergePending(parsed) {
  if (!pending) pending = { crop: null, place: null, district: null, state: null, quantity: null, intent: parsed.intent };
  if (parsed.crop && !pending.crop) pending.crop = parsed.crop;
  if (parsed.place && !pending.place) pending.place = parsed.place;
  if (parsed.district && !pending.district) pending.district = parsed.district;
  if (parsed.state && !pending.state) pending.state = parsed.state;
  if (parsed.quantity && !pending.quantity) pending.quantity = parsed.quantity;
  if (parsed.intent && parsed.intent !== 'unknown') pending.intent = parsed.intent;
}
function clearResults() { $('resultCard').hidden = true; $('confirmArea').hidden = true; $('storeArea').hidden = true; $('anythingArea').hidden = true; if ($('mspNote')) $('mspNote').hidden = true; }

// ------------------------------------------------------------------ exactly ONE follow-up question
async function finishPending() {
  const p = pending;
  p.district = p.district || selectedDistrict;
  p.state = p.state || selectedState;
  if (!p.district) {                   // location not remembered yet -> ask once
    if (!askedFollowup) { askedFollowup = true; await askDistrictQuestion(); return; }
  }
  if (!p.crop) {                       // crop not spoken -> one crop follow-up
    if (!askedFollowup) { askedFollowup = true; await askFollowupCrop(); return; }
    p.crop = (cropsList()[0] && cropsList()[0].name) || 'tomato';
  }
  if (!p.place) {                      // missing mandi -> one follow-up, default to district mandi
    if (!askedFollowup) { askedFollowup = true; await askFollowupPlace(); return; }
    const mandis = mandisForDistrict(p.state, p.district);
    p.place = mandis[0] || 'Kolar';
  }
  await goToConfirm();
}

async function askFollowupCrop() {
  stage = 'followup_crop'; clearResults(); $('schemeCard').hidden = true;
  const msg = t('askCrop'); $('hintText').textContent = msg; speak(msg);
  const choices = cropsList().map(c => ({
    label: cropLabel(c.name), icon: c.emoji || '🌱',
    onClick: () => { if (pending) pending.crop = c.name; stage = 'idle'; finishPending(); },
  }));
  renderSimpleQuestion(msg, choices.length ? choices
    : [{ label: t('tomato'), icon: '🍅', onClick: () => { if (pending) pending.crop = 'tomato'; stage = 'idle'; finishPending(); } }]);
}
async function askFollowupPlace() {
  stage = 'followup_place'; clearResults(); $('schemeCard').hidden = true;
  const msg = t('askPlace'); $('hintText').textContent = msg; speak(msg);
  const choices = mandisForDistrict(pending.state, pending.district).map(m => ({
    label: m, icon: '🏪',
    onClick: () => { if (pending) pending.place = m; stage = 'idle'; finishPending(); },
  }));
  renderSimpleQuestion(msg, choices.length ? choices
    : [{ label: t('kolar'), icon: '🏛️', onClick: () => { if (pending) pending.place = 'Kolar'; stage = 'idle'; finishPending(); } }]);
}
function renderSimpleQuestion(msg, choices) {
  const card = $('schemeCard'); card.hidden = false; clear(card);
  const h = document.createElement('h2'); h.textContent = msg; card.appendChild(h);
  const row = document.createElement('div'); row.className = 'confirm-btns';
  for (const c of choices) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'big secondary';
    b.textContent = c.icon + ' ' + c.label; b.addEventListener('click', c.onClick); row.appendChild(b);
  }
  card.appendChild(row);
}

// ------------------------------------------------------------------ CONFIRM before acting (crop + place + quantity)
async function goToConfirm() {
  const p = pending; clearResults(); $('schemeCard').hidden = true;
  stage = 'confirm';
  let msg = t('confirm', { crop: cropLabel(p.crop), place: confirmPlace(p) });
  if (p.quantity) msg += ' ' + t('quantity', { q: quantityLabel(p.quantity) }); // repeat back any quantity
  $('confirmArea').hidden = false; $('confirmText').textContent = msg;
  $('confirmYes').textContent = t('yes'); $('confirmNo').textContent = t('no');
  speak(msg);
}
async function handleConfirmation(text) {
  if (isNo(text)) {
    speak(t('retry')); stage = 'idle'; $('confirmArea').hidden = true; pending = null; askedFollowup = false;
    resetConversation(); return;
  }
  if (isYes(text)) { await runRecommendation(null); return; }
  const msg = t('confirm', { crop: cropLabel(pending.crop), place: confirmPlace(pending) });
  $('confirmText').textContent = msg; speak(msg); // unclear confirmation -> ask again
}

// ------------------------------------------------------------------ can you store? (asked once)
async function handleCanStore(text) {
  if (isYes(text)) { await runRecommendation(true); return; }
  if (isNo(text)) { await runRecommendation(false); return; }
  speak(t('askStore')); $('storeText').textContent = t('askStore');
}

// ------------------------------------------------------------------ recommendation
async function runRecommendation(canStore) {
  $('confirmArea').hidden = true; $('storeArea').hidden = true;
  const p = pending || { crop: 'tomato', place: 'Kolar', state: selectedState, district: selectedDistrict };
  let rec;
  try {
    rec = await api('/api/recommend', {
      crop: p.crop || 'tomato', place: p.place || 'Kolar',
      state: p.state || selectedState, district: p.district || selectedDistrict,
      can_store: canStore,
    });
  } catch (e) { onUnclear(); return; }

  if (!rec.ok) { const msg = t('noData'); $('hintText').textContent = msg; speak(msg); showAnythingElse(); return; }

  if (rec.needs_can_store && canStore === null) {   // rising + unknown -> ask once
    stage = 'can_store';
    $('storeArea').hidden = false; $('storeText').textContent = t('askStore');
    $('storeYes').textContent = t('yes'); $('storeNo').textContent = t('no');
    speak(t('askStore')); return;
  }

  renderResult(rec); stage = 'result';
}

function quantityLabel(q) { return fmt(q.value) + ' ' + q.unit; }
function confirmPlace(p) {
  const place = p.place || 'Kolar';
  return (p.district && p.district !== place) ? place + ', ' + p.district : place;
}

// localized one-sentence reason
function spokenReasonText(rec) {
  switch (rec.reason_key) {
    case 'go_to': return t('reasonGoTo', { mandi: rec.mandi, base: rec.baseline_mandi, diff: fmt((rec.today || 0) - (rec.baseline_today || 0)) });
    case 'wait_rising': return t('reasonWait', { pct: fmt(rec.pct_3day) });
    case 'sell_today_strong': return t('reasonSellStrong', { today: fmt(rec.today), avg: fmt(rec.avg_7d), base: rec.baseline_mandi });
    case 'sell_today_rising_no_storage': return t('reasonSellNoStorage');
    case 'sell_today_weak': return t('reasonSellWeak');
    case 'no_data': return t('reasonNoData');
    default: return rec.reason || '';
  }
}
function mspText(rec) {
  switch (rec.msp_reason_key) {
    case 'msp_check_official': return t('mspCheck');
    case 'msp_near_or_below': return t('mspNear');
    case 'msp_above': return t('mspAbove');
    default: return '';
  }
}
function actionInfo(rec) {
  if (rec.action === 'GO_TO') return { label: t('goTo', { mandi: rec.mandi }), icon: '🚚', cls: 'amber' };
  if (rec.action === 'WAIT') return { label: t('wait'), icon: '⏳', cls: 'amber' };
  return { label: t('sellToday'), icon: '✅', cls: rec.weak ? 'red' : 'green' };
}
function trendLabel(tr) { return tr === 'rising' ? t('trendRising') : tr === 'falling' ? t('trendFalling') : t('trendFlat'); }

// ------------------------------------------------------------------ render big result card
function renderResult(rec) {
  $('schemeCard').hidden = true;
  const info = actionInfo(rec);
  const card = $('resultCard'); card.hidden = false; card.className = 'card result-card ' + info.cls;
  $('resultIcon').textContent = info.icon; $('resultAction').textContent = info.label;
  $('resultMandi').textContent = rec.mandi || rec.place || 'Kolar';

  const reason = spokenReasonText(rec);          // one sentence
  $('resultReason').textContent = reason;

  const msp = mspText(rec);                      // MSP crops only: no invented MSP amount
  const mspEl = $('mspNote');
  if (mspEl) { mspEl.hidden = !msp; mspEl.textContent = msp; }

  const priceRow = $('priceRow'); clear(priceRow);
  priceRow.appendChild(pill(t('today'), fmt(rec.today) + ' ' + t('perQuintal')));
  priceRow.appendChild(pill(t('avg7'), fmt(rec.avg_7d) + ' ' + t('perQuintal')));
  priceRow.appendChild(pill(trendLabel(rec.trend), ''));

  $('chart').innerHTML = svgChart(rec.series || [], info.cls);  // inline SVG, no CDN

  $('top3Title').textContent = t('top3');
  const top3 = $('top3'); clear(top3);
  for (const m of (rec.top3 || [])) {
    const li = document.createElement('li');
    const name = document.createElement('span'); name.textContent = m.mandi;
    const price = document.createElement('span'); price.className = 'price'; price.textContent = fmt(m.today) + ' ' + t('perQuintal');
    li.appendChild(name); li.appendChild(price); top3.appendChild(li);
  }

  let src = rec.source_name || rec.source || '';
  if (rec.is_sample && !/sample data/i.test(src)) src += ' — ' + t('sampleData');
  const sourceText = t('source', { source: src, date: rec.data_date || '—' });
  $('sourceLine').textContent = sourceText;                       // Source + date
  $('replayBtn').textContent = t('replay'); $('shareBtn').textContent = t('share');

  const spoken = info.label + '. ' + reason + (msp ? ' ' + msp : '') + ' ' + t('today') + ' ' + fmt(rec.today) + ' ' + t('perQuintal') + '. ' + sourceText;  // <20s
  lastResultSpoken = spoken;
  lastSummary = buildSummary(rec, info);
  speak(spoken);
  showAnythingElse();
}

function pill(label, value) {
  const d = document.createElement('span'); d.className = 'price-pill';
  d.appendChild(document.createTextNode(label + (value ? ' ' : '')));
  if (value) { const b = document.createElement('b'); b.textContent = value; d.appendChild(b); }
  return d;
}

// small 7-day price line chart, inline SVG, no CDN
function svgChart(series, cls) {
  const pts = (series || []).filter(p => typeof p.price === 'number');
  if (!pts.length) return '';
  const W = 320, H = 100, pad = 8;
  const vals = pts.map(p => p.price);
  const min = Math.min.apply(null, vals), max = Math.max.apply(null, vals), span = (max - min) || 1;
  const n = pts.length;
  const x = i => pad + (n === 1 ? (W - 2 * pad) / 2 : i * (W - 2 * pad) / (n - 1));
  const y = v => H - pad - ((v - min) / span) * (H - 2 * pad);
  const color = cls === 'red' ? '#c0392b' : cls === 'amber' ? '#b9770e' : '#1a7f37';
  let path = '', dots = '';
  pts.forEach((p, i) => { path += (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ',' + y(p.price).toFixed(1) + ' '; });
  pts.forEach((p, i) => { dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.price).toFixed(1) + '" r="3" fill="' + color + '"/>'; });
  const last = pts[n - 1].price, first = pts[0].price;
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="7-day price chart">'
    + '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#ccc" stroke-width="1"/>'
    + '<path d="' + path.trim() + '" fill="none" stroke="' + color + '" stroke-width="2.5"/>' + dots
    + '<text x="' + pad + '" y="12" font-size="10" fill="#4d4d4d">' + fmt(max) + '</text>'
    + '<text x="' + pad + '" y="' + (H - 1) + '" font-size="10" fill="#4d4d4d">' + fmt(min) + '</text>'
    + '<text x="' + (W - pad) + '" y="12" font-size="10" fill="#4d4d4d" text-anchor="end">' + fmt(last) + (last >= first ? ' ▲' : ' ▼') + '</text></svg>';
}

function buildSummary(rec, info) {
  return ['Kisan Saathi',
    info.label + ' — ' + (rec.mandi || rec.place),
    t('today') + ': ' + fmt(rec.today) + ' ' + t('perQuintal'),
    t('avg7') + ': ' + fmt(rec.avg_7d) + ' ' + t('perQuintal'),
    trendLabel(rec.trend), spokenReasonText(rec), mspText(rec),
    t('top3') + ': ' + (rec.top3 || []).map(m => m.mandi + ' ' + fmt(m.today)).join(', '),
    t('source', { source: rec.source_name || rec.source || '', date: rec.data_date || '—' }),
  ].join('\n');
}

async function shareSummary() {
  const text = lastSummary || lastSpoken; if (!text) return;
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { /* cancelled */ }
  try { await navigator.clipboard.writeText(text); $('hintText').textContent = t('shared'); }
  catch (e) { window.prompt('Copy:', text); }
}

// ------------------------------------------------------------------ scheme answers (knowledge base only)
async function answerScheme(text, useLang) {
  let ans;
  try { ans = await api('/api/knowledge', { query: text, lang: useLang || lang }); }
  catch (e) { onUnclear(); return; }

  const card = $('schemeCard'); card.hidden = false; clear(card); $('resultCard').hidden = true;
  const title = ans.title || (ans.matched ? '' : t('outOfScope'));
  const sentences = (ans.matched ? ans.sentences : [t('outOfScope')]).filter(Boolean);

  const h = document.createElement('h2'); h.textContent = title; card.appendChild(h);
  const ul = document.createElement('ul'); ul.className = 'sentences';
  for (const s of sentences) { const li = document.createElement('li'); li.textContent = s; ul.appendChild(li); }
  card.appendChild(ul);

  if (ans.matched) {   // source + date + verify
    const src = document.createElement('p'); src.className = 'source';
    src.textContent = (ans.source_name || '') + ', ' + (ans.last_checked || '—') + ' · ' + (ans.verify_note || t('verifyNote'))
      + (ans.source_url ? ' · ' + ans.source_url : '');
    card.appendChild(src);
  }
  const disc = document.createElement('p'); disc.className = 'disclaimer-inline';
  disc.textContent = ans.disclaimer || t('disclaimer'); card.appendChild(disc); // exact disclaimer ending

  speak((title ? title + '. ' : '') + sentences.join(' ') + ' ' + (ans.disclaimer || t('disclaimer')));
  stage = 'result'; showAnythingElse();
}

function showSimpleCard(title, sentences) {
  const card = $('schemeCard'); card.hidden = false; clear(card); $('resultCard').hidden = true;
  const h = document.createElement('h2'); h.textContent = title; card.appendChild(h);
  const ul = document.createElement('ul'); ul.className = 'sentences';
  for (const s of sentences) { const li = document.createElement('li'); li.textContent = s; ul.appendChild(li); }
  card.appendChild(ul);
  const disc = document.createElement('p'); disc.className = 'disclaimer-inline'; disc.textContent = t('disclaimer');
  card.appendChild(disc);
}

// ------------------------------------------------------------------ status banner
function setBanner(text) { $('statusBanner').textContent = text; }

async function refreshStatus() {
  try {
    const h = await api('/api/health');
    const notices = (h.integrations && h.integrations.notices) || [];
    const keyBanner = $('keyBanner');
    if (notices.length) { keyBanner.hidden = false; keyBanner.textContent = notices[0]; } else keyBanner.hidden = true;
    if (h.mode === 'live') {
      const parts = [];
      if (h.integrations.sarvam_active) parts.push('Sarvam voice');
      if (h.integrations.agmarknet_active) parts.push('Agmarknet data' + (h.data_date ? ' (' + h.data_date + ')' : ''));
      setBanner('Live: ' + parts.join(' / '));   // "Live: Sarvam voice / Agmarknet data (date)"
    } else setBanner(t('demoMode'));             // "Demo mode, sample data"
  } catch (e) { setBanner(t('demoMode')); }
}

// ------------------------------------------------------------------ language
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('#langChips .chip').forEach(c => {
    c.classList.toggle('active', c.dataset.lang === lang);
    c.setAttribute('aria-pressed', c.dataset.lang === lang ? 'true' : 'false');
  });
  $('typeInput').placeholder = t('placeholder');
  $('sendBtn').setAttribute('aria-label', t('send'));
  $('micBtn').setAttribute('aria-label', t('speak'));
  $('hintText').textContent = t('hint');
  $('disclaimer').textContent = t('disclaimer');
  $('confirmYes').setAttribute('aria-label', t('yes')); $('confirmNo').setAttribute('aria-label', t('no'));
  $('storeYes').setAttribute('aria-label', t('yes')); $('storeNo').setAttribute('aria-label', t('no'));
  if (recognition) recognition.lang = SPEECH_LANGS[lang] || 'en-IN';
  refreshStatus();
}
function setLang(l) { lang = l; localStorage.setItem('ks_lang', l); applyLang(); speak(t('greeting')); }

// ------------------------------------------------------------------ init
async function init() {
  try { config = await api('/api/config'); } catch (e) { config = null; }
  applyLang();
  document.querySelectorAll('#langChips .chip').forEach(c => c.addEventListener('click', () => setLang(c.dataset.lang)));
  $('typeForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('typeInput').value; $('typeInput').value = ''; handleUserText(v, 1); });
  $('micBtn').addEventListener('click', onMicClick);
  $('retryBtn').addEventListener('click', () => { hideRetry(); $('hintText').textContent = t('retry'); });
  $('confirmYes').addEventListener('click', () => handleConfirmation(t('yes')));
  $('confirmNo').addEventListener('click', () => handleConfirmation(t('no')));
  $('storeYes').addEventListener('click', () => runRecommendation(true));
  $('storeNo').addEventListener('click', () => runRecommendation(false));
  $('replayBtn').addEventListener('click', () => { try { window.speechSynthesis.cancel(); } catch (e) {} speak(lastResultSpoken); });
  $('shareBtn').addEventListener('click', shareSummary);
  $('anythingBtn').addEventListener('click', () => { const g = t('greeting'); resetConversation(); speak(g); });
  // greeting on open + pulsing mic; ask district ONCE if none saved in localStorage
  $('micBtn').classList.add('pulse'); $('hintText').textContent = t('hint');
  if (!selectedDistrict) askDistrictQuestion(); else speak(t('greeting'));
  await refreshStatus();
}

document.addEventListener('DOMContentLoaded', init);

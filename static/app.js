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
    retryExtra: 'ನೀವು ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಬಹುದು ಅಥವಾ ಚಿತ್ರ ಒತ್ತಿ ಆಯ್ಕೆಮಾಡಬಹುದು.',
    understood: 'ಅರ್ಥಮಾಡಿಕೊಂಡದ್ದು:',
    offlineVoice: 'ಆಫ್‍ಲೈನ್ ಡೆಮೋ ಧ್ವನಿ',
    predRising: '3 ದಿನಗಳಲ್ಲಿ ಬೆಲೆ ಏರಿಕೆಯ ಪ್ರವೃತ್ತಿ', predFalling: '3 ದಿನಗಳಲ್ಲಿ ಬೆಲೆ ಇಳಿಕೆಯ ಪ್ರವೃತ್ತಿ', predFlat: '3 ದಿನಗಳಲ್ಲಿ ಬೆಲೆ ಸ್ಥಿರವಾಗಿದೆ', predDisclaimer: 'ಪ್ರವೃತ್ತಿ ಆಧಾರಿತ ಸೂಚನೆ; ಭವಿಷ್ಯದ ಬೆಲೆ ಅಲ್ಲ.', priceMix: 'ಮಂಡಿ ಬೆಲೆ ಪಾಲು', mandiTitle: 'ಎಲ್ಲಾ ಮಂಡಿಗಳು (SAMPLE DATA)',
    ttsFallback: 'ಈ ಭಾಷೆಗೆ ಧ್ವನಿ ಪ್ಯಾಕ್ ಇಲ್ಲ; ಪಠ್ಯ ಕೆಳಗೆ ತೋರಿಸಲಾಗಿದೆ.', noDataFor: '{crop} ಗೆ {district} ನಲ್ಲಿ ಮಾದರಿ ಬೆಲೆ ಡೇಟಾ ಇಲ್ಲ.', availableHere: 'ಇಲ್ಲಿ ಲಭ್ಯವಿರುವ ಮಾದರಿ ಬೆಳೆಗಳು:', sliceElsewhere: '{crop} ಗೆ ಮಾದರಿ ಡೇಟಾ:', viewSlice: '{district} ಡೆಮೋ ನೋಡಿ',
    checkVoice: 'ಧ್ವನಿ ಪರೀಕ್ಷೆ', checkInstruction: 'ಈ ವಾಕ್ಯವನ್ನು ಗಟ್ಟಿಯಾಗಿ ಓದಿ:',
    checkPass: 'ಧ್ವನಿ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ', checkFail: 'ಧ್ವನಿ ಪರೀಕ್ಷೆ ವಿಫಲ',
    checkLowConfidence: 'ಕೇಳಿಸಿದೆ ಆದರೆ ವಿಶ್ವಾಸ ಕಡಿಮೆ', checkHeard: 'ಕೇಳಿದ್ದು:',
    checkAgain: 'ಮತ್ತೆ ಪರೀಕ್ಷಿಸಿ',
    checkNote: 'Google Chrome ಧ್ವನಿ ಸೇವೆ ಬಳಸಲಾಗಿದೆ; ಇಂಟರ್ನೆಟ್ ಅಗತ್ಯ. ಯಾವುದೇ ಧ್ವನಿ ಸಂಗ್ರಹಿಸಲಾಗುವುದಿಲ್ಲ.',
    askCrop: 'ಯಾವ ಬೆಳೆ? ಟೊಮೆಟೊ ಎಂದು ಹೇಳಿ ಅಥವಾ ಒತ್ತಿ.',
    askPlace: 'ಯಾವ ಮಂಡಿ? ಕೋಲಾರ್ ಎಂದು ಹೇಳಿ, ಅಥವಾ ಕೋಲಾರ್ ಒತ್ತಿ.',
    kolar: 'ಕೋಲಾರ್', tomato: 'ಟೊಮೆಟೊ',
    confirm: 'ನೀವು {place} ಹತ್ತಿರ {crop} ಬೆಲೆ ಕೇಳುತ್ತಿದ್ದೀರಾ? ಸರಿಯೇ?',
    confirmHint: 'ಹೌದು ಎಂದು ಹೇಳಿ ಅಥವಾ ✓ ಒತ್ತಿ; ನಂತರ ಉತ್ತರ ಬರುತ್ತದೆ.',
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
    retryExtra: 'మీరు కింద టైప్ చేయవచ్చు లేదా చిత్రాన్ని నొక్కి ఎంచుకోవచ్చు.',
    understood: 'అర్థం చేసుకున్నది:',
    offlineVoice: 'ఆఫ్‍లైన్ డెమో వాయిస్',
    predRising: '3 రోజుల్లో ధర పెరుగుతోంది', predFalling: '3 రోజుల్లో ధర తగ్గుతోంది', predFlat: '3 రోజుల్లో ధర స్థిరంగా ఉంది', predDisclaimer: 'ధోరణి ఆధారిత సూచన; భవిష్యత్తు ధర కాదు.', priceMix: 'మండీ ధర వాటా', mandiTitle: 'అన్ని మండీలు (SAMPLE DATA)',
    ttsFallback: 'ఈ భాషకు వాయిస్ ప్యాక్ లేదు; టెక్స్ట్ కింద చూపబడింది.', noDataFor: '{district} లో {crop} కు నమూనా ధర డేటా లేదు.', availableHere: 'ఇక్కడ అందుబాటులో ఉన్న నమూనా పంటలు:', sliceElsewhere: '{crop} కు నమూనా డేటా:', viewSlice: '{district} డెమో చూడండి',
    checkVoice: 'వాయిస్ తనిఖీ', checkInstruction: 'ఈ వాక్యాన్ని గట్టిగా చదవండి:',
    checkPass: 'వాయిస్ పనిచేస్తోంది', checkFail: 'వాయిస్ తనిఖీ విఫలమైంది',
    checkLowConfidence: 'వినిపించింది కానీ విశ్వాసం తక్కువ', checkHeard: 'విన్నది:',
    checkAgain: 'మళ్లీ తనిఖీ చేయండి',
    checkNote: 'Google Chrome వాయిస్ సేవ వాడబడుతుంది; ఇంటర్నెట్ అవసరం. ఆడియో భద్రపరచబడదు.',
    askCrop: 'ఏ పంట? టమాటా అని చెప్పండి లేదా నొక్కండి.',
    askPlace: 'ఏ మండి? కోలార్ అని చెప్పండి, లేదా కోలార్ నొక్కండి.',
    kolar: 'కోలార్', tomato: 'టమాటా',
    confirm: 'మీరు {place} దగ్గర {crop} ధర అడుగుతున్నారా? సరియేనా?',
    confirmHint: 'అవును అని చెప్పండి లేదా ✓ నొక్కండి; తర్వాత సమాధానం వస్తుంది.',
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
    retryExtra: 'आप नीचे टाइप कर सकते हैं या चित्र दबाकर चुन सकते हैं।',
    understood: 'समझा गया:',
    offlineVoice: 'ऑफ़लाइन डेमो आवाज़',
    predRising: '3 दिनों में कीमत बढ़ने की प्रवृत्ति', predFalling: '3 दिनों में कीमत घटने की प्रवृत्ति', predFlat: '3 दिनों में कीमत स्थिर', predDisclaimer: 'प्रवृत्ति-आधारित संकेत; भविष्य की कीमत नहीं।', priceMix: 'मंडी कीमत हिस्सा', mandiTitle: 'सभी मंडियाँ (SAMPLE DATA)',
    ttsFallback: 'इस भाषा के लिए वॉइस पैक नहीं है; पाठ नीचे दिखाया गया है।', noDataFor: '{district} में {crop} का सैंपल मूल्य डेटा नहीं है।', availableHere: 'यहाँ उपलब्ध सैंपल फसलें:', sliceElsewhere: '{crop} का सैंपल डेटा:', viewSlice: '{district} डेमो देखें',
    checkVoice: 'आवाज़ जाँच', checkInstruction: 'यह वाक्य जोर से पढ़ें:',
    checkPass: 'आवाज़ काम कर रही है', checkFail: 'आवाज़ जाँच विफल',
    checkLowConfidence: 'सुना गया पर भरोसा कम है', checkHeard: 'सुना गया:',
    checkAgain: 'फिर जाँचें',
    checkNote: 'Google Chrome की वॉइस सेवा इस्तेमाल होती है; इंटरनेट ज़रूरी है। ऑडियो सहेजा नहीं जाता।',
    askCrop: 'कौन सी फसल? टमाटर कहें या दबाएँ।', askPlace: 'कौन सी मंडी? कोलार कहें, या कोलार दबाएँ।',
    kolar: 'कोलार', tomato: 'टमाटर',
    confirm: 'क्या आप {place} के पास {crop} की कीमत पूछ रहे हैं? सही है?',
    confirmHint: 'हाँ कहें या ✓ दबाएँ; उसके बाद उत्तर मिलेगा।',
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
    retryExtra: 'You can also type below or tap a picture to choose.',
    understood: 'Understood:',
    offlineVoice: 'Offline demo voice',
    predRising: 'Prices rose over the last 3 days', predFalling: 'Prices fell over the last 3 days', predFlat: 'Prices were flat over the last 3 days', predDisclaimer: 'Trend-based indication only; not a price forecast.', priceMix: 'Share of mandi prices', mandiTitle: 'All mandis (SAMPLE DATA)',
    ttsFallback: 'Voice pack missing for this language; text is shown below.', noDataFor: 'No sample price data for {crop} in {district}.', availableHere: 'Sample crops available here:', sliceElsewhere: 'Sample data for {crop}:', viewSlice: 'View {district} demo',
    checkVoice: 'Check voice', checkInstruction: 'Read this sentence out loud:',
    checkPass: 'Voice is working', checkFail: 'Voice check failed',
    checkLowConfidence: 'Heard it, but confidence is low', checkHeard: 'Heard:',
    checkAgain: 'Check again',
    checkNote: 'Uses Google Chrome speech service; internet is required. No audio is stored.',
    askCrop: 'Which crop? Say tomato, or press it.', askPlace: 'Which mandi? Say Kolar, or press Kolar.',
    kolar: 'Kolar', tomato: 'Tomato',
    confirm: 'You want {crop} prices near {place}, correct?', quantity: 'You said {q}.', yes: 'Yes', no: 'No',
    confirmHint: 'Say yes or tap ✓ to hear the answer.',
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
    retryExtra: 'तुम्ही खाली टाइप करू शकता किंवा चित्र दाबून निवडू शकता.',
    understood: 'समजलेले:',
    offlineVoice: 'ऑफलाइन डेमो व्हॉइस',
    predRising: '3 दिवसांत किंमत वाढली', predFalling: '3 दिवसांत किंमत घटली', predFlat: '3 दिवसांत किंमत स्थिर', predDisclaimer: 'कल-आधारित संकेत; भविष्यातील किंमत नाही.', priceMix: 'मंडी किंमतीचा वाटा', mandiTitle: 'सर्व मंड्या (SAMPLE DATA)',
    ttsFallback: 'या भाषेसाठी व्हॉइस पॅक नाही; मजकूर खाली दाखवला आहे.', noDataFor: '{district} मध्ये {crop} साठी नमूना किंमत डेटा नाही.', availableHere: 'येथे उपलब्ध नमूना पिके:', sliceElsewhere: '{crop} साठी नमूना डेटा:', viewSlice: '{district} डेमो पहा',
    checkVoice: 'व्हॉइस तपासणी', checkInstruction: 'हा वाक्य मोठ्याने वाचा:',
    checkPass: 'व्हॉइस काम करत आहे', checkFail: 'व्हॉइस तपासणी अयशस्वी',
    checkLowConfidence: 'ऐकले, पण विश्वास कमी आहे', checkHeard: 'ऐकलेले:',
    checkAgain: 'पुन्हा तपासा',
    checkNote: 'Google Chrome व्हॉइस सेवा वापरली जाते; इंटरनेट आवश्यक आहे. ऑडिओ जपला जात नाही.',
    askCrop: 'कोणते पीक? टोमॅटो, गहू किंवा कांदा बोला किंवा दाबा.',
    askPlace: 'कोणती मंडई? बोला किंवा दाबा.', kolar: 'कोलार', tomato: 'टोमॅटो',
    confirm: 'तुम्ही {place} जवळ {crop} भावाबद्दल विचारत आहात? बरोबर?',
    confirmHint: 'हो म्हणा किंवा ✓ दाबा; त्यानंतर उत्तर मिळेल.',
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

// ------------------------------------------------------------------ voice errors (local language + English)
// Honest, specific messages. Nothing here fakes a successful recognition.
const VOICE_MESSAGES = {
  en: {
    'not-allowed': 'Microphone is blocked, allow it in the address bar',
    'service-not-allowed': 'Microphone permission was refused by the browser',
    'audio-capture': 'No microphone found, or it is being used by another app',
    'no-speech': 'No sound detected, check your microphone',
    network: 'Speech service unreachable, use Google Chrome and check internet',
    'language-not-supported': 'This language is not supported by your browser, use tap or type',
    aborted: 'Listening stopped, please try again',
    'error-default': 'Voice input failed, use tap or type',
    'trying-hi': 'Trying Hindi recognition now',
    'trying-en': 'Trying English recognition now',
    'used-hi': 'Used Hindi recognition',
    'used-en': 'Used English recognition',
  },
  kn: {
    'not-allowed': 'ಮೈಕ್ರೊಫೋನ್ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ; ವಿಳಾಸ ಪಟ್ಟಿಯಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ',
    'service-not-allowed': 'ಬ್ರೌಸರ್ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಿದೆ',
    'audio-capture': 'ಮೈಕ್ರೊಫೋನ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಬೇರೆ ಆಪ್ ಬಳಸುತ್ತಿದೆ',
    'no-speech': 'ಶಬ್ದ ಕಂಡುಬಂದಿಲ್ಲ; ಮೈಕ್ರೊಫೋನ್ ಪರಿಶೀಲಿಸಿ',
    network: 'ಧ್ವನಿ ಸೇವೆ ಸಿಗಲಿಲ್ಲ; Google Chrome ಬಳಸಿ ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ',
    'language-not-supported': 'ಈ ಭಾಷೆ ಬ್ರೌಸರ್ ಬೆಂಬಲಿಸುವುದಿಲ್ಲ; ಒತ್ತಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ',
    aborted: 'ಆಲಿಸುವುದು ನಿಲ್ಲಿಸಲಾಯಿತು; ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    'error-default': 'ಧ್ವನಿ ಇನ್‍ಪುಟ್ ವಿಫಲ; ಒತ್ತಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ',
    'trying-hi': 'ಹಿಂದಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಪ್ರಯತ್ನಿಸುತ್ತಿದ್ದೇನೆ',
    'trying-en': 'ಇಂಗ್ಲಿಷ್ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಪ್ರಯತ್ನಿಸುತ್ತಿದ್ದೇನೆ',
    'used-hi': 'ಹಿಂದಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬಳಸಲಾಯಿತು',
    'used-en': 'ಇಂಗ್ಲಿಷ್ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬಳಸಲಾಯಿತು',
  },
  te: {
    'not-allowed': 'మైక్రోఫోన్ నిరోధించబడింది; చిరునామా పట్టీలో అనుమతి ఇవ్వండి',
    'service-not-allowed': 'బ్రౌజర్ మైక్రోఫోన్ అనుమతిని తిరస్కరించింది',
    'audio-capture': 'మైక్రోఫోన్ కనుక్కోలేదు లేదా మరో యాప్ వాడుతోంది',
    'no-speech': 'శబ్దం రాలేదు; మైక్రోఫోన్ తనిఖీ చేయండి',
    network: 'వాయిస్ సర్వీస్ అందలేదు; Google Chrome వాడి ఇంటర్నెట్ తనిఖీ చేయండి',
    'language-not-supported': 'ఈ భాష బ్రౌజర్\u200Cకు మద్దతు లేదు; నొక్కండి లేదా టైప్ చేయండి',
    aborted: 'వినడం ఆగిపోయింది; మళ్లీ ప్రయత్నించండి',
    'error-default': 'వాయిస్ ఇన్\u200Cపుట్ విఫలమైంది; నొక్కండి లేదా టైప్ చేయండి',
    'trying-hi': 'హిందీ వాయిస్ గుర్తింపు ప్రయత్నిస్తున్నాను',
    'trying-en': 'ఇంగ్లీష్ వాయిస్ గుర్తింపు ప్రయత్నిస్తున్నాను',
    'used-hi': 'హిందీ వాయిస్ గుర్తింపు వాడాను',
    'used-en': 'ఇంగ్లీష్ వాయిస్ గుర్తింపు వాడాను',
  },
  hi: {
    'not-allowed': 'माइक्रोफ़ोन ब्लॉक है; एड्रेस बार में अनुमति दें',
    'service-not-allowed': 'ब्राउज़र ने माइक्रोफ़ोन की अनुमति नहीं दी',
    'audio-capture': 'माइक्रोफ़ोन नहीं मिला या दूसरा ऐप उसका उपयोग कर रहा है',
    'no-speech': 'कोई आवाज़ नहीं मिली; माइक्रोफ़ोन जाँचें',
    network: 'वॉइस सेवा नहीं मिली; Google Chrome इस्तेमाल करें और इंटरनेट जाँचें',
    'language-not-supported': 'यह भाषा ब्राउज़र समर्थित नहीं है; दबाएँ या टाइप करें',
    aborted: 'सुनना रोक दिया गया; फिर कोशिश करें',
    'error-default': 'वॉइस इनपुट विफल; दबाएँ या टाइप करें',
    'trying-hi': 'हिंदी वॉइस पहचान आज़मा रहा हूँ',
    'trying-en': 'अंग्रेज़ी वॉइस पहचान आज़मा रहा हूँ',
    'used-hi': 'हिंदी वॉइस पहचान इस्तेमाल की गई',
    'used-en': 'अंग्रेज़ी वॉइस पहचान इस्तेमाल की गई',
  },
  mr: {
    'not-allowed': 'मायक्रोफोन अडवला आहे; पत्त्याच्या पट्टीत परवानगी द्या',
    'service-not-allowed': 'ब्राउझरने मायक्रोफोनची परवानगी नाकारली',
    'audio-capture': 'मायक्रोफोन सापडला नाही किंवा दुसरा अॅप वापरत आहे',
    'no-speech': 'आवाज आली नाही; मायक्रोफोन तपासा',
    network: 'व्हॉइस सेवा मिळाली नाही; Google Chrome वापरा व इंटरनेट तपासा',
    'language-not-supported': 'ही भाषा ब्राउझरला समर्थित नाही; दाबा किंवा टाइप करा',
    aborted: 'ऐकणे थांबवले; पुन्हा प्रयत्न करा',
    'error-default': 'व्हॉइस इनपुट अयशस्वी; दाबा किंवा टाइप करा',
    'trying-hi': 'हिंदी व्हॉइस ओळख पुन्हा करत आहे',
    'trying-en': 'इंग्रजी व्हॉइस ओळख पुन्हा करत आहे',
    'used-hi': 'हिंदी व्हॉइस ओळख वापरली',
    'used-en': 'इंग्रजी व्हॉइस ओळख वापरली',
  },
};

function voiceMsg(key) {
  const en = VOICE_MESSAGES.en[key] || VOICE_MESSAGES.en['error-default'];
  if (lang === 'en') return en;
  const local = (VOICE_MESSAGES[lang] || {})[key];
  return local ? local + ' — ' + en : en;
}

// Short, easy-to-say phrases for the guided voice self-check (shown to the user).
const VOICE_CHECK_PHRASES = {
  en: 'tomato price kolar',
  hi: 'टमाटर की कीमत कोलार',
  kn: 'ಟೊಮೆಟೊ ಬೆಲೆ ಕೋಲಾರ',
  mr: 'टोमॅटो भाव नाशिक',
  te: 'టమాటా ధర కోలార్',
};

// ------------------------------------------------------------------ state
// English first for a neutral demo start; language chips can change it later.
let lang = localStorage.getItem('ks_lang') || 'en';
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

// voice diagnostics / recognition robustness
let recognitionLang = null;        // language code currently being tried
let recognitionUsed = null;        // language code of the last successful attempt
let recognitionAttempt = 0;        // 0 = chosen language, 1 = fallback language
let noSpeechRetries = 0;
let silenceTimer = null;
let attemptToken = 0;              // stale events from a stopped recognition are ignored
let userStopped = false;
let lastMicError = '';
let meterStream = null, meterCtx = null, meterRaf = null;
let sttRecorder = null, sttChunks = [], sttTimer = null;

// guided setup state
let setupStage = null;          // 'state' | 'district' | 'crop'
let setupState = null, setupDistrict = null, setupCrop = null, setupCategory = 'All';
const STATE_ICONS = {'Karnataka':'🌿','Uttar Pradesh':'🌾','Maharashtra':'🧅','Punjab':'🌾',
  'Madhya Pradesh':'🌱','Tamil Nadu':'🍌','Telangana':'🌶️','Bihar':'🥔'};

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
// ---------------- guided setup: state -> district -> crop category/crop
let setupResumeFlow = false;
function openSetup(stage, resumeFlow = false) {
  setupStage = stage; setupResumeFlow = resumeFlow;
  $('setupPanel').hidden = false;
  $('stateGrid').hidden = true; $('districtGrid').hidden = true; $('cropSetup').hidden = true;
  $('setupBackBtn').hidden = (stage === 'state');
  const label = stage === 'state' ? '1 / 3' : stage === 'district' ? '2 / 3' : '3 / 3';
  $('setupStepLabel').textContent = label;
  $('setupTitle').textContent = stage === 'state' ? 'Choose your state'
    : stage === 'district' ? `Choose your district — ${setupState || ''}` : 'What do you farm?';
  $('setupSubtitle').textContent = stage === 'state'
    ? 'Demo price data is available for a few states. Add more in data/states.json.'
    : stage === 'district' ? 'Mandis for this district come from the state registry.'
    : 'Pick a category, then a crop. More crops can be added in data/crops.json.';
  if (stage === 'state') renderStateGrid();
  if (stage === 'district') renderDistrictGrid();
  if (stage === 'crop') renderCropSetup();
}
function closeSetup() { $('setupPanel').hidden = true; setupStage = null; }
function choiceButton(icon, title, subtitle, onClick) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'choice';
  const i = document.createElement('span'); i.className = 'choice-icon'; i.textContent = icon;
  const l = document.createElement('span'); l.className = 'choice-label'; l.textContent = title;
  if (subtitle) { const s = document.createElement('span'); s.className = 'choice-sub'; s.textContent = subtitle; l.appendChild(s); }
  b.appendChild(i); b.appendChild(l); b.addEventListener('click', onClick); return b;
}
function renderStateGrid() {
  const grid = $('stateGrid'); clear(grid); grid.hidden = false;
  for (const s of statesList()) {
    grid.appendChild(choiceButton(STATE_ICONS[s.name] || '📍', s.name,
      (s.languages || []).join(' / ') + ' · demo', () => {
        setupState = s.name; setupDistrict = null; openSetup('district');
      }));
  }
}
function renderDistrictGrid() {
  const grid = $('districtGrid'); clear(grid); grid.hidden = false;
  const state = statesList().find(s => s.name === setupState);
  for (const d of ((state && state.districts) || [])) {
    grid.appendChild(choiceButton('📍', d.name, (d.mandis || []).length + ' mandis', () => {
      setupDistrict = d.name; saveLocation(setupState, setupDistrict); openSetup('crop', setupResumeFlow);
    }));
  }
}
function renderCropSetup() {
  const wrap = $('cropSetup'); wrap.hidden = false;
  const tabs = $('categoryTabs'); clear(tabs);
  const cats = ['All'].concat((config && config.categories || []).map(c => c.name));
  for (const cat of cats) {
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'cat-chip' + (setupCategory === cat ? ' active' : '');
    b.textContent = (cat === 'All' ? '✨ ' : '') + cat;
    b.addEventListener('click', () => { setupCategory = cat; renderCropSetup(); });
    tabs.appendChild(b);
  }
  const grid = $('cropGridSetup'); clear(grid);
  for (const c of cropsList().filter(c => setupCategory === 'All' || c.category === setupCategory)) {
    grid.appendChild(choiceButton(c.emoji || '🌱', cropLabel(c.name), c.category,
      () => chooseSetupCrop(c.name)));
  }
}
function chooseSetupCrop(name) {
  setupCrop = name; closeSetup();
  const mandis = mandisForDistrict(setupState, setupDistrict);
  if (setupResumeFlow && pending) { pending.crop = name; stage = 'idle'; finishPending(); return; }
  pending = { crop: name, place: mandis[0] || setupDistrict, state: setupState,
              district: setupDistrict, quantity: null, intent: 'price' };
  askedFollowup = false; failures = 0;
  goToConfirm();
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
  const exact = voices.find(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(prefix));
  if (exact) return exact;
  // best effort: use any installed voice rather than staying silent
  return voices.find(v => (v.lang || '').toLowerCase().startsWith('en')) || voices[0] || null;
}

function showVoiceNote(show, kind = 'tts') {
  const b = $('voiceBanner'); if (!b) return;
  b.hidden = !show;
  if (!show) { b.textContent = ''; return; }
  // Voice output and voice input are different problems; never conflate them.
  const local = kind === 'stt' ? t('noVoiceSupport') : (t('voiceNotAvailable') + ' — ' + t('ttsFallback'));
  const en = kind === 'stt'
    ? 'Voice recognition is not supported in this browser; please type or tap.'
    : 'Voice pack not installed for this language; the text is shown below.';
  b.textContent = lang === 'en' ? en : local + ' — ' + en;
}

function browserSpeak(text) {
  if (!('speechSynthesis' in window)) { showVoiceNote(true, 'tts'); return; }
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = SPEECH_LANGS[lang] || 'en-IN';
    const v = voiceFor(lang);
    if (v) {
      u.voice = v;
      const exact = (v.lang || '').toLowerCase().replace('_', '-').startsWith((SPEECH_LANGS[lang] || 'en-IN').split('-')[0]);
      if (!exact) showVoiceNote(true, 'tts'); // closest voice, not a real language pack
    } else showVoiceNote(true, 'tts');
    // Still try to speak even without a listed voice: many engines accept the lang hint.
    window.speechSynthesis.speak(u);
  } catch (e) { showVoiceNote(true, 'tts'); }
}

// Browsers can block audio after an awaited fetch. Prime audio inside the tap gesture.
let audioUnlocked = false;
function primeAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { const ac = new AC(); ac.resume().then(() => ac.close()).catch(() => {}); }
    const silent = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
    new Audio(silent).play().catch(() => {});
  } catch (e) {}
}

async function playAudioBlob(blob) {
  const url = URL.createObjectURL(blob);
  try { await new Audio(url).play(); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1500); }
}

// speak + show same content; Sarvam TTS -> keyless offline TTS -> browser speech
async function speak(text, append = false) {
  if (!text) return;
  lastSpoken = append ? (lastSpoken ? lastSpoken + ' ' + text : text) : text;
  // Always show the exact spoken words as text too (spoken == shown).
  const spokenEl = $('spokenText'), spokenVal = $('spokenTextValue');
  if (spokenEl && spokenVal) {
    spokenVal.textContent = append && spokenVal.textContent
      ? spokenVal.textContent + ' ' + text : text;
    spokenEl.hidden = false;
    try { spokenEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }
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
  // Demo mode: keyless, offline TTS generated in the container. No audio is stored.
  try {
    const resp = await fetch('/api/local-tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang }),
    });
    if (resp.ok) {
      await playAudioBlob(await resp.blob());
      setMicStatus(t('offlineVoice')); showVoiceNote(false);
      return;
    }
  } catch (e) { /* fall through to browser speech */ }
  browserSpeak(text);
}

// ------------------------------------------------------------------ speech input (real errors only)
function speechSupported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }

function setLiveText(text) {
  const el = $('liveText'); if (!el) return;
  el.textContent = text || ''; el.hidden = !text;
}
function setMicStatus(text) {
  const el = $('micStatus'); if (!el) return;
  el.textContent = text || ''; el.hidden = !text;
}
function errorCodeToKey(code) {
  const known = ['not-allowed', 'service-not-allowed', 'audio-capture', 'no-speech',
                 'network', 'language-not-supported', 'aborted'];
  return known.includes(code) ? code : 'error-default';
}
function showVoiceError(code, detail) {
  const key = errorCodeToKey(code);
  let msg = voiceMsg(key);
  if (key === 'error-default' && detail) msg += ' (' + detail + ')';
  lastMicError = msg;
  const b = $('voiceBanner'); if (b) { b.hidden = false; b.textContent = msg; }
  $('hintText').textContent = msg;
  setMicStatus('');
  debugUpdate();
  return msg;
}

// ---- mic level meter: getUserMedia + AnalyserNode (no audio is stored)
function mediaErrorKey(err) {
  const n = (err && err.name) || '';
  if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(n)) return 'not-allowed';
  if (['NotFoundError', 'DevicesNotFoundError', 'NotReadableError', 'TrackStartError',
       'OverconstrainedError'].includes(n)) return 'audio-capture';
  return 'error-default';
}
async function startMeter() {
  const meter = $('micMeter');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setMicStatus(t('noVoiceSupport'));
    return false;
  }
  try {
    meterStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { stopMeter(); return true; } // recognition can still work without a meter
    meterCtx = new Ctx();
    const source = meterCtx.createMediaStreamSource(meterStream);
    const analyser = meterCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    if (meter) meter.hidden = false;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
      const level = Math.sqrt(sum / data.length);
      const fill = $('micMeterFill');
      if (fill) fill.style.width = Math.min(100, Math.round(level * 350)) + '%';
      meterRaf = requestAnimationFrame(tick);
    };
    tick();
    return true;
  } catch (err) {
    const key = mediaErrorKey(err);
    lastMicError = voiceMsg(key) + ' (' + (err && err.name ? err.name : 'getUserMedia') + ')';
    setMicStatus(lastMicError);
    debugUpdate();
    return false;
  }
}
function stopMeter() {
  if (meterRaf) { cancelAnimationFrame(meterRaf); meterRaf = null; }
  if (meterStream) { meterStream.getTracks().forEach(tr => tr.stop()); meterStream = null; }
  if (meterCtx) { try { meterCtx.close(); } catch (e) {} meterCtx = null; }
  const meter = $('micMeter'); if (meter) { meter.hidden = true; }
  const fill = $('micMeterFill'); if (fill) fill.style.width = '0%';
}

// ---- generic failure handling: specific error -> no-speech retry once -> language fallback -> STT fallback
let errorHandled = false, finalReceived = false;

function clearSilence() { if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; } }
function armSilence(ms) {
  clearSilence();
  silenceTimer = setTimeout(() => {
    if (!finalReceived && !errorHandled) handleFailure('no-speech');
  }, ms);
}
function cleanStop() {
  attemptToken += 1; clearSilence(); stopMeter(); setLiveText('');
  if (recognition) {
    try { recognition.onresult = null; recognition.onerror = null; recognition.onend = null; recognition.abort(); } catch (e) {}
    recognition = null;
  }
  if (sttTimer) { clearTimeout(sttTimer); sttTimer = null; }
  listening = false; $('micBtn').classList.remove('listening');
}
function fallbackLang() {
  const chosen = SPEECH_LANGS[lang] || 'en-IN';
  return (chosen === 'hi-IN' || chosen === 'en-IN') ? 'en-IN' : 'hi-IN';
}
function handleFailure(code) {
  if (errorHandled) return;
  errorHandled = true;
  const msg = showVoiceError(code, code);
  cleanStop();
  if (code === 'no-speech' && noSpeechRetries < 1) {
    noSpeechRetries += 1;
    setTimeout(() => startRecognition(recognitionLang || (SPEECH_LANGS[lang] || 'en-IN'), recognitionAttempt), 400);
    return;
  }
  if (recognitionAttempt === 0) {
    const code2 = fallbackLang();
    recognitionAttempt = 1;
    setMicStatus(voiceMsg(code2 === 'en-IN' ? 'trying-en' : 'trying-hi'));
    setTimeout(() => startRecognition(code2, 1), 600);
    return;
  }
  debugLog('recognition failed: ' + msg + ' -> MediaRecorder STT');
  recordAndTranscribe();
}

async function parseAlternative(alt) {
  try {
    return await api('/api/parse', {
      text: alt.transcript, confidence: alt.confidence, lang_hint: lang,
    });
  } catch (e) { return null; }
}
function setupRecognition(code, token) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.continuous = false; r.interimResults = true; r.maxAlternatives = 3; r.lang = code;
  r.onstart = () => { if (token !== attemptToken) return; debugEvent('onstart ' + code); armSilence(9000); };
  r.onaudiostart = () => { if (token !== attemptToken) return; debugEvent('onaudiostart ' + code); };
  r.onspeechstart = () => { if (token !== attemptToken) return; debugEvent('onspeechstart ' + code); armSilence(12000); };
  r.onspeechend = () => { if (token !== attemptToken) return; debugEvent('onspeechend ' + code); };
  r.onaudioend = () => { if (token !== attemptToken) return; debugEvent('onaudioend ' + code); stopMeter(); };
  r.onresult = async (event) => {
    if (token !== attemptToken) return;
    armSilence(12000);
    let interim = '';
    const candidates = [];
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        for (let j = 0; j < result.length; j++) {
          const alt = {
            transcript: (result[j].transcript || '').trim(),
            confidence: typeof result[j].confidence === 'number' ? result[j].confidence : 1,
          };
          if (!alt.transcript) continue;
          const parsed = await parseAlternative(alt);
          candidates.push({ ...alt, parsed });
          debugEvent('onresult alt' + j + ' conf=' + alt.confidence + ' text=' + alt.transcript.slice(0, 60));
        }
      } else if (result[0]) {
        interim = (result[0].transcript || '').trim();
      }
    }
    if (interim) setLiveText(interim + ' …');
    if (!candidates.length) return;
    // first alternative that parses to an intent; otherwise first non-empty, honestly
    const stageNeedsNoIntent = ['confirm', 'can_store'].includes(stage);
    const chosen = candidates.find(c => c.parsed && (c.parsed.understood || stageNeedsNoIntent))
                || candidates[0];
    finalReceived = true;
    recognitionUsed = code;
    recognitionLang = code;
    lastMicError = '';
    const banner = $('voiceBanner'); if (banner) banner.hidden = true;
    if (recognitionAttempt === 1) setMicStatus(voiceMsg(code === 'en-IN' ? 'used-en' : 'used-hi'));
    setLiveText(chosen.transcript);
    debugUpdate();
    cleanStop();
    if (chosen.parsed && chosen.parsed.confidence_ok === false) {
      onUnclear(voiceMsg('no-speech'));
      return;
    }
    handleUserText(chosen.transcript, chosen.confidence, chosen.parsed);
  };
  r.onerror = (event) => {
    if (token !== attemptToken) return;
    const code = event.error || 'error-default';
    debugEvent('onerror ' + code);
    if (code === 'aborted' && userStopped) { cleanStop(); return; }
    handleFailure(code);
  };
  r.onend = () => {
    if (token !== attemptToken) return;
    debugEvent('onend');
    if (!finalReceived && !errorHandled && !userStopped) handleFailure('no-speech');
  };
  return r;
}

async function startRecognition(code, attempt) {
  cleanStop();
  const token = attemptToken;
  userStopped = false; errorHandled = false; finalReceived = false;
  recognitionLang = code; recognitionAttempt = attempt;
  listening = true; $('micBtn').classList.add('listening');
  $('hintText').textContent = t('listening');
  setMicStatus('');
  debugUpdate();
  if (!await startMeter()) { handleFailure('audio-capture'); return; }
  recognition = setupRecognition(code, token);
  if (!recognition) { debugLog('SpeechRecognition unsupported -> MediaRecorder STT'); recordAndTranscribe(); return; }
  try { recognition.start(); }
  catch (e) { handleFailure('audio-capture'); }
}

// ---- MediaRecorder fallback: up to ~8s audio forwarded to /api/stt; never stored
async function recordAndTranscribe() {
  cleanStop();
  if (!await startMeter()) { onUnclear(voiceMsg('audio-capture')); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    stopMeter(); onUnclear(t('noVoiceSupport')); return;
  }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (err) { stopMeter(); onUnclear(voiceMsg(mediaErrorKey(err))); return; }
  sttChunks = [];
  try { sttRecorder = new MediaRecorder(stream); }
  catch (e) { stream.getTracks().forEach(tr => tr.stop()); stopMeter(); onUnclear(voiceMsg('audio-capture')); return; }
  sttRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) sttChunks.push(e.data); };
  sttRecorder.onstop = async () => {
    stopMeter(); clearSilence();
    stream.getTracks().forEach(tr => tr.stop());
    listening = false; $('micBtn').classList.remove('listening');
    if (!sttChunks.length) { onUnclear(voiceMsg('no-speech')); return; }
    const blob = new Blob(sttChunks, { type: sttRecorder.mimeType || 'audio/webm' });
    const fd = new FormData();
    fd.append('file', blob, 'audio.webm');
    fd.append('language_code', SPEECH_LANGS[lang] || 'en-IN');
    try {
      const resp = await fetch('/api/stt', { method: 'POST', body: fd });
      if (resp.status === 501) {
        const data = await resp.json().catch(() => ({}));
        onUnclear((data.detail || voiceMsg('error-default')) + ' — ' + t('noVoiceSupport'));
        return;
      }
      if (!resp.ok) { onUnclear(voiceMsg('network') + ' (' + resp.status + ')'); return; }
      const data = await resp.json();
      const text = (data.transcript || '').trim();
      if (!text) { onUnclear(voiceMsg('no-speech')); return; }
      recognitionUsed = data.detected_language || data.language_code || SPEECH_LANGS[lang];
      setMicStatus('STT: ' + recognitionUsed); debugUpdate();
      handleUserText(text, 1);
    } catch (e) { onUnclear(voiceMsg('network')); }
  };
  sttRecorder.start();
  listening = true; $('micBtn').classList.add('listening');
  $('hintText').textContent = t('listening');
  sttTimer = setTimeout(() => {
    try { if (sttRecorder && sttRecorder.state !== 'inactive') sttRecorder.stop(); } catch (e) {}
  }, 8000);
}

function onMicClick() {
  if (listening) {
    userStopped = true;
    if (sttRecorder && sttRecorder.state === 'recording') {
      try { sttRecorder.stop(); } catch (e) {}
    } else cleanStop();
    $('hintText').textContent = voiceMsg('aborted');
    return;
  }
  noSpeechRetries = 0; recognitionAttempt = 0;
  // Live mode prefers Sarvam STT; without a key /api/stt returns 501 honestly.
  if (config && config.sarvam_active && !forceBrowserSpeech) { recordAndTranscribe(); return; }
  startRecognition(SPEECH_LANGS[lang] || 'en-IN', 0);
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
function onUnclear(reasonText) {
  cleanStop();
  failures += 1;
  clearResults(); $('schemeCard').hidden = true;
  const msg = reasonText || t('retry');
  const guidance = msg + ' ' + t('retryExtra');
  $('hintText').textContent = guidance;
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
  ['confirmArea', 'storeArea', 'retryArea', 'tapArea', 'schemeCard', 'resultCard', 'anythingArea', 'voiceCheckCard'].forEach(id => { $(id).hidden = true; });
  $('micBtn').classList.add('pulse'); $('hintText').textContent = t('hint');
}

function showAnythingElse() {
  stage = 'anything';
  $('anythingArea').hidden = false;
  $('anythingText').textContent = t('anythingElse'); $('anythingBtn').textContent = t('anythingBtn');
  $('micBtn').classList.add('pulse');
  speak(t('anythingElse'), true);
}

// ------------------------------------------------------------------ main handler
async function handleUserText(rawText, confidence, preparsed) {
  const text = (rawText || '').trim();
  $('micBtn').classList.remove('listening'); $('hintText').textContent = t('hint');

  // empty transcript or genuinely low confidence -> retry flow.
  // Chrome often reports confidence 0 (= not supplied); the parser decides then.
  if (!text) { onUnclear(); return; }
  if (typeof confidence === 'number' && confidence > 0 && confidence < CONFIDENCE_THRESHOLD) { onUnclear(); return; }

  // confirmation stages
  if (stage === 'confirm') { await handleConfirmation(text); return; }
  if (stage === 'can_store') { await handleCanStore(text); return; }

  let parsed = preparsed || null;
  if (!parsed) {
    try { parsed = await api('/api/parse', { text, confidence, lang_hint: lang }); }
    catch (e) { onUnclear(); return; }
  }

  // a successful parse clears any earlier voice-error banner
  if (parsed.understood) { lastMicError = ''; const b = $('voiceBanner'); if (b) b.hidden = true; debugUpdate(); }
  // always reply in the language actually used (dominant script / romanised kn / hi / mr / te)
  if (parsed.lang && STRINGS[parsed.lang] && parsed.lang !== lang) { lang = parsed.lang; applyLang(); }
  // show what the fuzzy parser understood, so slips are visible and honest
  const understoodBits = [];
  if (parsed.crop) understoodBits.push(cropLabel(parsed.crop));
  if (parsed.place) understoodBits.push(parsed.place);
  if (understoodBits.length) setMicStatus(t('understood') + ' ' + understoodBits.join(', '));

  // setup wizard: location/crop spoken or typed here directly advances the flow
  if (!$('setupPanel').hidden) {
    setupState = parsed.state || setupState;
    setupDistrict = parsed.district || setupDistrict;
    if (setupDistrict) saveLocation(setupState, setupDistrict);
    if (setupState && setupDistrict && parsed.crop) {
      const mandis = mandisForDistrict(setupState, setupDistrict);
      closeSetup();
      pending = { crop: parsed.crop, place: parsed.place || mandis[0] || setupDistrict,
                  state: setupState, district: setupDistrict,
                  quantity: parsed.quantity, intent: parsed.intent || 'price' };
      askedFollowup = false; failures = 0; await goToConfirm(); return;
    }
    if (setupState && setupDistrict) { openSetup('crop', setupResumeFlow); return; }
    if (setupState) { openSetup('district', setupResumeFlow); return; }
  }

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
    showSimpleCard(t('outOfScope'), [t('helpline')]);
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
function showAnswerStage() {
  const stage = $('answerStage'); if (!stage) return;
  stage.hidden = false; document.body.classList.add('answer-open');
  try { stage.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
}
function closeAnswerStage() {
  const stage = $('answerStage'); if (stage) stage.hidden = true;
  document.body.classList.remove('answer-open');
  const result = $('resultCard'); if (result) result.hidden = true;
  try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
}
function revealAnswerCard(card) {
  if (!card) return;
  card.hidden = false;
  try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  card.classList.remove('just-answered');
  void card.offsetWidth;              // restart the entrance animation
  card.classList.add('just-answered');
}
function clearResults() { $('resultCard').hidden = true; if ($('answerStage')) $('answerStage').hidden = true; document.body.classList.remove('answer-open'); $('confirmArea').hidden = true; $('storeArea').hidden = true; $('anythingArea').hidden = true; if ($('mspNote')) $('mspNote').hidden = true; }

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
  if (!p.place) {
    const mandis = mandisForDistrict(p.state, p.district);
    if (mandis.length) { p.place = mandis[0]; }   // setup already chose the district; no re-ask
    else if (!askedFollowup) { askedFollowup = true; await askFollowupPlace(); return; }
    else p.place = 'Kolar';
  }
  await goToConfirm();
}

async function askFollowupCrop() {
  stage = 'followup_crop'; clearResults(); $('schemeCard').hidden = true;
  const msg = t('askCrop'); $('hintText').textContent = msg; speak(msg);
  setupState = pending.state || selectedState; setupDistrict = pending.district || selectedDistrict;
  openSetup('crop', true);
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
  try { $('confirmArea').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  $('confirmYes').textContent = t('yes'); $('confirmNo').textContent = t('no');
  $('confirmHint').textContent = t('confirmHint');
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

  if (!rec.ok) { renderNoData(rec); return; }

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
function renderNoData(rec) {
  clearResults();
  const card = $('schemeCard'); clear(card); revealAnswerCard(card);
  const crop = rec.crop || 'this crop';
  const district = rec.district || selectedDistrict || 'your district';
  const h = document.createElement('h2');
  h.textContent = t('noDataFor', { crop, district }); card.appendChild(h);
  const lines = [];
  const local = rec.available_crops || [];
  if (local.length) lines.push(t('availableHere') + ' ' + local.map(cropLabel).join(', ') + '.');
  for (const s of (rec.crop_elsewhere || []).slice(0, 3)) {
    lines.push(t('sliceElsewhere', { crop: cropLabel(crop) }) + ' ' + s.district + ' (' + s.state + '), '
      + t('today') + ' ' + fmt(s.today) + ' ' + t('perQuintal') + ', ' + (s.data_date || '—') + ' — SAMPLE DATA.');
  }
  if (!lines.length) lines.push(t('noData'));
  const ul = document.createElement('ul'); ul.className = 'sentences';
  for (const line of lines) { const li = document.createElement('li'); li.textContent = line; ul.appendChild(li); }
  card.appendChild(ul);
  const actions = document.createElement('div'); actions.className = 'no-data-actions';
  for (const s of (rec.crop_elsewhere || []).slice(0, 3)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'big secondary';
    b.textContent = t('viewSlice', { district: s.district });
    b.addEventListener('click', () => {
      saveLocation(s.state, s.district);
      if (pending) { pending.state = s.state; pending.district = s.district; pending.place = s.district; }
      runRecommendation(null);
    });
    actions.appendChild(b);
  }
  if (actions.childElementCount) card.appendChild(actions);
  const spoken = h.textContent + ' ' + lines.join(' ');
  speak(spoken);
  stage = 'result'; showAnythingElse();
}
function predictionText(rec) {
  const base = rec.trend === 'rising' ? t('predRising')
    : rec.trend === 'falling' ? t('predFalling') : t('predFlat');
  return base + ' — ' + t('predDisclaimer');
}
function donutSvg(rows) {
  if (!rows || !rows.length) return '';
  const colors = ['#1a7f37', '#b9770e', '#c0392b', '#0b5fff', '#8e44ad'];
  const total = rows.reduce((s, r) => s + (r.today || 0), 0) || 1;
  let angle = -90, paths = '';
  rows.forEach((r, i) => {
    const sweep = (r.today || 0) / total * 360;
    const color = colors[i % colors.length];
    if (sweep >= 359.9) {
      paths += '<circle cx="60" cy="60" r="48" fill="none" stroke="' + color + '" stroke-width="20"/>';
    } else {
      const a = angle * Math.PI / 180, b = (angle + sweep) * Math.PI / 180;
      const x1 = (60 + 48 * Math.cos(a)).toFixed(2), y1 = (60 + 48 * Math.sin(a)).toFixed(2);
      const x2 = (60 + 48 * Math.cos(b)).toFixed(2), y2 = (60 + 48 * Math.sin(b)).toFixed(2);
      paths += '<path d="M60,60 L' + x1 + ',' + y1 + ' A48,48 0 ' + (sweep > 180 ? 1 : 0) + ' 1 ' + x2 + ',' + y2 + ' Z" fill="' + color + '"/>';
    }
    angle += sweep;
  });
  return '<svg viewBox="0 0 120 120" role="img" aria-label="' + t('priceMix') + '">'
    + paths + '<circle cx="60" cy="60" r="27" fill="#fff"/></svg>';
}
function renderMandiTable(rec) {
  const table = $('mandiTable'); if (!table) return; clear(table);
  const base = rec.baseline_today || 0;
  for (const m of (rec.mandi_table || [])) {
    const row = document.createElement('div');
    row.className = 'mandi-row' + (m.mandi === rec.mandi ? ' best' : '');
    const name = document.createElement('span'); name.textContent = m.mandi;
    const price = document.createElement('span'); price.className = 'm-price'; price.textContent = fmt(m.today) + ' ' + t('perQuintal');
    const diff = document.createElement('span'); diff.className = 'm-diff';
    const d = Math.round((m.today || 0) - base);
    diff.textContent = (d > 0 ? '+' : '') + fmt(d);
    row.appendChild(name); row.appendChild(price); row.appendChild(diff); table.appendChild(row);
  }
}
function renderResult(rec) {
  $('schemeCard').hidden = true;
  const info = actionInfo(rec);
  const card = $('resultCard'); card.className = 'card result-card ' + info.cls; showAnswerStage(); revealAnswerCard(card);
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

  $('donut').innerHTML = donutSvg(rec.mandi_table || []);
  $('donutLabel').textContent = t('priceMix');
  $('predictionNote').textContent = predictionText(rec);
  $('top3Title').textContent = t('mandiTitle');
  renderMandiTable(rec);

  let src = rec.source_name || rec.source || '';
  if (rec.is_sample && !/sample data/i.test(src)) src += ' — ' + t('sampleData');
  const sourceText = t('source', { source: src, date: rec.data_date || '—' });
  $('sourceLine').textContent = sourceText;                       // Source + date
  $('replayBtn').textContent = t('replay'); $('shareBtn').textContent = t('share');

  const spoken = info.label + '. ' + reason + (msp ? ' ' + msp : '') + ' ' + predictionText(rec)
    + ' ' + t('today') + ' ' + fmt(rec.today) + ' ' + t('perQuintal') + '. ' + sourceText;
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

  const card = $('schemeCard'); clear(card); $('resultCard').hidden = true; revealAnswerCard(card);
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
  const card = $('schemeCard'); clear(card); $('resultCard').hidden = true; revealAnswerCard(card);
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

// ------------------------------------------------------------------ guided voice self-check
let checkRunning = false;
function phraseTokens(text) {
  return String(text || '').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter(w => w.length > 1);
}
function phraseScore(expected, heard) {
  const wanted = phraseTokens(expected);
  const got = phraseTokens(heard);
  if (!wanted.length || !got.length) return 0;
  if (String(heard).toLowerCase().includes(String(expected).toLowerCase())) return 1;
  let hit = 0;
  for (const w of wanted) {
    if (got.some(g => g === w || ((g.includes(w) || w.includes(g)) && Math.min(g.length, w.length) >= 2))) hit += 1;
  }
  return hit / wanted.length;
}
function finishVoiceCheck(result, expected) {
  checkRunning = false;
  stopMeter(); setLiveText(''); setMicStatus('');
  const el = $('checkResult'); const heardEl = $('checkHeard');
  if (result && result.error) {
    el.className = 'check-result fail'; el.textContent = t('checkFail') + ' — ' + result.error;
    heardEl.textContent = '';
  } else {
    const score = phraseScore(expected, result.transcript);
    const confidence = (typeof result.confidence === 'number' && result.confidence > 0) ? result.confidence : 1;
    heardEl.textContent = t('checkHeard') + ' “' + result.transcript + '”';
    if (confidence < CONFIDENCE_THRESHOLD) {
      el.className = 'check-result fail'; el.textContent = t('checkLowConfidence') + ' (' + confidence.toFixed(2) + ')';
    } else if (score >= 0.6) {
      el.className = 'check-result pass'; el.textContent = '✓ ' + t('checkPass');
      failures = 0; hideRetry();
    } else {
      el.className = 'check-result fail';
      el.textContent = t('checkFail') + ' (' + Math.round(score * 100) + '% match) — ' + t('retryExtra');
    }
  }
  $('hintText').textContent = el.textContent;
  speak(el.textContent); // spoken and shown are identical; no simulated success
}
async function runVoiceCheck() {
  if (checkRunning) return;
  checkRunning = true;
  cleanStop();
  const expected = VOICE_CHECK_PHRASES[lang] || VOICE_CHECK_PHRASES.en;
  const card = $('voiceCheckCard'); card.hidden = false;
  $('checkPhrase').textContent = t('checkInstruction') + ' “' + expected + '”';
  $('checkResult').textContent = ''; $('checkResult').className = 'check-result';
  $('checkHeard').textContent = ''; $('checkNote').textContent = t('checkNote');
  $('checkAgainBtn').textContent = t('checkAgain');
  $('hintText').textContent = t('checkInstruction');
  await speak(expected); // app says it first; farmer repeats it
  if (!speechSupported()) { finishVoiceCheck({ error: t('noVoiceSupport') }, expected); return; }
  if (!await startMeter()) { finishVoiceCheck({ error: lastMicError || voiceMsg('audio-capture') }, expected); return; }
  const code = SPEECH_LANGS[lang] || 'en-IN';
  const result = await new Promise(resolve => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let r;
    try { r = new SR(); } catch (e) { resolve({ error: voiceMsg('audio-capture') }); return; }
    r.lang = code; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
    let done = false, best = null;
    const finish = (res) => {
      if (done) return; done = true; clearTimeout(timer);
      try { r.onresult = null; r.onerror = null; r.onend = null; r.abort(); } catch (e) {}
      resolve(res);
    };
    const timer = setTimeout(() => finish({ error: voiceMsg('no-speech') }), 7000);
    r.onresult = (e) => {
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal && res[0]) {
          best = { transcript: (res[0].transcript || '').trim(),
                   confidence: typeof res[0].confidence === 'number' ? res[0].confidence : 1 };
        } else if (res[0]) interim = (res[0].transcript || '').trim();
      }
      setLiveText(interim || (best && best.transcript) || '');
      if (best) finish(best);
    };
    r.onerror = (e) => finish({ error: voiceMsg(e.error || 'error-default') });
    r.onend = () => finish(best || { error: voiceMsg('no-speech') });
    try { r.start(); } catch (e) { finish({ error: voiceMsg('audio-capture') }); }
  });
  finishVoiceCheck(result, expected);
}

// ------------------------------------------------------------------ /?debug=1 diagnostics
const DEBUG_ON = new URLSearchParams(window.location.search).has('debug');
let debugLines = [];
function debugLog(msg) {
  debugLines.push(String(msg));
  const pre = $('debugResults');
  if (DEBUG_ON && pre) pre.textContent = debugLines.slice(-25).join('\n');
}
function debugEvent(msg) { debugLog('event: ' + msg); }
function browserName() {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/Chrome\//.test(ua)) return 'Google Chrome / Chromium';
  if (/Firefox\//.test(ua)) return 'Mozilla Firefox';
  if (/Safari\//.test(ua)) return 'Apple Safari';
  return 'unknown';
}
async function debugUpdate() {
  if (!DEBUG_ON) return;
  const set = (id, value) => { const el = $(id); if (el) el.textContent = value; };
  set('dbgBrowser', browserName());
  set('dbgSupport', speechSupported() ? 'supported' : 'NOT supported');
  set('dbgLang', lang + ' (' + (SPEECH_LANGS[lang] || '') + ')');
  set('dbgError', lastMicError || 'none');
  set('dbgUsedLang', recognitionUsed || 'none');
  try {
    const res = await navigator.permissions.query({ name: 'microphone' });
    set('dbgPermission', res.state);
    res.onchange = () => debugUpdate();
  } catch (e) { set('dbgPermission', 'unknown'); }
}
async function testMicLanguages() {
  const codes = ['en-IN', 'hi-IN', 'kn-IN', 'mr-IN', 'te-IN'];
  const results = [];
  for (const code of codes) {
    let line = code + ': ';
    if (!speechSupported()) {
      line += voiceMsg('language-not-supported');
      results.push(line); debugLog(line); continue;
    }
    results.push(line + 'listening 4 seconds…');
    debugLog(line + 'starting');
    const heard = await new Promise(resolve => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      let r;
      try { r = new SR(); } catch (e) { resolve(voiceMsg('audio-capture')); return; }
      r.continuous = false; r.interimResults = false; r.maxAlternatives = 1; r.lang = code;
      let done = false;
      const finish = (text) => {
        if (done) return; done = true; clearTimeout(timer);
        try { r.onresult = null; r.onerror = null; r.onend = null; r.abort(); } catch (e) {}
        resolve(text);
      };
      const timer = setTimeout(() => finish(voiceMsg('no-speech')), 4000);
      r.onresult = (e) => {
        const txt = ((e.results[0] && e.results[0][0] && e.results[0][0].transcript) || '').trim();
        finish(txt ? 'heard: ' + txt : voiceMsg('no-speech'));
      };
      r.onerror = (e) => finish(voiceMsg(e.error || 'error-default'));
      r.onend = () => finish(voiceMsg('no-speech'));
      try { r.start(); } catch (e) { finish(voiceMsg('audio-capture')); }
    });
    results[results.length - 1] = code + ': ' + heard;
    debugLog(code + ': ' + heard);
  }
  debugUpdate();
  return results;
}

// ------------------------------------------------------------------ askable demo questions (side column)
const EXAMPLES = [
  { lang: 'en', name: 'English', items: [
    ['PRICE', 'What is the price of tomato in Kolar?'],
    ['PRICE', 'How much is wheat in Lucknow?'],
    ['PRICE', "What's the price of onion in Nashik?"],
    ['SELL', 'Should I sell today or wait?'],
    ['SCHEME', 'PMFBY crop insurance scheme'],
    ['PAYMENT', 'Trader did not pay me'],
    ['LEGAL', 'Legal advice and helpline'],
    ['OUT', "What's the weather today?"],
  ]},
  { lang: 'kn', name: 'ಕನ್ನಡ', items: [
    ['PRICE', 'ಕೋಲಾರಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?'],
    ['PRICE', 'ಚಿಂತಾಮಣಿ ಈರುಳ್ಳಿ ಬೆಲೆ ಎಷ್ಟು?'],
    ['SCHEME', 'ಬೆಳೆ ವಿಮೆ ಯೋಜನೆ'],
    ['PAYMENT', 'ವ್ಯಾಪಾರಿ ಪಾವತಿ ಮಾಡಲಿಲ್ಲ'],
  ]},
  { lang: 'hi', name: 'हिन्दी', items: [
    ['PRICE', 'लखनऊ में गेहूँ की कीमत क्या है?'],
    ['PRICE', 'कानपुर आलू भाव'],
    ['SCHEME', 'पीएम किसान योजना'],
    ['PAYMENT', 'व्यापारी ने पैसे नहीं दिए'],
  ]},
  { lang: 'mr', name: 'मराठी', items: [
    ['PRICE', 'नाशिकमध्ये कांद्याचा भाव किती आहे?'],
    ['PRICE', 'पुणे टोमॅटो भाव किती?'],
    ['SCHEME', 'पीक विमा योजना'],
    ['PAYMENT', 'व्यापाऱ्याने पैसे दिले नाहीत'],
  ]},
  { lang: 'te', name: 'తెలుగు', items: [
    ['PRICE', 'హైదరాబాద్ మిరపకాయ ధర ఎంత?'],
    ['PRICE', 'కోలార్ టమాటా ధర'],
    ['SCHEME', 'పంట బీమా పథకం'],
    ['PAYMENT', 'వ్యాపారి డబ్బు ఇవ్వలేదు'],
  ]},
];
function renderAskColumn() {
  const root = $('askGroups'); if (!root) return; clear(root);
  for (const group of EXAMPLES) {
    const box = document.createElement('section'); box.className = 'ask-group';
    const h = document.createElement('h3'); h.textContent = group.name; box.appendChild(h);
    for (const [tag, text] of group.items) {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'ask-item tag-' + tag.toLowerCase();
      const s = document.createElement('span'); s.className = 'ask-tag'; s.textContent = tag;
      b.appendChild(s); b.appendChild(document.createTextNode(' ' + text));
      b.addEventListener('click', () => {
        if (lang !== group.lang) setLang(group.lang);
        if (window.innerWidth < 1100) document.body.classList.remove('ask-open');
        $('typeInput').value = text;
        handleUserText(text, 1);
      });
      box.appendChild(b);
    }
    root.appendChild(box);
  }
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
  $('voiceCheckBtn').textContent = '🎤 ' + t('checkVoice');
  $('checkAgainBtn').textContent = t('checkAgain');
  $('confirmYes').setAttribute('aria-label', t('yes')); $('confirmNo').setAttribute('aria-label', t('no'));
  $('storeYes').setAttribute('aria-label', t('yes')); $('storeNo').setAttribute('aria-label', t('no'));
  $('confirmHint').textContent = t('confirmHint');
  if (setupStage === 'state') renderStateGrid();
  if (setupStage === 'district') renderDistrictGrid();
  if (setupStage === 'crop') renderCropSetup();
  debugUpdate();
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
  $('voiceCheckBtn').addEventListener('click', runVoiceCheck);
  $('checkAgainBtn').addEventListener('click', runVoiceCheck);
  $('retryBtn').addEventListener('click', () => { hideRetry(); $('hintText').textContent = t('retry') + ' ' + t('retryExtra'); });
  $('confirmYes').addEventListener('click', () => handleConfirmation(t('yes')));
  $('confirmNo').addEventListener('click', () => handleConfirmation(t('no')));
  $('storeYes').addEventListener('click', () => runRecommendation(true));
  $('storeNo').addEventListener('click', () => runRecommendation(false));
  $('replayBtn').addEventListener('click', () => { try { window.speechSynthesis.cancel(); } catch (e) {} speak(lastResultSpoken); });
  $('replaySpokenBtn').addEventListener('click', () => { try { window.speechSynthesis.cancel(); } catch (e) {} speak(lastSpoken); });
  $('shareBtn').addEventListener('click', shareSummary);
  $('anythingBtn').addEventListener('click', () => { const g = t('greeting'); closeAnswerStage(); resetConversation(); speak(g); });
  $('answerClose').addEventListener('click', () => { closeAnswerStage(); resetConversation(); });
  // Unlock audio on the first real user gesture (mic/chip/example tap or key).
  ['pointerdown', 'keydown'].forEach(ev =>
    document.addEventListener(ev, primeAudio, { passive: true }));
  renderAskColumn();
  document.body.classList.toggle('ask-open', window.innerWidth >= 1100);
  $('askHelpToggle').addEventListener('click', () => document.body.classList.toggle('ask-open'));
  $('askClose').addEventListener('click', () => document.body.classList.remove('ask-open'));
  $('changeLocationBtn').addEventListener('click', () => { setupState = selectedState; setupDistrict = selectedDistrict; openSetup('state'); });
  $('setupBackBtn').addEventListener('click', () => {
    if (setupStage === 'crop') openSetup('district', setupResumeFlow);
    else if (setupStage === 'district') openSetup('state', setupResumeFlow);
  });
  if (DEBUG_ON) {
    $('debugPanel').hidden = false;
    $('testMicBtn').addEventListener('click', () => testMicLanguages());
    debugLog('debug mode on; browser=' + browserName());
    debugUpdate();
  }
  // English-first start: guided state -> district -> crop setup if no saved location.
  $('micBtn').classList.add('pulse'); $('hintText').textContent = t('hint');
  if (!selectedDistrict) {
    setupState = null; setupDistrict = null; setupCategory = 'All';
    openSetup('state');
    $('hintText').textContent = 'Choose your state to begin. You can also type below.';
  } else {
    speak(t('greeting'));
  }
  await refreshStatus();
}

document.addEventListener('DOMContentLoaded', init);

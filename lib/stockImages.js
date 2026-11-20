/**
 * 📷 Stock Images Library & Smart Image Selector
 * Category-wise fallback images for DailyDhandora
 * 
 * Features:
 * - AI-Generated Smart Fallback Engine for Nagaur News
 * - Deep keyword-driven thematic image matching (20 local topics)
 * - Anti-mismatch guard (penalizes conflicting contexts like accident vs road)
 * - Safe neutral fallback when no specific topic matches
 * - Category-specific curated fallbacks for Schemes, Jobs, Mandi, Education
 */

// 🏛️ 20 THEMATIC NAGAUR LOCAL NEWS IMAGES
const NAGAUR_SMART_IMAGES = [
  {
    id: 1,
    title: 'कलेक्ट्रेट सभागार / प्रशासनिक बैठक (Official Meeting)',
    url: 'https://i.ibb.co/8L287SP4/1.png',
    highKeywords: [
      'समीक्षा बैठक', 'कलेक्ट्रेट सभागार', 'अधिकारियों की बैठक', 'कलेक्टर की अध्यक्षता',
      'वीसी', 'वीडियो कॉन्फ्रेंसिंग', 'जिला स्तरीय बैठक', 'सभागार में बैठक',
      'टास्क फोर्स बैठक', 'बैठक आयोजित', 'समीक्षा की', 'बैठक ली', 'मंथन किया'
    ],
    mediumKeywords: [
      'सभागार', 'समीक्षा बैठक', 'अधिकारियों को निर्देश', 'कलेक्टर ने निर्देश',
      'दिशा-निर्देश दिए', 'समीक्षा', 'बैठक', 'मंथन', 'मॉनिटरिंग', 'मार्गदर्शन'
    ],
    lowKeywords: ['निर्देश', 'आदेश', 'अधिकारी', 'प्रशासन', 'कलेक्टर']
  },
  {
    id: 2,
    title: 'जिला कलेक्ट्रेट / सरकारी भवन बाहरी दृश्य (Collectorate Building)',
    url: 'https://i.ibb.co/wZ1ZD3x3/2.png',
    highKeywords: [
      'कलेक्ट्रेट परिसर', 'कलेक्ट्रेट कार्यालय', 'जिला मुख्यालय', 'मिनी सचिवालय',
      'कलेक्ट्री', 'जिला कलेक्ट्रेट', 'कलेक्ट्रेट भवन', 'जिला प्रशासन ने'
    ],
    mediumKeywords: [
      'कलेक्ट्रेट', 'सचिवालय', 'प्रशासनिक भवन', 'मुख्यालय', 'जिला प्रशासन',
      'सरकारी दफ्तर', 'प्रशासनिक आदेश'
    ],
    lowKeywords: ['सरकारी कार्यालय', 'प्रशासन', 'जिला']
  },
  {
    id: 3,
    title: 'सरकारी फाइल जांच / घोटाला या जांच रिपोर्ट (Inspection & Audit)',
    url: 'https://i.ibb.co/8gpxq98v/3.png',
    highKeywords: [
      'एसीबी ने पकड़ा', 'रिश्वत लेते', 'भ्रष्टाचार निरोधक', 'गबन का मामला',
      'टेंडर घोटाला', 'फर्जी दस्तावेज', 'जांच कमेटी', 'निलंबित किया',
      'रिश्वत लेते गिरफ्तार', 'रिश्वत की मांग', 'ट्रेप किया', 'ट्रैप किया'
    ],
    mediumKeywords: [
      'घोटाला', 'गबन', 'घपला', 'एसीबी', 'acb', 'रिश्वत', 'लोकायुक्त',
      'भ्रष्टाचार', 'ऑडिट', 'अनियमितता', 'फर्जीवाड़ा', 'फर्जी', 'सस्पेंड',
      'निलंबित', 'सील किया', 'जांच रिपोर्ट', 'पड़ताल', 'ट्रेप', 'ट्रैप', 'घूस'
    ],
    lowKeywords: ['जांच', 'फाइल', 'दस्तावेज', 'रिकॉर्ड', 'टेंडर']
  },
  {
    id: 4,
    title: 'ग्राम पंचायत भवन / ग्रामीण विकास (Panchayat Bhawan)',
    url: 'https://i.ibb.co/qLk4HB09/4.png',
    highKeywords: [
      'ग्राम पंचायत', 'पंचायत समिति', 'विकास अधिकारी', 'ग्राम विकास अधिकारी',
      'ग्राम सभा', 'ग्रामीण विकास', 'मनरेगा कार्य', 'चौपाल लगी'
    ],
    mediumKeywords: [
      'सरपंच', 'उपसरपंच', 'ग्रामसेवक', 'वीडीओ', 'vdo', 'बीडीओ', 'bdo',
      'मनरेगा', 'नरेगा', 'चौपाल', 'पंचायत भवन'
    ],
    lowKeywords: ['पंचायत', 'गांव', 'ग्रामीण', 'ढाणी']
  },
  {
    id: 5,
    title: 'पुलिस पेट्रोलिंग गाड़ी / हाईवे नाकाबंदी (Police Checkpoint)',
    url: 'https://i.ibb.co/FbZMHGpr/5.png',
    highKeywords: [
      'नाकाबंदी कर', 'हाईवे नाकाबंदी', 'सघन नाकाबंदी', 'वाहन चेकिंग',
      'चेकिंग अभियान', 'पुलिस गश्त', 'रात की गश्त', 'पुलिस पेट्रोलिंग', 'नाकेबंदी'
    ],
    mediumKeywords: [
      'नाकाबंदी', 'नाका', 'पेट्रोलिंग', 'गश्त', 'चालान', 'वाहन चेकिंग',
      'चेकिंग', 'सघन चेकिंग', 'पुलिस वैन', 'नाकेबंदी'
    ],
    lowKeywords: ['गश्ती', 'ट्रैफिक पुलिस']
  },
  {
    id: 6,
    title: 'स्थानीय पुलिस थाना / कोतवाली परिसर (Police Station)',
    url: 'https://i.ibb.co/fY3hB6DX/6.png',
    highKeywords: [
      'मामला दर्ज', 'केस दर्ज', 'थाने में मामला', 'कोतवाली थाना',
      'पुलिस चौकी', 'थानाधिकारी', 'सदर थाना', 'महिला थाना'
    ],
    mediumKeywords: [
      'थाना', 'कोतवाली', 'एफआईआर', 'fir', 'परिवाद', 'थानाधिकारी',
      'सीआई', 'एसएचओ', 'sho', 'पुलिस कस्टडी', 'पूछताछ', 'मुकदमा दर्ज'
    ],
    lowKeywords: ['पुलिस थाना', 'चौकी', 'मुकदमा']
  },
  {
    id: 7,
    title: 'जिला न्यायालय / कोर्ट परिसर (District Court Complex)',
    url: 'https://i.ibb.co/DDvGntMn/7.png',
    highKeywords: [
      'जिला न्यायालय', 'अदालत ने सुनाया', 'जमानत खारिज', 'जमानत मंजूर',
      'कोर्ट में पेश', 'न्यायिक हिरासत', 'बार एसोसिएशन', 'अदालत में पेशी', 'कोर्ट का फैसला'
    ],
    mediumKeywords: [
      'अदालत', 'न्यायालय', 'जज', 'मजिस्ट्रेट', 'न्यायाधीश', 'जमानत',
      'फैसला', 'सजा', 'उम्रकैद', 'बरी', 'याचिका', 'वकील', 'अधिवक्ता',
      'पेशी', 'रिमांड', 'सुनवाई', 'कोर्ट', 'न्यायिक अभिरक्षा'
    ],
    lowKeywords: ['न्याय', 'धारा', 'कानून', 'आईपीसी', 'दोषी']
  },
  {
    id: 8,
    title: 'क्राइम सीन / पुलिस टेप व बैरिकेड (Crime Scene & Investigation)',
    url: 'https://i.ibb.co/1fS94Hxt/8.png',
    highKeywords: [
      'संदिग्ध परिस्थितियों में मौत', 'शव मिलने से सनसनी', 'फॉरेंसिक टीम',
      'गोली मारकर हत्या', 'चाकूबाजी', 'दिनदहाड़े लूट', 'गला रेतकर',
      'फंदे से लटका', 'हत्या का मामला'
    ],
    mediumKeywords: [
      'हत्या', 'मर्डर', 'कत्ल', 'शव', 'लाश', 'चोरी', 'डकैती', 'लूट',
      'वारदात', 'बदमाश', 'अपराधी', 'गिरफ्तार', 'अरेस्ट', 'तस्कर', 'गिरोह',
      'फायरिंग', 'गोली', 'चाकू', 'हमला', 'फॉरेंसिक', 'एफएसएल', 'fsl',
      'सुसाइड', 'फांसी', 'फंदा', 'कुकर्म', 'दुष्कर्म', 'गैंगरेप', 'जहर',
      'शव बरामद', 'वारदात'
    ],
    lowKeywords: ['अपराध', 'खून', 'संदिग्ध', 'आरोपी']
  },
  {
    id: 9,
    title: 'राजस्थान स्टेट हाईवे / रोड (Highway Landscape)',
    url: 'https://i.ibb.co/KzNK237H/9.png',
    highKeywords: [
      'सड़क निर्माण', 'हाईवे निर्माण', 'डामरीकरण कार्य', 'टोल प्लाजा',
      'टोल टैक्स', 'बाईपास निर्माण', 'पीडब्ल्यूडी', 'फोरलेन', 'सिक्सलेन', 'सड़क की मरम्मत'
    ],
    mediumKeywords: [
      'एक्सप्रेसवे', 'हाईवे', 'हाइवे', 'सड़क निर्माण', 'टोल', 'बाईपास',
      'पुलिया', 'डामर', 'सड़क मार्ग', 'पीडब्ल्यूडी', 'मार्ग नवीनीकरण'
    ],
    lowKeywords: ['सड़क', 'रोड', 'मार्ग', 'रास्ता'],
    // ⚠️ CRITICAL: Penalize road landscape if the story is an accident/casualty
    negativeKeywords: [
      'हादसा', 'टक्कर', 'दुर्घटना', 'मौत', 'घायल', 'भिड़ंत', 'पलटी',
      'कुचला', 'एक्सीडेंट', 'शव', 'लाश', 'हत्या', 'चोरी'
    ]
  },
  {
    id: 10,
    title: '108 एम्बुलेंस / इमरजेंसी रिस्पांस (Emergency Ambulance)',
    url: 'https://i.ibb.co/hJJ2K07Z/10.png',
    highKeywords: [
      'सड़क हादसा', 'भीषण सड़क हादसा', 'आमने-सामने भिड़ंत', 'दर्दनाक हादसा',
      '108 एम्बुलेंस', 'घायलों को अस्पताल', 'टक्कर में मौत', 'अनियंत्रित होकर पलटी',
      'ट्रक ने कुचला', 'कार और ट्रेलर की भिड़ंत'
    ],
    mediumKeywords: [
      'हादसा', 'दुर्घटना', 'एक्सीडेंट', 'भिड़ंत', 'टक्कर', 'पलटी', 'घायल',
      'गंभीर घायल', 'एम्बुलेंस', '108', 'कुचला', 'अचेत', 'गंभीर हालत', 'दम तोड़ा'
    ],
    lowKeywords: ['घायलों', 'चोटिल', 'इमरजेंसी']
  },
  {
    id: 11,
    title: 'शहर का मुख्य बाजार / व्यस्त चौराहा (Town Circle & Traffic)',
    url: 'https://i.ibb.co/Zphnspv4/11.png',
    highKeywords: [
      'मुख्य बाजार', 'बाजार बंद', 'व्यापार मंडल', 'अतिक्रमण हटाओ',
      'ट्रैफिक जाम', 'गांधी चौक', 'सदर बाजार'
    ],
    mediumKeywords: [
      'बाजार', 'मार्केट', 'चौराहा', 'सर्किल', 'दुकानें', 'दुकानदार',
      'व्यापारी', 'जाम', 'अतिक्रमण', 'नगर परिषद', 'नगर पालिका', 'सफाई अभियान', 'फुटपाथ'
    ],
    lowKeywords: ['शहर', 'कस्बा', 'भीड़']
  },
  {
    id: 12,
    title: 'सरकारी अस्पताल / सीएचसी भवन (Government Hospital / CHC)',
    url: 'https://i.ibb.co/8g4jtqM2/12.png',
    highKeywords: [
      'जेएलएन अस्पताल', 'सामुदायिक स्वास्थ्य केंद्र', 'प्राथमिक स्वास्थ्य केंद्र',
      'ट्रोमा सेंटर', 'मातृ एवं शिशु', 'जिला अस्पताल', 'उपजिला अस्पताल'
    ],
    mediumKeywords: [
      'अस्पताल', 'हॉस्पिटल', 'सीएचसी', 'chc', 'पीएचसी', 'phc', 'जेएलएन',
      'jln', 'ट्रोमा', 'चिकित्सालय', 'पीएमओ', 'pmo', 'वार्ड', 'भर्ती कराया'
    ],
    lowKeywords: ['स्वास्थ्य केंद्र', 'चिकित्सा']
  },
  {
    id: 13,
    title: 'डॉक्टर परामर्श / ओपीडी वार्ड (Doctor & OPD)',
    url: 'https://i.ibb.co/pr5txFd3/13.png',
    highKeywords: [
      'ओपीडी में मरीजों की भीड़', 'स्वास्थ्य जांच शिविर', 'डॉक्टरों की टीम',
      'विशेषज्ञ डॉक्टर', 'डॉक्टर ने दी सलाह', 'निःशुल्क चिकित्सा शिविर'
    ],
    mediumKeywords: [
      'डॉक्टर', 'चिकित्सक', 'ओपीडी', 'opd', 'मरीज', 'परामर्श', 'इलाज',
      'उपचार', 'जांच शिविर', 'मौसमी बीमारी', 'डेंगू', 'मलेरिया', 'वायरल', 'बुखार', 'मरीजों की भीड़'
    ],
    lowKeywords: ['मरीजों', 'बीमारी', 'स्वास्थ्य']
  },
  {
    id: 14,
    title: 'सरकारी दवा वितरण केंद्र / फार्मेसी (Medicine Counter)',
    url: 'https://i.ibb.co/HpD0Ttxc/14.png',
    highKeywords: [
      'निःशुल्क दवा योजना', 'निशुल्क दवा', 'दवा वितरण केंद्र', 'दवाइयों की किल्लत',
      'दवा काउंटर', 'दवाइयां नहीं मिलने'
    ],
    mediumKeywords: [
      'दवा', 'दवाई', 'दवाइयां', 'औषधि', 'फार्मेसी', 'मेडिकल', 'गोली',
      'दवाएं', 'दवा वितरण', 'निशुल्क जांच'
    ],
    lowKeywords: ['पर्ची', 'काउंटर']
  },
  {
    id: 15,
    title: 'ग्रामीण जल संकट / पानी की टंकी व पाइपलाइन (Water Crisis)',
    url: 'https://i.ibb.co/W46pXK0G/15.png',
    highKeywords: [
      'पेयजल संकट', 'जल जीवन मिशन', 'नहरी पानी', 'पानी की टंकी',
      'पाइपलाइन लीकेज', 'जलदाय विभाग', 'पानी की समस्या', 'पानी के लिए तरस रहे'
    ],
    mediumKeywords: [
      'पेयजल', 'पानी', 'नहरी', 'टंकी', 'पाइपलाइन', 'जलदाय', 'ट्यूबवेल',
      'हैंडपंप', 'किल्लत', 'टैंकर', 'सूखा', 'जल संकट', 'जल आपूर्ति', 'सप्लाई बंद'
    ],
    lowKeywords: ['जल', 'नल', 'सप्लाई']
  },
  {
    id: 16,
    title: 'विद्युत ट्रांसफार्मर / बिजली ग्रिड (Electricity Transformer & Power Grid)',
    url: 'https://i.ibb.co/zVBVH4Rt/16.png',
    highKeywords: [
      'बिजली कटौती', 'ट्रांसफार्मर जला', 'डिस्कॉम', 'अजमेर डिस्कॉम',
      'हाईटेंशन लाइन', 'विद्युत निगम', 'अघोषित बिजली कटौती', 'करंट लगने से'
    ],
    mediumKeywords: [
      'बिजली', 'विद्युत', 'ट्रांसफार्मर', 'करंट', 'ग्रिड', 'सबस्टेशन',
      'सब-स्टेशन', 'पावर कट', 'ट्रिपिंग', 'हाईटेंशन', 'बिजली बिल', 'वोल्टेज',
      'बिजली विभाग', 'विद्युत आपूर्ति'
    ],
    lowKeywords: ['मीटर', 'लाइनमैन', 'बिजलीघर']
  },
  {
    id: 17,
    title: 'मौसम / सर्दी, कोहरा व रेगिस्तानी सुबह (Weather & Winter)',
    url: 'https://i.ibb.co/GfhJgCYR/17.png',
    highKeywords: [
      'मौसम का मिजाज', 'मौसम विभाग', 'मौसम केंद्र', 'शीतलहर का अलर्ट',
      'मावठ की बारिश', 'पारा लुढ़का', 'तापमान में गिरावट', 'घना कोहरा छाने'
    ],
    mediumKeywords: [
      'मौसम', 'सर्दी', 'शीतलहर', 'शीत लहर', 'कोहरा', 'धुंध', 'तापमान',
      'पारा', 'ठंड', 'बारिश', 'मावठ', 'ओलावृष्टि', 'आंधी', 'धूप', 'गर्मी'
    ],
    lowKeywords: ['बादल', 'हवाएं', 'ओस']
  },
  {
    id: 18,
    title: 'मतदान केंद्र / पंचायत चुनाव (Polling Booth & Elections)',
    url: 'https://i.ibb.co/1JGQC5ny/18.png',
    highKeywords: [
      'मतदान केंद्र', 'आचार संहिता', 'वोटर लिस्ट', 'नामांकन दाखिल',
      'पंचायत चुनाव', 'वोट डालने', 'मतदान दलों'
    ],
    mediumKeywords: [
      'चुनाव', 'मतदान', 'वोट', 'वोटर', 'पोलिंग', 'बूथ', 'नामांकन',
      'प्रत्याशी', 'मतगणना', 'निर्वाचन', 'उपचुनाव', 'ईवीएम', 'evm', 'बैलेट', 'मतदाता'
    ],
    lowKeywords: ['प्रचार', 'जीत', 'हार', 'नतीजे']
  },
  {
    id: 19,
    title: 'ऐतिहासिक नागौर किला / राजस्थान धरोहर (Nagaur Fort & Culture)',
    url: 'https://i.ibb.co/Xk3rVPBB/19.png',
    highKeywords: [
      'नागौर किला', 'अहिछत्रगढ़ दुर्ग', 'रामदेव पशु मेला', 'पशु मेला',
      'स्थापना दिवस', 'ऐतिहासिक धरोहर', 'सूफी हमीदुद्दीन'
    ],
    mediumKeywords: [
      'किला', 'दुर्ग', 'धरोहर', 'पर्यटन', 'पर्यटक', 'संस्कृति', 'मेला',
      'उत्सव', 'महोत्सव', 'ऐतिहासिक', 'अहिछत्रगढ़', 'विरासत'
    ],
    lowKeywords: ['नागौर', 'इतिहास', 'परंपरा']
  },
  {
    id: 20,
    title: 'ग्रामीण खेल का मैदान / युवा प्रतिभा (Rural Sports & Athletics)',
    url: 'https://i.ibb.co/4ZwXr2SX/20.png',
    highKeywords: [
      'खेलकूद प्रतियोगिता', 'क्रिकेट प्रतियोगिता', 'कबड्डी प्रतियोगिता',
      'ग्रामीण ओलंपिक', 'खेल मैदान', 'क्रिकेट टूर्नामेंट'
    ],
    mediumKeywords: [
      'खेल', 'खेलकूद', 'टूर्नामेंट', 'क्रिकेट', 'कबड्डी', 'खिलाड़ी',
      'मैदान', 'स्टेडियम', 'ओलंपिक', 'दौड़', 'एथलेटिक्स', 'मैच', 'पदक',
      'मेडल', 'ट्रॉफी', 'प्रतियोगिता', 'विजेता', 'फाइनल मुकाबला'
    ],
    lowKeywords: ['खेलों', 'प्रतिभा', 'टीम']
  }
];

// 🛡️ DIGNIFIED NEUTRAL SAFE FALLBACKS
// Used when headlines have no specific match (prevents misleading visuals)
const SAFE_NEUTRAL_IMAGES = [
  'https://i.ibb.co/Xk3rVPBB/19.png', // नागौर किला / सांस्कृतिक धरोहर
  'https://i.ibb.co/wZ1ZD3x3/2.png',  // जिला कलेक्ट्रेट भवन
  'https://i.ibb.co/Zphnspv4/11.png'  // शहर का मुख्य चौराहा / बाजार
];

const STOCK_IMAGES = {
  // ✅ सरकारी योजना (Government Schemes)
  sarkari_yojana: [
    "https://i.ibb.co/4wYxc5FV/image.png",
    "https://i.ibb.co/tP3dLg4g/image.png",
    "https://i.ibb.co/DP5Hy6QG/image.png",
    "https://i.ibb.co/twVCNL2N/image.png",
    "https://i.ibb.co/s9jTvpvY/image.png",
    "https://i.ibb.co/cSpHXgfM/image.png",
    "https://i.ibb.co/nqmnygDV/image.png"
  ],

  // ✅ भर्ती व रिजल्ट (Jobs & Results)
  bharti_result: [
    "https://i.ibb.co/0Ry90pGt/image.png",
    "https://i.ibb.co/s9gVj2Db/image.png",
    "https://i.ibb.co/wrp1LG2Y/image.png",
    "https://i.ibb.co/HTBpP799/image.png",
    "https://i.ibb.co/yFRcxty2/image.png",
    "https://i.ibb.co/Vpt3YpYw/image.png"
  ],

  // 🌾 मंडी भाव (Mandi Rates)
  mandi_bhav: [
    "https://i.ibb.co/v64vMRwm/image.png"
  ],

  // 📚 शिक्षा विभाग (Education Department)
  shiksha_vibhag: [
    "https://i.ibb.co/GQ5rMqS7/image.png"
  ],

  // 🏰 नागौर न्यूज़ (Nagaur News) - All 20 curated local topic images
  nagaur_news: NAGAUR_SMART_IMAGES.map(img => img.url),

  // 🔄 Default fallback - Neutral, dignified images
  default: SAFE_NEUTRAL_IMAGES
};

// Aliases for backward compatibility
STOCK_IMAGES.schemes = STOCK_IMAGES.sarkari_yojana;
STOCK_IMAGES.jobs = STOCK_IMAGES.bharti_result;
STOCK_IMAGES.mandi = STOCK_IMAGES.mandi_bhav;
STOCK_IMAGES.education = STOCK_IMAGES.shiksha_vibhag;
STOCK_IMAGES.rajasthan = STOCK_IMAGES.nagaur_news;

/**
 * Get random item from array
 */
function getRandom(arr) {
  if (!arr || arr.length === 0) return SAFE_NEUTRAL_IMAGES[0];
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * 🧠 GOD-LEVEL SMART IMAGE SELECTOR FOR NAGAUR NEWS
 * 
 * Scans article headline/text against 20 thematic local topics:
 * - Weighted scoring (high phrase: 5, medium keyword: 3, context: 1)
 * - Negative-keyword penalty (e.g. road accident won't show empty highway landscape)
 * - Ties handled with random selection among top matches for natural variety
 * - Falls back to safe neutral visual (Nagaur Fort / Collectorate) if no topic matches
 * 
 * @param {string} text - Headline or article body
 * @returns {string} - Most relevant image URL
 */
function getSmartNagaurImage(text = '') {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return getRandom(SAFE_NEUTRAL_IMAGES);
  }

  // Normalize text: lowercase and clean noise characters
  const normalized = text.toLowerCase()
    .replace(/[।|\-–—_()[\]{}'"`:;,!?]/g, ' ')
    .replace(/\s+/g, ' ');

  let maxScore = 0;
  const scoredEntries = [];

  for (const item of NAGAUR_SMART_IMAGES) {
    let score = 0;

    // 1. Negative keywords check (anti-mismatch guard)
    if (item.negativeKeywords && item.negativeKeywords.length > 0) {
      const hasNegative = item.negativeKeywords.some(neg => normalized.includes(neg));
      if (hasNegative) {
        score -= 20; // Severe penalty to disqualify mismatching context
      }
    }

    // 2. High specificity phrases (+5)
    if (item.highKeywords) {
      for (const phrase of item.highKeywords) {
        if (normalized.includes(phrase)) {
          score += 5;
        }
      }
    }

    // 3. Medium keywords (+3)
    if (item.mediumKeywords) {
      for (const kw of item.mediumKeywords) {
        if (normalized.includes(kw)) {
          score += 3;
        }
      }
    }

    // 4. Low keywords (+1)
    if (item.lowKeywords) {
      for (const kw of item.lowKeywords) {
        if (normalized.includes(kw)) {
          score += 1;
        }
      }
    }

    if (score > 0) {
      scoredEntries.push({ item, score });
      if (score > maxScore) {
        maxScore = score;
      }
    }
  }

  // If no match or all penalized, return a safe neutral image
  if (maxScore <= 0 || scoredEntries.length === 0) {
    return getRandom(SAFE_NEUTRAL_IMAGES);
  }

  // Filter top matches (within 1 point of highest score for natural variety)
  const topMatches = scoredEntries
    .filter(entry => entry.score >= maxScore - 1)
    .map(entry => entry.item.url);

  return getRandom(topMatches);
}

/**
 * Check if a category has real stock images (not just placeholders)
 * @param {string} category - Category name (Hindi or English)
 * @returns {boolean} - True if category has at least 1 real image
 */
function hasStockImages(category) {
  const key = getCategoryKey(category);
  const images = STOCK_IMAGES[key];

  if (!images || images.length === 0) return false;

  const realImages = images.filter(url =>
    !url.includes('placehold.co') &&
    !url.includes('placeholder') &&
    url.startsWith('http')
  );

  return realImages.length > 0;
}

/**
 * Get the internal key for a category
 * @param {string} category - Category name (Hindi or English)
 * @returns {string} - Internal key
 */
function getCategoryKey(category) {
  if (!category) return 'default';

  const cat = category.toLowerCase().trim();

  // Hindi & English category matching
  if (cat.includes('सरकारी योजना') || cat.includes('yojana') || cat.includes('scheme')) {
    return 'sarkari_yojana';
  }
  if (cat.includes('भर्ती व रिजल्ट') || cat.includes('नौकरियां') || cat.includes('job') || cat.includes('bharti')) {
    return 'bharti_result';
  }
  if (cat.includes('मंडी भाव') || cat.includes('mandi') || cat.includes('bhav')) {
    return 'mandi_bhav';
  }
  if (cat.includes('शिक्षा विभाग') || cat.includes('shiksha')) {
    return 'shiksha_vibhag';
  }
  if (cat.includes('नागौर न्यूज़') || cat.includes('nagaur') || cat.includes('rajasthan') || cat.includes('राजस्थान')) {
    return 'nagaur_news';
  }

  return 'default';
}

/**
 * Get a fallback image for a category
 * @param {string} category - Category name (Hindi or English)
 * @param {string} [text=''] - Optional headline or article text for smart keyword matching
 * @returns {string} - Image URL
 */
function getCategoryFallback(category, text = '') {
  const key = getCategoryKey(category);

  // If Nagaur News, invoke the Smart Thematic Selector
  if (key === 'nagaur_news') {
    return getSmartNagaurImage(text);
  }

  // If default category and text is present, run smart selector as well
  if (key === 'default') {
    if (text && typeof text === 'string' && text.trim()) {
      return getSmartNagaurImage(text);
    }
    return getRandom(STOCK_IMAGES.default);
  }

  // Other categories: Return category image
  return getRandom(STOCK_IMAGES[key]) || getRandom(STOCK_IMAGES.default);
}

/**
 * Get list of WhatsApp essential categories (cards MUST be generated)
 * @returns {string[]} - Array of category names
 */
function getWhatsAppEssentials() {
  return ['शिक्षा विभाग', 'मंडी भाव'];
}

/**
 * Check if a category is WhatsApp essential
 * @param {string} category - Category name
 * @returns {boolean}
 */
function isWhatsAppEssential(category) {
  if (!category) return false;
  const essentials = getWhatsAppEssentials();
  return essentials.some(e => category.includes(e) || e.includes(category));
}

module.exports = {
  STOCK_IMAGES,
  NAGAUR_SMART_IMAGES,
  SAFE_NEUTRAL_IMAGES,
  getSmartNagaurImage,
  getCategoryFallback,
  getCategoryKey,
  hasStockImages,
  getWhatsAppEssentials,
  isWhatsAppEssential
};

// Dhikr glossary — a curated, sourced starter set from the Qur'an and authentic Sunnah.
// Hadith numbers follow sunnah.com. Virtues are short paraphrases, not translations.
// IMPORTANT: have someone with knowledge review this list before a public launch.
//
// Fields: id, ar (Arabic), tr (transliteration), en (meaning), cat, target (default count),
// fixed (the number comes from the source), when, virtue, refs [{label, url}],
// voice (short enough to count well by voice).

const sunnah = (book, n) => `https://sunnah.com/${book}:${n}`;
const quran = (s, a) => `https://quran.com/${s}/${a}`;

export const CATEGORIES = [
  { id: 'core', label: 'Tasbih & praise' },
  { id: 'istighfar', label: 'Seeking forgiveness' },
  { id: 'salawat', label: 'Salawat' },
  { id: 'ramadan', label: 'Ramadan' },
  { id: 'prayer', label: 'After prayer' },
  { id: 'protection', label: 'Morning, evening & protection' },
  { id: 'quran', label: "Qur'anic du'a" },
];

export const DHIKR = [
  {
    id: 'subhanallah', cat: 'core', voice: true, target: 33, fixed: true,
    ar: 'سُبْحَانَ اللَّهِ', tr: 'SubhanAllah', en: 'Glory be to Allah',
    when: 'After every prayer (33), or 100 times a day',
    virtue: '33 after each prayer is part of the tasbih that completes 100; saying it 100 times earns a thousand good deeds or wipes away a thousand sins.',
    refs: [{ label: 'Sahih Muslim 597', url: sunnah('muslim', 597) }, { label: 'Sahih Muslim 2698', url: sunnah('muslim', 2698) }],
  },
  {
    id: 'alhamdulillah', cat: 'core', voice: true, target: 33, fixed: true,
    ar: 'الْحَمْدُ لِلَّهِ', tr: 'Alhamdulillah', en: 'All praise is for Allah',
    when: 'After every prayer (33) and before sleeping (33)',
    virtue: 'Alhamdulillah fills the scale of good deeds.',
    refs: [{ label: 'Sahih Muslim 597', url: sunnah('muslim', 597) }, { label: 'Sahih Muslim 223', url: sunnah('muslim', 223) }],
  },
  {
    id: 'allahuakbar', cat: 'core', voice: true, target: 33, fixed: true,
    ar: 'اللَّهُ أَكْبَرُ', tr: 'Allahu Akbar', en: 'Allah is the Greatest',
    when: 'After every prayer (33); before sleeping (34)',
    virtue: 'Part of the tasbih after prayer, and of the tasbih the Prophet ﷺ taught Ali and Fatimah for bedtime as better than a servant.',
    refs: [{ label: 'Sahih Muslim 597', url: sunnah('muslim', 597) }, { label: 'Sahih al-Bukhari 3705', url: sunnah('bukhari', 3705) }],
  },
  {
    id: 'lailahaillallah', cat: 'core', voice: true, target: 100, fixed: false,
    ar: 'لَا إِلَٰهَ إِلَّا اللَّهُ', tr: 'La ilaha illallah', en: 'There is no god but Allah',
    when: 'Any time',
    virtue: 'Described as the best form of dhikr.',
    refs: [{ label: "Jami' at-Tirmidhi 3383", url: sunnah('tirmidhi', 3383) }],
  },
  {
    id: 'tahlil100', short: 'La ilaha illallahu wahdahu…', cat: 'core', voice: false, target: 100, fixed: true,
    ar: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
    tr: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa 'ala kulli shay'in qadir",
    en: 'There is no god but Allah alone, with no partner. His is the dominion and His is the praise, and He has power over all things.',
    when: '100 times a day; once to complete the 100 after prayer',
    virtue: '100 times a day: reward like freeing ten slaves, 100 good deeds written, 100 sins erased, and protection from Shaytan until evening.',
    refs: [{ label: 'Sahih al-Bukhari 6403', url: sunnah('bukhari', 6403) }, { label: 'Sahih Muslim 2691', url: sunnah('muslim', 2691) }],
  },
  {
    id: 'subhanallahiwabihamdihi', cat: 'core', voice: true, target: 100, fixed: true,
    ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', tr: 'SubhanAllahi wa bihamdihi', en: 'Glory be to Allah, and praise be to Him',
    when: '100 times a day, or morning and evening',
    virtue: 'Whoever says it 100 times a day has their sins forgiven even if they are like the foam of the sea.',
    refs: [{ label: 'Sahih al-Bukhari 6405', url: sunnah('bukhari', 6405) }, { label: 'Sahih Muslim 2692', url: sunnah('muslim', 2692) }],
  },
  {
    id: 'twowords', cat: 'core', voice: true, target: 33, fixed: false,
    ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ', tr: "SubhanAllahi wa bihamdihi, SubhanAllahil-'Azim",
    en: 'Glory be to Allah and praise be to Him; glory be to Allah the Almighty',
    when: 'Any time',
    virtue: 'Two phrases light on the tongue, heavy on the scale, and beloved to the Most Merciful.',
    refs: [{ label: 'Sahih al-Bukhari 6406', url: sunnah('bukhari', 6406) }, { label: 'Sahih Muslim 2694', url: sunnah('muslim', 2694) }],
  },
  {
    id: 'baqiyat', cat: 'core', voice: false, target: 33, fixed: false,
    ar: 'سُبْحَانَ اللَّهِ، وَالْحَمْدُ لِلَّهِ، وَلَا إِلَٰهَ إِلَّا اللَّهُ، وَاللَّهُ أَكْبَرُ',
    tr: 'SubhanAllah, walhamdulillah, wa la ilaha illallah, wallahu akbar',
    en: 'Glory be to Allah, all praise is for Allah, there is no god but Allah, Allah is the Greatest',
    when: 'Any time',
    virtue: 'The four words most beloved to Allah; dearer to the Prophet ﷺ than everything the sun rises over.',
    refs: [{ label: 'Sahih Muslim 2137', url: sunnah('muslim', 2137) }, { label: 'Sahih Muslim 2695', url: sunnah('muslim', 2695) }],
  },
  {
    id: 'lahawla', cat: 'core', voice: true, target: 33, fixed: false,
    ar: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', tr: 'La hawla wa la quwwata illa billah', en: 'There is no power and no strength except through Allah',
    when: 'Any time',
    virtue: 'A treasure from the treasures of Paradise.',
    refs: [{ label: 'Sahih al-Bukhari 6384', url: sunnah('bukhari', 6384) }, { label: 'Sahih Muslim 2704', url: sunnah('muslim', 2704) }],
  },
  {
    id: 'juwayriyah', short: 'SubhanAllahi wa bihamdihi ʿadada khalqihi', cat: 'core', voice: false, target: 3, fixed: true,
    ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، عَدَدَ خَلْقِهِ، وَرِضَا نَفْسِهِ، وَزِنَةَ عَرْشِهِ، وَمِدَادَ كَلِمَاتِهِ',
    tr: "SubhanAllahi wa bihamdihi, 'adada khalqihi, wa rida nafsihi, wa zinata 'arshihi, wa midada kalimatihi",
    en: 'Glory and praise be to Allah, as many as His creation, as much as pleases Him, as heavy as His Throne, as much as the ink of His words',
    when: 'Three times, e.g. after Fajr',
    virtue: 'Four phrases, said three times, that outweigh hours of dhikr (the hadith of Juwayriyah).',
    refs: [{ label: 'Sahih Muslim 2726', url: sunnah('muslim', 2726) }],
  },

  // Istighfar
  {
    id: 'astaghfirullah', cat: 'istighfar', voice: true, target: 100, fixed: false,
    ar: 'أَسْتَغْفِرُ اللَّهَ', tr: 'Astaghfirullah', en: 'I seek Allah’s forgiveness',
    when: '100 times a day; 3 times after each prayer',
    virtue: 'The Prophet ﷺ sought Allah’s forgiveness a hundred times a day.',
    refs: [{ label: 'Sahih Muslim 2702', url: sunnah('muslim', 2702) }, { label: 'Sahih Muslim 591', url: sunnah('muslim', 591) }],
  },
  {
    id: 'astaghfirullahwaatubu', cat: 'istighfar', voice: true, target: 70, fixed: false,
    ar: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', tr: 'Astaghfirullaha wa atubu ilayh', en: 'I seek Allah’s forgiveness and turn to Him in repentance',
    when: 'Through the day',
    virtue: 'The Prophet ﷺ said he sought forgiveness and repented more than seventy times a day.',
    refs: [{ label: 'Sahih al-Bukhari 6307', url: sunnah('bukhari', 6307) }],
  },
  {
    id: 'rabbighfirli', cat: 'istighfar', voice: true, target: 100, fixed: true,
    ar: 'رَبِّ اغْفِرْ لِي وَتُبْ عَلَيَّ، إِنَّكَ أَنْتَ التَّوَّابُ الرَّحِيمُ', tr: "Rabbighfir li wa tub 'alayya, innaka antat-Tawwabur-Rahim",
    en: 'My Lord, forgive me and accept my repentance; You are the Accepter of repentance, the Most Merciful',
    when: 'In a sitting',
    virtue: 'The Companions counted the Prophet ﷺ saying it a hundred times in a single sitting.',
    refs: [{ label: 'Sunan Abi Dawud 1516', url: sunnah('abudawud', 1516) }],
  },
  {
    id: 'sayyidulistighfar', short: 'Sayyid al-Istighfar', cat: 'istighfar', voice: false, target: 1, fixed: true,
    ar: 'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَىٰ عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي، فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
    tr: "Allahumma anta rabbi la ilaha illa ant, khalaqtani wa ana 'abduk, wa ana 'ala 'ahdika wa wa'dika mastata't, a'udhu bika min sharri ma sana't, abu'u laka bini'matika 'alayya, wa abu'u laka bidhanbi faghfir li, fa innahu la yaghfirudh-dhunuba illa ant",
    en: 'The master supplication for forgiveness',
    when: 'Once in the morning and once in the evening',
    virtue: 'Whoever says it with conviction in the day and dies before evening (or at night and dies before morning) is among the people of Paradise.',
    refs: [{ label: 'Sahih al-Bukhari 6306', url: sunnah('bukhari', 6306) }],
  },

  // Salawat
  {
    id: 'salawat', short: 'Salawat', cat: 'salawat', voice: true, target: 10, fixed: false,
    ar: 'اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ', tr: "Allahumma salli 'ala Muhammad", en: 'O Allah, send blessings upon Muhammad',
    when: 'Any time, especially Fridays',
    virtue: 'Whoever sends one blessing on the Prophet ﷺ, Allah sends ten blessings on them.',
    refs: [{ label: 'Sahih Muslim 408', url: sunnah('muslim', 408) }],
  },
  {
    id: 'salawatibrahimiyyah', short: 'Salawat Ibrahimiyyah', cat: 'salawat', voice: false, target: 1, fixed: false,
    ar: 'اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ',
    tr: "Allahumma salli 'ala Muhammadin wa 'ala ali Muhammad, kama sallayta 'ala Ibrahima wa 'ala ali Ibrahim, innaka Hamidun Majid. Allahumma barik 'ala Muhammadin wa 'ala ali Muhammad, kama barakta 'ala Ibrahima wa 'ala ali Ibrahim, innaka Hamidun Majid",
    en: 'The Abrahamic salawat, as taught by the Prophet ﷺ',
    when: 'In the tashahhud and any time',
    virtue: 'The wording the Prophet ﷺ taught when asked how to send blessings on him.',
    refs: [{ label: 'Sahih al-Bukhari 3370', url: sunnah('bukhari', 3370) }],
  },

  // Ramadan
  {
    id: 'laylatulqadr', short: 'Laylat al-Qadr du‘a', cat: 'ramadan', voice: true, target: 33, fixed: false,
    ar: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي', tr: "Allahumma innaka 'afuwwun tuhibbul-'afwa fa'fu 'anni",
    en: 'O Allah, You are Pardoning and love to pardon, so pardon me',
    when: 'The last ten nights of Ramadan',
    virtue: 'Taught to Aishah when she asked what to say if she knew which night was Laylat al-Qadr.',
    refs: [{ label: "Jami' at-Tirmidhi 3513", url: sunnah('tirmidhi', 3513) }, { label: 'Sunan Ibn Majah 3850', url: sunnah('ibnmajah', 3850) }],
  },
  {
    id: 'iftar', cat: 'ramadan', voice: false, target: 1, fixed: true,
    ar: 'ذَهَبَ الظَّمَأُ، وَابْتَلَّتِ الْعُرُوقُ، وَثَبَتَ الْأَجْرُ إِنْ شَاءَ اللَّهُ', tr: "Dhahabaz-zama'u wabtallatil-'uruqu wa thabatal-ajru in sha' Allah",
    en: 'The thirst is gone, the veins are moistened, and the reward is certain, if Allah wills',
    when: 'On breaking the fast',
    virtue: 'What the Prophet ﷺ said when he broke his fast.',
    refs: [{ label: 'Sunan Abi Dawud 2357', url: sunnah('abudawud', 2357) }],
  },
  {
    id: 'witr', cat: 'ramadan', voice: true, target: 3, fixed: true,
    ar: 'سُبْحَانَ الْمَلِكِ الْقُدُّوسِ', tr: 'Subhanal-Malikil-Quddus', en: 'Glory be to the Sovereign, the Most Holy',
    when: 'After witr (three times, the third aloud)',
    virtue: 'Said by the Prophet ﷺ after finishing witr, raising his voice the third time.',
    refs: [{ label: "Sunan an-Nasa'i 1732", url: sunnah('nasai', 1732) }, { label: 'Sunan Abi Dawud 1430', url: sunnah('abudawud', 1430) }],
  },

  // After prayer
  {
    id: 'antassalam', cat: 'prayer', voice: false, target: 1, fixed: true,
    ar: 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ', tr: "Allahumma antas-Salam wa minkas-salam, tabarakta ya dhal-jalali wal-ikram",
    en: 'O Allah, You are Peace and from You is peace; blessed are You, Possessor of majesty and honour',
    when: 'Straight after the salam, after Astaghfirullah ×3',
    virtue: 'What the Prophet ﷺ said on finishing the prayer.',
    refs: [{ label: 'Sahih Muslim 591', url: sunnah('muslim', 591) }],
  },
  {
    id: 'ainni', cat: 'prayer', voice: false, target: 1, fixed: true,
    ar: 'اللَّهُمَّ أَعِنِّي عَلَىٰ ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ', tr: "Allahumma a'inni 'ala dhikrika wa shukrika wa husni 'ibadatik",
    en: 'O Allah, help me to remember You, thank You, and worship You well',
    when: 'At the end of every prayer',
    virtue: 'The Prophet ﷺ told Mu‘adh he loved him and advised him never to leave this after prayer.',
    refs: [{ label: 'Sunan Abi Dawud 1522', url: sunnah('abudawud', 1522) }],
  },

  // Protection
  {
    id: 'bismillahiladhi', cat: 'protection', voice: false, target: 3, fixed: true,
    ar: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ، وَهُوَ السَّمِيعُ الْعَلِيمُ',
    tr: "Bismillahil-ladhi la yadurru ma'as-mihi shay'un fil-ardi wa la fis-sama', wa huwas-Sami'ul-'Alim",
    en: 'In the name of Allah, with whose name nothing on earth or in heaven can cause harm; He is the All-Hearing, the All-Knowing',
    when: 'Three times morning and evening',
    virtue: 'Whoever says it three times will not be struck by sudden affliction until morning (or evening).',
    refs: [{ label: 'Sunan Abi Dawud 5088', url: sunnah('abudawud', 5088) }],
  },
  {
    id: 'audhubikalimat', cat: 'protection', voice: false, target: 3, fixed: false,
    ar: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ', tr: "A'udhu bikalimatillahit-tammati min sharri ma khalaq",
    en: 'I seek refuge in the perfect words of Allah from the evil of what He has created',
    when: 'When stopping somewhere, and in the evening',
    virtue: 'Whoever says it when stopping at a place, nothing will harm them until they leave it.',
    refs: [{ label: 'Sahih Muslim 2708', url: sunnah('muslim', 2708) }, { label: 'Sahih Muslim 2709', url: sunnah('muslim', 2709) }],
  },

  // Qur'anic du'a
  {
    id: 'dhunnun', cat: 'quran', voice: true, target: 33, fixed: false,
    ar: 'لَا إِلَٰهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ', tr: 'La ilaha illa anta subhanaka inni kuntu minaz-zalimin',
    en: 'There is no god but You; glory be to You; I have been among the wrongdoers',
    when: 'In hardship',
    virtue: 'The du‘a of Yunus (Dhun-Nun) in the belly of the whale; no Muslim calls with it except that he is answered.',
    refs: [{ label: "Qur'an 21:87", url: quran(21, 87) }, { label: "Jami' at-Tirmidhi 3505", url: sunnah('tirmidhi', 3505) }],
  },
  {
    id: 'hasbunallah', cat: 'quran', voice: true, target: 33, fixed: false,
    ar: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', tr: "Hasbunallahu wa ni'mal-wakil", en: 'Allah is sufficient for us, and He is the best Disposer of affairs',
    when: 'When afraid or under pressure',
    virtue: 'Said by Ibrahim when thrown into the fire, and by the Prophet ﷺ and his Companions when warned of an army.',
    refs: [{ label: "Qur'an 3:173", url: quran(3, 173) }, { label: 'Sahih al-Bukhari 4563', url: sunnah('bukhari', 4563) }],
  },
  {
    id: 'rabbanaatina', cat: 'quran', voice: false, target: 1, fixed: false,
    ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', tr: "Rabbana atina fid-dunya hasanatan wa fil-akhirati hasanatan wa qina 'adhaban-nar",
    en: 'Our Lord, give us good in this world and good in the Hereafter, and protect us from the punishment of the Fire',
    when: 'Any time',
    virtue: 'The supplication the Prophet ﷺ made most often.',
    refs: [{ label: "Qur'an 2:201", url: quran(2, 201) }, { label: 'Sahih al-Bukhari 6389', url: sunnah('bukhari', 6389) }],
  },
  {
    id: 'rabbanazalamna', cat: 'quran', voice: false, target: 1, fixed: false,
    ar: 'رَبَّنَا ظَلَمْنَا أَنْفُسَنَا وَإِنْ لَمْ تَغْفِرْ لَنَا وَتَرْحَمْنَا لَنَكُونَنَّ مِنَ الْخَاسِرِينَ', tr: 'Rabbana zalamna anfusana wa in lam taghfir lana wa tarhamna lanakunanna minal-khasirin',
    en: 'Our Lord, we have wronged ourselves; if You do not forgive us and have mercy on us, we will surely be among the losers',
    when: 'When seeking forgiveness',
    virtue: 'The du‘a of Adam and Hawwa, taught to them by Allah.',
    refs: [{ label: "Qur'an 7:23", url: quran(7, 23) }],
  },
];

// Guided sequences: when one step reaches its target the next begins automatically.
export const ROUTINES = [
  {
    id: 'afterprayer', name: 'Tasbih after prayer', desc: 'SubhanAllah 33 · Alhamdulillah 33 · Allahu Akbar 33 · then La ilaha illallahu wahdahu… once',
    steps: [{ id: 'subhanallah', target: 33 }, { id: 'alhamdulillah', target: 33 }, { id: 'allahuakbar', target: 33 }, { id: 'tahlil100', target: 1 }],
    ref: { label: 'Sahih Muslim 597', url: sunnah('muslim', 597) },
  },
  {
    id: 'beforesleep', name: 'Tasbih before sleep', desc: 'SubhanAllah 33 · Alhamdulillah 33 · Allahu Akbar 34',
    steps: [{ id: 'subhanallah', target: 33 }, { id: 'alhamdulillah', target: 33 }, { id: 'allahuakbar', target: 34 }],
    ref: { label: 'Sahih al-Bukhari 3705', url: sunnah('bukhari', 3705) },
  },
];

export const byId = Object.fromEntries(DHIKR.map((d) => [d.id, d]));
export const getDhikr = (id) => byId[id] || null;
export const shortName = (d) => (d ? d.short || d.tr : '');

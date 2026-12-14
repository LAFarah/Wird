# Wird
An app that counts dhikr/tasbih handsfree.

*(The app currently runs under the working name **Tasbih**.)*

An installable web app (PWA) that listens while you cook, clean, drive or work and counts your dhikr. One codebase runs on iPhone and Android. **All voice processing happens on the phone. Audio is never recorded or uploaded.**

**Team:** Liban ([@LAFarah](https://github.com/LAFarah)) and Daran. Built for a Ramadan productivity hackathon over several iterations, and tested with more than 10 family members and friends.

**How it works in a sentence:** each user teaches Wird their own voice in a 20-second setup (say the dhikr five times, then a few other phrases so it learns what *not* to count). Every phrase it hears must match their samples, and sound clearly closer to the dhikr than to anything else, before it's counted. Any pace, on the phone, no audio kept.

**Why Ramadan.** Ramadan is the one month of the year when almost every Muslim is trying to do more dhikr, and the verse that prescribes the fast ends with the command to glorify Allah (Qur'an 2:185). It is also when the days are fullest: working while fasting, cooking for iftar, getting up for suhoor, looking after family. Counting on your fingers or a tasbih means stopping what your hands are doing. This app keeps the count while you carry on. Its glossary has a Ramadan section, including the du'a for the last ten nights (Tirmidhi 3513).

**Why the count matters.** The app is built around the sahih hadith of the hundred. The Prophet ﷺ said that whoever says *Lā ilāha illā Allāh, waḥdahu lā sharīka lah, lahul-mulku wa lahul-ḥamd, wa huwa ʿalā kulli shayʾin qadīr* a hundred times in a day gets the reward of freeing ten slaves, has a hundred good deeds written and a hundred sins erased, and is protected from Shayṭān until evening (Bukhari 3293, Muslim 2691). Whoever says *SubḥānAllāhi wa biḥamdih* a hundred times a day is forgiven their sins, even if they are like the foam of the sea (Bukhari 6405). The Prophet ﷺ himself sought Allah's forgiveness a hundred times a day (Muslim 2702). The reward is tied to a number, so keeping an accurate count matters, in Ramadan and every other month.

---

## 1. Run it on Replit (5 minutes)

1. Go to replit.com → **Create App** → **Import code / Upload folder** (or create a blank Python Repl and drag in the contents of this folder, keeping `.replit` at the top level).
2. Press **Run**. `server.py` serves the `public/` folder on port 8000.
3. **Open the preview in a new tab** with the ↗ icon. The microphone is blocked inside Replit's embedded preview pane, but works in a full tab.

## 2. Publish (launch)

1. In Replit open **Publishing** → choose **Static**.
2. Set **Public directory** to `public` (already set in `.replit`) and leave the build command empty.
3. Pick a subdomain, e.g. `tasbih`, then **Publish**. You get `https://tasbih.replit.app`.
4. That link is the product. Share it, put it on a QR code, post it.

HTTPS is required for the microphone, and Replit provides it automatically.

## 3. Install on phones

- **iPhone (Safari):** open the link → Share → **Add to Home Screen** → open Tasbih from the icon.
- **Android (Chrome):** open the link → ⋮ → **Install app**, or use the in-app Settings → Install.

### Platform notes
| | iPhone | Android |
|---|---|---|
| Voice counting | ✅ (Safari 14.5+) | ✅ (Chrome) |
| Keeps listening with screen locked | ❌ iOS pauses the mic. The app keeps the screen awake (Wake Lock) and resumes when reopened | Usually ✅ while the tab is open |
| Vibration at targets | Limited (iOS 18+ switch haptic); a soft chime is the main signal | ✅ |
| Install prompt | Manual (Share → Add to Home Screen) | One-tap |

These differences live in one file, `public/js/platform/platform.js`, the platform adapter. Wrapping the app natively later (see the roadmap) means swapping that file for native plugins.

---

## 4. How it's built

```
public/
  index.html, css/app.css     UI (design kit: cream, olive/emerald, maroon, 8-point star geometry)
  js/core/                    platform-agnostic core — runs in browser AND Node
    features.js               resampling → 16 kHz, noise-robust MFCC features
    level.js                  adaptive noise floor, speech bursts, pause-based counting
    spotter.js                voice match: streaming subsequence DTW (SPRING) per template
    calibration.js            learns pace, pauses, loudness + voice templates from 5 reps
    engine.js                 VoiceEngine: audio in → count events out
    glossary.js               27 sourced dhikr + 2 guided routines
    store.js                  sessions, rounds, daily totals, backup (localStorage)
  js/audio/                   microphone + AudioWorklet capture
  js/platform/platform.js     iOS/Android differences (haptics, chime, wake lock, install)
  js/ui/                      sheets: glossary picker, calibration, settings, history, onboarding
tools/
  eval.mjs                    accuracy harness (runs the real engine on WAV files)
  make_synthetic.py           synthetic test recordings (espeak-ng)
  run-tests.mjs               unit tests
server.py                     dev server (Python)
```

No build step and no dependencies: plain ES modules.

### How counting works
Voice counting **only counts the dhikr that is selected, said in the user's voice.** Nothing else is ever counted: other dhikr, talking, look-alike words (*Allah*, *bismillah*, *alhamdu*…) and household noise are all ignored.
- **One-time setup per dhikr, about 20 s, in two steps:** (1) say it 5 times; (2) say three other short phrases (e.g. Alhamdulillah, Allahu Akbar, Bismillah) and a normal sentence. Step 2 gives the app examples of what NOT to count, in the user's own voice, room and phone. If you press Start on a dhikr that isn't set up yet, the setup opens first. There is no "count any sound" mode.
- **Second opinion on every match:** a phrase is only counted if it is clearly closer to the user's samples than to their "not this" examples (ratio under 0.7 / 0.8 / 0.9 for Strict / Balanced / Relaxed).
- **−1 teaches it:** tapping −1 right after a wrong count offers "Never count that sound", which adds it to the "not this" examples. A guard refuses if the sound was clearly a real repetition.
- **Show match scores** (Settings) displays each phrase's match score and "vs-not" ratio, for testing.
- **Matching:** each phrase heard is compared against your own samples (streaming DTW). It counts phrases run together with no pauses and phrases with an internal pause (*lā ilāha | illallāh*), and can tell calibrated dhikr apart (**Auto-detect**).
- **Personal rejection boundary:** at setup the app makes "wrong word" decoys from your own samples (reversed and reshuffled: same sounds, wrong order) and keeps its acceptance threshold below them.
- **No pace or rhythm limits (v0.4):** dhikr can be said fast, slow, drawn out, run together or with pauses. Holding a sound longer costs half as much in matching, and a phrase may last anywhere from ~2.5× shorter to ~2.5× longer than the setup samples. Tested: 2× slower, 2× faster and randomly mixed speeds all counted 100%, with zero false counts.
- **Dhikr that start the same way (v0.5):** *SubhanAllahi wa bihamdihi* begins with *SubhanAllah*. When both are set up, the app waits a moment after "SubhanAllah" to hear whether the longer phrase follows, then counts the one actually said. Tested: 33/33 *SubhanAllahi wa bihamdihi* counted with SubhanAllah also set up (before this fix: 0/33, all heard as SubhanAllah); plain SubhanAllah unaffected; auto-detect tells them apart 15/15. If only the shorter dhikr is set up, a longer phrase that starts with it counts as the shorter one, so set up both.
- **Background noise (v0.5):** when the voice stands much less far above the background than it did at setup, the match threshold widens by up to 30%, but anything let in only by that allowance must pass a stricter "not this" check (ratio under 0.6). In loud noise (12 dB SNR) the share of reps counted rose from 51% to 86% across six dhikr, with no extra wrong counts.
- **Bad samples are caught:** one odd setup sample (a cough, a different word) is dropped automatically; two or more and it asks you to try again.
- **Whispering:** add whisper samples during setup. Each sample has its own threshold, so normal-voice and whisper samples coexist.
- **Honest feedback:** if it keeps hearing speech that doesn't match, it says so and offers to add samples or recalibrate.

### Accuracy so far (synthetic voices, 3 speakers × 7 scenarios)
Mean counting error in voice-match mode after calibration:

| clear pauses | run together | noisy (12 dB SNR) | *lā ilāha illallāh* | chatter mixed in | 33/33/34 auto-detect | whisper (+whisper samples) |
|---|---|---|---|---|---|---|
| 0% | 0% | 13% | 0% | 0% | 0% | 0% |

**Stress test (v0.3):** simulating a person for whom the built-in thresholds are 2.5× too loose, false counts fall from 892 to 140 with the contrast step and to 14 after tapping −1 → "Never count that sound" twice per kind of sound, with all 225 real reps still counted.

**"Only the selected dhikr" test** (`node tools/eval_strict.mjs`, each dhikr calibrated on its own): 225/225 correct reps counted, and **0 false counts** from 900 reps of the *other* dhikr, chatter, look-alike Arabic phrases and household noise. Speeding up by 45% vs. the setup samples still counted 15/15.

In end-to-end browser tests with fake-mic audio, calibrating through the UI and then counting gave 12/12 with chatter ignored, and auto-detect gave 8/8/8.

⚠️ **Synthetic speech is far more uniform than people.** These numbers prove the logic works, not that real-world accuracy is this good. Measure on real voices (next section) before claiming accuracy publicly.

## 5. Testing
```bash
npm test                                   # unit tests (store, routines, DSP)
python3 tools/make_synthetic.py test-data/synthetic   # needs espeak-ng + numpy
python3 tools/make_negatives.py test-data/synthetic     # things that must NOT be counted
npm run eval -- --suite test-data/synthetic
node tools/eval_strict.mjs test-data/synthetic          # only-the-selected-dhikr test
python3 tools/make_overlap.py test-data/overlap        # dhikr that start the same way + loud noise
node tools/eval_overlap.mjs test-data/overlap test-data/synthetic
```
**Measure real accuracy (do this before Sunday):** each teammate records two files on their phone, converted to WAV (`ffmpeg -i in.m4a -ac 1 out.wav`):
1. `calib.wav`: SubhanAllah 5 times with small pauses.
2. `real.wav`: 33 times at natural speed, ideally with some background noise and a sentence or two of talking.

```bash
node tools/eval.mjs --calib subhanallah=calib.wav:5 --test real.wav --expect subhanallah=33
```

## 6. Glossary
27 entries across 7 categories (tasbih & praise, istighfar, salawat, Ramadan, after prayer, protection, Qur'anic du'a), plus two routines (after prayer 33/33/33+1, Muslim 597; before sleep 33/33/34, Bukhari 3705). Each entry links to sunnah.com or quran.com. **Have someone with knowledge review it before a public launch.** To add entries, append to `DHIKR` in `public/js/core/glossary.js`.

## 7. Roadmap after the hackathon
1. **Real-voice dataset:** with consent, collect calibration samples across accents (Somali, Arab, South Asian, converts) to tune thresholds and later train a small on-device keyword model.
2. **Native apps:** wrap the same code with Capacitor for the App Store and Play Store, adding background listening with the screen locked, native haptics, and a lock-screen counter. Google Play needs 12 testers for 14 days on a new personal account, so start that clock early.
3. **Accounts and sync** (optional, e.g. Supabase): sync totals only. Voice profiles stay on the device.
4. **Ramadan features:** last-ten-nights mode, daily goals, family/group challenges, Hisnul Muslim coverage.

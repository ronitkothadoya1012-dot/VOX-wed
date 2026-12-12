export type VoiceCategory = 'Feminine' | 'Masculine' | 'Neutral & Distinctive';

export interface StudioVoice {
  name: string;
  category: VoiceCategory;
  characteristics: string;
  featured?: boolean;
  sampleLine: string;
}

export interface StudioLanguage {
  label: string;
  code: string | null;
}

export const FEATURED_VOICE_NAMES = [
  'Kore',
  'Zephyr',
  'Charon',
  'Aoede',
  'Puck',
  'Schedar',
] as const;

export const STUDIO_VOICES: StudioVoice[] = [
  // Feminine (13)
  {
    name: 'Kore',
    category: 'Feminine',
    characteristics: 'Firm, balanced, studio-clear',
    featured: true,
    sampleLine: 'Hello, I am Kore. Clear, balanced studio speech tailored for your script.',
  },
  {
    name: 'Aoede',
    category: 'Feminine',
    characteristics: 'Breezy, warm, effortless',
    featured: true,
    sampleLine: 'Hi there, I am Aoede. Warm and effortless delivery for stories and conversation.',
  },
  {
    name: 'Leda',
    category: 'Feminine',
    characteristics: 'Youthful, crisp, articulate',
    sampleLine: 'Hello, I am Leda. Crisp and articulate narration with bright studio presence.',
  },
  {
    name: 'Callirrhoe',
    category: 'Feminine',
    characteristics: 'Easy-going, relaxed, approachable',
    sampleLine: 'Hey, I am Callirrhoe. Relaxed, approachable speech that feels right at home.',
  },
  {
    name: 'Autonoe',
    category: 'Feminine',
    characteristics: 'Bright, polished, confident',
    sampleLine: 'Hello, I am Autonoe. Polished and confident voice work for modern presentations.',
  },
  {
    name: 'Despina',
    category: 'Feminine',
    characteristics: 'Smooth, melodic, composed',
    sampleLine: 'Greetings, I am Despina. Smooth, melodic pacing with calm studio composure.',
  },
  {
    name: 'Erinome',
    category: 'Feminine',
    characteristics: 'Clear, precise, poised',
    sampleLine: 'Hello, I am Erinome. Precise and poised delivery when every word matters.',
  },
  {
    name: 'Laomedeia',
    category: 'Feminine',
    characteristics: 'Upbeat, lively, engaging',
    sampleLine: 'Hi, I am Laomedeia. Upbeat and engaging energy to bring your ideas to life.',
  },
  {
    name: 'Achernar',
    category: 'Feminine',
    characteristics: 'Soft, soothing, delicate',
    sampleLine: 'Hello, I am Achernar. Soft, soothing tones crafted for calm and gentle listening.',
  },
  {
    name: 'Gacrux',
    category: 'Feminine',
    characteristics: 'Mature, grounded, authoritative',
    sampleLine: 'Hello, I am Gacrux. Grounded, authoritative narration with lasting presence.',
  },
  {
    name: 'Pulcherrima',
    category: 'Feminine',
    characteristics: 'Forward, vibrant, expressive',
    sampleLine: 'Hi, I am Pulcherrima. Vibrant and expressive speech built to capture attention.',
  },
  {
    name: 'Vindemiatrix',
    category: 'Feminine',
    characteristics: 'Gentle, unhurried, comforting',
    sampleLine: 'Hello, I am Vindemiatrix. Gentle, unhurried warmth for reflective storytelling.',
  },
  {
    name: 'Sulafat',
    category: 'Feminine',
    characteristics: 'Warm, welcoming, empathetic',
    sampleLine: 'Welcome, I am Sulafat. Warm and empathetic delivery designed for genuine connection.',
  },

  // Masculine (11)
  {
    name: 'Puck',
    category: 'Masculine',
    characteristics: 'Upbeat, spirited, conversational',
    featured: true,
    sampleLine: 'Hey, I am Puck. Spirited, conversational energy that keeps listeners hooked.',
  },
  {
    name: 'Charon',
    category: 'Masculine',
    characteristics: 'Informative, resonant, composed',
    featured: true,
    sampleLine: 'Hello, I am Charon. Resonant, composed speech suited for documentaries and briefings.',
  },
  {
    name: 'Fenrir',
    category: 'Masculine',
    characteristics: 'Excitable, bold, dynamic',
    sampleLine: 'Hey there, I am Fenrir. Bold, dynamic presence with punchy studio momentum.',
  },
  {
    name: 'Orus',
    category: 'Masculine',
    characteristics: 'Firm, direct, commanding',
    sampleLine: 'Hello, I am Orus. Direct, commanding delivery with crisp vocal authority.',
  },
  {
    name: 'Iapetus',
    category: 'Masculine',
    characteristics: 'Clear, crisp, articulate',
    sampleLine: 'Hello, I am Iapetus. Clear, articulate narration for tutorials and technical guides.',
  },
  {
    name: 'Algieba',
    category: 'Masculine',
    characteristics: 'Smooth, rich, velvety',
    sampleLine: 'Good evening, I am Algieba. Rich, velvety studio sound with effortless depth.',
  },
  {
    name: 'Rasalgethi',
    category: 'Masculine',
    characteristics: 'Informative, measured, thoughtful',
    sampleLine: 'Hello, I am Rasalgethi. Measured, thoughtful delivery for deep-dive commentary.',
  },
  {
    name: 'Alnilam',
    category: 'Masculine',
    characteristics: 'Firm, confident, broadcast-ready',
    sampleLine: 'Hello, I am Alnilam. Confident, broadcast-ready clarity for headlines and announcements.',
  },
  {
    name: 'Achird',
    category: 'Masculine',
    characteristics: 'Friendly, approachable, sincere',
    sampleLine: 'Hi, I am Achird. Friendly, sincere narration that speaks directly to your audience.',
  },
  {
    name: 'Sadaltager',
    category: 'Masculine',
    characteristics: 'Knowledgeable, calm, instructive',
    sampleLine: 'Hello, I am Sadaltager. Calm, instructive guidance made for learning and insight.',
  },
  {
    name: 'Sadachbia',
    category: 'Masculine',
    characteristics: 'Lively, animated, bright',
    sampleLine: 'Hi there, I am Sadachbia. Lively, animated cadence full of studio brightness.',
  },

  // Neutral & Distinctive (6)
  {
    name: 'Zephyr',
    category: 'Neutral & Distinctive',
    characteristics: 'Bright, airy, versatile',
    featured: true,
    sampleLine: 'Hello, I am Zephyr. Bright, airy, and versatile across any script or genre.',
  },
  {
    name: 'Schedar',
    category: 'Neutral & Distinctive',
    characteristics: 'Even, neutral, documentary',
    featured: true,
    sampleLine: 'Hello, I am Schedar. Even, neutral pacing tailored for clear documentary storytelling.',
  },
  {
    name: 'Umbriel',
    category: 'Neutral & Distinctive',
    characteristics: 'Easy-going, mellow, understated',
    sampleLine: 'Hey, I am Umbriel. Mellow, understated speech with relaxed studio poise.',
  },
  {
    name: 'Enceladus',
    category: 'Neutral & Distinctive',
    characteristics: 'Breathy, intimate, atmospheric',
    sampleLine: 'Hello, I am Enceladus. Intimate, atmospheric delivery with delicate texture.',
  },
  {
    name: 'Algenib',
    category: 'Neutral & Distinctive',
    characteristics: 'Gravelly, textured, dramatic',
    sampleLine: 'Hello, I am Algenib. Gravelly, textured character built for dramatic narration.',
  },
  {
    name: 'Zubenelgenubi',
    category: 'Neutral & Distinctive',
    characteristics: 'Casual, unscripted, natural',
    sampleLine: 'Hey, I am Zubenelgenubi. Casual, unscripted rhythm that sounds completely natural.',
  },
];

export const STUDIO_LANGUAGES: StudioLanguage[] = [
  { label: 'Auto-detect', code: null },
  { label: 'English (US)', code: 'en-US' },
  { label: 'English (India)', code: 'en-IN' },
  { label: 'English (UK)', code: 'en-GB' },
  { label: 'Hindi (हिन्दी)', code: 'hi-IN' },
  { label: 'Marathi (मराठी)', code: 'mr-IN' },
  { label: 'Bengali (বাংলা)', code: 'bn-IN' },
  { label: 'Tamil (தமிழ்)', code: 'ta-IN' },
  { label: 'Telugu (తెలుగు)', code: 'te-IN' },
  { label: 'Spanish (Español)', code: 'es-ES' },
  { label: 'French (Français)', code: 'fr-FR' },
  { label: 'German (Deutsch)', code: 'de-DE' },
  { label: 'Portuguese (Brazil)', code: 'pt-BR' },
  { label: 'Italian (Italiano)', code: 'it-IT' },
  { label: 'Japanese (日本語)', code: 'ja-JP' },
  { label: 'Korean (한국어)', code: 'ko-KR' },
  { label: 'Arabic (العربية)', code: 'ar-XA' },
];

export const DEFAULT_SPEAKING_STYLE = 'Natural and conversational';

export const SPEAKING_STYLE_PRESETS = [
  'Natural and conversational',
  'Professional narration',
  'Calm and gentle',
  'Energetic',
  'Storytelling',
  'News presenter',
  'Friendly and expressive',
] as const;

export type SpeakingStylePreset = (typeof SPEAKING_STYLE_PRESETS)[number];

export const SAMPLE_SCRIPTS = [
  {
    label: 'Studio Intro (EN)',
    languageCode: null,
    text: `Welcome to VOX Studio Speech. Every pause, inflection, and breath is sculpted for studio clarity—whether you're recording a podcast intro, narrating a documentary, or bringing multilingual scripts to life.`,
  },
  {
    label: 'Hindi (हिन्दी)',
    languageCode: 'hi-IN',
    text: `नमस्ते! वॉक्स स्टूडियो स्पीच में आपका स्वागत है। अब आप किसी भी हिंदी या बहुभाषी स्क्रिप्ट को स्पष्ट, स्वाभाविक और स्टूडियो-स्तरीय आवाज़ में बदल सकते हैं।`,
  },
  {
    label: 'Marathi (मराठी)',
    languageCode: 'mr-IN',
    text: `नमस्कार! वॉक्स स्टुडिओ स्पीचमध्ये आपले स्वागत आहे. कथाकथन, बातम्या किंवा सादरीकरणासाठी स्पष्ट आणि नैसर्गिक आवाजात तुमची स्क्रिप्ट सहज तयार करा.`,
  },
];

export function getVoiceByName(name: string): StudioVoice {
  return STUDIO_VOICES.find((v) => v.name === name) ?? STUDIO_VOICES[0];
}

export function getLanguageByCode(code: string | null): StudioLanguage {
  return STUDIO_LANGUAGES.find((l) => l.code === code) ?? STUDIO_LANGUAGES[0];
}

/**
 * Prompt framing rule:
 * When "Natural and conversational" is selected with no custom style, send the raw transcript unchanged.
 * Otherwise, prepend a concise director's instruction instructing the model to deliver the transcript
 * verbatim in that speaking style and speak only the transcript words.
 */
export function buildFramedPrompt(
  transcriptChunk: string,
  presetStyle: string,
  customStyle: string
): { text: string; styleInstruction: string | null; displayStyle: string } {
  const trimmedCustom = customStyle.trim();
  const isDefaultPreset = presetStyle === DEFAULT_SPEAKING_STYLE;

  if (isDefaultPreset && !trimmedCustom) {
    return {
      text: transcriptChunk,
      styleInstruction: null,
      displayStyle: DEFAULT_SPEAKING_STYLE,
    };
  }

  const effectiveStyle = trimmedCustom
    ? isDefaultPreset
      ? trimmedCustom
      : `${presetStyle}, ${trimmedCustom}`
    : presetStyle;

  const framedText = `Deliver the following transcript verbatim in a ${effectiveStyle} speaking style. Speak only the transcript words and do not add commentary:\n\n${transcriptChunk}`;

  return {
    text: framedText,
    styleInstruction: effectiveStyle,
    displayStyle: trimmedCustom || presetStyle,
  };
}

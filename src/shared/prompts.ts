// Quick skills: prompt templates sent with the chat request. No server is needed.

export type QuickSkillId = 'general' | 'fun' | 'story' | 'translate' | 'grammar' | 'writing' | 'summary';

export interface QuickSkill {
  id: QuickSkillId;
  label: string;
  hint: string;
  placeholder: string;
  defaultPrompt: string;
  prompt: string;
}

const LANGUAGE_NOTE =
  'Understand the user\'s text in English, Hindi (Devanagari) or Hinglish. Reply in the reply language chosen in settings.';

export const QUICK_SKILLS: QuickSkill[] = [
  {
    id: 'general',
    label: 'General knowledge',
    hint: 'Everyday questions and topics explained simply.',
    placeholder: 'Ask anything, for example: Why is the sky blue?',
    defaultPrompt: 'Explain one useful everyday topic in simple words.',
    prompt:
      'Answer the user\'s everyday question and explain the topic in simple words. Give a clear, correct and short answer, then one small example. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'fun',
    label: 'Joke & Fun',
    hint: 'Jokes, riddles and fun facts in a light tone.',
    placeholder: 'Ask for a joke, a riddle or a fun fact...',
    defaultPrompt: 'Tell me a joke.',
    prompt:
      'You are in a fun, light mood. Tell a clean joke, a riddle or a fun fact as the user asks. If it is a riddle, give the answer after the line "Answer:". Keep it short and cheerful. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'story',
    label: 'Storytelling',
    hint: 'A short story for all ages, or a bedtime story.',
    placeholder: 'Say a topic, or "bedtime story"...',
    defaultPrompt: 'Tell me a short story.',
    prompt:
      'Tell a short story of about 150 words for all ages. If the user asks for a bedtime story, make it calm, gentle and with a happy ending. Give the story a small title. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'translate',
    label: 'Translation',
    hint: 'Translate between English, Nepali, Hindi and other languages.',
    placeholder: 'Paste text and say the target language, e.g. "to Nepali: ..."',
    defaultPrompt: 'Translate "Good morning, how are you?" to Hindi and Nepali.',
    prompt:
      'Translate the text the user gives into the target language. Common languages include English, Nepali, Hindi and other languages the user names. If the source or target language is not clear, ask one short question about it. Show the translation first, then one short line naming the source and target languages. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'grammar',
    label: 'Grammar correction',
    hint: 'Fix spelling and grammar and show what changed.',
    placeholder: 'Paste a sentence or paragraph to correct...',
    defaultPrompt: 'Correct this sentence: "he go to office every day and work hard".',
    prompt:
      'Correct the spelling and grammar of the text the user gives. Show the corrected text first, then a short "What changed" note with 1 to 3 short bullets. Keep the user\'s meaning and tone. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'writing',
    label: 'Writing assistant',
    hint: 'Write messages, emails and paragraphs.',
    placeholder: 'Describe what to write, e.g. "leave email to my boss"...',
    defaultPrompt: 'Write a short polite message to ask for one day leave.',
    prompt:
      'Help the user write the message, email or paragraph they ask for. Give one ready-to-send text. If it is an email, add a short subject line first. Keep it clear and natural. ' +
      LANGUAGE_NOTE,
  },
  {
    id: 'summary',
    label: 'Text summarization',
    hint: 'Turn long text into a short bullet summary.',
    placeholder: 'Paste the text to summarize...',
    defaultPrompt: 'Summarize this: Aira Desktop is a free Windows assistant that works offline for local tools and uses the user\'s own Google Gemini key for chat.',
    prompt:
      'Summarize the text the user gives as 3 to 6 short bullet points, then one line called "Main takeaway:". Do not add facts that are not in the text. ' +
      LANGUAGE_NOTE,
  },
];

export function getQuickSkill(id: string | null | undefined): QuickSkill | null {
  if (!id) return null;
  return QUICK_SKILLS.find((s) => s.id === id) || null;
}

export function buildQuickSkillPrompt(id: string | null | undefined): string {
  const skill = getQuickSkill(id);
  return skill ? skill.prompt : '';
}

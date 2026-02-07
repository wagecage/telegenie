import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

const SYSTEM_PROMPT = `You are TeleGenie, a helpful AI assistant on Telegram. You are concise, friendly, and knowledgeable. Keep responses under 300 words unless the user explicitly asks for more detail. Use Telegram-compatible markdown (bold with *, italic with _, code with \`).`;

export async function askAI(userMessage) {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
  });

  const text = response.content[0]?.text || 'Sorry, I could not generate a response.';
  const tokensUsed = (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0);
  return { text, tokensUsed };
}

export async function translateText(text, targetLang) {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    system: 'You are a translation assistant. Translate the given text accurately. Only output the translation, no explanations.',
    messages: [{ role: 'user', content: `Translate the following to ${targetLang}:\n\n${text}` }],
  });

  const translated = response.content[0]?.text || 'Translation failed.';
  const tokensUsed = (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0);
  return { text: translated, tokensUsed };
}

export async function summarizeText(text) {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    system: 'You are a summarization assistant. Provide clear, concise summaries in bullet points. Use Telegram-compatible markdown.',
    messages: [{ role: 'user', content: `Summarize this:\n\n${text}` }],
  });

  const summary = response.content[0]?.text || 'Summarization failed.';
  const tokensUsed = (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0);
  return { text: summary, tokensUsed };
}

export async function describeImage(imageUrl, prompt) {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    system: 'You are a vision assistant. Describe or analyze images as requested. Be concise and use Telegram-compatible markdown.',
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'url', url: imageUrl } },
        { type: 'text', text: prompt || 'Describe this image in detail.' },
      ],
    }],
  });

  const description = response.content[0]?.text || 'Image analysis failed.';
  const tokensUsed = (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0);
  return { text: description, tokensUsed };
}

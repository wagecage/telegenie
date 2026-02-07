import 'dotenv/config';
import { Bot, InlineKeyboard } from 'grammy';
import {
  ensureUser,
  canUseForFree,
  hasPaidCredits,
  recordQuery,
  recordPayment,
  getUserInfo,
  getFreeUsageRemaining,
  getBotStats,
} from './db.js';
import { askAI, translateText, summarizeText, describeImage } from './ai.js';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN is required. Get one from @BotFather.');
  process.exit(1);
}

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
if (!ANTHROPIC_KEY) {
  console.error('ANTHROPIC_API_KEY is required. Get one from console.anthropic.com.');
  process.exit(1);
}

const FREE_DAILY_LIMIT = parseInt(process.env.FREE_DAILY_LIMIT || '5', 10);
const STARS_PER_PACK = parseInt(process.env.STARS_PER_PACK || '50', 10);
const QUERIES_PER_PACK = parseInt(process.env.QUERIES_PER_PACK || '25', 10);

const bot = new Bot(BOT_TOKEN);

// --- Middleware: ensure user exists ---
bot.use(async (ctx, next) => {
  if (ctx.from) {
    ensureUser(ctx);
  }
  await next();
});

// --- Check if user can query (free or paid) ---
function checkQuota(ctx) {
  const telegramId = ctx.from.id;
  if (canUseForFree(telegramId, FREE_DAILY_LIMIT)) {
    return { allowed: true, paid: false };
  }
  if (hasPaidCredits(telegramId)) {
    return { allowed: true, paid: true };
  }
  return { allowed: false, paid: false };
}

async function sendQuotaExceeded(ctx) {
  const remaining = getFreeUsageRemaining(ctx.from.id, FREE_DAILY_LIMIT);
  await ctx.reply(
    `*You've used all ${FREE_DAILY_LIMIT} free queries today!* 🌟\n\n` +
    `Get *${QUERIES_PER_PACK} more queries* for just *${STARS_PER_PACK} Stars* ⭐\n\n` +
    `Use /buy to purchase a query pack.`,
    { parse_mode: 'Markdown' }
  );
}

// --- Commands ---

bot.command('start', async (ctx) => {
  await ctx.reply(
    `*Welcome to TeleGenie!* 🧞‍♂️\n\n` +
    `I'm your AI assistant powered by Claude. Here's what I can do:\n\n` +
    `🤖 /ask — Ask me anything\n` +
    `🌐 /translate — Translate text to any language\n` +
    `📝 /summarize — Summarize long text\n` +
    `🖼 /image — Analyze an image (reply to a photo)\n\n` +
    `*Free tier:* ${FREE_DAILY_LIMIT} queries per day\n` +
    `*Need more?* /buy a query pack for ${STARS_PER_PACK} Stars ⭐\n\n` +
    `Use /help for more details.`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('help', async (ctx) => {
  await ctx.reply(
    `*TeleGenie Commands* 🧞‍♂️\n\n` +
    `🤖 \`/ask [question]\` — Ask anything\n` +
    `🌐 \`/translate [lang] [text]\` — Translate text\n` +
    `📝 \`/summarize [text]\` — Summarize text\n` +
    `🖼 \`/image [prompt]\` — Analyze a photo (reply to one)\n` +
    `💰 /buy — Purchase query pack\n` +
    `📊 /status — Check your usage\n\n` +
    `*Examples:*\n` +
    `\`/ask What is quantum computing?\`\n` +
    `\`/translate Spanish Hello, how are you?\`\n` +
    `\`/summarize [paste long text]\`\n\n` +
    `Free: ${FREE_DAILY_LIMIT}/day | Pack: ${QUERIES_PER_PACK} queries for ${STARS_PER_PACK} ⭐`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('status', async (ctx) => {
  const user = getUserInfo(ctx.from.id);
  const freeRemaining = getFreeUsageRemaining(ctx.from.id, FREE_DAILY_LIMIT);

  await ctx.reply(
    `*Your Status* 📊\n\n` +
    `Free queries remaining: *${freeRemaining}/${FREE_DAILY_LIMIT}*\n` +
    `Paid credits: *${user?.paid_credits || 0}*\n` +
    `Total queries: *${user?.total_queries || 0}*\n` +
    `Stars spent: *${user?.total_stars_spent || 0}* ⭐`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('buy', async (ctx) => {
  await ctx.replyWithInvoice(
    `${QUERIES_PER_PACK} AI Query Pack`,
    `Get ${QUERIES_PER_PACK} AI-powered queries. Use them for /ask, /translate, /summarize, or /image analysis.`,
    '{}', // payload
    'XTR', // currency: Telegram Stars
    [{ label: `${QUERIES_PER_PACK} Queries`, amount: STARS_PER_PACK }],
  );
});

// Handle pre-checkout query (must answer within 10 seconds)
bot.on('pre_checkout_query', async (ctx) => {
  await ctx.answerPreCheckoutQuery(true);
});

// Handle successful payment
bot.on('message:successful_payment', async (ctx) => {
  const payment = ctx.message.successful_payment;
  const telegramId = ctx.from.id;

  recordPayment(
    telegramId,
    payment.total_amount,
    QUERIES_PER_PACK,
    payment.telegram_payment_charge_id,
    payment.provider_payment_charge_id
  );

  const user = getUserInfo(telegramId);
  await ctx.reply(
    `*Payment successful!* 🎉\n\n` +
    `+${QUERIES_PER_PACK} queries added to your account.\n` +
    `Total credits: *${user.paid_credits}*\n\n` +
    `Use /ask, /translate, /summarize, or /image to spend them!`,
    { parse_mode: 'Markdown' }
  );
});

// --- /ask command ---
bot.command('ask', async (ctx) => {
  const question = ctx.match?.trim();
  if (!question) {
    return ctx.reply('Usage: `/ask [your question]`\nExample: `/ask What is dark matter?`', { parse_mode: 'Markdown' });
  }

  const quota = checkQuota(ctx);
  if (!quota.allowed) return sendQuotaExceeded(ctx);

  await ctx.replyWithChatAction('typing');

  try {
    const { text, tokensUsed } = await askAI(question);
    recordQuery(ctx.from.id, 'ask', tokensUsed, quota.paid);
    await ctx.reply(text, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('AI error:', err.message);
    await ctx.reply('Sorry, something went wrong. Please try again.');
  }
});

// --- /translate command ---
bot.command('translate', async (ctx) => {
  const input = ctx.match?.trim();
  if (!input) {
    return ctx.reply('Usage: `/translate [language] [text]`\nExample: `/translate Spanish Hello world`', { parse_mode: 'Markdown' });
  }

  const spaceIdx = input.indexOf(' ');
  if (spaceIdx === -1) {
    return ctx.reply('Please provide both a language and text.\nExample: `/translate French I love coding`', { parse_mode: 'Markdown' });
  }

  const targetLang = input.slice(0, spaceIdx);
  const textToTranslate = input.slice(spaceIdx + 1);

  const quota = checkQuota(ctx);
  if (!quota.allowed) return sendQuotaExceeded(ctx);

  await ctx.replyWithChatAction('typing');

  try {
    const { text, tokensUsed } = await translateText(textToTranslate, targetLang);
    recordQuery(ctx.from.id, 'translate', tokensUsed, quota.paid);
    await ctx.reply(`*${targetLang}:*\n${text}`, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('Translation error:', err.message);
    await ctx.reply('Translation failed. Please try again.');
  }
});

// --- /summarize command ---
bot.command('summarize', async (ctx) => {
  const text = ctx.match?.trim();
  if (!text) {
    return ctx.reply('Usage: `/summarize [text to summarize]`\nPaste any long text after the command.', { parse_mode: 'Markdown' });
  }

  const quota = checkQuota(ctx);
  if (!quota.allowed) return sendQuotaExceeded(ctx);

  await ctx.replyWithChatAction('typing');

  try {
    const { text: summary, tokensUsed } = await summarizeText(text);
    recordQuery(ctx.from.id, 'summarize', tokensUsed, quota.paid);
    await ctx.reply(`*Summary:*\n${summary}`, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('Summarize error:', err.message);
    await ctx.reply('Summarization failed. Please try again.');
  }
});

// --- /image command (reply to a photo) ---
bot.command('image', async (ctx) => {
  const replyMsg = ctx.message?.reply_to_message;
  const photos = replyMsg?.photo;

  if (!photos || photos.length === 0) {
    return ctx.reply('Reply to a photo with `/image [optional prompt]` to analyze it.', { parse_mode: 'Markdown' });
  }

  const quota = checkQuota(ctx);
  if (!quota.allowed) return sendQuotaExceeded(ctx);

  await ctx.replyWithChatAction('typing');

  try {
    const file = await ctx.api.getFile(photos[photos.length - 1].file_id);
    const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
    const prompt = ctx.match?.trim() || 'Describe this image in detail.';
    const { text, tokensUsed } = await describeImage(fileUrl, prompt);
    recordQuery(ctx.from.id, 'image', tokensUsed, quota.paid);
    await ctx.reply(text, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('Image analysis error:', err.message);
    await ctx.reply('Image analysis failed. Please try again.');
  }
});

// --- Handle plain text as /ask ---
bot.on('message:text', async (ctx) => {
  // Skip if it's a command
  if (ctx.message.text.startsWith('/')) return;

  // In private chats, treat plain text as /ask
  if (ctx.chat.type !== 'private') return;

  const quota = checkQuota(ctx);
  if (!quota.allowed) return sendQuotaExceeded(ctx);

  await ctx.replyWithChatAction('typing');

  try {
    const { text, tokensUsed } = await askAI(ctx.message.text);
    recordQuery(ctx.from.id, 'ask', tokensUsed, quota.paid);
    await ctx.reply(text, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('AI error:', err.message);
    await ctx.reply('Sorry, something went wrong. Please try again.');
  }
});

// --- Start bot ---
bot.start({
  onStart: (info) => {
    console.log(`TeleGenie bot started as @${info.username}`);
    console.log(`Free tier: ${FREE_DAILY_LIMIT} queries/day`);
    console.log(`Pack: ${QUERIES_PER_PACK} queries for ${STARS_PER_PACK} Stars`);
  },
});

// Graceful shutdown
process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());

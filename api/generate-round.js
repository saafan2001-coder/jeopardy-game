// Place this file at: api/generate-round.js in your Vercel project root.
// Add GEMINI_API_KEY in Vercel -> Settings -> Environment Variables.

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const CATEGORY_CATALOG = {
  movies: "أفلام مصرية (Egyptian cinema: classics, 2000s/2010s hits, directors, writers, character names)",
  sports: "رياضة (Egyptian & global football, Olympics, historic records, AFCON, Champions League)",
  songs: "أغاني مصرية (STRICTLY Egyptian singers, lyricists, and composers — no Lebanese/Syrian artists)",
  general: "معلومات عامة (Science, geography, chemistry, nature, world records)",
  history: "تاريخ حديث (Egyptian & world modern history, 19th-21st century treaties, leaders, revolutions, events)",
  who: "أنا مين؟ (First-person riddle clues ending with 'أنا مين؟' about Egyptian & world figures)",
  series: "مسلسلات مصرية (Egyptian Ramadan classics, iconic characters, directors, writers, actors)",
  quotes: "إفيهات وكوميديا (Famous Egyptian movie & TV quotes — ask which movie/character said it)",
  cartoons: "كرتون وذكريات طفولة (Spacetoon, Arabic-dubbed 2000s cartoons, childhood nostalgia in Egypt)",
  ads: "إعلانات وتليفزيون قديم (Classic Egyptian Ramadan ads, jingles, retro TV shows and hosts)",
  hollywood: "أفلام ومسلسلات أجنبي (Hollywood blockbusters, Netflix hits, Oscars, directors, iconic characters)",
  gaming: "ألعاب وتكنولوجيا (PlayStation, FIFA, GTA, Minecraft, apps, phones, tech history)",
  food: "أكل ومطابخ العالم (Dish origins, ingredients, Egyptian street food, global cuisine)",
  brands: "براندات ولوجوهات (Famous Egyptian & global brands, slogans, founders, logo colors/shapes)",
  capitals: "عواصم وجغرافيا (World capitals, rivers, landmarks, borders, tricky geography facts)",
  science: "علوم وفضاء (Space, planets, human body, physics, chemistry, famous inventions)",
  ancient: "تاريخ قديم وفراعنة (Ancient Egypt, pyramids, pharaohs, museums, ancient civilizations)",
  proverbs: "أمثال شعبية (Finish the classic Egyptian proverb or explain its meaning)"
};

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "GEMINI_API_KEY is not configured in Vercel Environment Variables."
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const usedQuestions = Array.isArray(body.usedQuestions) ? body.usedQuestions.slice(-220) : [];
    const roundNumber = Number(body.roundNumber) || 2;

    const requestedIds = Array.isArray(body.categories) && body.categories.length > 0
      ? body.categories.filter((id) => Object.prototype.hasOwnProperty.call(CATEGORY_CATALOG, id))
      : ["movies", "sports", "songs", "general", "history", "who"];

    if (requestedIds.length === 0) {
      return res.status(400).json({ error: "No valid text categories requested." });
    }

    const responseSchema = {
      type: "OBJECT",
      properties: {
        categories: {
          type: "ARRAY",
          description: `Exactly ${requestedIds.length} categories matching these IDs: ${requestedIds.join(", ")}`,
          items: {
            type: "OBJECT",
            properties: {
              id: { type: "STRING", enum: requestedIds },
              questions: {
                type: "ARRAY",
                description: "Exactly 5 questions scored 100, 200, 300, 400, 500 escalating sharply in difficulty",
                items: {
                  type: "OBJECT",
                  properties: {
                    score: { type: "INTEGER", enum: [100, 200, 300, 400, 500] },
                    q: { type: "STRING" },
                    a: { type: "STRING" },
                    note: { type: "STRING" }
                  },
                  required: ["score", "q", "a", "note"]
                }
              }
            },
            required: ["id", "questions"]
          }
        }
      },
      required: ["categories"]
    };

    const catListText = requestedIds
      .map((id, i) => `${i + 1}. "${id}" — ${CATEGORY_CATALOG[id]}`)
      .join("\n");

    const avoidBlock = usedQuestions.length
      ? `\nDO NOT repeat or closely paraphrase ANY of these previously used questions or answers:\n- ${usedQuestions.join("\n- ")}\n`
      : "";

    const prompt = `You are writing Round ${roundNumber} of an Egyptian Arabic Jeopardy game for smart Egyptian adults aged 22-25.

Generate EXACTLY ${requestedIds.length * 5} brand-new, 100% factually accurate questions across ONLY these category IDs (5 questions per category, scored 100, 200, 300, 400, 500):
${catListText}

STRICT RULES:
- Write EVERY question ("q"), answer ("a"), and short fun-fact note ("note") in natural, crisp Egyptian Arabic (عامية مصرية).
- Every answer MUST be 100% indisputable and factually verified. Avoid disputed rumors, ambiguous dates, or debatable rankings.
- DIFFICULTY SCALING MUST BE STRICT:
  - 100: Easy, instantly known by most Egyptians aged 22-25.
  - 200: Moderate-easy, well-known with a slight twist.
  - 300: Medium, requires real general knowledge or pop-culture familiarity.
  - 400: Hard! Never put easy questions at 400. Ask about writers, directors, specific historic records, composers, lyricists, exact years, or lesser-known milestones.
  - 500: Very hard! Championship-level trivia for 22-25 year olds (still fair and indisputable).
- Keep answers concise (1 to 5 words) and notes to 1 short sentence.
${avoidBlock}`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.75,
            responseMimeType: "application/json",
            responseSchema
          }
        })
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errText);
      return res.status(502).json({
        error: "Gemini API request failed.",
        details: errText.slice(0, 300)
      });
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ error: "Gemini returned an empty response." });
    }

    const parsed = JSON.parse(rawText);
    const validScores = [100, 200, 300, 400, 500];

    if (!Array.isArray(parsed.categories)) {
      return res.status(502).json({ error: "Invalid category structure returned by Gemini." });
    }

    const sanitized = requestedIds.map((id) => {
      const found = parsed.categories.find((c) => c.id === id);
      if (!found || !Array.isArray(found.questions)) {
        throw new Error(`Missing category: ${id}`);
      }
      const questions = validScores.map((score) => {
        const q = found.questions.find((item) => Number(item.score) === score);
        if (!q || !q.q || !q.a) {
          throw new Error(`Missing score ${score} in category ${id}`);
        }
        return {
          score,
          q: String(q.q).trim(),
          a: String(q.a).trim(),
          note: String(q.note || "").trim()
        };
      });
      return { id, questions };
    });

    return res.status(200).json({ categories: sanitized, roundNumber });
  } catch (err) {
    console.error("generate-round error:", err);
    return res.status(500).json({ error: "Failed to generate round.", message: err.message });
  }
};


import "dotenv/config";
import express from "express";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

const API_URL = "https://foundation-models.api.cloud.ru/v1/chat/completions";
const MODEL = "GigaChat/GigaChat-4-708B-A41";

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/", rateLimit({
  windowMs: 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Слишком много запросов. Попробуй немного позже." }
}));

const subjects = new Set([
  "Математика", "Русский язык", "Литература", "История", "География",
  "Биология", "Физика", "Химия", "Английский язык", "Информатика"
]);

app.post("/api/generate", async (req, res) => {
  try {
    const { subject, grade, topic, count, difficulty } = req.body || {};

    if (!process.env.API_KEY ||
        process.env.API_KEY.includes("ВСТАВЬТЕ")) {
      return res.status(503).json({
        error: "ИИ ещё не подключён. Проверь API_KEY в файле .env."
      });
    }

    if (!subjects.has(subject)) {
      return res.status(400).json({
        error: "Выбери школьный предмет."
      });
    }

    if (!Number.isInteger(grade) || grade < 1 || grade > 11) {
      return res.status(400).json({
        error: "Некорректный класс."
      });
    }

    if (typeof topic !== "string" ||
        topic.trim().length < 2 || topic.trim().length > 160) {
      return res.status(400).json({
        error: "Напиши тему длиной от 2 до 160 символов."
      });
    }

    if (![5, 10, 15].includes(count)) {
      return res.status(400).json({
        error: "Можно создать 5, 10 или 15 вопросов."
      });
    }

    if (!["Лёгкая", "Средняя", "Сложная"].includes(difficulty)) {
      return res.status(400).json({
        error: "Выбери сложность."
      });
    }

    const prompt = `
Создай школьный тест на русском языке.

Предмет: ${subject}
Класс: ${grade}
Тема: ${topic.trim()}
Количество вопросов: ровно ${count}
Сложность: ${difficulty}

Уникальный идентификатор генерации: ${randomUUID()}

Требования:
- Учитывай возраст и школьную программу указанного класса.
- Каждый вопрос должен иметь ровно 4 варианта ответа.
- Только один вариант правильный.
- Не используй неоднозначные формулировки.
- Все вопросы должны соответствовать указанной теме.
- Не повторяй одинаковые вопросы.
- Каждый новый тест должен содержать новые вопросы.
- Правильный ответ должен действительно быть правильным.
- Верни только корректный JSON без Markdown.

Формат:
{
  "title": "Короткое название теста",
  "questions": [
    {
      "question": "Текст вопроса",
      "options": [
        "Вариант 1",
        "Вариант 2",
        "Вариант 3",
        "Вариант 4"
      ],
      "correctIndex": 0,
      "explanation": "Краткое объяснение"
    }
  ]
}

correctIndex — число от 0 до 3.
`;

    console.log("ИСПОЛЬЗУЕМАЯ МОДЕЛЬ:", MODEL);

    let data;
    let lastError;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${process.env.API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: MODEL,
            messages: [
              {
                role: "user",
                content: prompt
              }
            ],
            temperature: 0.9,
            max_tokens: 8000
          }),
          signal: AbortSignal.timeout(120000)
        });

        const responseText = await response.text();

        if (!response.ok) {
          const error = new Error(
            `Cloud.ru API ${response.status}: ${responseText.slice(0, 1000)}`
          );
          error.status = response.status;
          throw error;
        }

        data = JSON.parse(responseText);
        break;

      } catch (error) {
        lastError = error;

        console.error(
          "Ошибка Cloud.ru:",
          error.status || "",
          error.message
        );

        const status = error.status;

        const retryable =
          !status ||
          [429, 500, 502, 503, 504].includes(status);

        if (!retryable || attempt === 3) {
          throw error;
        }

        const delay = attempt * 3000;

        console.log(
          `Повторная попытка через ${delay / 1000} сек.`
        );

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    if (!data) {
      throw lastError || new Error("ИИ не вернул ответ.");
    }

    const content = data.choices?.[0]?.message?.content;

    if (typeof content !== "string") {
      throw new Error("Cloud.ru вернул пустой или неправильный ответ.");
    }

    let quiz;

    try {
      quiz = JSON.parse(content);
    } catch {
      return res.status(502).json({
        error: "ИИ вернул ответ в непонятном формате. Попробуй ещё раз."
      });
    }

    if (!quiz || !Array.isArray(quiz.questions) ||
        quiz.questions.length !== count) {
      return res.status(502).json({
        error: "Не получилось создать нужное количество вопросов. Попробуй ещё раз."
      });
    }

    const cleanQuestions = quiz.questions.map(q => {
      if (
        !q ||
        typeof q.question !== "string" ||
        !Array.isArray(q.options) ||
        q.options.length !== 4 ||
        !q.options.every(o => typeof o === "string") ||
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex > 3
      ) {
        throw new Error("Некорректная структура вопроса.");
      }

      return {
        question: q.question.slice(0, 500),
        options: q.options.map(o => o.slice(0, 250)),
        correctIndex: q.correctIndex,
        explanation: typeof q.explanation === "string"
          ? q.explanation.slice(0, 500)
          : ""
      };
    });

    res.json({
      title: typeof quiz.title === "string"
        ? quiz.title.slice(0, 100)
        : `${subject}: ${topic}`,
      questions: cleanQuestions
    });

  } catch (error) {
    console.error("ОШИБКА CLOUD.RU:", error);

    res.status(500).json({
      error: "Ошибка ИИ. Попробуй создать тест ещё раз."
    });
  }
});

app.listen(PORT, () => {
  console.log("ТЕСТИКИ запущены: http://localhost:" + PORT);
});

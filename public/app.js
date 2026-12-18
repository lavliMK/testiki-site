const $ = (id) => document.getElementById(id);
const form = $("quiz-form");
const home = $("home"), test = $("test"), results = $("results");
let quiz = null, current = 0, answers = [];

function show(section) {
  [home, test, results].forEach((el) => el.classList.add("hidden"));
  section.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function setStatus(message, isError = false) {
  const el = $("status");
  el.textContent = message;
  el.classList.toggle("error", isError);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button[type=submit]");
  const payload = {
    subject: $("subject").value,
    grade: Number($("grade").value),
    topic: $("topic").value.trim(),
    count: Number($("count").value),
    difficulty: document.querySelector('input[name="difficulty"]:checked').value
  };
  button.disabled = true;
  button.querySelector("span").textContent = "Создаём тест…";
  setStatus("ИИ подбирает вопросы. Это может занять несколько секунд.");
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Не удалось создать тест.");
    quiz = data;
    current = 0;
    answers = Array(quiz.questions.length).fill(null);
    $("quiz-title").textContent = quiz.title;
    show(test);
    renderQuestion();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Создать тест";
  }
});
function renderQuestion() {
  const q = quiz.questions[current];
  $("progress-label").textContent = `${current + 1} / ${quiz.questions.length}`;
  $("progress-bar").style.width = `${(current / quiz.questions.length) * 100}%`;
  $("question-area").innerHTML = "";
  const title = document.createElement("p");
  title.className = "question";
  title.textContent = q.question;
  const list = document.createElement("div");
  list.className = "answers";
  q.options.forEach((option, index) => {
    const label = document.createElement("label");
    label.className = "answer";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "answer";
    radio.value = String(index);
    radio.checked = answers[current] === index;
    radio.addEventListener("change", () => {
      answers[current] = index;
      $("next-question").disabled = false;
    });
    const text = document.createElement("span");
    text.textContent = option;
    label.append(radio, text);
    list.append(label);
  });
  $("question-area").append(title, list);
  $("next-question").disabled = answers[current] === null;
  $("next-question").textContent = current === quiz.questions.length - 1 ? "Завершить тест" : "Следующий вопрос →";
  $("progress-bar").style.width = `${(current / quiz.questions.length) * 100}%`;
}
$("next-question").addEventListener("click", () => {
  if (answers[current] === null) return;
  if (current < quiz.questions.length - 1) {
    current++;
    renderQuestion();
  } else showResults();
});
function showResults() {
  const correct = quiz.questions.filter((q, i) => q.correctIndex === answers[i]).length;
  const total = quiz.questions.length;
  const percent = correct / total;
  const grade = percent >= .85 ? 5 : percent >= .65 ? 4 : percent >= .4 ? 3 : 2;
  $("score-number").textContent = `${correct}/${total}`;
  $("grade-label").textContent = `Оценка: ${grade}`;
  $("result-title").textContent = percent >= .85 ? "Отличная работа!" : percent >= .65 ? "Хороший результат!" : "Тест завершён";
  $("review").innerHTML = "";
  quiz.questions.forEach((q, i) => {
    const ok = q.correctIndex === answers[i];
    const item = document.createElement("article");
    item.className = "review-item";
    const title = document.createElement("strong");
    title.textContent = `${i + 1}. ${q.question}`;
    const result = document.createElement("p");
    result.className = ok ? "right" : "wrong";
    result.textContent = ok ? "✓ Правильно" : `✕ Правильный ответ: ${q.options[q.correctIndex]}`;
    item.append(title, result);
    if (q.explanation) {
      const explanation = document.createElement("p");
      explanation.textContent = q.explanation;
      item.append(explanation);
    }
    $("review").append(item);
  });
  show(results);
}
$("back-home").addEventListener("click", () => show(home));
$("new-quiz").addEventListener("click", () => {
  setStatus("");
  show(home);
});

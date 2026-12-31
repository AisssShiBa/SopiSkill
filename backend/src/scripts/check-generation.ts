import assert from "node:assert/strict";
import { OpenAICompatibleGenerationAdapter, resolveGenerationAdapter, validateGeneratedCourseOutput } from "../services/generation-adapter.js";

// Never issue a billable request just because an API key exists in the environment.
const deepseek = process.argv.includes("--deepseek");
if (deepseek) {
    assert(process.env.LLM_PROVIDER === "deepseek" && process.env.LLM_API_KEY);
    assert(process.env.LLM_BASE_URL === "https://api.deepseek.com/v1");
}
const port = Number(process.env.LOCAL_LLM_PORT ?? 8080);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const adapter = deepseek ? resolveGenerationAdapter() : new OpenAICompatibleGenerationAdapter({
    baseUrl: `http://127.0.0.1:${port}/v1`,
    apiKey: "local",
    modelName: "local-model",
});
console.log(adapter.provider, adapter.modelName);
const output = validateGeneratedCourseOutput(await adapter.generate({
    learningGoal: "Học cách thêm và lấy phần tử trên ngăn xếp bằng tiếng Việt.",
    targetLevel: "beginner",
    lessonCount: 1,
    excerpts: [{
        anchor: "sec-2",
        content: "Ngăn xếp hoạt động theo nguyên tắc vào sau ra trước (LIFO). Push thêm phần tử vào đỉnh. Pop lấy và xóa phần tử ở đỉnh. Nếu push A rồi push B thì pop trả về B trước.",
    }],
}), 1);
const lesson = output.lessons[0]!;
const markers = lesson.blocks?.sections.flatMap(s => s.body.match(/\[sec-\d+\]/g) ?? []) ?? [];
assert(markers.length && markers.every(marker => marker === "[sec-2]"), "Sai nguồn trích dẫn");
assert(lesson.questions.length >= 3 && lesson.questions.length <= 4);
console.log({ title: lesson.title, skills: output.skills.length, questions: lesson.questions.length, markers });

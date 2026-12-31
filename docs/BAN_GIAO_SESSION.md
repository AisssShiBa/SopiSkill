# Bàn giao SopiSkill · 31/12/2026

## Đọc trước khi tiếp tục

- Repo `/home/nguyenhuu/Hoc Tap/GiaSuAI/SopiSkill`, nhánh `Huu`, HEAD `3c7e73d`. Toàn bộ thay đổi phiên này còn trong working tree, gồm nhiều file mới chưa được Git theo dõi. Chưa commit, push hoặc tạo PR. Tiếp tục ngay trong thư mục này. Tránh reset, clean hoặc ghi đè thay đổi có sẵn.
- Đọc AGENTS.md và ~/.codex/RTK.md. Kiểm tra `rtk git status -sb` trước khi sửa. Thư mục tham chiếu `/home/nguyenhuu/Hoc Tap/Reverse Engineer`. Ưu tiên luồng học và độ ổn định, giữ thuật toán dễ giải thích. Bỏ Reel và TTS.
- [Kế hoạch](PLAN_SOPISKILL.md) đã tick **65/70** mục cục bộ. Đây là số mục hoàn thành, không phải phần trăm tương đồng với bản tham chiếu. Mỗi khi xong một mục hãy tick, cập nhật số đếm và ghi bằng chứng.
- [Nhật ký kiểm chứng, ví dụ thuật toán và ảnh hai giao diện](evidence/learning-loop.md) ghi theo thời gian. Đọc lần thứ năm trước. [So sánh ban đầu](BAO_CAO_SO_SANH_SOPISKILL.md) phản ánh thời điểm trước nhiều bản sửa.

## Điểm dừng của phiên

**Đã chuyển sang DeepSeek Reasoner theo yêu cầu và kiểm chứng tạo khóa thật.** Thử trực tiếp qua adapter và qua Express/Supertest trên DB test với văn bản ngăn xếp tự soạn. Lần qua API đã upload, ingest, chọn sec-2, tạo job 202, nhận succeeded, duyệt 200. Bài có 4 câu hỏi, 1 trích dẫn. Đã dọn dữ liệu thử. Không tìm bài này trong DB dev. Qwen chỉ từng được chạy tạm để thử kết nối local và đã dừng. Không cần chạy Qwen cho SopiSkill.

Cấu hình thật ở `packages/db/.env`, đã được Git bỏ qua, quyền 600. Giữ kết nối DB và JWT cũ. Đã thêm LLM_PROVIDER=deepseek, LLM_MODEL=deepseek-reasoner, LLM_BASE_URL=https://api.deepseek.com/v1 và khóa cục bộ. Không đưa nội dung .env vào chat, log hoặc Git. Người dùng đã dán thông tin xác thực vào cuộc trò chuyện, nên thay khóa API, JWT secret và mật khẩu DB, cập nhật đồng bộ dịch vụ liên quan. Các lần gọi DeepSeek có thể phát sinh phí. Chỉ dùng dữ liệu được phép chia sẻ.

Sinh bài, Tutor, phỏng vấn và chấm tự luận dự phòng đọc cấu hình mô hình. Chỉ luồng sinh bài đã gọi DeepSeek thật. Chưa đo chất lượng DeepSeek ở các luồng còn lại. Vitest xóa khóa thật trong setup. [Kiểm tra adapter](../backend/src/scripts/check-generation.ts) chỉ gọi DeepSeek khi truyền `--deepseek` và dùng tài liệu mẫu.

## Chức năng đã triển khai

| Phần | Kết quả và nơi xem mã |
|---|---|
| Quiz, kết quả và Review | Sai tạo ngay một thẻ, sai lại cập nhật, ôn đúng đóng lỗi và đổi lịch. Retry giữ khóa idempotency. GET kết quả theo chủ sở hữu và phiên bản hiện hành. Xem [Quiz](../backend/src/services/quiz-attempt.service.ts), [Review](../backend/src/routes/review.routes.ts), [bài và kết quả](../frontend/src/features/learning/CourseLesson.tsx). |
| Mastery, DAG và FSRS-6 | Quiz cập nhật rule-v1. Review giữ mastery. Cả hai ghi adaptive-memory-v1 theo mapping đã duyệt. GET next-action chỉ đọc. Ưu tiên OPEN_MISTAKE_DUE rồi REVIEW_DUE, sau đó chính sách cũ. [FSRS](../backend/src/algorithms/fsrs6-scheduler.ts) khớp 16/16 khoảng hẹn Java. [Bayesian](../backend/src/scripts/evaluate-mastery.ts) chạy ngoại tuyến. Biến MASTERY_MODEL=bayesian_fsrs6 không kích hoạt mô hình trong mã hiện tại. |
| Chuyển khóa | [So sánh kỹ năng](../frontend/src/features/learning/skillTransfer.ts) dùng từ chung, cosine và điều kiện tiên quyết, mở Quiz đúng bài. Không tự công nhận thành thạo. Chỉ xét tối đa 20 khóa đã tải. |
| Tự luận | [Hàm chấm chung](../backend/src/services/short-grader.service.ts) so đáp án, XLM-R local rồi API khi cần. Nếu không chấm được trả 503 GRADING_UNAVAILABLE, không ghi sai. Đã thử XLM-R thật với bộ nội bộ. |
| Nguồn, tạo khóa và Tutor | PUT local có auth và ownership. PUT MinIO dùng URL ký, không gửi token ứng dụng. Đã thử MinIO tạm với PDF/DOCX. Lưu nháp phỏng vấn, chọn chương, thử lại sau mất phản hồi. Kiểm tra trích dẫn ở bước sinh và duyệt, INVALID_CITATION khi sai. Xem [API](API_CONTRACTS.md) và [hợp đồng](SHARED_CONTRACTS.md). |
| Hybrid RAG | [Truy xuất](../backend/src/services/source-retrieval.service.ts) dùng full-text + hashing + RRF. [E5 tùy chọn](../backend/src/services/semantic-ranking.ts) xếp lại tối đa 12 đoạn sau kiểm tra quyền. Khi lỗi, giữ thứ tự SQL. Tutor vẫn cần từ khóa. Đo 6 chương × 2 ngôn ngữ, top-1 tăng từ 7/12 lên 9/12. |
| UI và độ ổn định | Kết quả thật, nút mở thẻ, liên kết bỏ qua tới nội dung chính, phục hồi focus khi đóng cả bốn hộp thoại, đóng hộp thoại khi chuyển trang, nút thử lại trạng thái lỗi/trích xuất thất bại, độ tương phản sáng/tối và bố cục không tràn ngang (150/150 lượt đo Chromium ở 360–1440 px và cỡ chữ 125%). Tải KaTeX khi có công thức, JS ban đầu khoảng 518 kB. Ảnh trước/sau SopiSkill và 16 ảnh đối chiếu ở docs/evidence. Reverse Engineer chỉ chạy frontend với API mô phỏng. |

Các thay đổi hợp đồng kể trên, SDK MinIO và E5 tùy chọn đã được người dùng duyệt. Chưa thêm migration. Chưa duyệt đổi mô hình mastery chạy thật.

## Chạy lại

Cuối phiên, [frontend](http://127.0.0.1:5173) truy cập được, [DB](http://127.0.0.1:5173/api/v1/health/db) connected và [AI](http://127.0.0.1:8000/health) ok. Kiểm tra lại trước khi khởi động vì tiến trình có thể kết thúc khi đổi phiên. Dịch vụ chính dùng XLM-R cho tự luận, hashing cho embedding, upload local. Các tiến trình tạm ở 4051, 5202, 5303, 8017 và container MinIO thử nghiệm đã dừng.

Nếu cần, chạy các lệnh dev trong terminal riêng từ root.

```bash
rtk docker compose up -d postgres
PORT=4000 rtk npm run dev -w backend
rtk npm run dev -w frontend -- --host 127.0.0.1
```

AI dùng môi trường Python đã có ở `../../Reverse Engineer/ml/system1/.venv` cùng thư viện ai-service. Mô hình ở `../../Reverse Engineer/ml/system1/models/phase5c_merged`. Phiên trước dùng thêm site-packages của /tmp/sopi-venv. Nếu mất thư mục tạm, tạo lại venv riêng từ ai-service/requirements.txt và dùng cùng môi trường có torch, transformers. Không tải mô hình theo mỗi request.

```bash
M="$PWD/../../Reverse Engineer/ml/system1"
export SYSTEM_ONE_MODEL_DIR="$M/models/phase5c_merged" SYSTEM_ONE_PROVIDER=transformers
export HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2
export PYTHONPATH="$(rtk proxy echo /tmp/sopi-venv/lib/python*/site-packages):$PWD/ai-service"
rtk proxy "$M/.venv/bin/python" -B -m uvicorn app:app --host 127.0.0.1 --port 8000
```

E5 tùy chọn cần đặt E5_MODEL_DIR bên Python trước khi chạy. Snapshot đã tải ở `~/.cache/huggingface/hub/models--intfloat--multilingual-e5-small/snapshots/614241f622f53c4eeff9890bdc4f31cfecc418b3`. Đặt RAG_RERANKER=e5 ở backend nếu muốn dùng. Chỉ mục DB vẫn là hashing. Cả truy vấn và đoạn ứng viên được mã hóa lại trong cùng một request E5.

## Kiểm thử cuối

- Backend 278 đạt, 85 TODO, 9 tệp bỏ qua (chạy trên DB test `sopiskill_test_plan01`). Trước đó đã kiểm tra 16 migration từ DB sạch.
- Shared 78 đạt. Python 9 đạt (gồm 4 test công cụ gán nhãn và test XLM-R Phase 5C thật, một cảnh báo TestClient). Backend và DB typecheck, frontend build và lint đạt. Đã rà soát tự động 150 lượt đo trên Chromium qua 24 trạng thái màn hình (360, 390, 768, 1440 px; sáng/tối; cỡ chữ 125%), kiểm tra liên kết, thứ tự Tab, phục hồi focus hộp thoại, độ tương phản và không tràn ngang.
- Dùng DB riêng `sopiskill_test_plan01` cho test. Không chạy test trên sopiskill_dev. Lệnh bên dưới đổi tên DB trong biến của subshell, không in chuỗi kết nối.

```bash
rtk npm test -w @sopiskill/shared
rtk npm run typecheck -w backend
rtk npm run build -w frontend
rtk npm run lint -w frontend
(
  export DATABASE_URL="$(rtk proxy node --env-file=packages/db/.env -e 'const u=new URL(process.env.DATABASE_URL);u.pathname="/sopiskill_test_plan01";process.stdout.write(u.href)')"
  rtk npm test -w backend
)
rtk git diff --check
```

Để đo E5 lại, đặt TEST_E5=1 cùng AI_SERVICE_URL đúng cổng Python có E5 trong subshell trên. Lệnh `rtk proxy node --env-file=packages/db/.env --import tsx backend/src/scripts/check-generation.ts --deepseek` gọi API thật có phí, không nằm trong bộ test thường.

## Năm mục chưa tick và thứ tự tiếp tục

1. **Tự luận** — Hai thành viên gán nhãn độc lập 60 câu mới, giữ riêng 20 câu chọn ngưỡng và 40 câu kiểm tra. Đã chuẩn bị sẵn [biểu mẫu](../ai-service/eval/short_grader_template.csv), [hướng dẫn](../ai-service/eval/README.md) và [công cụ tổng hợp/đánh giá](../ai-service/evaluate_short_grader_dataset.py) (kiểm tra rò rỉ nhóm câu hỏi, tính Cohen's kappa, chọn ngưỡng trên 20 câu và chấm độc lập trên 40 câu).
2. **Bayesian** — Đánh giá bằng lịch sử thật được phép dùng. DB phát triển hiện vẫn có 0 sự kiện ngoài miền demo. Không dùng số mô phỏng như số liệu người thật.
3. **Lượt ôn** — Chờ nhóm quyết định có lưu thêm bằng chứng riêng để cập nhật mastery từ Review hay không. Không tạo QuizAttempt giả.
4. **Mastery trực tiếp** — Nếu được duyệt, chọn tính lại lịch sử hoặc lưu song song. Không ghi đè rule-v1.
5. **Nghiệm thu nhóm** — Tổng duyệt có mạng và mất mạng, người khác review, merge và cập nhật checklist chung. Chưa thực hiện thay nhóm.

**Gợi ý mở phiên mới** — Đọc docs/BAN_GIAO_SESSION.md và docs/PLAN_SOPISKILL.md, kiểm tra working tree nhánh Huu rồi phối hợp với nhóm để hoàn tất năm mục còn lại theo thứ tự trên. Giữ DeepSeek Reasoner, rule-v1 và phạm vi không Reel/TTS. Tick từng mục sau khi có bằng chứng.

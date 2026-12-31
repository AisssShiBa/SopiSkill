# So sánh SopiSkill với Reverse Engineer

**Ngày 31/12/2026 · Phạm vi toàn sản phẩm · Ưu tiên luồng học và độ ổn định**

[Xem đối chiếu thuật toán và kết quả chạy cùng đầu vào](#6-đối-chiếu-thuật-toán)

## 1. Kết luận cho nhóm

**Ưu tiên nối Quiz với Ôn tập, bảo vệ tài liệu riêng và xử lý ba lỗi kiểm thử trước khi mở rộng AI.** SopiSkill đã có đủ thành phần để làm việc này trong Express, Prisma và PostgreSQL. Chưa có số liệu cho thấy nhóm cần đổi kiến trúc hoặc thay thuật toán mastery mặc định.

Điểm đứt quan trọng nhất xuất hiện khi học viên trả lời sai. Backend ghi lượt làm, bằng chứng học tập, trạng thái kỹ năng và gợi ý tiếp theo. Tuy nhiên, đường ghi này chưa tạo thẻ ôn hoặc mục trong sổ lỗi sai. Màn hình Ôn tập có thể trống ngay sau khi học viên vừa mắc lỗi. Test hiện tại tự tạo thẻ và lỗi sai nên vẫn có thể thành công.

**Hai quyết định đã chốt trong lần rà soát này, còn chờ triển khai**

1. Mỗi câu sai tạo ngay một thẻ ôn theo phiên bản câu hỏi. Sai lại cập nhật thẻ hiện có. Ôn đúng đóng lỗi và lên lịch tiếp theo.
2. Upload qua API nội bộ bắt buộc đăng nhập và kiểm tra chủ sở hữu. Giữ cơ chế gửi file đến MinIO riêng biệt, không chuyển Bearer token của SopiSkill sang dịch vụ lưu trữ.

Báo cáo là sản phẩm bàn giao duy nhất. Các thay đổi thử nghiệm đã được hoàn tác. Mọi mục dưới đây mô tả hiện trạng hoặc đề xuất.

## 2. Phạm vi và bằng chứng

| Nguồn | Phạm vi kiểm tra |
|---|---|
| SopiSkill, nhánh `Huu`, commit `3c7e73d` | Đọc mã, hợp đồng, migration và test. Chạy build, typecheck, test, kiểm tra đăng nhập demo và kết nối qua proxy frontend. |
| `/home/nguyenhuu/Hoc Tap/Reverse Engineer`, nhánh `sub`, HEAD `b7e6ef7` | Đọc cây mã hiện có, bao gồm thay đổi chưa commit. Đối chiếu Java, Python và Next.js. Đã chạy riêng hai lớp tính toán Java ở mục 6. Chưa chạy toàn bộ hệ thống tham chiếu. |
| Giới hạn | Chưa đo tải đồng thời, độ trễ thực tế, mức tiêu thụ RAM hay chất lượng học trên người dùng thật. Chưa kiểm thử giao diện hai bản bằng trình duyệt. Không dùng số liệu quảng bá trong README để kết luận bản nào nhanh hoặc hiệu quả hơn. |

### Kết quả chạy SopiSkill trước khi thử sửa

| Kiểm tra | Kết quả và cách hiểu |
|---|---|
| Frontend, API, DB, AI | Trang chính HTTP 200. Đăng nhập demo qua proxy HTTP 200. API báo DB đã kết nối. AI health báo embedding `hashing`. |
| Shared Contracts | 77/77 đạt. |
| TypeScript và frontend | Backend và DB qua typecheck. Vite build thành công. Tệp JS chính 766,86 kB sau minify, vượt ngưỡng cảnh báo 500 kB. Đây là kích thước tệp, chưa phải thời gian tải. |
| AI service | 3/3 pytest đạt. Benchmark 60 ca có macro-F1 0,9804. [Script benchmark](../ai-service/benchmark_short_grader.py) gọi trực tiếp `_grade_short_mock`. Kết quả chỉ phản ánh bộ chấm giả lập trên bộ ca này. |
| Backend trên DB test riêng | 243 test đạt, 2 test thất bại, 85 TODO. Có thêm một lỗi dọn dữ liệu cuối suite. Tổng cộng 3 file thất bại, 46 file đạt và 9 file bỏ qua. |
| PostgreSQL local | Đã áp dụng đủ 16 migration trong lần chạy trước. PostgreSQL cảnh báo phiên bản collation khi tạo DB là 2.41, môi trường hiện tại là 2.36. Cần kiểm tra tương thích trước khi dùng kết quả sắp xếp để nghiệm thu. |

Ba lỗi cần tái kiểm tra trên bản sửa chính thức gồm [log chứa dữ liệu giả lập nhạy cảm](../backend/tests/security-log.test.ts), [danh sách route thiếu interview/start](../backend/tests/security-route-matrix.test.ts) và [xóa lượt làm trước điểm tự luận](../backend/tests/w8-multi-gen.test.ts). Trong thử nghiệm cục bộ, 22 test thuộc 5 file liên quan đã đạt sau điều chỉnh tạm thời. **Kết quả đó không áp dụng cho mã hiện tại** vì đã hoàn tác theo yêu cầu chỉ viết báo cáo.

## 3. Đối chiếu theo hành trình học

Các đường dẫn Java trong cột tham chiếu tính từ `Reverse Engineer/core-api/src/main/java/com/sopiskill/core/`.

| Hành trình | Reverse Engineer | SopiSkill hiện tại | Hướng cải thiện |
|---|---|---|---|
| Tạo khóa | Có trang riêng `frontend/src/app/new/interview/page.tsx`. | [Giao diện tạo khóa](../frontend/src/features/courses/CreateCoursePages.tsx) lấy câu hỏi theo nguồn và bắt đầu generation. [API course](../backend/src/routes/course.routes.ts) còn có interview/start và interview/answer. | Xác định đường đi chính cho chủ đề và tài liệu. Kiểm thử tải lại trang vẫn giữ lựa chọn và câu trả lời thực sự đi vào đề cương. |
| Tài liệu | Có tác nhân xử lý nguồn và quy trình chọn phần tài liệu. | [Route nguồn](../backend/src/routes/sources.routes.ts) giữ file trong RAM. Nếu trích xuất thất bại và chưa có brief, mã tạo mục “Phần 1” rồi vẫn đánh dấu ready. | Hiển thị lỗi có thể thử lại. Chỉ đánh dấu sẵn sàng khi có nội dung xác thực. Kiểm tra tiêu đề chương, số trang và đoạn trích với tài liệu gốc. |
| Bài học và quiz | `lesson/LessonController.java` xử lý chấm, lưu lỗi và lịch ôn. | [Quiz](../backend/src/services/quiz-attempt.service.ts) hỗ trợ trắc nghiệm, điền khuyết, tự luận, ghép cặp và chế độ hai lần thử. Đã có transaction và kiểm tra phiên bản mapping. | Giữ cơ chế ghi đồng bộ. Bổ sung test lần sai đầu ẩn đáp án, gửi lại cùng khóa vẫn giữ đúng kết quả ban đầu. |
| Mastery và gợi ý | Có `review/BayesianMasteryService.java` và `review/Fsrs6Scheduler.java`. | [Learner state](../backend/src/services/learner-state.service.ts) dùng rule-based. [Next action](../backend/src/services/next-action.service.ts) kiểm DAG, lưu quyết định và đọc lại theo chủ sở hữu. [Knowledge map](../backend/src/routes/review.routes.ts) chọn nhãn model theo cấu hình. | Giữ rule-based làm mốc. Đối chiếu nhãn model với phép tính đã ghi. Chỉ cân nhắc đổi khi có đánh giá ngoại tuyến trên cùng dữ liệu. |
| Ôn tập | `lesson/LessonController.java` có câu lệnh ghi thẻ và sổ lỗi. `review/LearnerController.java` đọc lỗi mở để ưu tiên ôn. | [Route review](../backend/src/routes/review.routes.ts) đọc và cập nhật thẻ có sẵn. [Test Wave 2](../backend/tests/w10-wave2-be.test.ts) tự chèn cả hai bản ghi. | Nối kết quả sai với thẻ và sổ lỗi ngay trong giao dịch nộp bài. Kiểm thử từ API Quiz đến API Review. |
| Tutor | `tutor/TutorRedisStreamService.java` lưu sự kiện và truyền yêu cầu dừng qua Redis. | [Route Tutor](../backend/src/routes/tutor.routes.ts) chia câu trả lời có sẵn thành từng đoạn để gửi SSE. | Đo thời gian từ lúc gửi đến đoạn hữu ích đầu tiên. Kiểm tra dừng, mất mạng và nối lại trước khi cân nhắc Redis. |

## 4. Thứ tự triển khai và tiêu chí nghiệm thu

### P0 · Bảo vệ tài liệu và thông tin người dùng

**Upload nội bộ.** [PUT content](../backend/src/routes/sources.routes.ts) đang kiểm tra UUID rồi lưu buffer. Route chưa kiểm tra danh tính hoặc quyền sở hữu. [Frontend](../frontend/src/features/resources/api.ts) gửi PUT trực tiếp. Áp dụng xác thực trước khi đọc file lớn, tìm tài liệu theo cả ID và user, đối chiếu kích thước khai báo với byte thực nhận. Chỉ gửi token đến đúng API nội bộ cùng origin. Giải phóng buffer sau xử lý, xóa tài liệu hoặc hết hạn. Đặt giới hạn bộ nhớ tổng cho các lượt chờ xử lý.

Nghiệm thu bằng hai tài khoản. Thiếu token trả 401, tài liệu của người khác trả 404 và nội dung cũ còn nguyên. Chủ sở hữu tải và trích xuất thành công. Request MinIO không chứa token ứng dụng. Kiểm tra cả trường hợp URL ngoài có đường dẫn giống API nội bộ.

**Log và kiểm thử.** [Error handler](../backend/src/middlewares/error-handler.ts), route nguồn, [generation service](../backend/src/services/generation.service.ts) và [adapter](../backend/src/services/generation-adapter.ts) có vị trí ghi lỗi thô hoặc một phần phản hồi nhà cung cấp. Chỉ giữ mã lỗi, request ID, job ID và trạng thái cần thiết. Kiểm thử bằng dữ liệu giả. Không để mật khẩu, cookie, token, chuỗi kết nối hoặc nội dung tài liệu xuất hiện trong log.

**Độ tin cậy của suite.** Bổ sung mọi route thực tế vào ma trận, bao gồm PUT, PATCH và DELETE. Hiện mã kiểm kê chỉ xét GET và POST. Xóa `short_answer_grades` theo đúng người dùng thử trước `quiz_attempts`. Chạy toàn bộ suite hai lần trên cùng DB test để phát hiện dữ liệu sót.

### P0 · Nối Quiz với Ôn tập

| Sự kiện | Kết quả cần có |
|---|---|
| Lần sai đầu | Cùng transaction tạo attempt, event, một lỗi mở và một thẻ đến hạn ngay. Giữ phản hồi theo chế độ gợi ý đã chọn. |
| Gửi lại cùng key và payload | Trả kết quả cũ. Không tăng số lần sai, không tạo thêm event hoặc đổi lịch ôn. |
| Sai lần nữa với key mới | Tăng số lần sai, cập nhật thời điểm, dùng lại thẻ. Khi lỗi từng được đóng, mở lại lỗi và xóa thời điểm đóng cũ. |
| Ôn đúng | Đóng lỗi, ghi thời điểm giải quyết và cập nhật lịch FSRS. Thẻ rời danh sách đến hạn cho tới kỳ tiếp theo. |
| Hai lần gửi đồng thời hoặc mất mạng | Một kết quả cho cùng key và payload. Cùng key khác payload trả 409. Kiểm tra cả lúc hàng đợi offline phát lại. |
| Học viên khác truy cập | Không thấy thẻ hoặc lịch sử của chủ sở hữu. Không thể nộp thay. |

Tận dụng khóa duy nhất trong [Prisma schema](../packages/db/prisma/schema.prisma). Thẻ theo user, kỹ năng và phiên bản câu hỏi. Sổ lỗi theo user và phiên bản câu hỏi. Kiểm tra tình huống đổi mapping để tránh tạo thẻ trùng cho cùng phiên bản. Bài nghiệm thu phải đi qua API thực, không tự chèn thẻ. GET next-action vẫn chỉ đọc.

### P1 · Tính đúng của chấm điểm và khả năng phục hồi

- **Ghép cặp.** Hai hàm chấm Quiz và Review kiểm tra độ dài rồi tra từng cặp theo leftId. Một cặp đúng lặp lại có thể che mất một cặp chưa trả lời. Dùng chung logic kiểm tra đủ tập khóa và mỗi khóa xuất hiện đúng một lần. Thêm ca đảo thứ tự, lặp, thiếu và sai cặp.
- **Tự luận.** Quiz dùng bộ chấm nhiều bước, Review so sánh chuỗi sau chuẩn hóa. Kiểm tra cùng câu trả lời ở cả hai nơi và chốt chính sách chấm. Đo riêng lỗi chấp nhận câu phủ định, bỏ sót đáp án tương đương và thời gian chờ khi AI gián đoạn.
- **Gửi lại yêu cầu.** [Idempotency dùng chung](../backend/src/services/idempotency.service.ts) thực thi nghiệp vụ trước khi upsert kết quả. Có khoảng thời gian hai request cùng khóa đều có thể chạy. Kiểm thử đồng thời với review và generation. Với thao tác ghi DB, gắn kết quả và thay đổi nghiệp vụ trong cùng giao dịch. Tránh giữ giao dịch mở trong khi chờ dịch vụ AI.
- **Danh sách ôn.** Frontend gửi page và limit. Backend cố định 20, lọc thẻ thiếu câu hỏi sau khi lấy dữ liệu và tính tổng từ trang hiện tại. Áp dụng [hợp đồng phân trang](API_CONTRACTS.md) với cùng điều kiện lọc cho truy vấn đếm và truy vấn dữ liệu. Sắp xếp theo dueAt và ID. Kiểm tra 21 thẻ, trang cuối, trang trống và thẻ chưa gắn câu hỏi.
- **Dữ liệu thật trên giao diện.** Kiểm tra nguồn của từng giá trị tiến độ và trạng thái. Khi trích xuất hoặc sinh khóa thất bại, giữ lựa chọn để thử lại. Tránh đưa thông tin demo vào khóa của người dùng.

### P2 · Tối ưu sau khi có số đo

| Điểm cần đo | Thử nghiệm đề xuất | Điều kiện giữ thay đổi |
|---|---|---|
| [Thống kê cá nhân](../backend/src/routes/me.routes.ts) tải toàn bộ attempts và sắp xếp trước khi tính XP | So sánh dữ liệu 100, 1.000 và 10.000 lượt. Tính tổng trong DB, chỉ lấy hoạt động theo ngày cho cửa sổ 30 ngày. | XP, độ chính xác, chuỗi ngày và mốc UTC giống bản gốc. Ghi p95, số dòng truyền và RAM trước/sau. |
| [Nộp Quiz](../backend/src/services/quiz-attempt.service.ts) đọc lại phiên bản cho câu có cấu trúc | Chọn đủ trường ở lần đọc đầu. Đếm truy vấn và thời gian transaction riêng cho từng loại câu hỏi. | Bớt một lần đọc cho câu có cấu trúc, giữ nguyên quyền sở hữu, chấm điểm và replay. |
| [Tổng quan học tập](../frontend/src/features/learning/api.ts) gọi nhiều API theo khóa | Dùng tài khoản có 1, 10 và 50 khóa. Đếm request, giới hạn số tác vụ song song, tải chi tiết khi mở khóa. | Thời gian hiển thị dữ liệu đầu tiên giảm. Một khóa lỗi không làm mất phần còn lại. |
| Frontend | Phân tích tệp JS chính, tách module ít dùng theo trang, đo trên cùng thiết bị và mạng. | So sánh byte truyền thực, thời gian tải và độ trễ khi mở bài. Không chỉ nâng ngưỡng cảnh báo. |
| AI và Tutor | Tách kết quả mock, mô hình thật và chế độ dự phòng. Đo độ chính xác, p95, tỉ lệ chuyển sang LLM và chi phí mỗi bài. | Có bộ ca độc lập và công bố rõ provider, phiên bản, số mẫu. Chưa đưa ra cam kết chất lượng từ benchmark mock. |

## 5. Đề nghị bàn giao

Tách từng Issue theo thứ tự bảo vệ upload, sửa log và suite, nối Quiz với Review, sau đó xử lý phân trang và tính nhất quán của chấm điểm. Mỗi PR kèm bằng chứng trước và sau. Duy trì REST, DTO công khai, migration hiện có và mô hình rule-based trong đợt này.

Khi chạy lại, dùng DB test riêng có tên chứa `test` và áp dụng migration bằng cấu hình `packages/db/prisma7.config.ts`. [Script kiểm tra hiện tại](../scripts/verify-all.ps1) cố định đường dẫn Windows, bật cho phép DB ngoài môi trường test và chỉ chọn bốn file backend. Cần chạy thêm toàn bộ `npm test -w backend`. Tiêu chí hoàn tất là không còn test thất bại hoặc lỗi dọn dữ liệu, luồng sai → ôn → đúng chạy được qua giao diện, và các TODO còn lại được ghi riêng theo mức ảnh hưởng.

## 6. Đối chiếu thuật toán

**Khác biệt chính nằm ở dữ liệu được dùng để ra quyết định.** SopiSkill đánh giá một kỹ năng qua tối đa năm kết quả đúng hoặc sai. Reverse Engineer còn xét cách người học đạt đáp án, độ tin cậy của phép chấm và thời gian từ lần ôn trước. Các số dưới đây minh họa hành vi của mã, chưa đo hiệu quả học tập.

### 6.1. Cùng đúng ba câu, kết quả khác nhau

Đã chạy [calculateMastery](../backend/src/algorithms/rule-mastery.ts) và các hàm Java trong `review/BayesianMasteryService.java`. Mô phỏng người mới, một kỹ năng, ba câu trắc nghiệm thường cách nhau một ngày, mỗi câu đúng ngay lần đầu, không dùng Tutor, không xem lời giải và không có lỗi mở. Java dùng prior Beta(1, 1,5), trọng số 1, không chuyển giao từ khóa trước. Mỗi dòng bắt đầu lại từ đầu.

| Thời gian mỗi câu | SopiSkill | Reverse Engineer ngay sau câu thứ ba |
|---|---|---|
| 1 giây | `proficient` | `struggling`, ước lượng thành thạo 45,87% |
| 10 giây | `proficient` | `mastered`, ước lượng thành thạo 75,22% |

SopiSkill chỉ đưa đúng/sai vào phép tính. Java giới hạn điểm bằng chứng của câu đúng dưới hai giây ở 0,5 với câu thông thường. Đó là giả định về hành vi đoán nhanh. Học viên đã biết bài cũng có thể trả lời rất nhanh, nên cần kiểm tra trên dữ liệu thực trước khi áp dụng.

### 6.2. Tính mastery và chọn kỹ năng

| Thành phần | SopiSkill | Reverse Engineer |
|---|---|---|
| Phân loại | Dưới 3 lượt là thiếu dữ liệu. Từ 3 lượt, ưu tiên ôn nếu hai lượt mới nhất đều sai. Nếu không, đúng ít nhất 80% trong tối đa 5 lượt là thành thạo. Còn lại đang học. | Chưa làm là `unseen`. Dưới 70% hoặc có lỗi mở là `struggling`. Để đạt `mastered` cần mức thành thạo ≥75%, khả năng nhớ ≥85% và tổng bằng chứng ≥2. Các trường hợp còn lại là `rusty`. |
| Cập nhật Bayesian | [Hàm độc lập](../backend/src/algorithms/bayesian-mastery.ts) cộng trọng số vào hai tham số Beta. Đúng dưới 2 giây có trọng số tối đa 0,25. Mỗi gợi ý nhân trọng số với 0,8. [Luồng ghi sau Quiz](../backend/src/services/learner-state.service.ts) hiện chỉ gọi rule-v1. | Nhân từng tham số cũ với 0,92, giữ sàn 0,5 rồi cộng bằng chứng mới. Lần đúng sau một lần sai có hệ số 0,60, sau nhiều lần sai là 0,25. Có xét Tutor, mức nhận thức Bloom, điểm tự luận và độ tin cậy. |
| Chuyển giao giữa khóa | Trạng thái được cập nhật theo người học và kỹ năng chính của phiên bản câu hỏi. | Có thể dùng năng lực cũ để khởi tạo khi độ tương đồng ≥0,82 và có điểm trước đó. Nếu thiếu thì dùng trình độ đầu vào. |
| Gợi ý và ôn | [Adaptive policy](../backend/src/algorithms/adaptive-policy.ts) chặn cả chuỗi kỹ năng phụ thuộc khi thiếu tiên quyết. Trong tập hợp lệ, ưu tiên ôn, luyện, học bài tiếp, kiểm tra ngắn rồi tiếp tục khi đã thành thạo toàn bộ. | Trong `lesson/LessonController.java`, luồng tạo thẻ chọn kỹ năng có điểm hiệu dụng thấp nhất và phần bài yếu nhất. Điểm phần yếu dưới 0,80 dẫn đến `mistake_retry`, còn lại là `lesson_recall`. Đây là quyết định tạo thẻ, phạm vi hẹp hơn API next-action. |

**Điểm cần kiểm tra trước khi hiển thị phần trăm.** [Knowledge map](../backend/src/routes/review.routes.ts) lấy α/(α+β), còn [schema](../packages/db/prisma/schema.prisma) mặc định α=β=1. Nếu chỉ đi qua luồng Quiz hiện tại, trạng thái có thể đã là `proficient` nhưng phần trăm vẫn là 50%. Đặt biến MASTERY_MODEL chỉ đổi nhãn trong route này. Cần kiểm tra nguồn cập nhật thực tế của α, β trước khi dùng số này để tư vấn học viên.

**Ý nghĩa của việc xem lời giải.** Trong [Quiz](../backend/src/services/quiz-attempt.service.ts), `solutionRevealed` cho biết phản hồi có hiển thị lời giải sau khi nộp. Hàm Bayesian lại cho điểm bằng chứng bằng 0 nếu cờ này bật. Trước khi tích hợp cần phân biệt đã xem trước khi trả lời với được xem sau khi làm đúng.

### 6.3. Lập lịch ôn trên cùng một thẻ

Đã chạy [bộ lập lịch TypeScript](../backend/src/algorithms/fsrs6-scheduler.ts) và `review/Fsrs6Scheduler.java` trên thẻ đang ôn, độ ổn định 2 ngày, độ khó 5, đã ôn 2 lần, chưa quên lần nào, lần ôn trước cách đúng 1 ngày. Không gợi ý, không có nhận xét gần đúng. Mỗi dòng dùng cùng trạng thái ban đầu.

| Đầu vào | SopiSkill, mức và thời gian chờ | Reverse Engineer, mức và thời gian chờ |
|---|---|---|
| Sai | Again · 0 giờ | Again · 8 giờ |
| Đúng trong 1 giây | Easy · 360 giờ | Good · 118 giờ |
| Đúng trong 6 giây | Good · 216 giờ | Easy · 258 giờ |
| Đúng trong 10 giây | Good · 216 giờ | Good · 118 giờ |
| Đúng trong 30 giây | Hard · 96 giờ | Hard · 64 giờ |

Cả hai dùng đường cong quên dạng lũy thừa với số mũ −0,5 và mức nhớ 90% khi thời gian bằng độ ổn định. **Ngay cả khi cùng xếp Good, lịch vẫn khác.** TypeScript dùng hệ số tăng giảm riêng và làm tròn theo ngày. Java dùng bộ 21 tham số, phân biệt ôn cùng ngày, quên và nhớ lại, rồi tính khoảng cách theo giờ.

[Route nộp ôn](../backend/src/routes/review.routes.ts) của SopiSkill bỏ trống tham số thời gian đã qua nên hàm luôn dùng mặc định 1 ngày. Java lấy chênh lệch từ lastReviewAt. Khi đánh giá lịch, cần thêm ca ôn sau 10 phút và sau 30 ngày. Cũng cần phân biệt tạo thẻ ngay khi sai Quiz với khoảng chờ sau khi tiếp tục sai trong buổi ôn.

### 6.4. Chấm tự luận và truy xuất tài liệu

- [Bộ chấm Quiz](../backend/src/services/short-grader.service.ts) có thể chuyển sang LLM khi độ tin cậy nằm trong khoảng từ 0,45 đến dưới 0,80 và provider được cấu hình. Trong Review, câu ngắn lại so chuỗi sau khi bỏ khoảng trắng hai đầu và đổi chữ thường. Cùng một cách diễn đạt tương đương có thể nhận hai kết quả khác nhau.
- `Reverse Engineer/ai-engine/app/agents/short_grader.py` có nhánh kiểm tra từng ý, xác suất hợp lệ, điểm đã hiệu chỉnh và độ tin cậy. Có cơ chế yêu cầu chấm lại và phản hồi theo ý thiếu. Phải kiểm thử riêng từng provider vì mã có cả đường chạy giả lập.
- [AI service hiện tại](../ai-service/app.py) tạo embedding bằng hashing. `Reverse Engineer/ai-engine/app/rag/repository.py` có nhánh kết hợp thứ hạng vector và tìm kiếm toàn văn bằng Reciprocal Rank Fusion, cộng 1/(k + thứ hạng) cho từng danh sách. Chưa thấy bước hợp nhất tương đương trong luồng đã rà soát của SopiSkill. Muốn so sánh chất lượng cần dùng cùng bộ tài liệu và câu hỏi có trang nguồn xác định.

### 6.5. Khuyến nghị kiểm chứng

1. Giữ DAG và rule-v1 làm mốc. Kiểm tra sự nhất quán giữa trạng thái kỹ năng, phần trăm trên bản đồ và gợi ý tiếp theo.
2. Ghi nhận thời gian ôn thực tế và so sánh lịch khi ôn sớm, đúng hạn và trễ. Đánh giá khả năng nhớ ở lượt tiếp theo cùng số lượt ôn mỗi ngày.
3. Chạy Bayesian ngoại tuyến theo thứ tự thời gian, chỉ dùng dữ liệu có trước từng dự đoán. So sánh với mốc xác suất thực nghiệm theo trạng thái rule-v1 bằng Brier score và độ hiệu chỉnh. Tách nhóm trả lời rất nhanh, có gợi ý, làm lại và từng xem lời giải.
4. Dùng chung bộ ca tự luận cho Quiz và Review. Đo riêng tỉ lệ chấp nhận câu sai, từ chối câu đúng và chi phí gọi LLM. Chỉ đưa thay đổi vào luồng chính khi nhóm thống nhất tiêu chí.

**Cách kiểm tra.** Chạy các hàm TypeScript bằng Node và tsx. Biên dịch bản sao tạm của hai lớp Java, bỏ khai báo package và annotation Spring để gọi trực tiếp, giữ nguyên công thức. Chưa chạy toàn bộ ứng dụng Java hoặc thử nghiệm trên người học. Không có thay đổi trong mã nguồn của hai dự án.

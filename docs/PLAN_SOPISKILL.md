# Kế hoạch hoàn thiện SopiSkill cho đồ án môn học

**Đang triển khai · 1.5 · 31/12/2026 · Đối chiếu mã tại `3c7e73d` trên nhánh `Huu`**

**Tiến độ 65/70 mục · Theo dõi** — [x] là phần đã thực hiện cục bộ. Các mục chờ kiểm thử, duyệt hoặc tích hợp vẫn để trống. [Bằng chứng kiểm tra](evidence/learning-loop.md).

[Bàn giao cho phiên tiếp theo](BAN_GIAO_SESSION.md)

**Mục tiêu demo đầy đủ** — Một sinh viên tạo khóa học từ tài liệu, làm sai một câu, nhận gợi ý có lý do, ôn đúng và thấy lịch ôn thay đổi. Khi sang khóa thứ hai, hệ thống nhận ra kiến thức liên quan và cho sinh viên xác nhận bằng một bài kiểm tra ngắn.

**Mục tiêu kỹ thuật** — Hướng tới tương đồng chức năng và hành vi thuật toán với Reverse Engineer. Giữ Express, TypeScript, PostgreSQL, Prisma, React và dịch vụ Python hiện có. Đánh giá bằng cùng đầu vào và đầu ra quan sát được. Mọi khác biệt chủ đích phải có ví dụ và lời giải thích.

**Thời gian dự kiến** — 4 tuần cho 3 người theo [bản nháp kiến trúc](ARCHITECTURE.md). Đây là ước lượng để chia việc. Nhóm cần đối chiếu với lịch môn học, máy chạy mô hình và ngân sách API vào ngày đầu. Nếu thiếu thời gian, ưu tiên hoàn thành luồng học và ghi rõ phần chưa đạt mức tương đồng.

**Mức bàn giao trong 4 tuần**

- **P0 · Bắt buộc.** Dùng một khóa đã duyệt để chạy trọn vòng Quiz → trạng thái kỹ năng → thẻ ôn → ôn đúng → lịch mới. Kiểm tra quyền, đồng bộ và giao diện thật. Phần tính lịch tối thiểu của T04 thuộc P0.
- **P1 · Mục tiêu tương đồng.** Hoàn thiện đối chiếu FSRS-6, so sánh Bayesian, kết hợp độ nhớ với DAG, nhận diện kỹ năng xuyên khóa, chấm local/API và truy xuất tài liệu. Ghi riêng từng phần chạy trực tiếp hay mới thử độc lập. Hoàn thành P0 chưa đủ để tuyên bố tương đồng.
- **P2 · Khi còn thời gian.** Hoàn thiện trang phụ. Không để dữ liệu mẫu xuất hiện như dữ liệu thật ở bất kỳ mức bàn giao nào.

## 1. Phạm vi đã chọn

| Câu hỏi khi bảo vệ | Thành phần cần làm | Bằng chứng cần trình bày |
|---|---|---|
| Người học đã biết gì? | Rule-based làm mốc, Bayesian Mastery để so sánh, cosine similarity để nhận diện kỹ năng liên quan | Cùng ba câu đúng nhưng khác thời gian trả lời. Hai khóa có chung một kỹ năng. |
| Nên học gì tiếp? | Đồ thị kỹ năng KC/DAG, điều kiện tiên quyết và Adaptive Policy | Chuỗi A → B → C. Khi A còn yếu, hệ thống giải thích vì sao cần củng cố A. |
| Khi nào cần ôn? | Sổ lỗi sai, thẻ ôn, FSRS-6 | Cùng một thẻ được ôn sau 10 phút và sau 30 ngày có lịch phù hợp với từng tình huống. |
| AI giúp học như thế nào? | Phỏng vấn, sinh khóa, Hybrid RAG, chấm tự luận và Tutor | Chỉ ra đoạn nguồn, lý do chấm và thời điểm chuyển từ mô hình local sang API. |

**Giới hạn** — Không đưa Reel, TTS, mạng học sâu theo dõi kiến thức, học tăng cường, huấn luyện LLM riêng hay chuyển kiến trúc microservices vào kế hoạch. Chưa có dữ liệu người học thật. Dùng dữ liệu mô phỏng và ca do nhóm gán nhãn để kiểm tra hành vi.

## 2. Chia việc và lịch thực hiện

Ba vai trò dưới đây là gợi ý để nhóm tự phân công. Mỗi Issue có một người phụ trách chính và một người khác review. Mã việc trong tài liệu là ký hiệu lập kế hoạch, chưa phải số Issue trên GitHub.

| Mốc | A · Backend và dữ liệu | B · Thuật toán và AI | C · Giao diện và kiểm thử | Điều kiện qua mốc |
|---|---|---|---|---|
| Tuần 1, ngày 1–5 | T01, sau đó T02 trên một câu trắc nghiệm | T03, lập bộ ca và kiểm tra sớm khả năng chạy mô hình local | Kiểm kê UI, trình duyệt luồng P0, thử hai tài khoản với upload | Có test API từ sai đến ôn đúng, không chèn thẻ bằng tay |
| Tuần 2, ngày 6–10 | Hoàn tất T02, nối T04a, kiểm tra phân trang và gửi lại | T04a, T04b và T05 trên cùng bộ ca | Nối UI P0 đã duyệt, kiểm tra tải lại, mất mạng và đổi tài khoản | Ngày 10 chạy P0 từ trình duyệt. Thiếu mắt xích nào thì xử lý trước khi mở rộng |
| Tuần 3, ngày 11–15 | T06a, nối nguồn và chương vào job của T08 | T06b, T07, thử truy xuất T08 trên một tài liệu | Nối màn hình P1 theo API đã có, cùng A chuẩn bị bộ câu gán nhãn | Mỗi tính năng P1 có ca chạy được hoặc ghi rõ trở ngại |
| Tuần 4, ngày 16–20 | Tích hợp T08, rà quyền và chạy trên DB sạch | Chốt bảng so sánh T04–T08 và chi phí | T09, kiểm tra giao diện và tổng duyệt | Ngày 18 đóng phạm vi, ngày 19 tổng duyệt, ngày 20 bàn giao |

**Thứ tự phụ thuộc** — Ngày 1–2 chốt dữ liệu tối thiểu của T03 để A triển khai T02. T04a dùng thẻ T02. T04b và T05 có thể chạy độc lập. T06a cần T04a và DAG, không cần chuyển sang Bayesian. T06b và T08 dùng chung mô hình tạo vector, cần xác minh từ tuần 1. T07 có thể thử riêng trước khi nối vào Quiz. T09 thu thập bằng chứng từ tuần 1.

**Mốc điều chỉnh ngày 10** — Nếu P0 chưa đạt, cả nhóm tập trung vào ca lỗi đầu tiên và chạy lại từ đầu. Khi triển khai P1, ưu tiên một đường đi hoàn chỉnh với hai khóa, một tài liệu và một cặp kỹ năng dùng chung. Các bộ đo lớn ở mục 5 có thể tiếp tục sau đợt demo, nhưng phải ghi số ca thực đã chạy.

## 3. Danh sách công việc và tiêu chí nghiệm thu

### T01 · Ổn định môi trường và quyền truy cập — P0

- [x] Ghi lại 3 lỗi ban đầu tại 3c7e73d trong [báo cáo đối chiếu](BAO_CAO_SO_SANH_SOPISKILL.md). Xem kết quả trên cây làm việc trong [biên bản kiểm tra](evidence/learning-loop.md).
- [x] Chỉ ghi mã lỗi, request ID và job ID cần thiết. Kiểm tra cả lỗi nhà cung cấp AI. Bổ sung các route còn thiếu vào kiểm thử GET, POST, PATCH, PUT và DELETE. Xóa điểm tự luận của fixture trước khi xóa lượt làm.
- [x] Với PUT nội bộ, xác thực trước khi đọc file lớn, kiểm tra chủ sở hữu và kích thước. Frontend chỉ gắn token cho đúng API nội bộ. Giữ nguyên cách upload MinIO.
- [x] Kiểm tra [hàng đợi Quiz](../frontend/src/shared/offline/quizOfflineQueue.ts) và [cache bài học](../frontend/src/shared/offline/offlineDb.ts) trên máy dùng chung. Các khóa hiện dựa vào ID lượt gửi hoặc bài học. Phân tách dữ liệu theo tài khoản, dừng đồng bộ khi đổi phiên. Không phát lại bản ghi cũ chưa xác định chủ sở hữu.
- [x] Thử trình duyệt thật với hai tài khoản dùng chung IndexedDB và đăng xuất giữa lúc mất mạng.
- [x] Chạy toàn bộ suite hai lần trên DB test riêng. Không có lỗi dọn dữ liệu. Thiếu token trả 401, người khác ghi tài liệu trả 404, file gốc còn nguyên. Kiểm tra log bằng dữ liệu giả.

**Điểm sửa** — [Error handler](../backend/src/middlewares/error-handler.ts), [route nguồn](../backend/src/routes/sources.routes.ts), [client upload](../frontend/src/features/resources/api.ts), [ma trận route](../backend/tests/security-route-matrix.test.ts).

### T02 · Nối Quiz → Mastery → Review — P0

- [x] Chấm trên server theo đúng phiên bản câu hỏi và mapping đã duyệt. Lưu attempt, event, cập nhật kỹ năng, lỗi sai, thẻ ôn và quyết định liên quan trong giao dịch nhất quán.
- [x] Áp dụng bảng hành vi bên dưới. Tận dụng khóa duy nhất hiện có của thẻ theo user, skill và phiên bản câu hỏi. Xử lý riêng trường hợp đổi mapping để tránh nhân đôi thẻ.
- [x] Trả danh sách đến hạn đúng page, limit và total. Lọc trước khi phân trang, sắp theo hạn rồi ID. Kiểm tra 21 thẻ, trang cuối, trang rỗng và quyền của người khác.
- [x] Chấm ghép cặp phải kiểm tra đủ các khóa, mỗi khóa trái chỉ dùng một lần. Chế độ hai lần thử phải ẩn lời giải ở lần sai đầu.
- [x] Kiểm thử nộp đồng thời và phát lại cùng khóa. Lưu thay đổi lịch và kết quả chống trùng trong cùng giao dịch. Chấm AI ngoài giao dịch và xác minh lại trước khi ghi.
- [x] Mô phỏng mất phản hồi sau khi server ghi lịch, chờ 10 giây rồi gửi lại bằng trình duyệt. Xác minh chỉ có một lần cập nhật.
- [x] Đóng băng durationMs khi thử lại cùng câu trả lời trên ReviewPage. Đổi đáp án sau lỗi thì dùng khóa mới.

| Hành động | Kết quả bắt buộc |
|---|---|
| Sai Quiz lần đầu | HTTP 201. Một attempt, một event, một lỗi mở và một thẻ đến hạn ngay. Nếu đây là lượt đầu của KC, mastery vẫn là insufficient_data |
| Gửi lại cùng Idempotency-Key và payload | Quiz hoặc Review trả kết quả cũ với HTTP 200. Không tăng bộ đếm, không đổi lịch |
| Dùng lại khóa với đáp án khác | HTTP 409 và `IDEMPOTENCY_CONFLICT` |
| Sai lại với khóa mới | Tăng số lần sai, cập nhật thẻ hiện có. Mở lại lỗi nếu đã đóng |
| Ôn sai | Giữ lỗi mở và đặt lần ôn kế tiếp theo bộ lập lịch |
| Ôn đúng | Đóng lỗi, ghi thời điểm giải quyết, cập nhật lịch đúng một lần |
| Đọc lại next-action | Không phát sinh bản ghi hoặc thay đổi trạng thái |

**Hai ca phân biệt thẻ ôn và mastery** — Theo [rule-v1](../backend/src/algorithms/rule-mastery.ts), chưa đủ 3 lượt thì chưa đủ dữ liệu. Dùng KC nền A duy nhất trong ca đầu. Sai một lần tạo thẻ ngay và ưu tiên OPEN_MISTAKE_DUE nếu thẻ đủ điều kiện. Ở ca thứ hai, nộp theo thứ tự đúng → sai → sai trên cùng A với ba khóa khác nhau. Khi đó kỳ vọng needs_review. RECENT_ERRORS được chọn khi không có thẻ đến hạn đủ điều kiện. Nếu ôn đúng, thẻ chuyển sang kỳ sau. Trạng thái Quiz chỉ đổi khi có bằng chứng Quiz mới theo phạm vi T03.

**Nghiệm thu** — Chạy từ API Quiz đến API Review bằng hai tài khoản. Test chỉ tạo dữ liệu đầu vào của khóa học. Không chèn sẵn lỗi và thẻ như [fixture Wave 2](../backend/tests/w10-wave2-be.test.ts).

**Điểm sửa** — [Quiz service](../backend/src/services/quiz-attempt.service.ts), [Review](../backend/src/routes/review.routes.ts), [idempotency](../backend/src/services/idempotency.service.ts).

### T03 · Chuẩn hóa bằng chứng học tập — P0

- [x] Lập bảng đối chiếu dữ liệu thực tế với dữ liệu cần dùng gồm user, KC, phiên bản mapping và câu hỏi, thời gian, đúng/sai, số lần thử, gợi ý, Tutor, thời điểm xem lời giải và nguồn Quiz hoặc Review. Ghi rõ trường nào chưa thu thập được.
- [x] Phân biệt xem đáp án trước khi làm với việc server hiển thị lời giải sau khi nộp. Không coi mọi câu đúng có lời giải trả về là đã dùng trợ giúp.
- [ ] Chốt cách lưu bằng chứng ôn. [Schema](../packages/db/prisma/schema.prisma) hiện yêu cầu mỗi LearningEvent gắn với một QuizAttempt duy nhất. Đề xuất lưu lượt ôn riêng nếu cần cập nhật mastery từ Review. Trước khi được duyệt, chỉ cập nhật lịch và lỗi khi ôn, giữ mastery theo Quiz. Không tạo attempt giả.
- [x] Tạo dữ liệu mô phỏng có seed cố định cho người mới, người đã biết, người trả lời nhanh, người dùng gợi ý, người sai liên tiếp và người quay lại sau 30 ngày. Thêm chuỗi A → B → C và một kỹ năng độc lập D.
- [x] Chạy [kịch bản mô phỏng](../backend/src/scripts/evaluate-mastery.ts) với 3 seed, 6 nhóm, 20 lượt mỗi nhóm.

**Nghiệm thu** — Phát lại cùng lịch sử cho cùng kết quả. Mỗi lượt có nguồn xác định. Thiếu thời gian hoặc gợi ý được đánh dấu thiếu, không tự suy diễn là đoán mò.

### T04 · Lập lịch ôn

**T04a · P0** — Nối lịch thật vào Review. Kiểm tra riêng thời điểm thẻ xuất hiện sau Quiz và thời điểm hẹn lại sau khi ôn.

- [x] Tính thời gian thực từ lastReviewAt, giữ phần lẻ và xử lý lần đầu riêng trong [Review](../backend/src/routes/review.routes.ts).
- [x] Dùng dueAt và nextDueAt theo UTC. scheduledDays là số ngày trọn vẹn. Lần ôn đầu sai hẹn lại sau 4 giờ. UI hiện giờ hẹn thay vì “sau 0 ngày”.
- [x] Nạp lại thẻ và bản đồ sau khi ôn. Lấy hạn gần nhất từ các thẻ có câu hỏi, lấy độ nhớ từ thẻ vừa ôn gần nhất, giữ trạng thái kỹ năng theo Quiz.
- [x] Kiểm thử thẻ mới, ôn sau 10 phút, 1 ngày, 30 ngày, dữ liệu thời gian thiếu và nhiều lần gửi lại. Kiểm tra xác suất nhớ nằm trong [0,1], giảm theo thời gian và xấp xỉ 0,9 khi thời gian bằng độ ổn định.
- [x] Chạy đủ 5 mốc giờ của bảng bên dưới bằng test tự động đối chiếu kết quả Java đã ghi.

**T04b · P1** — Đối chiếu với `review/Fsrs6Scheduler.java`. Kiểm tra bộ tham số, bốn mức Again/Hard/Good/Easy và cách làm tròn theo giờ cho thẻ mới, ôn cùng ngày, nhớ lại và quên. Ghi phiên bản thuật toán. Khi đổi công thức, đề xuất giữ nguyên hạn thẻ cũ đến lần ôn tiếp theo.

- [x] Đối chiếu 16 khoảng hẹn của Java với TypeScript, gồm thẻ mới và ba khoảng ôn cho cả bốn mức. [Kết quả](evidence/learning-loop.md#t04-và-t06).

**Ca so sánh đã có** — Thẻ đã ôn 2 lần, độ ổn định 2 ngày, độ khó 5, chưa quên, lần trước cách 1 ngày, không gợi ý. Các dòng độc lập. Đây là mốc hành vi của hai phiên bản, chưa chứng minh lịch nào giúp học tốt hơn.

| Kết quả | SopiSkill trước sửa | Reverse Engineer và SopiSkill sau sửa |
|---|---:|---:|
| Sai | 0 giờ | 8 giờ |
| Đúng sau 1 giây | 360 giờ | 118 giờ |
| Đúng sau 6 giây | 216 giờ | 258 giờ |
| Đúng sau 10 giây | 216 giờ | 118 giờ |
| Đúng sau 30 giây | 96 giờ | 64 giờ |

**Nghiệm thu** — So sánh tự động từng dòng và thêm ca cùng ngày. Mỗi sai lệch còn lại phải ghi rõ nguyên nhân, ảnh hưởng tới người học và quyết định của nhóm.

### T05 · Đánh giá Bayesian Mastery — P1

- [x] Giữ [rule-v1](../backend/src/algorithms/rule-mastery.ts) làm mặc định và mốc so sánh. Chạy [Bayesian](../backend/src/algorithms/bayesian-mastery.ts) ngoại tuyến trên cùng dữ liệu theo thứ tự thời gian.
- [x] Giải thích bằng hai biến α và β đại diện cho bằng chứng đúng và sai. Điểm ước lượng bằng α/(α+β). Chạy bản đơn giản trước, sau đó đo riêng ảnh hưởng của mỗi yếu tố như giảm trọng số lịch sử, số lần sai, gợi ý và tốc độ.
- [x] Đối chiếu với `review/BayesianMasteryService.java`. Bản Java giảm trọng số lịch sử theo hệ số 0,92 và giới hạn điểm câu đúng quá nhanh. Phân biệt giảm trọng số quan sát với giảm điểm đúng. Hai phép này cho kết quả khác nhau.
- [x] Bản đồ hiện modelType và modelVersion từ cùng mô hình với luồng ghi. UI ẩn xác suất mặc định của Bayesian khi dùng rule-v1.
- [ ] Nếu được duyệt chạy trực tiếp, xác định cách lưu song song hoặc tính lại từ lịch sử. Khóa trạng thái hiện chỉ có user và skill. Tránh ghi đè mốc rule-v1 khi so sánh.

- [x] Bổ sung chế độ đọc lại lịch sử theo user, KC và mapping, không ghi DB. Loại tài khoản demo khi đo.
- [ ] Đánh giá trên dữ liệu được phép dùng của người học thật. DB hiện có 5 sự kiện demo và 0 sự kiện ngoài nhóm này.

**Nghiệm thu** — Giải thích được vì sao ba câu đúng trong 1 giây và 10 giây đều đạt proficient theo rule-v1 nhưng cho hai mức khác nhau trong bản Java. Chỉ đổi model mặc định sau khi nhóm duyệt và có bằng chứng phù hợp. Dữ liệu mô phỏng chỉ đủ để xác minh hành vi.

### T06 · Gợi ý học tiếp và kế thừa kiến thức — P1

**T06a · Chính sách gợi ý**

- [x] Giữ kiểm tra DAG, chặn cả chuỗi phụ thuộc khi thiếu tiên quyết. Loại kỹ năng bị chặn trước khi sắp ưu tiên.
- [x] Giữ đúng [ADAPT-01](API_CONTRACTS.md). GET next-action chỉ trả quyết định đã lưu gần nhất hoặc `data: null`. Không tính lại quyết định khi đọc. UI hiển thị việc ôn đến hạn từ reviews/due tách khỏi gợi ý của lượt Quiz hoặc Review gần nhất.
- [x] Thử riêng phiên bản chính sách kết hợp trí nhớ. Trong tập KC hợp lệ, ưu tiên thẻ đến hạn có lỗi mở, sau đó thẻ đến hạn khác theo khả năng nhớ tăng dần. Nếu thiếu dữ liệu độ nhớ, dùng hạn sớm nhất. Phân xử đồng hạng bằng skillKey. Khi không có thẻ phù hợp, giữ thứ tự adaptive-v1. So với v1 ở cùng thời điểm.
- [x] Ghi adaptive-memory-v1 trong giao dịch Quiz và Review theo mapping đã duyệt. Ưu tiên OPEN_MISTAKE_DUE rồi REVIEW_DUE. Giữ rule-v1 cho Quiz.
- [x] Thử recommendWithMemory ngoại tuyến với thẻ chưa tới hạn, lỗi đang mở, độ nhớ thấp và cạnh tiên quyết gián tiếp.
- [x] Kiểm thử qua đêm không có Quiz mới. Danh sách đến hạn thay đổi đúng theo đồng hồ, GET next-action không sinh thêm bản ghi. Ôn xong thì bỏ nhắc thẻ đã dời hạn, không báo đã thành thạo chỉ vì vừa ôn đúng.

**T06b · Chuyển giao giữa hai khóa**

- [x] Với hai khóa của cùng người, so khớp tên và mô tả KC bằng cosine similarity. Dùng cặp cùng nghĩa, gần nghĩa và trùng tên khác nghĩa để chọn ngưỡng. Mốc 0,82 của bản Java chỉ là điểm thử ban đầu.
- [x] Đề xuất kiểm tra ngắn để xác nhận kiến thức cũ trước khi miễn học. Không tự sao chép trạng thái thành thạo hoặc mở khóa vượt điều kiện DAG. Ghi rõ khác biệt với bản Java dùng mức tương đồng để khởi tạo Bayesian.

- [x] Để kiểm tra ngắn thực sự có tác dụng, dùng câu hỏi của khóa đích đã gắn KC và gửi qua Quiz bình thường. Theo rule-v1, ba lượt đầu đều đúng có thể đưa KC mới lên proficient. Nếu không đủ câu, giữ trạng thái thiếu dữ liệu và cho học tiếp. Gửi lại một lượt không tính thành ba lượt.

**Nghiệm thu** — Khi A yếu, B và C chưa được đề xuất dù B từng đạt. Khi A và B cùng đạt, C chưa có dữ liệu và không có mục ưu tiên cao hơn, kỳ vọng next_lesson cho C. Sang khóa mới, hệ thống nhận ra KC tương đương và giải thích nguồn gợi ý. Người B không nhận lịch sử của người A.

### T07 · Chấm tự luận kết hợp local và API — P1

- [x] Dùng cùng quy tắc cho Quiz và Review. So khớp đáp án chuẩn trước, sau đó dùng mô hình local cho diễn đạt tương đương. Chuyển API khi điểm chưa đủ chắc chắn và cấu hình cho phép.
- [x] Quiz và Review dùng chung hàm chấm tự luận. Trả 503 GRADING_UNAVAILABLE khi không nhận được kết quả hợp lệ. Đã thử mất dịch vụ và gửi lại cùng khóa cho Quiz.
- [x] Đối chiếu [bộ chấm hiện tại](../backend/src/services/short-grader.service.ts) với `ai-engine/app/agents/short_grader.py`. Kiểm tra phủ định, thiếu ý, câu gần đúng và yêu cầu người dùng cố thay đổi cách chấm.
- [x] Xác minh dịch vụ cục bộ trả mock. [Bốn ví dụ kiểm tra](evidence/learning-loop.md#t07--kiểm-tra-chấm-tự-luận) có một câu đúng nghĩa bị từ chối.
- [x] Chạy XLM-R Phase 5C local và kiểm tra lại câu đúng nghĩa bị từ chối. Ngân sách API bằng 0, API chỉ dùng mock trong test. Tách kết quả mock, local và API. Đặt thời gian chờ, giới hạn gọi và ngân sách trước khi chạy. Nếu không chấm được, trả trạng thái phù hợp theo hợp đồng đã duyệt, tránh tự ghi sai cho sinh viên.
- [ ] Tạo bộ 60 câu mới do hai thành viên gán nhãn độc lập, chia 20 câu chọn ngưỡng và 40 câu kiểm tra giữ riêng. Không dùng các biến thể cùng câu ở cả hai phần.

**Nghiệm thu** — Cùng dữ liệu và ngữ cảnh cho kết quả nhất quán giữa Quiz và Review. Báo số câu chấm sai theo từng nhóm, tỷ lệ chuyển API, độ trễ và chi phí. [Benchmark cũ](../ai-service/benchmark_short_grader.py) dùng mock nên cần báo riêng.

### T08 · Tạo khóa, Hybrid RAG và Tutor — P1

- [x] Kiểm tra hai đường tạo khóa từ chủ đề và từ tài liệu. Theo dõi từ câu trả lời phỏng vấn, mục tiêu và chương đã chọn tới đầu vào generation, đề cương và bài học. Làm mới trang không mất lựa chọn.
- [x] Đã nối sourceId và selectedSectionAnchors qua [service](../backend/src/services/generation.service.ts) và CourseSource. Kiểm tra quyền, chương không tồn tại, gửi lại cùng khóa nhưng đổi chương và nội dung nhận được ở adapter mô phỏng.
- [x] Trích xuất văn bản local (đã kiểm tra TXT), chia đoạn theo tiêu đề và lưu vị trí nguồn. Nếu không đọc được file, báo lỗi và cho thử lại. Không tạo chương giả rồi chuyển sang ready.
- [x] Kiểm tra đường đọc từ MinIO và các định dạng PDF, DOCX với tài liệu nhiều trang.
- [x] Đánh giá mô hình embedding ngữ nghĩa local trên cùng bộ tài liệu. E5 mã hóa ứng viên và truy vấn trong cùng yêu cầu. Chỉ mục lưu trữ giữ hashing. Đã thử xếp lại 12 truy vấn.
- [x] Tích hợp PostgreSQL full-text và vector hashing 384 chiều, hợp nhất thứ hạng bằng RRF. Kiểm tra với nguồn văn bản hai chương. Đây là mốc từ vựng.
- [x] Sinh khóa theo cấu trúc đã duyệt với provider mock. Kiểm tra câu hỏi, đáp án, KC, cạnh DAG và trích dẫn trước khi cho phê duyệt. Tutor dùng đúng bài đang học, gợi ý từng bước, chỉ nguồn và nói rõ khi thiếu căn cứ.
- [x] Kiểm tra hai tài liệu tương tự thuộc hai tài khoản. Kiểm tra quyền trước truy xuất, trước khi chuyển sang adapter giả lập và trong đoạn trích trả về.
- [x] Kiểm chứng trích dẫn cuối trên UI Tutor và phản hồi khi thiếu căn cứ.
- [x] DeepSeek Reasoner tạo bài từ chương 2 của tài liệu tự soạn, duyệt thành công.

**Nghiệm thu** — Một khóa từ chủ đề và một khóa từ tài liệu đi tới Quiz. Chọn chương 2 thì tài liệu dẫn chứng thuộc chương 2. Tài khoản khác không đọc được đoạn riêng tư. Tắt API vẫn có thể học bài đã tạo và làm Quiz trắc nghiệm.

**Điểm sửa** — [Hợp đồng generation](../packages/shared/src/generation.ts), [generation service](../backend/src/services/generation.service.ts), [AI service](../ai-service/app.py), [Tutor](../backend/src/services/tutor.service.ts), [giao diện tạo khóa](../frontend/src/features/courses/CreateCoursePages.tsx).

## 4. UI/UX · Kế hoạch giao diện theo hành trình người học

**Mục tiêu** — Từ mỗi màn hình, sinh viên biết mình đang học gì, vì sao hệ thống gợi ý bước đó và có thể làm gì ngay. Giữ React/Vite, tận dụng các component hiện có. Đối chiếu hành vi với Reverse Engineer qua các trang trong `frontend/src/app/` của bản tham chiếu. Phần này dựa trên đọc mã và route. Cần mở hai bản trên cùng kích thước màn hình trước khi kết luận về độ tương đồng thị giác.

### 4.1. Hiện trạng lúc lập kế hoạch, trước thay đổi

1. **Sổ lỗi sai.** [LessonQuizSection](../frontend/src/features/learning/LessonQuizSection.tsx) thông báo đã ghi lỗi khi người học sai và lời giải được mở. Luồng Quiz hiện chưa tạo thẻ tương ứng. Sau T02, chỉ xác nhận đã lưu khi API bảo đảm giao dịch thành công. Khi đang chờ đồng bộ, hiển thị đúng trạng thái chờ.
2. **Hoàn thành bài thật.** Trong [App.tsx](../frontend/src/App.tsx), đường dẫn kết thúc bài hiện gắn với ID demo. [LessonComplete](../frontend/src/features/learning/LessonPages.tsx) đọc snapshot mẫu. Cần trang kết quả cho bài thực, mở lại được sau khi tải lại trang và không lẫn điểm mẫu.
3. **Nối đúng đích.** [AdaptiveOverview](../frontend/src/features/learning/AdaptiveOverview.tsx) có gợi ý sang bài. [ReviewPage](../frontend/src/features/learning/ReviewPage.tsx) đã có thẻ ôn, bản đồ và sổ lỗi. Kiểm tra nút từ gợi ý mở đúng kỹ năng, thẻ hoặc bài. Nếu không xác định được bài phù hợp, mở chi tiết kỹ năng thay vì đoán theo vị trí bài.

**Đối chiếu dữ liệu giao diện tại thời điểm lập kế hoạch**

| Thông tin trên màn hình | Nguồn và cách kiểm tra |
|---|---|
| Trạng thái sau Quiz | Theo [QUIZ-02 và LEARN-01](API_CONTRACTS.md), phản hồi nộp bài giữ masteryStatus là insufficient_data để phát lại ổn định. Đọc learner-state sau khi nộp thành công hoặc đồng bộ xong. Kiểm tra bằng ba lượt đúng liên tiếp. |
| Số thẻ đến hạn | Sau khi hoàn thành phân trang T02, dùng meta.total của reviews/due. [Thông báo](../backend/src/routes/me.routes.ts) đang dựa trên trạng thái needs_review và giới hạn 5 kỹ năng. Không dùng số thông báo làm số thẻ. |
| Chuyển trang ôn | ReviewPage đang tải trang đầu với 20 thẻ. Thêm cách xem các thẻ còn lại. Với 21 thẻ, ôn xong thẻ đầu rồi tải lại vẫn phải tìm được thẻ thứ 21 mà không bỏ sót thẻ giữa hai trang. |
| Lịch tiếp theo | Hiện ngày giờ từ nextDueAt theo múi giờ máy. Kiểm tra hạn 8 giờ, qua nửa đêm và nhiều thẻ cùng KC. Không hiển thị “sau 0 ngày”. |
| Liên kết KC → bài | [Hàm chọn bài](../frontend/src/features/learning/adaptiveDisplay.ts) đang dựa vào tiêu đề hoặc vị trí. Đề xuất xác định qua QuestionSkill của mapping đã duyệt → phiên bản câu hỏi → bài. Khi chưa có liên kết tin cậy, cho mở lộ trình khóa thay vì tự chọn bài đầu tiên. |
| Kết quả và bài gần nhất | Ngày 2, A và C xác định API có thể khôi phục kết quả sau tải lại. Đề xuất chỉ tính câu thuộc phiên bản đang học, có ít nhất một lượt được server ghi nhận. Nếu thiếu dữ liệu, trình nhóm chốt API đọc theo chủ sở hữu. Tạm hiển thị kết quả phiên hiện tại và liên kết về khóa, đánh dấu chưa đạt ca khôi phục. |

### 4.2. Màn hình và tiêu chí nghiệm thu

| Ưu tiên | Màn hình | Thao tác và dữ liệu cần có | Kiểm tra khi demo |
|---|---|---|---|
| P0 | Đăng nhập và làm quen · `/login`, `/onboarding` | Hướng dẫn ngắn, lỗi ngay tại trường nhập, quay về trang đã yêu cầu sau đăng nhập | Mở liên kết bài học khi chưa đăng nhập. Đăng nhập xong quay lại đúng bài của mình |
| P0 | Trang chủ · `/` | Một hành động chính theo trạng thái. Người mới thấy “Tạo khóa học”. Người đang học thấy số thẻ đến hạn và lý do nên ôn. Chỉ hiện bài gần nhất khi có dữ liệu xác nhận | Tài khoản mới không có tiến độ mẫu. Ôn xong, số thẻ cập nhật khi quay lại |
| P0 | Lộ trình · `/course/:courseId` | Hiện bài hiện tại, kỹ năng cần học trước, trạng thái từng bài và nút tiếp tục. Mở chi tiết để xem lý do | Với A → B → C, giải thích được vì sao cần học A và có nút đến A |
| P0 | Bài học và Quiz · `/lesson/:lessonId` | Nội dung dễ đọc, tiến độ câu hỏi, một nút nộp chính. Hỗ trợ bốn dạng câu hỏi. Lần sai đầu có gợi ý, thử lại và hỏi Tutor | Bấm hai lần chỉ ghi một lượt. Mất mạng vẫn giữ câu trả lời. Ghép cặp làm được bằng chạm hoặc bàn phím |
| P0 | Kết quả · `/lesson/:lessonId/complete` | Tổng kết lượt làm, kỹ năng cần luyện, gợi ý có lý do và nút mở đúng đích. Chốt định nghĩa hoàn thành trước khi hiện phần trăm | Tải lại vẫn đúng bài, không tăng số lượt. Nếu API thiếu dữ liệu, ghi rõ phần chưa thể tổng hợp |
| P0 | Ôn tập · `/review` | Mặc định mở thẻ đến hạn. Tách rõ “Ôn hôm nay”, “Sổ lỗi sai” và “Bản đồ kỹ năng”. Khi ôn đúng, hiện lịch mới theo giờ địa phương | Hết thẻ vẫn có thể mở bản đồ và quay về khóa. Lỗi tải dữ liệu không bị hiểu thành đã ôn hết |
| P1 | Tạo khóa · `/new`, `/sources`, `/new/interview`, `/new/proposal` | Hai lựa chọn chủ đề hoặc tài liệu. Chọn chương, trả lời phỏng vấn, kiểm tra đề cương, quay lại chỉnh sửa | Quay lại không mất các lựa chọn. Tài liệu lỗi có nút thử lại. Không hiển thị tiêu đề chương giả |
| P1 | Sinh khóa · `/new/generating/:jobId` | Trạng thái từ job thật, hiển thị bước đang làm nếu có. Khi lỗi, cho thử lại hoặc sửa đầu vào | Tải lại theo đúng job. Không tạo thêm khóa khi bấm lại. Không dùng phần trăm giả |
| P1 | Tutor trong bài và khi ôn | Mở cạnh nội dung trên desktop, mở toàn màn hình trên điện thoại. Giữ ngữ cảnh câu hỏi, hiển thị nguồn khi có, cho dừng và đóng | Đóng Tutor trở về đúng câu và giữ đáp án đang nhập. Không lộ đáp án khi đang ở lượt gợi ý |
| P1 | Bản đồ và chuyển khóa | Hiện tên kỹ năng, trạng thái bằng chữ, lý do và bước tiếp. Khi nhận ra kiến thức cũ, cho chọn kiểm tra nhanh hoặc học lại | Thiếu dữ liệu thì hiện “Chưa đủ dữ liệu”. Không tự đánh dấu thành thạo vì hai kỹ năng trùng tên |
| P2 | Hồ sơ, cài đặt, bảng xếp hạng | Giữ giao diện và cài đặt hữu ích. [League](../frontend/src/features/profile/ProfilePages.tsx) đang dùng dữ liệu mẫu, cần gắn nhãn hoặc ẩn trong bản nghiệm thu | Không đưa xếp hạng mẫu vào thống kê cá nhân. Ưu tiên sau khi các trang học đã ổn định |

### 4.3. Bố cục và quy tắc dùng chung

- **Máy tính** — Trang chủ đặt việc nên làm tiếp theo ở đầu, danh sách khóa phía dưới. Trong bài học, ưu tiên cột nội dung, chỉ mở khung Tutor khi cần. Bản đồ kỹ năng có danh sách thay thế để đọc quan hệ tiên quyết.
- **Điện thoại** — Dùng một cột. Giữ nút nộp trong tầm chạm và chừa khoảng trống để không che đáp án, kể cả khi bàn phím mở. Cho chọn từng cặp khi làm bài ghép. Tránh buộc người dùng kéo đồ thị để tìm bài.
- **Ngôn ngữ** — Dùng “Cần ôn”, “Đang luyện”, “Đã thành thạo” và “Chưa đủ dữ liệu”. Ví dụ gợi ý “Hai lượt gần nhất bạn đều sai về con trỏ. Ôn con trỏ trước khi học danh sách liên kết.” Chỉ dùng câu này khi dữ liệu khớp. Giữ tên mô hình và công thức trong phần báo cáo.
- **Thiết kế** — Tái sử dụng kiểu chữ, màu chủ đề, nút, biểu mẫu, thẻ câu hỏi và hộp thoại sẵn có. Không dùng màu làm dấu hiệu duy nhất. Có trạng thái focus rõ, nhãn cho nút biểu tượng và thông báo kết quả cho trình đọc màn hình.

| Trạng thái | Phản hồi mong đợi |
|---|---|
| Đang tải | Giữ bố cục ổn định, cho biết đang tải phần nào. Khóa nút gửi khi đang xử lý |
| Trống | Phân biệt chưa có khóa, chưa có bằng chứng và đã ôn hết. Mỗi trạng thái có bước tiếp phù hợp |
| Mất mạng | Hiện “Đã lưu trên thiết bị, đang chờ đồng bộ” chỉ khi lưu thành công. Không cộng điểm tạm |
| API lỗi hoặc hết phiên | Giữ bản nháp theo đúng tài khoản. Cho thử lại hoặc đăng nhập lại. Không hiện lỗi kỹ thuật thô |
| Đồng bộ xong | Làm mới trạng thái liên quan đúng một lần. Khi đổi tài khoản không hiển thị hàng đợi hay tài liệu của người trước |

### 4.4. Lịch thực hiện và kiểm tra UI

Ghép vào lịch 4 tuần ở mục 2. C phụ trách bản vẽ và tích hợp giao diện, A đối chiếu dữ liệu API, B chuẩn bị các trạng thái học viên. Theo quy ước dự án, trình Đạt duyệt thiết kế Stitch và chốt phạm vi frontend trước khi triển khai màn hình mới.

- [x] **Tuần 1 · Kiểm kê.** Đối chiếu bốn màn hình ở desktop và điện thoại, API bản tham chiếu mô phỏng. Đánh dấu phần thật, phần mẫu, trang thiếu và nút sai đích. Vẽ luồng Trang chủ → Bài học → Sai → Ôn → Kết quả để duyệt.
- [x] **Tuần 2 · P0.** Nối màn hình học, nộp bài, kết quả và ôn với T02–T04. Kiểm tra hai tài khoản và tình huống mạng chập chờn.
- [x] Đã nối GET /lessons/:lessonId/results và trang /lesson/:lessonId/complete. Đã kiểm thử bằng Chromium ở 360, 390, 768 và 1440 px, gồm tải lại, nộp sai, ôn đúng và xem giờ hẹn mới.
- [x] **Tuần 3 · P1.** Nối bản đồ, chuyển khóa, chọn chương, tiến độ job và Tutor theo API đã duyệt. Tách số đo ngoại tuyến T05 khỏi trạng thái thật. Kiểm tra lại đường quay về bài học.
- [x] Kiểm tra riêng bản đồ tri thức với tài khoản demo, sửa tràn ngang và đo lại ở 360, 390, 768, 1440 px.
- [x] **Tuần 4 · Kiểm tra nhanh.** Năm màn hình ở 360, 768 và 1440 px, sáng mặc định và tối chữ 125%, Tab, Back và tải lại trong luồng học.
- [x] **Tuần 4 · Nghiệm thu.** Rà toàn bộ liên kết, thứ tự Tab, focus và độ tương phản. Không tràn ngang cả trang, không che nút, không có đường dẫn cụt.
- [x] **Bằng chứng.** Lưu ảnh trước/sau của 5 màn hình chính gồm trang chủ, lộ trình, quiz, kết quả và ôn tập. Ghi kích thước màn hình, dữ liệu thử, kết quả mong đợi và thực tế. Chạy build và test client, sau đó kiểm tra trực tiếp bằng trình duyệt.

**Điều kiện hoàn thành UI** — Một người ngoài nhóm có thể tự tìm bài, làm sai, hiểu lý do cần ôn, ôn đúng và tìm lịch ôn kế tiếp mà không cần người hướng dẫn chỉ chỗ bấm. Ghi lại chỗ người thử mắc kẹt để sửa trước khi tổng duyệt.

## 5. T09 · Đánh giá và nghiệm thu cuối

- [x] Chạy kiểm tra backend, shared, DB, build giao diện và test Python. Ghi [kết quả cùng giới hạn](evidence/learning-loop.md).

### Bộ kiểm tra đề xuất

| Nhóm | Dữ liệu tối thiểu dự kiến | Chỉ số trình bày |
|---|---|---|
| Luồng học | 2 tài khoản, 2 khóa, 4 KC, câu hỏi đủ 4 loại | Số ca đạt, số event hoặc thẻ bị trùng, sai lệch quyền |
| Mastery | 6 kiểu học viên mô phỏng × 20 lượt, chạy lại với nhiều seed | Trạng thái sau từng lượt và số lần đổi trạng thái. Nếu đo Brier score, quy đổi rule-v1 thành xác suất bằng tập riêng và dự đoán trước khi xem đáp án tiếp theo |
| FSRS | 4 mức đánh giá × 3 khoảng thời gian, thêm thẻ mới | Chênh lệch giờ so với Java và số lượt ôn mô phỏng |
| Gợi ý | Lỗi tiên quyết, mất mạng, đến hạn qua đêm, hết bài và chuyển khóa | Lý do đúng với kịch bản, không vượt tiên quyết |
| Tự luận | 40 câu kiểm tra giữ riêng | Macro-F1, số câu sai được chấp nhận, số câu đúng bị từ chối, số lần gọi API |
| Truy xuất | 20 câu có đoạn nguồn chuẩn và 5 câu thiếu căn cứ | Số câu tìm đúng nguồn trong 3 kết quả đầu, số câu từ chối phù hợp. So sánh từ khóa, vector và kết hợp trên cùng tập |
| Vận hành | Cùng máy, cùng dữ liệu, ghi rõ provider và số lần chạy | Độ trễ trung vị, p95 nếu đủ mẫu, RAM và chi phí API mỗi buổi demo |

Lưu đầu vào, seed, phiên bản mô hình, kết quả và lệnh chạy. Không tạo dữ liệu kỳ vọng bằng chính hàm đang được kiểm tra. Không kết luận tăng hiệu quả học tập từ dữ liệu mô phỏng.

**Điều kiện đánh giá** — Các ca quyền sở hữu, không lộ đáp án, không ghi trùng và toàn bộ luồng P0 phải đạt. Với Bayesian, chấm tự luận và truy xuất, ghi số ca đúng trên tổng số cùng lỗi điển hình của từng cách làm. Chỉ đề xuất thay mốc hiện tại khi cải thiện trên tập giữ riêng mà vẫn trong ngân sách đã chốt. Nếu kết quả trái chiều, giữ mốc và giải thích đánh đổi.

### Lệnh kiểm tra từ thư mục gốc

Dùng Node và npm theo [README](../README.md). Chạy trong bản làm việc sạch, dùng môi trường Python đã cài [requirements](../ai-service/requirements.txt). Các lệnh dưới đây dành cho Bash. Không bật ALLOW_NON_TEST_DB.

```bash
npm ci
npm test -w @sopiskill/shared
npm run build -w @sopiskill/db
npm run typecheck -w @sopiskill/db
npm run typecheck -w backend
npm run build -w frontend
python -m pytest -q ai-service
python ai-service/benchmark_short_grader.py
```

Khởi động PostgreSQL có pgvector và tạo DB test riêng theo README. Đặt DATABASE_URL trong shell hiện tại. Ví dụ dưới đây giới hạn vào DB local có tên sopiskill_test hoặc sopiskill_test_1231. Chạy lại hai lần để phát hiện dữ liệu tồn dư.

```bash
(
  set -e
  unset ALLOW_NON_TEST_DB
  node -e 'const u = new URL(process.env.DATABASE_URL); if (!/^\/sopiskill_test(_[a-z0-9]+)*$/i.test(u.pathname) || !["127.0.0.1","localhost"].includes(u.hostname)) throw Error("Cần DB test local riêng")'
  npm exec -w @sopiskill/db -- prisma migrate deploy --config prisma7.config.ts
  npm test -w backend
  npm test -w backend
)
```

### Kịch bản bảo vệ 8 phút

Chuẩn bị sẵn hai khóa cùng tài khoản và một KC nền A có hai lượt Quiz theo thứ tự đúng → sai. Dùng một câu khác cùng KC cho lượt thứ ba. Chọn khóa có ít nhất ba câu gắn A, không có kỹ năng cạnh tranh cùng mức ưu tiên. Ghi số attempt, event và thẻ trước khi demo để so sánh phần tăng thêm. Dùng bộ ca riêng cho ví dụ sai lần đầu. Khi chỉ đạt P0, thay phần AI và chuyển khóa bằng màn hình kiểm tra quyền, mất mạng và bảng đối chiếu đã chạy.

| Phút | Thao tác | Điều cần giải thích |
|---|---|---|
| 0–1 | Mở sơ đồ A → B → C và một khóa đã chuẩn bị | Học viên có mục tiêu gì và vì sao có điều kiện tiên quyết |
| 1–2 | Chọn một chương, xem đề cương và hỏi Tutor | Cách lấy đúng nguồn và giới hạn phạm vi |
| 2–4 | Nộp sai lượt thứ ba rồi phát lại đúng request bằng công cụ kiểm thử. Mở bản đồ kỹ năng | Tăng đúng một attempt và một event. Câu mới có một thẻ. Hai lượt gần nhất sai nên hệ thống gợi ý ôn A |
| 4–5 | Ôn đúng thẻ của câu vừa sai, xem hạn mới và quay về danh sách | Lỗi của câu này đã đóng. Thẻ khác có thể vẫn đến hạn. Trạng thái theo Quiz và lịch ôn có ý nghĩa riêng |
| 5–6 | So sánh hai chuỗi ba câu đúng | Điểm mạnh, giới hạn của rule-v1 và Bayesian |
| 6–7 | Chuyển sang khóa thứ hai | Gợi ý kiến thức tương đồng và kiểm tra xác nhận |
| 7–8 | Mở bảng kết quả | Dữ liệu mô phỏng, giới hạn mô hình và chi phí thực đo |

Nếu mất mạng, dùng khóa đã tạo và kết quả chạy đã lưu có nhãn minh họa. Không trình bày dữ liệu lưu sẵn như phản hồi AI trực tiếp.

## 6. Quyết định và điều kiện bàn giao

| Thời điểm | Nhóm cần chốt | Phương án nếu chưa chốt |
|---|---|---|
| Ngày 1 | Máy chạy local, ngân sách API, tài liệu được phép dùng | Dùng bộ ca cục bộ. Ghi trạng thái chưa kiểm tra API thật |
| Ngày 2 | Định nghĩa hoàn thành bài, cách khôi phục kết quả, liên kết KC với bài và lịch duyệt UI | Chỉ dùng dữ liệu có thật. Đánh dấu các ca UI còn thiếu hoặc chờ duyệt |
| Trước T02–T04 | Lưu lượt Review, định nghĩa đã xem đáp án, độ chính xác thời gian ôn | Giữ hợp đồng hiện hành và báo riêng phần mô phỏng |
| Trước T05–T06 | Model chính, cách hiển thị xác suất và cập nhật gợi ý theo thời gian | Giữ rule-v1, chạy so sánh ngoại tuyến |
| Trước T07–T08 | Provider, dữ liệu được gửi đi và cách phản hồi khi AI lỗi | Chỉ dùng dữ liệu mẫu và đánh dấu rõ chế độ dự phòng |

**Nếu trễ lịch** — Giữ T01–T03, T04a, các màn hình P0 ở mục 4 và T09. Thu hẹp số tài liệu, môn học và màn hình trước. Với T04b và T05–T08, ghi riêng phần đã tích hợp, phần chạy độc lập và phần chưa chạy. Thiếu bất kỳ luồng chính nào thì chưa xác nhận tương đồng toàn bộ với Reverse Engineer.

**Gói bàn giao** — Một bảng đối chiếu gồm mã ca, dữ liệu đầu vào, kết quả mong đợi, kết quả SopiSkill, kết quả tham chiếu, trạng thái và đường dẫn bằng chứng. Lưu ảnh, kết quả test và lệnh tái hiện theo commit trong [thư mục bằng chứng](evidence/). Loại bỏ token, thông tin cá nhân và nội dung tài liệu riêng trước khi đưa vào Git.

**Checklist cuối**

- [x] Luồng Quiz → Mastery → Review chạy trên DB sạch và chạy lại được. Không còn lỗi quyền, lộ thông tin nhạy cảm hoặc nhân đôi bằng chứng trong các ca đã kiểm tra.
- [x] Mỗi thuật toán có đầu vào, đầu ra, một ví dụ tính được, giới hạn và kết quả so sánh.
- [x] Có bảng đối chiếu theo chức năng với bốn trạng thái đã kiểm chứng, khác có chủ đích, chạy độc lập, chưa kiểm chứng.
- [x] Các thay đổi hợp đồng đi kèm tài liệu, Zod và test. Thay đổi schema, dependency, migration hoặc kiến trúc được xử lý theo [CONTRIBUTING](../CONTRIBUTING.md).
- [ ] Mỗi PR được người khác review, merge và cập nhật checklist chung. Nhóm đã tổng duyệt một lần có mạng và một lần mất mạng.

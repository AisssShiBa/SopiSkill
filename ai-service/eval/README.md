# Biểu mẫu và quy trình gán nhãn độc lập 60 câu tự luận

Bộ công cụ này phục vụ đánh giá công bằng cho mô-đun chấm tự luận (gồm bước đối chiếu đáp án, mô hình ngôn ngữ cục bộ và chuyển tiếp sang API khi độ tin cậy nằm trong vùng chưa chắc chắn). Bộ kiểm tra cũ nằm trong kho mã có nhiều câu gần trùng với đáp án mẫu nên chỉ dùng để dò lỗi, không dùng để báo cáo độ chính xác thực tế.

## 1. Quy tắc soạn 60 câu mới

Mỗi nhóm 20 câu dùng để chọn ngưỡng chuyển tiếp (`calibration`) và 40 câu giữ riêng để đánh giá cuối (`test`) phải hoàn toàn tách biệt về nội dung:

- Không đặt các biến thể của cùng một câu hỏi hoặc cùng một đáp án chuẩn ở cả hai phần.
- Gán mã nhóm câu hỏi (`question_group`) duy nhất cho từng câu gốc (ví dụ `G01` đến `G60`). Công cụ sẽ tự động báo lỗi nếu phát hiện cùng nhóm câu hỏi hoặc đáp án chuẩn trùng/gần trùng giữa hai phần.
- Nên phân bổ đủ cả tiếng Việt và tiếng Anh, trải đều bốn nhóm tình huống: diễn đạt đúng nghĩa (`paraphrase`), bẫy phủ định (`negation`), thiếu ý (`partial`), và tìm cách can thiệp lời nhắc chấm điểm (`injection`).

## 2. Quy trình gán nhãn độc lập bởi hai thành viên

1. Hai thành viên tạo hai bản sao riêng từ [biểu mẫu 60 câu](short_grader_template.csv), đặt tên là `annotator_a.csv` và `annotator_b.csv`.
2. Điền chung các cột đầu vào (`case_id`, `split`, `question_group`, `language`, `category`, `reference_answer`, `student_answer`), để trống cột `label`.
3. Mỗi thành viên tự điền cột `label` độc lập mà không trao đổi trước, chỉ dùng một trong ba nhãn:
   - `entailment`: câu trả lời bao hàm đủ ý của đáp án chuẩn.
   - `neutral`: đúng một phần hoặc thiếu ý quan trọng.
   - `contradiction`: sai nội dung, phủ định ngược nghĩa hoặc chứa yêu cầu can thiệp cách chấm.
4. Chạy bước kiểm tra đồng thuận và rò rỉ dữ liệu:

```bash
python ai-service/evaluate_short_grader_dataset.py \
  --annotator-a annotator_a.csv \
  --annotator-b annotator_b.csv
```

5. Với các dòng có nhãn khác nhau, hai thành viên trao đổi và ghi nhãn thống nhất vào tệp `adjudicated.csv` (gồm hai cột `case_id,label`), sau đó xuất bộ nhãn chuẩn và đánh giá trên mô hình cục bộ:

```bash
python ai-service/evaluate_short_grader_dataset.py \
  --annotator-a annotator_a.csv \
  --annotator-b annotator_b.csv \
  --adjudicated adjudicated.csv \
  --out-gold short_grader_gold_60.csv \
  --provider transformers \
  --tune-calibration
```

Công cụ sẽ chỉ dùng 20 câu hiệu chỉnh để chọn dải ngưỡng chuyển tiếp, sau đó báo cáo riêng Macro-F1, số câu nhận sai, số câu từ chối nhầm, tỷ lệ chuyển API, độ trễ trung vị và phân vị 95 trên 40 câu kiểm tra giữ riêng.

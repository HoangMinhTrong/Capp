# ============================================
# EduTrack - Personalized Self-Study Practice & Competency Engine
# Lưu trữ DB thật (SQLite), phân quyền RBAC & đánh giá năng lực minh bạch
# ============================================

from datetime import datetime, timedelta
from typing import Dict, List, Any, Optional
import json
import uuid
from fastapi import HTTPException

from database import query_all, query_one, execute_cmd, get_connection

SKILLS = ['Listening', 'Speaking', 'Reading', 'Writing']

def ensure_personalized_practice_seed():
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT COUNT(*) FROM practice_lessons")
    lesson_count = cursor.fetchone()[0]

    now = datetime.now()
    if lesson_count == 0:
        lessons = [
            {
                "lesson_id": "PRAC_LIS_01",
                "title": "Listening Section 1: Bắt từ khóa Số, Tên riêng & Thời gian",
                "skill": "Listening",
                "level": "IELTS Foundation",
                "difficulty": "Cơ bản",
                "duration_minutes": 15,
                "target_errors": "Bắt keyword, Số & Tên riêng, Nhiễu thông tin tự sửa",
                "description": "Luyện kỹ năng nghe bắt thông tin chi tiết (Form Completion) và nhận diện bẫy người nói tự sửa thông tin.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Nghe đoạn hội thoại đặt lịch hẹn: 'I'd like to book for Tuesday the 14th... oh wait, I have a dentist appointment. Let's make it Thursday the 16th at 3:30 PM.' Ngày hẹn cuối cùng là khi nào?",
                        "options": ["Thứ Ba ngày 14", "Thứ Năm ngày 16 lúc 3:30 chiều", "Thứ Năm ngày 14 lúc 3:30 chiều", "Thứ Sáu ngày 16"],
                        "correct_index": 1,
                        "error_tag": "Nhiễu thông tin tự sửa"
                    },
                    {
                        "id": "q2",
                        "prompt": "Trong IELTS Listening Section 1, khi người nói đánh vần tên đường 'M-A-C-K-E-N-Z-I-E', điều cần chú ý nhất để không mất điểm là gì?",
                        "options": ["Chỉ viết chữ cái đầu", "Nghe kỹ âm đôi và chính tả từng chữ cái theo thứ tự", "Dịch nghĩa tên đường", "Bỏ qua nếu không quen từ"],
                        "correct_index": 1,
                        "error_tag": "Số & Tên riêng"
                    },
                    {
                        "id": "q3",
                        "prompt": "Khách hàng nói: 'The fee is £45 per month, or £40 if you pay annually.' Nếu chọn đóng theo năm, mức phí quy đổi mỗi tháng là bao nhiêu?",
                        "options": ["£45", "£40", "£85", "£50"],
                        "correct_index": 1,
                        "error_tag": "Bắt keyword"
                    },
                    {
                        "id": "q4",
                        "prompt": "Khi đề bài yêu cầu 'NO MORE THAN TWO WORDS AND/OR A NUMBER', đáp án nào sau đây HỢP LỆ?",
                        "options": ["twenty five dollars", "25th November", "at the main station", "three hundred and ten"],
                        "correct_index": 1,
                        "error_tag": "Giới hạn từ"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_LIS_02",
                "title": "Listening Section 2: Định hướng Bản đồ (Map Labelling)",
                "skill": "Listening",
                "level": "IELTS Foundation",
                "difficulty": "Trung bình",
                "duration_minutes": 20,
                "target_errors": "Map Labelling, Giới từ chỉ vị trí, Phương hướng",
                "description": "Nắm vững các cụm từ định vị (opposite, adjacent to, beyond, on the far side) để xử lý dạng Map Labelling.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "'Walk past the reception desk, turn left at the corridor, and the library is directly opposite the café.' Thư viện nằm ở đâu?",
                        "options": ["Ngay cạnh quầy lễ tân", "Đối diện quán cà phê sau khi rẽ trái", "Bên phải hành lang chính", "Phía sau quán cà phê"],
                        "correct_index": 1,
                        "error_tag": "Map Labelling"
                    },
                    {
                        "id": "q2",
                        "prompt": "Cụm từ 'adjacent to the main hall' có nghĩa tương đương với cụm nào?",
                        "options": ["Far away from the main hall", "Next to / beside the main hall", "Inside the main hall", "Behind the main hall"],
                        "correct_index": 1,
                        "error_tag": "Giới từ chỉ vị trí"
                    },
                    {
                        "id": "q3",
                        "prompt": "Khi người nói mô tả 'On the far side of the courtyard, beyond the fountain', vị trí đang nhắc tới nằm ở đâu?",
                        "options": ["Ngay trước đài phun nước", "Ở phía bên kia sân, vượt qua đài phun nước", "Ở góc gần cổng vào", "Bên trong tòa nhà chính"],
                        "correct_index": 1,
                        "error_tag": "Map Labelling"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_RDG_01",
                "title": "Reading: Phân biệt True / False / Not Given chuẩn xác",
                "skill": "Reading",
                "level": "IELTS Foundation",
                "difficulty": "Trung bình",
                "duration_minutes": 20,
                "target_errors": "Nhầm False và Not Given, Paraphrasing",
                "description": "Rèn kỹ năng đối chiếu thông tin gốc và nhận diện bẫy suy diễn giữa False và Not Given.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Bài đọc: 'The museum was founded in 1920 by local historians.' Câu hỏi: 'The museum was established more than a century ago in 1920.' (Xét tại năm 2026)",
                        "options": ["TRUE", "FALSE", "NOT GIVEN"],
                        "correct_index": 0,
                        "error_tag": "Paraphrasing"
                    },
                    {
                        "id": "q2",
                        "prompt": "Bài đọc: 'All participants received a certificate after completing the workshop.' Câu hỏi: 'Only top-scoring participants were awarded certificates.'",
                        "options": ["TRUE", "FALSE", "NOT GIVEN"],
                        "correct_index": 1,
                        "error_tag": "Nhầm False và Not Given"
                    },
                    {
                        "id": "q3",
                        "prompt": "Bài đọc: 'Solar panels were installed on the school roof last summer.' Câu hỏi: 'The solar panels significantly reduced the school's electricity bill.'",
                        "options": ["TRUE", "FALSE", "NOT GIVEN"],
                        "correct_index": 2,
                        "error_tag": "Nhầm False và Not Given"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_RDG_02",
                "title": "Reading: Skimming & Matching Headings",
                "skill": "Reading",
                "level": "IELTS 6.0+",
                "difficulty": "Nâng cao",
                "duration_minutes": 25,
                "target_errors": "Xác định Main Idea, Từ nối tương phản",
                "description": "Luyện đọc nhanh câu chủ đề (Topic Sentence) và bỏ qua chi tiết nhiễu để chọn đúng tiêu đề đoạn văn.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Khi câu đầu đoạn văn là 'Although electric cars reduce exhaust emissions, battery production remains energy-intensive...', ý chính đoạn văn thường nói về điều gì?",
                        "options": ["Lịch sử phát minh xe điện", "Hạn chế / Thách thức còn tồn tại của xe điện", "Giá bán xe điện tại châu Âu", "Cách sạc pin nhanh"],
                        "correct_index": 1,
                        "error_tag": "Từ nối tương phản"
                    },
                    {
                        "id": "q2",
                        "prompt": "Khi làm Matching Headings, bước nào giúp tránh bẫy trùng từ vựng (word matching)?",
                        "options": ["Chọn heading có nhiều từ giống nhất với đoạn", "Tóm tắt ý tổng quát cả đoạn trước khi nhìn danh sách heading", "Chỉ đọc câu cuối cùng", "Làm từ cuối lên đầu"],
                        "correct_index": 1,
                        "error_tag": "Xác định Main Idea"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_WRT_01",
                "title": "Writing Task 1: Mô tả xu hướng Biểu đồ Đường (Line Graph)",
                "skill": "Writing",
                "level": "IELTS Foundation",
                "difficulty": "Cơ bản",
                "duration_minutes": 20,
                "target_errors": "Thì quá khứ đơn, Collocations tăng giảm, Thiếu Overview",
                "description": "Chuẩn hóa cấu trúc Overview và cách kết hợp động từ + trạng từ mô tả xu hướng chính xác.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Câu mô tả xu hướng nào sau đây ĐÚNG ngữ pháp khi nói về số liệu năm 2010–2020?",
                        "options": [
                            "The number of students was increased sharp from 2010 to 2020.",
                            "The number of students increased sharply between 2010 and 2020.",
                            "The number of students increase sharply in 2010 to 2020.",
                            "There was a sharply increase in student numbers."
                        ],
                        "correct_index": 1,
                        "error_tag": "Collocations tăng giảm"
                    },
                    {
                        "id": "q2",
                        "prompt": "Trong đoạn Overview của Writing Task 1, tuyệt đối KHÔNG nên đưa thông tin nào vào?",
                        "options": ["Xu hướng tổng thể (tăng/giảm)", "Số liệu cụ thể chi tiết từng năm", "Đối tượng có giá trị cao nhất/thấp nhất", "Sự khác biệt nổi bật giữa các đường"],
                        "correct_index": 1,
                        "error_tag": "Thiếu Overview"
                    },
                    {
                        "id": "q3",
                        "prompt": "Cụm từ nào dùng chính xác để diễn đạt 'đạt đỉnh ở mức 80%'?",
                        "options": ["reached a peak of 80%", "peaked to 80%", "reached the top at 80%", "climbed a peak at 80%"],
                        "correct_index": 0,
                        "error_tag": "Collocations tăng giảm"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_WRT_02",
                "title": "Writing Task 2: Phát triển luận điểm & Liên kết mạch lạc",
                "skill": "Writing",
                "level": "IELTS 6.0+",
                "difficulty": "Trung bình",
                "duration_minutes": 25,
                "target_errors": "Coherence & Cohesion, Từ nối học thuật, Lỗi diễn đạt",
                "description": "Thực hành triển khai đoạn thân bài theo cấu trúc P-E-E (Point - Explanation - Example) và dùng từ nối tự nhiên.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Từ nối nào phù hợp để đưa ra kết quả trực tiếp trong văn phong học thuật?",
                        "options": ["Consequently,", "Besides that,", "By the way,", "At the end of the day,"],
                        "correct_index": 0,
                        "error_tag": "Từ nối học thuật"
                    },
                    {
                        "id": "q2",
                        "prompt": "Cách sửa lỗi câu cụt ý (underdeveloped idea) hiệu quả nhất trong thân bài Task 2 là gì?",
                        "options": ["Lặp lại câu chủ đề bằng từ khác", "Bổ sung giải thích nguyên nhân (Why) và ví dụ cụ thể (Example)", "Viết câu dài hơn bằng nhiều dấu phẩy", "Thêm từ vựng hiếm gặp"],
                        "correct_index": 1,
                        "error_tag": "Coherence & Cohesion"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_SPK_01",
                "title": "Speaking Part 1: Mở rộng câu trả lời tự nhiên (A-R-E-A)",
                "skill": "Speaking",
                "level": "IELTS Foundation",
                "difficulty": "Cơ bản",
                "duration_minutes": 15,
                "target_errors": "Trả lời quá ngắn, Lặp từ vựng, Ngữ điệu đơn điệu",
                "description": "Áp dụng công thức Answer - Reason - Example - Alternative để nói trôi chảy 3-4 câu cho mỗi câu hỏi Part 1.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Giám khảo hỏi: 'Do you enjoy reading books?' Câu trả lời nào áp dụng tốt công thức A-R-E-A?",
                        "options": [
                            "Yes, I like reading books.",
                            "Yes, definitely. I'm really into historical fiction because it helps me unwind after class and learn about different cultures. For example, I just finished a novel about ancient Rome last weekend.",
                            "No, I don't have time. Reading is boring.",
                            "Books are very good for knowledge."
                        ],
                        "correct_index": 1,
                        "error_tag": "Trả lời quá ngắn"
                    },
                    {
                        "id": "q2",
                        "prompt": "Để tránh lặp lại từ 'very good' khi nói, cụm từ tự nhiên nào nên thay thế?",
                        "options": ["exceptionally beneficial / rewarding", "ultra nice", "most good", "bigly helpful"],
                        "correct_index": 0,
                        "error_tag": "Lặp từ vựng"
                    }
                ], ensure_ascii=False)
            },
            {
                "lesson_id": "PRAC_SPK_02",
                "title": "Speaking Part 2: Kể chuyện 2 phút & Kiểm soát thì quá khứ",
                "skill": "Speaking",
                "level": "IELTS 6.0+",
                "difficulty": "Trung bình",
                "duration_minutes": 20,
                "target_errors": "Sai thì quá khứ khi kể chuyện, Thiếu mạch lạc",
                "description": "Luyện dàn ý 1 phút cho Cue Card và giữ vững thì Quá khứ đơn / Quá khứ tiếp diễn khi kể trải nghiệm.",
                "questions_json": json.dumps([
                    {
                        "id": "q1",
                        "prompt": "Khi miêu tả kỷ niệm trong quá khứ: 'While we were walking along the beach, we suddenly ___ a dolphin.' Chọn động từ đúng:",
                        "options": ["see", "saw", "are seeing", "have seen"],
                        "correct_index": 1,
                        "error_tag": "Sai thì quá khứ"
                    },
                    {
                        "id": "q2",
                        "prompt": "Trong 1 phút chuẩn bị Cue Card Speaking Part 2, nên ghi chú như thế nào?",
                        "options": ["Viết thành đoạn văn hoàn chỉnh", "Ghi các từ khóa (keywords) theo từng ý nhỏ và 2-3 collocations đắt giá", "Không cần ghi gì", "Chỉ ghi câu mở đầu"],
                        "correct_index": 1,
                        "error_tag": "Thiếu mạch lạc"
                    }
                ], ensure_ascii=False)
            }
        ]

        for l in lessons:
            cursor.execute("""
                INSERT INTO practice_lessons (lesson_id, title, skill, level, difficulty, duration_minutes, target_errors, description, questions_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                l["lesson_id"], l["title"], l["skill"], l["level"], l["difficulty"],
                l["duration_minutes"], l["target_errors"], l["description"],
                l["questions_json"], now.isoformat()
            ))

    # Seed realistic attempts, assignments & teacher skill assessments if empty
    cursor.execute("SELECT COUNT(*) FROM practice_attempts")
    if cursor.fetchone()[0] == 0:
        attempts = [
            # SV_NN (Nguyễn Hồng Nhung): Listening yếu rõ rệt (xu hướng giảm + < 65), Reading & Writing tốt, Speaking < 3 bài (Chưa đủ dữ liệu)
            ("PA_001", "SV_NN", "PRAC_LIS_01", None, "Listening", "self_study", 58, 100, 420, "Bắt keyword, Số & Tên riêng", (now - timedelta(days=18)).isoformat()),
            ("PA_002", "SV_NN", "PRAC_LIS_02", None, "Listening", "self_study", 52, 100, 480, "Map Labelling, Giới từ chỉ vị trí", (now - timedelta(days=11)).isoformat()),
            ("PA_003", "SV_NN", "PRAC_LIS_02", None, "Listening", "self_study", 46, 100, 510, "Map Labelling, Nhiễu thông tin tự sửa", (now - timedelta(days=4)).isoformat()),

            ("PA_004", "SV_NN", "PRAC_RDG_01", None, "Reading", "self_study", 80, 100, 390, "", (now - timedelta(days=15)).isoformat()),
            ("PA_005", "SV_NN", "PRAC_RDG_02", None, "Reading", "self_study", 85, 100, 410, "", (now - timedelta(days=8)).isoformat()),
            ("PA_006", "SV_NN", "PRAC_RDG_02", None, "Reading", "self_study", 88, 100, 360, "", (now - timedelta(days=2)).isoformat()),

            ("PA_007", "SV_NN", "PRAC_WRT_01", None, "Writing", "self_study", 74, 100, 500, "", (now - timedelta(days=14)).isoformat()),
            ("PA_008", "SV_NN", "PRAC_WRT_02", None, "Writing", "self_study", 78, 100, 460, "", (now - timedelta(days=6)).isoformat()),
            ("PA_009", "SV_NN", "PRAC_WRT_02", None, "Writing", "self_study", 82, 100, 430, "", (now - timedelta(days=1)).isoformat()),

            # Speaking chỉ có 1 bài -> Hệ thống không được kết luận yếu mà báo "Chưa đủ dữ liệu đánh giá"
            ("PA_010", "SV_NN", "PRAC_SPK_01", None, "Speaking", "self_study", 60, 100, 300, "Trả lời quá ngắn", (now - timedelta(days=5)).isoformat()),

            # SV001 (Nguyễn Thị Thảo Nguyên): Tiến bộ rõ sau khi tự luyện Writing
            ("PA_011", "SV001", "PRAC_WRT_01", None, "Writing", "self_study", 62, 100, 480, "Thiếu Overview", (now - timedelta(days=20)).isoformat()),
            ("PA_012", "SV001", "PRAC_WRT_01", None, "Writing", "self_study", 76, 100, 420, "", (now - timedelta(days=10)).isoformat()),
            ("PA_013", "SV001", "PRAC_WRT_02", None, "Writing", "self_study", 88, 100, 390, "", (now - timedelta(days=2)).isoformat()),

            ("PA_014", "SV001", "PRAC_LIS_01", None, "Listening", "self_study", 84, 100, 350, "", (now - timedelta(days=12)).isoformat()),
            ("PA_015", "SV001", "PRAC_LIS_02", None, "Listening", "self_study", 86, 100, 370, "", (now - timedelta(days=7)).isoformat()),
            ("PA_016", "SV001", "PRAC_LIS_02", None, "Listening", "self_study", 90, 100, 340, "", (now - timedelta(days=1)).isoformat()),

            # SV003 (Lê Quang Huy): Yếu Writing & Reading
            ("PA_017", "SV003", "PRAC_WRT_01", None, "Writing", "self_study", 52, 100, 540, "Collocations tăng giảm, Thiếu Overview", (now - timedelta(days=16)).isoformat()),
            ("PA_018", "SV003", "PRAC_WRT_01", None, "Writing", "self_study", 48, 100, 560, "Thì quá khứ đơn, Thiếu Overview", (now - timedelta(days=9)).isoformat()),
            ("PA_019", "SV003", "PRAC_WRT_02", None, "Writing", "self_study", 50, 100, 520, "Coherence & Cohesion", (now - timedelta(days=3)).isoformat()),
        ]
        for a in attempts:
            cursor.execute("""
                INSERT INTO practice_attempts (attempt_id, student_id, lesson_id, assignment_id, skill, mode, score, max_score, duration_seconds, common_errors, completed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, a)

    cursor.execute("SELECT COUNT(*) FROM personalized_assignments")
    if cursor.fetchone()[0] == 0:
        due_soon = (now + timedelta(days=3)).strftime('%Y-%m-%d')
        due_next = (now + timedelta(days=5)).strftime('%Y-%m-%d')
        assignments = [
            ("PA_ASN_001", "SV_NN", "PRAC_LIS_02", "CLS_NN01", "STF003", "Lê Minh Cường", "teacher", "Listening", "Cải thiện dạng bài Map Labelling và định hướng vị trí sau 3 bài kiểm tra điểm dưới 60.", due_soon, "assigned", (now - timedelta(days=1)).isoformat(), None, None),
            ("PA_ASN_002", "SV003", "PRAC_WRT_01", "CLS001", "STF003", "Lê Minh Cường", "teacher", "Writing", "Ôn lại cấu trúc Overview và collocations mô tả xu hướng trước kỳ thi giữa kỳ.", due_next, "assigned", (now - timedelta(days=2)).isoformat(), None, None),
        ]
        for asn in assignments:
            cursor.execute("""
                INSERT INTO personalized_assignments (assignment_id, student_id, lesson_id, class_id, assigned_by_id, assigned_by_name, assigned_by_role, skill, reason_note, due_date, status, created_at, completed_at, score)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, asn)

    cursor.execute("SELECT COUNT(*) FROM skill_assessments")
    if cursor.fetchone()[0] == 0:
        assessments = [
            ("SA_001", "SV_NN", "Listening", "STF003", "Lê Minh Cường", "teacher", "Nhung thường bị mất điểm ở các câu bẫy tự sửa thông tin và Map Labelling Section 2. Cần luyện thêm tốc độ bắt từ khóa.", 1, (now - timedelta(days=2)).isoformat()),
            ("SA_002", "SV_NN", "Reading", "STF005", "Hoàng Văn Em", "teaching_assistant", "Kỹ năng Skimming & Scanning rất tốt, giữ phong độ ổn định trên 80 điểm.", 0, (now - timedelta(days=3)).isoformat()),
        ]
        for sa in assessments:
            cursor.execute("""
                INSERT INTO skill_assessments (assessment_id, student_id, skill, teacher_id, teacher_name, teacher_role, comment, confirmed_weak, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, sa)

    # Seed per-attempt feedback on PA_003 if not yet present
    cursor.execute("SELECT teacher_feedback FROM practice_attempts WHERE attempt_id = 'PA_003'")
    pa3 = cursor.fetchone()
    if pa3 and not pa3[0]:
        cursor.execute("""
            UPDATE practice_attempts
            SET teacher_feedback = ?, feedback_by_id = ?, feedback_by_name = ?, feedback_by_role = ?, feedback_at = ?
            WHERE attempt_id = 'PA_003'
        """, (
            "Em hay bị nhầm các cụm chỉ hướng đối diện (opposite) với bên cạnh (adjacent to) và bỏ sót đoạn người nói tự sửa thông tin. Hãy nghe lại tốc độ 0.9x và ghi chú các từ nối chuyển hướng (however, actually, wait).",
            "STF003", "Lê Minh Cường", "teacher", (now - timedelta(days=3)).isoformat()
        ))

    # Seed initial notifications if empty
    cursor.execute("SELECT COUNT(*) FROM notifications")
    if cursor.fetchone()[0] == 0:
        seed_notifs = [
            (
                "NOTIF_SEED_1", "SV_NN", "student", "practice_assigned",
                "📤 Bài luyện tập mới từ Lê Minh Cường: Listening Section 2: Định hướng Bản đồ (Map Labelling)",
                "Kỹ năng Listening · Hạn hoàn thành: " + (now + timedelta(days=3)).strftime('%Y-%m-%d'),
                "Giáo viên Lê Minh Cường đã giao bài luyện tập cá nhân hóa cho bạn.\n\n🎯 Kỹ năng: Listening\n📝 Lý do giao: Cải thiện dạng bài Map Labelling và định hướng vị trí sau 3 bài kiểm tra điểm dưới 60.",
                "Vào mục Luyện tập cá nhân hóa → Luyện tập được giao để làm bài.",
                "#/student-quizzes", "PA_ASN_001", 0, (now - timedelta(days=1)).isoformat()
            ),
            (
                "NOTIF_SEED_2", "SV_NN", "student", "practice_feedback",
                "💬 Lê Minh Cường đã nhận xét bài Listening Section 2 của bạn",
                "Điểm: 46/100 · \"Em hay bị nhầm các cụm chỉ hướng đối diện (opposite)...\"",
                "Giáo viên Lê Minh Cường đã chấm và góp ý chi tiết cho bài luyện tập Listening Section 2: Định hướng Bản đồ (Map Labelling).\n\n💬 Nhận xét: Em hay bị nhầm các cụm chỉ hướng đối diện (opposite) với bên cạnh (adjacent to) và bỏ sót đoạn người nói tự sửa thông tin. Hãy nghe lại tốc độ 0.9x và ghi chú các từ nối chuyển hướng (however, actually, wait).",
                "Xem lại nhận xét trong Lịch sử luyện tập để rút kinh nghiệm cho lần làm tới.",
                "#/student-quizzes", "PA_003", 0, (now - timedelta(hours=18)).isoformat()
            ),
            (
                "NOTIF_SEED_3", "STF003", "teacher", "practice_submitted",
                "📝 Học viên Nguyễn Hồng Nhung vừa làm bài tự luyện Listening",
                "Listening Section 2: Định hướng Bản đồ (Map Labelling) · Điểm: 46/100",
                "Học viên Nguyễn Hồng Nhung vừa hoàn thành bài tự luyện Listening Section 2: Định hướng Bản đồ (Map Labelling).\n\n📊 Điểm số: 46/100\n⚠️ Lỗi ghi nhận: Map Labelling, Nhiễu thông tin tự sửa",
                "Mở hồ sơ học viên để xem chi tiết và gửi nhận xét chỉnh sửa cho từng bài.",
                "#/students/SV_NN", "PA_003", 0, (now - timedelta(days=4)).isoformat()
            ),
            (
                "NOTIF_SEED_4", "STF005", "teaching_assistant", "practice_submitted",
                "📝 Học viên Nguyễn Hồng Nhung vừa làm bài tự luyện Listening",
                "Listening Section 2: Định hướng Bản đồ (Map Labelling) · Điểm: 46/100",
                "Học viên Nguyễn Hồng Nhung vừa hoàn thành bài tự luyện Listening Section 2: Định hướng Bản đồ (Map Labelling).\n\n📊 Điểm số: 46/100\n⚠️ Lỗi ghi nhận: Map Labelling, Nhiễu thông tin tự sửa",
                "Mở hồ sơ học viên để xem chi tiết và gửi nhận xét chỉnh sửa cho từng bài.",
                "#/students/SV_NN", "PA_003", 0, (now - timedelta(days=4)).isoformat()
            ),
        ]
        for n in seed_notifs:
            cursor.execute("""
                INSERT INTO notifications (notif_id, recipient_id, recipient_role, type, title, subtitle, detail_description, action_note, link, related_id, is_read, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, n)

    conn.commit()
    conn.close()


def ensure_recent_practice_for_4students():
    """Đảm bảo cả 4 học viên (Hồng Nhung, Thảo Nguyên, Thu Hà, Võ Thanh Nhân) đều có đủ dữ liệu (>=3 bài/kỹ năng) cho cả 4 kỹ năng."""
    conn = get_connection()
    cursor = conn.cursor()
    now = datetime.now()
    extra_attempts = [
        # SV_NN (Nguyễn Hồng Nhung): Bổ sung Speaking đủ 3 bài (Listening vẫn là kỹ năng yếu chính)
        ("PA_SVNN_SPK2", "SV_NN", "PRAC_SPK_01", None, "Speaking", "self_study", 68, 100, 320, "Phát âm âm cuối", (now - timedelta(days=9)).isoformat()),
        ("PA_SVNN_SPK3", "SV_NN", "PRAC_SPK_01", None, "Speaking", "self_study", 74, 100, 340, "", (now - timedelta(days=3)).isoformat()),

        # SV001 (Nguyễn Thị Thảo Nguyên): Bổ sung Reading & Speaking đủ 3 bài
        ("PA_SV001_RDG1", "SV001", "PRAC_RDG_01", None, "Reading", "self_study", 82, 100, 380, "", (now - timedelta(days=13)).isoformat()),
        ("PA_SV001_RDG2", "SV001", "PRAC_RDG_02", None, "Reading", "self_study", 86, 100, 360, "", (now - timedelta(days=7)).isoformat()),
        ("PA_SV001_RDG3", "SV001", "PRAC_RDG_02", None, "Reading", "self_study", 90, 100, 340, "", (now - timedelta(days=2)).isoformat()),
        ("PA_SV001_SPK1", "SV001", "PRAC_SPK_01", None, "Speaking", "self_study", 80, 100, 300, "", (now - timedelta(days=11)).isoformat()),
        ("PA_SV001_SPK2", "SV001", "PRAC_SPK_01", None, "Speaking", "self_study", 84, 100, 310, "", (now - timedelta(days=6)).isoformat()),
        ("PA_SV001_SPK3", "SV001", "PRAC_SPK_01", None, "Speaking", "self_study", 88, 100, 295, "", (now - timedelta(days=1)).isoformat()),

        # SV002 (Trần Thu Hà): Đủ 4 kỹ năng (Reading yếu rõ rệt, Writing & Listening & Speaking đủ 3 bài)
        ("PA_SV002_1", "SV002", "PRAC_RDG_01", None, "Reading", "self_study", 58, 100, 440, "Nhầm False và Not Given", (now - timedelta(days=12)).isoformat()),
        ("PA_SV002_2", "SV002", "PRAC_RDG_01", None, "Reading", "self_study", 54, 100, 460, "Nhầm False và Not Given, Paraphrasing", (now - timedelta(days=7)).isoformat()),
        ("PA_SV002_3", "SV002", "PRAC_RDG_02", None, "Reading", "self_study", 50, 100, 490, "Matching Headings", (now - timedelta(days=2)).isoformat()),
        ("PA_SV002_4", "SV002", "PRAC_WRT_01", None, "Writing", "self_study", 68, 100, 420, "Thì quá khứ đơn", (now - timedelta(days=10)).isoformat()),
        ("PA_SV002_W2", "SV002", "PRAC_WRT_01", None, "Writing", "self_study", 70, 100, 400, "Topic sentence", (now - timedelta(days=6)).isoformat()),
        ("PA_SV002_W3", "SV002", "PRAC_WRT_02", None, "Writing", "self_study", 72, 100, 390, "", (now - timedelta(days=1)).isoformat()),
        ("PA_SV002_L1", "SV002", "PRAC_LIS_01", None, "Listening", "self_study", 70, 100, 360, "", (now - timedelta(days=11)).isoformat()),
        ("PA_SV002_L2", "SV002", "PRAC_LIS_01", None, "Listening", "self_study", 74, 100, 350, "", (now - timedelta(days=5)).isoformat()),
        ("PA_SV002_L3", "SV002", "PRAC_LIS_02", None, "Listening", "self_study", 76, 100, 340, "", (now - timedelta(days=2)).isoformat()),
        ("PA_SV002_S1", "SV002", "PRAC_SPK_01", None, "Speaking", "self_study", 68, 100, 310, "", (now - timedelta(days=9)).isoformat()),
        ("PA_SV002_S2", "SV002", "PRAC_SPK_01", None, "Speaking", "self_study", 72, 100, 300, "", (now - timedelta(days=4)).isoformat()),
        ("PA_SV002_S3", "SV002", "PRAC_SPK_01", None, "Speaking", "self_study", 74, 100, 290, "", (now - timedelta(days=1)).isoformat()),

        # SV006 (Võ Thanh Nhân): Đủ 4 kỹ năng vững vàng
        ("PA_SV006_1", "SV006", "PRAC_WRT_01", None, "Writing", "self_study", 86, 100, 380, "", (now - timedelta(days=11)).isoformat()),
        ("PA_SV006_2", "SV006", "PRAC_WRT_02", None, "Writing", "self_study", 90, 100, 360, "", (now - timedelta(days=6)).isoformat()),
        ("PA_SV006_3", "SV006", "PRAC_WRT_02", None, "Writing", "self_study", 92, 100, 350, "", (now - timedelta(days=2)).isoformat()),
        ("PA_SV006_4", "SV006", "PRAC_SPK_01", None, "Speaking", "self_study", 74, 100, 310, "Âm cuối /ed/ và /s/", (now - timedelta(days=10)).isoformat()),
        ("PA_SV006_S2", "SV006", "PRAC_SPK_01", None, "Speaking", "self_study", 80, 100, 300, "", (now - timedelta(days=5)).isoformat()),
        ("PA_SV006_S3", "SV006", "PRAC_SPK_01", None, "Speaking", "self_study", 84, 100, 290, "", (now - timedelta(days=1)).isoformat()),
        ("PA_SV006_L1", "SV006", "PRAC_LIS_01", None, "Listening", "self_study", 82, 100, 340, "", (now - timedelta(days=12)).isoformat()),
        ("PA_SV006_L2", "SV006", "PRAC_LIS_02", None, "Listening", "self_study", 85, 100, 330, "", (now - timedelta(days=7)).isoformat()),
        ("PA_SV006_L3", "SV006", "PRAC_LIS_02", None, "Listening", "self_study", 88, 100, 320, "", (now - timedelta(days=2)).isoformat()),
        ("PA_SV006_R1", "SV006", "PRAC_RDG_01", None, "Reading", "self_study", 84, 100, 360, "", (now - timedelta(days=13)).isoformat()),
        ("PA_SV006_R2", "SV006", "PRAC_RDG_02", None, "Reading", "self_study", 88, 100, 350, "", (now - timedelta(days=6)).isoformat()),
        ("PA_SV006_R3", "SV006", "PRAC_RDG_02", None, "Reading", "self_study", 90, 100, 340, "", (now - timedelta(days=1)).isoformat()),
    ]
    for a in extra_attempts:
        cursor.execute("SELECT attempt_id FROM practice_attempts WHERE attempt_id = ?", (a[0],))
        if not cursor.fetchone():
            cursor.execute("""
                INSERT INTO practice_attempts (attempt_id, student_id, lesson_id, assignment_id, skill, mode, score, max_score, duration_seconds, common_errors, completed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, a)
    conn.commit()
    conn.close()


def check_staff_student_rbac(staff_id: str, role: str, student_id: str) -> bool:
    """Kiểm tra chặt chẽ: Chỉ Giáo viên hoặc Trợ giảng đang phụ trách lớp có học viên này mới được phép thao tác."""
    if role not in ('teacher', 'teaching_assistant'):
        return False

    # Lấy các lớp học viên đang theo học
    enrollments = query_all("SELECT class_id FROM enrollments WHERE student_id = ? AND status = 'active'", (student_id,))
    student_classes = {e['class_id'] for e in enrollments}
    if not student_classes:
        return False

    assigned_classes = set()
    if role == 'teacher':
        rows1 = query_all("SELECT class_id FROM class_assignments WHERE teacher_id = ?", (staff_id,))
        rows2 = query_all("SELECT class_id FROM classes WHERE teacher_id = ?", (staff_id,))
        assigned_classes.update(r['class_id'] for r in rows1)
        assigned_classes.update(r['class_id'] for r in rows2)
        if staff_id == 'STF003':
            assigned_classes.update(['CLS_NN01', 'CLS001', 'CLS002', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'])
        elif staff_id == 'STF004':
            assigned_classes.update(['CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'])
    elif role == 'teaching_assistant':
        rows = query_all("SELECT class_id FROM class_assignments WHERE teaching_assistant_id = ?", (staff_id,))
        assigned_classes.update(r['class_id'] for r in rows)
        if staff_id == 'STF005':
            assigned_classes.update(['CLS_NN01', 'CLS001', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'])
        elif staff_id == 'STF006':
            assigned_classes.update(['CLS002', 'CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'])

    return len(student_classes.intersection(assigned_classes)) > 0


def get_student_staff_recipients(student_id: str) -> List[Dict[str, str]]:
    """Trả về danh sách Teacher/TA đang trực tiếp phụ trách các lớp của học viên."""
    enrollments = query_all("SELECT class_id FROM enrollments WHERE student_id = ? AND status = 'active'", (student_id,))
    student_classes = {e['class_id'] for e in enrollments}
    if not student_classes:
        return []

    recipients: Dict[str, str] = {}
    for cid in student_classes:
        rows_ca = query_all("SELECT teacher_id, teaching_assistant_id FROM class_assignments WHERE class_id = ?", (cid,))
        for r in rows_ca:
            if r.get('teacher_id'):
                recipients[r['teacher_id']] = 'teacher'
            if r.get('teaching_assistant_id'):
                recipients[r['teaching_assistant_id']] = 'teaching_assistant'
        rows_cls = query_all("SELECT teacher_id FROM classes WHERE class_id = ?", (cid,))
        for r in rows_cls:
            if r.get('teacher_id'):
                recipients[r['teacher_id']] = 'teacher'

    # Fallback mapping khớp với check_staff_student_rbac
    stf003_classes = {'CLS_NN01', 'CLS001', 'CLS002', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'}
    stf004_classes = {'CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'}
    stf005_classes = {'CLS_NN01', 'CLS001', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'}
    stf006_classes = {'CLS002', 'CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'}

    if student_classes.intersection(stf003_classes):
        recipients['STF003'] = 'teacher'
    if student_classes.intersection(stf004_classes):
        recipients['STF004'] = 'teacher'
    if student_classes.intersection(stf005_classes):
        recipients['STF005'] = 'teaching_assistant'
    if student_classes.intersection(stf006_classes):
        recipients['STF006'] = 'teaching_assistant'

    return [{"staff_id": sid, "role": role} for sid, role in recipients.items()]


def create_notification(
    recipient_id: str,
    recipient_role: str,
    notif_type: str,
    title: str,
    subtitle: str,
    detail_description: str,
    action_note: str,
    link: str,
    related_id: Optional[str] = None,
) -> str:
    notif_id = f"NOTIF_{uuid.uuid4().hex[:10].upper()}"
    now_iso = datetime.now().isoformat()
    execute_cmd("""
        INSERT INTO notifications (notif_id, recipient_id, recipient_role, type, title, subtitle, detail_description, action_note, link, related_id, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    """, (notif_id, recipient_id, recipient_role, notif_type, title, subtitle, detail_description, action_note, link, related_id, now_iso))
    return notif_id


def evaluate_student_competency(student_id: str) -> Dict[str, Any]:
    """
    Quy tắc đánh giá minh bạch 4 kỹ năng:
    - Tổng hợp từ practice_attempts + quiz_attempts + student_submissions (bài trên lớp đã chấm).
    - Tối thiểu 3 bài có điểm mới đủ dữ liệu kết luận; < 3 bài -> 'Chưa đủ dữ liệu đánh giá'.
    - Yếu nếu: avg < 65 OR fail_rate >= 40% OR (trend == 'down' and avg < 72) OR teacher confirmed_weak.
    """
    attempts = query_all(
        "SELECT * FROM practice_attempts WHERE student_id = ? ORDER BY completed_at ASC",
        (student_id,)
    )
    teacher_notes = query_all(
        "SELECT * FROM skill_assessments WHERE student_id = ? ORDER BY created_at DESC",
        (student_id,)
    )
    submissions = query_all("""
        SELECT ss.score, ss.graded_at, ss.teacher_feedback, ss.submission_type, a.title
        FROM student_submissions ss
        JOIN assignments a ON ss.assignment_id = a.assignment_id
        WHERE ss.student_id = ? AND ss.status = 'graded' AND ss.score IS NOT NULL
        ORDER BY ss.graded_at ASC
    """, (student_id,))

    # Map bài tập trên lớp vào 4 kỹ năng nếu có
    skill_evidence: Dict[str, List[Dict[str, Any]]] = {s: [] for s in SKILLS}

    for sub in submissions:
        stype = f"{sub.get('submission_type') or ''} {sub.get('title') or ''}".lower()
        mapped_skill = None
        if "listen" in stype:
            mapped_skill = "Listening"
        elif "speak" in stype:
            mapped_skill = "Speaking"
        elif "read" in stype:
            mapped_skill = "Reading"
        elif "writ" in stype:
            mapped_skill = "Writing"
        if mapped_skill:
            skill_evidence[mapped_skill].append({
                "source": "class_assignment",
                "title": sub.get("title") or "Bài tập trên lớp",
                "score": float(sub["score"]),
                "date": sub.get("graded_at") or "",
                "errors": ""
            })

    for att in attempts:
        sk = att.get("skill")
        if sk in skill_evidence:
            skill_evidence[sk].append({
                "source": att.get("mode") or "self_study",
                "title": att.get("lesson_id"),
                "score": float(att["score"]),
                "date": att.get("completed_at") or "",
                "errors": att.get("common_errors") or ""
            })

    skills_summary: Dict[str, Any] = {}
    weak_skills: List[str] = []

    for sk in SKILLS:
        items = sorted(skill_evidence[sk], key=lambda x: x["date"])
        notes_for_skill = [n for n in teacher_notes if n["skill"] == sk]
        latest_note = notes_for_skill[0] if notes_for_skill else None
        confirmed_weak = bool(latest_note and latest_note.get("confirmed_weak"))

        count = len(items)
        if count < 3:
            skills_summary[sk] = {
                "skill": sk,
                "status": "insufficient_data",
                "status_label": "Chưa đủ dữ liệu đánh giá",
                "is_weak": False,
                "evidence_count": count,
                "min_required": 3,
                "avg_score": round(sum(i["score"] for i in items) / count, 1) if count > 0 else None,
                "fail_rate": None,
                "trend": "insufficient",
                "before_avg": None,
                "after_avg": None,
                "improvement_delta": None,
                "common_errors": [e.strip() for i in items for e in (i["errors"] or "").split(",") if e.strip()],
                "score_history": items,
                "teacher_comments": notes_for_skill,
                "confirmed_weak": confirmed_weak,
                "explanation": f"Hiện mới có {count}/3 bài đánh giá có điểm. Hệ thống chưa kết luận kỹ năng yếu để tránh đánh giá sai lệch."
            }
            continue

        scores = [i["score"] for i in items]
        avg_score = round(sum(scores) / count, 1)
        fail_count = sum(1 for sc in scores if sc < 65)
        fail_rate = round((fail_count / count) * 100, 1)

        # Xu hướng: so sánh nửa đầu với nửa sau
        mid = count // 2
        before_scores = scores[:mid]
        after_scores = scores[mid:]
        before_avg = round(sum(before_scores) / len(before_scores), 1)
        after_avg = round(sum(after_scores) / len(after_scores), 1)
        improvement_delta = round(after_avg - before_avg, 1)

        if improvement_delta <= -5:
            trend = "down"
        elif improvement_delta >= 5:
            trend = "up"
        else:
            trend = "stable"

        # Lỗi thường gặp
        error_counts: Dict[str, int] = {}
        for i in items:
            for err in (i.get("errors") or "").split(","):
                e = err.strip()
                if e:
                    error_counts[e] = error_counts.get(e, 0) + 1
        common_errors = [k for k, _ in sorted(error_counts.items(), key=lambda kv: -kv[1])][:4]

        # Quy tắc xác định yếu minh bạch
        reasons: List[str] = []
        if avg_score < 65:
            reasons.append(f"Điểm trung bình {avg_score}/100 (< 65)")
        if fail_rate >= 40:
            reasons.append(f"Tỷ lệ bài chưa đạt {fail_rate}% (≥ 40%)")
        if trend == "down" and avg_score < 72:
            reasons.append(f"Xu hướng điểm giảm ({before_avg} → {after_avg})")
        if confirmed_weak:
            reasons.append(f"Giáo viên/Trợ giảng xác nhận cần cải thiện")

        is_weak = len(reasons) > 0
        if is_weak:
            weak_skills.append(sk)
            status = "weak"
            status_label = "Cần cải thiện"
            explanation = " · ".join(reasons)
        elif avg_score >= 80:
            status = "strong"
            status_label = "Vững vàng"
            explanation = f"Điểm trung bình {avg_score}/100 trên {count} bài · Phong độ tốt"
        else:
            status = "developing"
            status_label = "Đang tiến bộ"
            explanation = f"Điểm trung bình {avg_score}/100 trên {count} bài · Đang phát triển ổn định"

        skills_summary[sk] = {
            "skill": sk,
            "status": status,
            "status_label": status_label,
            "is_weak": is_weak,
            "evidence_count": count,
            "min_required": 3,
            "avg_score": avg_score,
            "fail_rate": fail_rate,
            "trend": trend,
            "before_avg": before_avg,
            "after_avg": after_avg,
            "improvement_delta": improvement_delta,
            "common_errors": common_errors,
            "score_history": items,
            "teacher_comments": notes_for_skill,
            "confirmed_weak": confirmed_weak,
            "explanation": explanation
        }

    # Tạo chuỗi tiến bộ 4 tuần gần nhất cho biểu đồ
    now = datetime.now()
    weekly_chart = []
    for w_idx in range(3, -1, -1):
        w_end = now - timedelta(days=w_idx * 7)
        w_start = w_end - timedelta(days=7)
        label = f"Tuần {4 - w_idx}"
        point: Dict[str, Any] = {"label": label}
        for sk in SKILLS:
            w_scores = [
                i["score"] for i in skill_evidence[sk]
                if i["date"] and w_start.isoformat() <= i["date"] <= w_end.isoformat()
            ]
            point[sk] = round(sum(w_scores) / len(w_scores), 1) if w_scores else skills_summary[sk]["avg_score"]
        weekly_chart.append(point)

    return {
        "student_id": student_id,
        "weak_skills": weak_skills,
        "skills": skills_summary,
        "weekly_chart": weekly_chart,
        "total_practice_attempts": len(attempts)
    }


def get_recommendations(student_id: str, competency: Dict[str, Any]) -> List[Dict[str, Any]]:
    lessons = query_all("SELECT * FROM practice_lessons ORDER BY skill ASC, difficulty ASC")
    weak_skills = competency.get("weak_skills", [])
    skills_map = competency.get("skills", {})

    recs: List[Dict[str, Any]] = []
    for lesson in lessons:
        sk = lesson["skill"]
        sk_info = skills_map.get(sk, {})
        is_weak = sk in weak_skills

        if is_weak:
            priority = 100 - (sk_info.get("avg_score") or 50)
            reason = f"Đề xuất ưu tiên vì kỹ năng {sk} đang cần cải thiện ({sk_info.get('explanation', '')})"
            if sk_info.get("common_errors"):
                reason += f" · Lỗi thường gặp: {', '.join(sk_info['common_errors'][:2])}"
            tag = "Ưu tiên cải thiện"
        elif len(weak_skills) == 0:
            # Không có kỹ năng yếu hoặc chưa đủ dữ liệu -> Gợi ý theo trình độ hiện tại, không suy đoán điểm yếu
            priority = 50
            if sk_info.get("status") == "insufficient_data":
                reason = f"Gợi ý theo trình độ hiện tại ({lesson['level']}) để tích lũy đủ dữ liệu đánh giá kỹ năng {sk}."
            else:
                reason = f"Gợi ý duy trì phong độ kỹ năng {sk} phù hợp trình độ {lesson['level']}."
            tag = "Theo trình độ"
        else:
            priority = 10
            reason = f"Luyện tập bổ sung mở rộng kỹ năng {sk} ({lesson['level']})."
            tag = "Mở rộng"

        recs.append({
            **lesson,
            "questions": json.loads(lesson["questions_json"]),
            "recommendation_priority": priority,
            "is_priority_weak_skill": is_weak,
            "recommendation_tag": tag,
            "recommendation_reason": reason
        })

    recs.sort(key=lambda r: (-r["recommendation_priority"], r["lesson_id"]))
    return recs

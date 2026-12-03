import json
import urllib.request
import urllib.error
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import database

BASE = os.environ.get("EDUTRACK_API_BASE", "http://127.0.0.1:8000/api")


def req(method, path, body=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed


results = []


def check(name, cond, detail=""):
    status = "PASS" if cond else "FAIL"
    results.append((status, name, detail))
    print(f"[{status}] {name}" + (f" -> {detail}" if detail else ""))


# TC1: Health & 4 Student Profiles
st, body = req("GET", "/health")
check("TC1.1 Health check", st == 200 and body.get("status") in ("ok", "healthy"), f"status={st}, body={body}")

for sid in ["SV_NN", "SV001", "SV002", "SV006"]:
    st, subs = req("GET", f"/students/{sid}/submissions")
    graded = [s for s in subs if s.get("status") == "graded"] if isinstance(subs, list) else []
    st_hub, hub = req("GET", f"/practice/hub/{sid}")
    skills = hub.get("competency", {}).get("skills", {}) if isinstance(hub, dict) else {}
    all_ge_3 = all(skills.get(sk, {}).get("evidence_count", 0) >= 3 for sk in ["Listening", "Speaking", "Reading", "Writing"])
    check(
        f"TC1.2 Profile {sid} graded submissions & 4-skill data",
        st == 200 and len(graded) >= 2 and st_hub == 200 and all_ge_3,
        f"graded={len(graded)}, counts={{k:skills.get(k,{{}}).get('evidence_count') for k in ['Listening','Speaking','Reading','Writing']}}",
    )

# TC2: Teacher Invite -> Token Lookup -> Accept Invite -> Cleanup
test_email = "test.gv.e2e@gmail.com"
st, inv = req("POST", "/teachers/invite", {"email": test_email})
check("TC2.1 Create teacher invite", st == 200 and bool(inv.get("token")), f"token={inv.get('token')}")
token = inv.get("token", "")
inv_id = inv.get("invite_id", "")

st, info = req("GET", f"/teachers/invite-by-token/{token}")
check("TC2.2 Verify invite by token", st == 200 and info.get("email") == test_email, f"email={info.get('email')}")

st, acc = req("POST", "/teachers/accept-invite", {"token": token, "full_name": "GV Test E2E", "login_method": "google"})
new_staff_id = (acc.get("staff") or {}).get("staff_id") if isinstance(acc, dict) else None
check("TC2.3 Accept invite with Gmail", st == 200 and bool(new_staff_id), f"staff_id={new_staff_id}")

if new_staff_id:
    database.execute_cmd("DELETE FROM staff WHERE staff_id = ?", (new_staff_id,))
if inv_id:
    database.execute_cmd("DELETE FROM teacher_invites WHERE invite_id = ?", (inv_id,))

# TC3: Unique Class Code & Join Class
st1, cls1 = req("POST", "/center-classes", {
    "course_name": "IELTS 5.5", "class_name": "Test Class E2E 1",
    "teacher_id": "STF003", "class_type": "regular", "days_of_week": ["T2", "T4"], "start_date": "2026-12-03"
})
st2, cls2 = req("POST", "/center-classes", {
    "course_name": "IELTS 5.5", "class_name": "Test Class E2E 2",
    "class_code": cls1.get("class_code"), "teacher_id": "STF003", "class_type": "regular", "days_of_week": ["T3", "T5"], "start_date": "2026-12-03"
})
check(
    "TC3.1 Auto-generated unique class code (collision rejected/regenerated)",
    st1 == 200 and st2 == 200 and cls1.get("class_code") != cls2.get("class_code"),
    f"code1={cls1.get('class_code')}, code2={cls2.get('class_code')}",
)

st_join, join_res = req("POST", "/students/join-class", {"student_id": "SV001", "class_code": cls1.get("class_code")})
check("TC3.2 Student join newly created class by code", st_join == 200 and join_res.get("class_id") == cls1.get("class_id"), str(join_res))

# Cleanup TC3 & restore SV001 CLS_NN01 active status
for cid in [cls1.get("class_id"), cls2.get("class_id")]:
    if cid:
        database.execute_cmd("DELETE FROM notifications WHERE related_id = ?", (cid,))
        database.execute_cmd("DELETE FROM enrollments WHERE class_id = ?", (cid,))
        database.execute_cmd("DELETE FROM class_assignments WHERE class_id = ?", (cid,))
        database.execute_cmd("DELETE FROM classes WHERE class_id = ?", (cid,))
database.execute_cmd("UPDATE enrollments SET status = 'active' WHERE student_id = 'SV001' AND class_id = 'CLS_NN01'")

# TC4: Class Invitation -> Student Accept -> Cleanup
st_i, inv_c = req("POST", "/class-invitations", {
    "class_id": "CLS003", "class_code": "CLS003", "class_name": "IELTS 5.5 - Lớp 01",
    "course_name": "IELTS 5.5", "student_id": "SV_NN", "invited_by_id": "STF001", "invited_by_name": "Admin"
})
inv_cid = inv_c.get("invitation_id")
check("TC4.1 Admin sends class invitation", st_i == 201 and bool(inv_cid), f"inv_id={inv_cid}")

st_l, inv_list = req("GET", "/students/SV_NN/invitations")
check("TC4.2 Student sees pending class invitation", st_l == 200 and any(i.get("invitation_id") == inv_cid for i in inv_list), f"count={len(inv_list)}")

st_n, notifs_sv = req("GET", "/notifications/SV_NN")
check("TC4.3 Student receives class_invitation bell notification", st_n == 200 and any(n.get("related_id") == inv_cid for n in notifs_sv))

if inv_cid:
    database.execute_cmd("DELETE FROM class_invitations WHERE invitation_id = ?", (inv_cid,))
    database.execute_cmd("DELETE FROM notifications WHERE related_id = ?", (inv_cid,))

# TC5: Teacher Grading with completion_level & RBAC
st_bad, _ = req("POST", "/grading/submissions/SUB_NN01/grade", {
    "teacher_id": "STF003", "role": "teacher", "score": 8.0, "teacher_feedback": "Missing completion_level"
})
check("TC5.1 Grading rejects missing completion_level (422)", st_bad == 422, f"status={st_bad}")

st_rbac, _ = req("GET", "/grading/submissions?role=student&teacher_id=SV_NN")
check("TC5.2 Student blocked from grading API (403)", st_rbac == 403, f"status={st_rbac}")

st_sub010, _ = req("POST", "/grading/submissions/SUB010/grade", {
    "teacher_id": "STF003", "role": "teacher", "score": 8.0, "completion_level": "Tốt", "teacher_feedback": "Good"
})
check("TC5.3 Note: Mock-only frontend submission SUB010 in DB", st_sub010 == 404, f"status={st_sub010} (404 expected if not seeded in SQLite)")

# TC6: Personalized Practice Assignment & Per-Attempt Feedback + RBAC
tc6_row = database.query_one("""
    SELECT e.student_id, e.class_id, ca.teacher_id
    FROM enrollments e
    JOIN class_assignments ca ON e.class_id = ca.class_id
    WHERE e.status = 'active' AND ca.teacher_id = 'STF003'
    LIMIT 1
""")
tc6_student = tc6_row["student_id"] if tc6_row else "SV001"
tc6_class = tc6_row["class_id"] if tc6_row else "CLS_NN01"

st_pa_forb, _ = req("POST", "/practice/assignments", {
    "student_id": tc6_student, "lesson_id": "PRAC_LIS_01", "assigned_by_id": "STF004",
    "assigned_by_name": "Phạm Thị Dung", "assigned_by_role": "teacher",
    "skill": "Listening", "reason_note": "Test", "due_date": "2026-12-10"
})
check("TC6.1 RBAC blocks non-assigned teacher from assigning practice (403)", st_pa_forb == 403, f"status={st_pa_forb}")

st_pa_ok, pa_res = req("POST", "/practice/assignments", {
    "student_id": tc6_student, "lesson_id": "PRAC_LIS_01", "class_id": tc6_class, "assigned_by_id": "STF003",
    "assigned_by_name": "Lê Minh Cường", "assigned_by_role": "teacher",
    "skill": "Listening", "reason_note": "E2E test", "due_date": "2026-12-10"
})
asn_id = pa_res.get("assignment_id")
check("TC6.2 Assigned teacher can assign personalized practice (201)", st_pa_ok == 201 and bool(asn_id), f"status={st_pa_ok}, res={pa_res}")

st_att, att_res = req("POST", "/practice/attempts", {
    "student_id": tc6_student, "lesson_id": "PRAC_LIS_01", "assignment_id": asn_id,
    "skill": "Listening", "mode": "assigned", "score": 75, "max_score": 100, "duration_seconds": 180
})
att_id = att_res.get("attempt_id")
check("TC6.3 Student submits practice attempt & updates assignment", st_att == 201 and bool(att_id))

st_fb, fb_res = req("POST", f"/practice/attempts/{att_id}/feedback", {
    "teacher_id": "STF003", "teacher_name": "Lê Minh Cường", "teacher_role": "teacher",
    "feedback": "E2E feedback test"
})
check("TC6.4 Teacher sends per-attempt feedback", st_fb == 200 and fb_res.get("teacher_feedback") == "E2E feedback test", f"status={st_fb}, res={fb_res}")

# Cleanup TC6
for rid in [asn_id, att_id]:
    if rid:
        database.execute_cmd("DELETE FROM notifications WHERE related_id = ?", (rid,))
if att_id:
    database.execute_cmd("DELETE FROM practice_attempts WHERE attempt_id = ?", (att_id,))
if asn_id:
    database.execute_cmd("DELETE FROM personalized_assignments WHERE assignment_id = ?", (asn_id,))

# TC7: Leave Request -> Teacher Bell + RBAC -> Respond
st_lv, lv_res = req("POST", "/leave-requests", {
    "student_id": "SV_NN", "class_id": "CLS_NN01", "leave_date": "2026-12-06", "reason": "E2E test"
})
lid = lv_res.get("leave_id")
check("TC7.1 Student submits leave request (201)", st_lv == 201 and bool(lid))

st_lv3, lv_list3 = req("GET", "/leave-requests?role=teacher&staff_id=STF003")
st_lv4, lv_list4 = req("GET", "/leave-requests?role=teacher&staff_id=STF004")
check(
    "TC7.2 Teacher RBAC for leave requests",
    any(l.get("leave_id") == lid for l in lv_list3) and not any(l.get("leave_id") == lid for l in lv_list4),
)

st_lv_resp, _ = req("POST", f"/leave-requests/{lid}/respond", {
    "staff_id": "STF003", "staff_name": "Lê Minh Cường", "staff_role": "teacher", "action": "approved", "review_note": "OK"
})
check("TC7.3 Teacher approves leave request", st_lv_resp == 200)

if lid:
    database.execute_cmd("DELETE FROM notifications WHERE related_id = ?", (lid,))
    database.execute_cmd("DELETE FROM leave_requests WHERE leave_id = ?", (lid,))

# TC8: Two-way Support Ticket & TA Internal Note Notification to Teacher
st_tk, tk_res = req("POST", "/tickets", {
    "student_id": "SV002", "class_id": "CLS001", "category": "lesson",
    "title": "E2E Support Test", "description": "Em hỏi bài ạ", "priority": "medium", "assigned_to": "STF003"
})
tk_id = tk_res.get("ticket_id")
check("TC8.1 Student creates support ticket", st_tk == 200 and bool(tk_id))

st_note, note_res = req("POST", f"/tickets/{tk_id}/reply", {
    "sender_id": "STF005", "sender_name": "Hoàng Văn Em", "sender_role": "teaching_assistant",
    "content": "E2E internal note for teacher", "is_internal_note": True
})
check("TC8.2 TA posts internal note", st_note == 200 and bool(note_res.get("message_id")))

st_nt3, notifs_t3 = req("GET", "/notifications/STF003")
check("TC8.3 Teacher receives bell notification for TA internal note", st_nt3 == 200 and any(n.get("related_id") == tk_id for n in notifs_t3))

if tk_id:
    database.execute_cmd("DELETE FROM notifications WHERE related_id = ?", (tk_id,))
    database.execute_cmd("DELETE FROM support_messages WHERE ticket_id = ?", (tk_id,))
    database.execute_cmd("DELETE FROM support_tickets WHERE ticket_id = ?", (tk_id,))

passed = sum(1 for r in results if r[0] == "PASS")
failed = sum(1 for r in results if r[0] == "FAIL")
print(f"\nSUMMARY: {passed} PASSED, {failed} FAILED")
sys.exit(1 if failed else 0)

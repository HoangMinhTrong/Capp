# ============================================
# EduTrack - Pydantic Request & Response Models
# ============================================

from pydantic import BaseModel, EmailStr
from typing import Optional, List, Literal

# Staff & Auth
class LoginRequest(BaseModel):
    staff_id: Optional[str] = None
    student_id: Optional[str] = None
    identifier: Optional[str] = None
    password: Optional[str] = None

# Students
class CreateStudentRequest(BaseModel):
    full_name: str
    email: str
    phone: Optional[str] = None
    campus: Literal['CS1', 'CS2'] = 'CS1'
    class_id: Optional[str] = None
    student_code: Optional[str] = None

class BatchImportStudentRow(BaseModel):
    code: str
    name: str
    email: str
    phone: Optional[str] = None
    campus: str = 'CS1'

class BatchImportRequest(BaseModel):
    students: List[BatchImportStudentRow]

class JoinClassRequest(BaseModel):
    student_id: str
    class_code: str

# Classes
class CreateClassRequest(BaseModel):
    class_code: str
    class_name: str
    course_name: str
    schedule: str
    campus: Literal['CS1', 'CS2'] = 'CS1'
    teacher_id: str
    ta_id: str
    total_sessions: int = 48
    max_students: int = 25

# Attendance
class MarkAttendanceItem(BaseModel):
    student_id: str
    status: Literal['present', 'late', 'absent', 'excused']

class MarkAttendanceRequest(BaseModel):
    class_id: str
    session_id: str
    items: List[MarkAttendanceItem]
    marked_by: str = 'STF005'

# Assessments
class CreateAssessmentRequest(BaseModel):
    class_id: str
    title: str
    type: Literal['midterm', 'final', 'quiz'] = 'midterm'
    max_score: float = 100
    weight: float = 30
    date: str
    description: Optional[str] = None

class ScoreEntry(BaseModel):
    student_id: str
    score: float
    feedback: Optional[str] = None

class SaveScoresRequest(BaseModel):
    assessment_id: str
    scores: List[ScoreEntry]
    entered_by: str = 'STF003'

# Quizzes
class CreateQuizRequest(BaseModel):
    class_id: str
    title: str
    topic: str
    total_questions: int = 20
    max_score: float = 100
    due_date: str

# Support Tickets
class CreateTicketRequest(BaseModel):
    ticket_id: Optional[str] = None
    student_id: str
    class_id: Optional[str] = None
    category: Literal['lesson', 'attendance', 'score', 'schedule', 'technical', 'tuition', 'other']
    title: str
    description: str
    priority: Literal['low', 'medium', 'high'] = 'medium'
    assigned_to: Optional[str] = None
    sender_id: Optional[str] = None
    sender_name: Optional[str] = None
    sender_role: Optional[str] = None

class ReplyTicketRequest(BaseModel):
    sender_id: str
    sender_name: str
    sender_role: str
    content: str
    is_internal_note: bool = False
    student_id: Optional[str] = None
    class_id: Optional[str] = None
    title: Optional[str] = None

class UpdateTicketStatusRequest(BaseModel):
    status: Literal['new', 'in_progress', 'waiting_student', 'escalated', 'resolved', 'closed', 'reopened']
    escalated_to: Optional[str] = None
    escalation_reason: Optional[str] = None

class ReopenTicketRequest(BaseModel):
    student_id: str
    student_name: str
    reason: str

class ManagerOverrideTicketRequest(BaseModel):
    manager_id: str
    manager_name: str
    action: Literal['in_progress', 'resolved'] = 'in_progress'
    notes: Optional[str] = None

# Interventions
class CreateInterventionRequest(BaseModel):
    student_id: str
    class_id: Optional[str] = None
    issue: str
    action: str
    performed_by: str
    performed_by_name: str
    follow_up_date: Optional[str] = None
    result: Optional[str] = None

# Alert Rules
class ToggleAlertRuleRequest(BaseModel):
    is_active: bool

# Teachers
class TeacherInviteRequest(BaseModel):
    email: str

class AcceptTeacherInviteRequest(BaseModel):
    token: str
    full_name: Optional[str] = None
    password: Optional[str] = "123456"
    login_method: Literal['email', 'google'] = 'email'

class TeacherTransferRequest(BaseModel):
    target_teacher_id: str

class UpdateTeacherRequest(BaseModel):
    full_name: str

# Center Classes
class CreateCenterClassRequest(BaseModel):
    course_name: str
    class_name: str
    class_code: Optional[str] = None
    teacher_id: str
    teacher_name: Optional[str] = None
    class_type: Literal['regular', 'self_study', 'communication', 'trial'] = 'regular'
    days_of_week: List[str]
    start_date: str
    weeks_count: int = 8
    unit_start: int = 1
    unit_end: int = 15
    include_sample_assignments: bool = True
    lessons_per_week: int = 1
    total_sessions: Optional[int] = None
    max_students: Optional[int] = 20
    auto_lock_months: Optional[int] = 1
    rules: Optional[str] = None
    show_rules_to_students: bool = True

class CreateClassInvitationRequest(BaseModel):
    class_id: str
    class_code: str
    class_name: str
    course_name: Optional[str] = None
    student_id: str
    invited_by_id: str
    invited_by_name: str

class RespondClassInvitationRequest(BaseModel):
    student_id: str
    action: Literal['accept', 'decline']

class CreateLeaveRequest(BaseModel):
    student_id: str
    class_id: str
    leave_date: str
    reason: str

class RespondLeaveRequest(BaseModel):
    staff_id: str
    staff_name: str
    staff_role: str
    action: Literal['approved', 'rejected']
    review_note: Optional[str] = None

class ChangeClassTeacherRequest(BaseModel):
    teacher_id: str
    teacher_name: Optional[str] = None

class SubstituteTeacherRequest(BaseModel):
    substitute_teacher_id: Optional[str] = None
    substitute_teacher_name: Optional[str] = None
    reason: Optional[str] = None

class CreateAnnouncementRequest(BaseModel):
    scope: str = "all"
    target_class_ids: Optional[List[str]] = None
    target_class_names: Optional[List[str]] = None
    content_html: str
    sender_id: str
    sender_name: str
    sender_role: str

# Account & Settings
class ChangePasswordRequest(BaseModel):
    user_id: str
    new_password: str

class UpdateSettingsRequest(BaseModel):
    notify_invite_rejection: Optional[bool] = None
    center_logo: Optional[str] = None

class CreateFeedbackRequest(BaseModel):
    user_id: str
    user_name: str
    category: str
    content: str

class UpdateAvatarRequest(BaseModel):
    user_id: str
    avatar_url: str

class GradeSubmissionRequest(BaseModel):
    teacher_id: str
    role: str
    score: float
    completion_level: Literal['Chưa đạt', 'Đạt', 'Tốt', 'Xuất sắc']
    teacher_feedback: str
    xp_awarded: Optional[int] = None

# Personalized Self-Study Practice
class CreatePersonalizedAssignmentRequest(BaseModel):
    student_id: str
    lesson_id: str
    class_id: Optional[str] = None
    assigned_by_id: str
    assigned_by_name: str
    assigned_by_role: str
    skill: Literal['Listening', 'Speaking', 'Reading', 'Writing']
    reason_note: str
    due_date: str

class SubmitPracticeAttemptRequest(BaseModel):
    student_id: str
    lesson_id: str
    assignment_id: Optional[str] = None
    skill: Literal['Listening', 'Speaking', 'Reading', 'Writing']
    mode: Literal['self_study', 'assigned']
    score: float
    max_score: float = 100
    duration_seconds: int = 300
    answers_json: Optional[str] = None
    common_errors: Optional[str] = None

class CreateSkillAssessmentRequest(BaseModel):
    student_id: str
    skill: Literal['Listening', 'Speaking', 'Reading', 'Writing']
    teacher_id: str
    teacher_name: str
    teacher_role: str
    comment: str
    confirmed_weak: bool = False

class AttemptFeedbackRequest(BaseModel):
    teacher_id: str
    teacher_name: str
    teacher_role: str
    feedback: str






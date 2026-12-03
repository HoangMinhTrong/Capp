// ============================================
// EduTrack English - Trang Hỗ trợ & Tin nhắn Học viên
// Warm Minimalist Design System & Messenger-Style Layout
// ============================================

import type { SupportTicket, SupportMessage, TicketCategory, Role, Staff } from '../types.ts';
import { ticketData, messageData, studentData, staffData, classData, centerClassData, classAssignmentData, enrollmentData } from '../data.ts';
import { getState } from '../state.ts';
import { formatDateTime, formatTimeAgo, roleLabels, showToast } from '../utils.ts';
import { fetchTicketsApi, fetchTicketMessagesApi, createTicketApi, replyTicketApi } from '../api.ts';

let isSyncingTicketsFromApi = false;
let supportPollTimer: number | null = null;

// State for Support & Messenger filters
let activeStatusFilter: string = 'all'; // 'all', 'new', 'in_progress', 'resolved'
let activeCategoryFilter: string = 'all'; // 'all', 'attendance', 'assignment', 'lesson', 'schedule', 'other'
let selectedStudentFilter: string = 'all'; // student_id or 'all'
let selectedClassFilter: string = 'all'; // class_id or 'all'
let searchKeyword: string = '';
let activeTicketId: string | null = null;
let lastUserRole: string | null = null;
let lastUserId: string | null = null;

function getStudentName(studentId: string): string {
  return studentData.find(s => s.student_id === studentId)?.full_name ?? studentId;
}

function getClassName(classId: string): string {
  const cls = centerClassData.find(c => c.class_id === classId) || classData.find(c => c.class_id === classId);
  return cls ? cls.class_name : classId;
}

function getInitials(name: string): string {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStaffInfo(staffId?: string): { name: string; roleLabel: string; role: Role; initials: string } {
  const staff = staffData.find(s => s.staff_id === staffId);
  if (!staff) return { name: 'Thầy Cô phụ trách', roleLabel: 'Giáo viên', role: 'teacher', initials: 'GV' };
  const roleLabel = staff.role === 'teaching_assistant' ? 'Trợ giảng' : staff.role === 'teacher' ? 'Giáo viên' : 'Quản lý';
  return {
    name: staff.full_name,
    roleLabel,
    role: staff.role,
    initials: staff.avatar_initials || getInitials(staff.full_name)
  };
}

function getClassStaff(classId: string): { teacher: Staff; ta: Staff } {
  const ca = classAssignmentData.find(c => c.class_id === classId);
  const teacherId = ca?.teacher_id || centerClassData.find(c => c.class_id === classId)?.teacher_id || (classId.includes('003') || classId.includes('005') ? 'STF004' : 'STF003');
  const taId = ca?.teaching_assistant_id || (teacherId === 'STF004' ? 'STF006' : 'STF005');
  const teacher = staffData.find(s => s.staff_id === teacherId) || staffData.find(s => s.staff_id === 'STF003')!;
  const ta = staffData.find(s => s.staff_id === taId) || staffData.find(s => s.staff_id === 'STF005')!;
  return { teacher, ta };
}

function getAllClasses(): Array<{ class_id: string; class_name: string }> {
  const map = new Map<string, string>();
  // Include both classData and centerClassData without duplicates
  classData.forEach(c => map.set(c.class_id, c.class_name));
  centerClassData.forEach(c => {
    if (!map.has(c.class_id)) {
      map.set(c.class_id, c.class_name);
    }
  });
  return Array.from(map.entries()).map(([class_id, class_name]) => ({ class_id, class_name }));
}

export function getStaffAssignedClassIds(user: Staff | null): Set<string> {
  const myClassIds = new Set<string>();
  if (!user) return myClassIds;

  const staffId = user.staff_id;
  const isTeacher = user.role === 'teacher';
  const isTA = user.role === 'teaching_assistant';

  if (isTeacher) {
    centerClassData.forEach(c => {
      if (c.teacher_id === staffId) myClassIds.add(c.class_id);
    });
    classAssignmentData.forEach(ca => {
      if (ca.teacher_id === staffId) myClassIds.add(ca.class_id);
    });
    classData.forEach(c => {
      if (c.author_name?.includes(user?.full_name || '') || (staffId === 'STF003' && c.author_name?.includes('Cường'))) {
        myClassIds.add(c.class_id);
      }
    });
    if (staffId === 'STF003') {
      ['CLS_NN01', 'CLS001', 'CLS002', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'].forEach(id => myClassIds.add(id));
    } else if (staffId === 'STF004') {
      ['CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'].forEach(id => myClassIds.add(id));
    }
  } else if (isTA) {
    classAssignmentData.forEach(ca => {
      if (ca.teaching_assistant_id === staffId) myClassIds.add(ca.class_id);
    });
    if (staffId === 'STF005') {
      ['CLS_NN01', 'CLS001', 'CLS004', 'CLS_IELTS_FND', 'CLS_COMM_01', 'CLS_SELF_01'].forEach(id => myClassIds.add(id));
    } else if (staffId === 'STF006') {
      ['CLS002', 'CLS003', 'CLS005', 'CLS_TRIAL_01', 'CLS_B1_01'].forEach(id => myClassIds.add(id));
    }
  }

  return myClassIds;
}

export function getBaseTicketsForStaff(user: Staff | null): SupportTicket[] {
  if (!user) return [...ticketData];
  const isTeacher = user.role === 'teacher';
  const isTA = user.role === 'teaching_assistant';
  if (!isTeacher && !isTA) return [...ticketData];

  const myClassIds = getStaffAssignedClassIds(user);

  return ticketData.filter(t => {
    if (t.assigned_to === user.staff_id) return true;
    if ((t as any).teacher_id === user.staff_id || (t as any).teaching_assistant_id === user.staff_id) return true;
    if (t.class_id && myClassIds.has(t.class_id)) return true;
    return false;
  });
}

function getAvailableClasses(user: Staff | null, currentStudentId: string | null): Array<{ class_id: string; class_name: string }> {
  const allClasses = getAllClasses();
  if (!user) return allClasses;

  if (user.role === 'student') {
    const sId = currentStudentId || user.staff_id;
    const enrolledClassIds = new Set<string>();
    enrollmentData.filter(e => e.student_id === sId).forEach(e => enrolledClassIds.add(e.class_id));
    ticketData.filter(t => t.student_id === sId).forEach(t => enrolledClassIds.add(t.class_id));

    let studentClasses = allClasses.filter(c => enrolledClassIds.has(c.class_id));
    // Fallback: If student is not yet enrolled in any specific class, return all classes so they can still request support
    if (studentClasses.length === 0) {
      studentClasses = allClasses;
    }
    return studentClasses;
  }

  if (user.role === 'teacher' || user.role === 'teaching_assistant') {
    const myClassIds = getStaffAssignedClassIds(user);
    return allClasses.filter(c => myClassIds.has(c.class_id));
  }

  return allClasses;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Category configuration for popular issue pills
const categoryConfig: { key: string; label: string; icon: string; match: (t: SupportTicket) => boolean }[] = [
  { key: 'all', label: 'Tất cả vấn đề', icon: '💬', match: () => true },
  { key: 'attendance', label: 'Xin nghỉ học & Học bù', icon: '📅', match: t => t.category === 'attendance' },
  { key: 'assignment', label: 'Bài tập & Chấm điểm', icon: '📝', match: t => t.category === 'assignment' || t.category === 'score' },
  { key: 'lesson', label: 'Hỏi bài & Ngữ pháp', icon: '💡', match: t => t.category === 'lesson' },
  { key: 'schedule', label: 'Lịch học & Đổi ca', icon: '⏰', match: t => t.category === 'schedule' },
  { key: 'other', label: 'Học phí & Tài liệu', icon: '📁', match: t => t.category === 'other' },
];

export function getOrCreateTicketForStudent(studentId: string, studentName?: string, classId?: string): SupportTicket {
  const state = getState();
  const user = state.currentUser;
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';
  const staffClassIds = (isTeacher || isTA) ? getStaffAssignedClassIds(user) : null;

  let ticket: SupportTicket | undefined;
  if (staffClassIds && staffClassIds.size > 0) {
    ticket = ticketData.find(t => t.student_id === studentId && staffClassIds.has(t.class_id));
  } else {
    ticket = ticketData.find(t => t.student_id === studentId);
  }

  if (!ticket) {
    const newId = `TK${String(ticketData.length + 1).padStart(3, '0')}`;
    const code = `SUP-2026-${String(ticketData.length + 1).padStart(3, '0')}`;
    const teacherId = state.currentUser?.staff_id || 'STF003';

    let cId = classId;
    if (!cId) {
      if (staffClassIds && staffClassIds.size > 0) {
        const studentEnrollment = enrollmentData.find(e => e.student_id === studentId && staffClassIds.has(e.class_id));
        cId = studentEnrollment?.class_id || Array.from(staffClassIds)[0] || 'CLS_NN01';
      } else {
        const studentEnrollment = enrollmentData.find(e => e.student_id === studentId);
        cId = studentEnrollment?.class_id || 'CLS_NN01';
      }
    }
    const sName = studentName || studentData.find(s => s.student_id === studentId)?.full_name || 'Học viên';

    ticket = {
      ticket_id: newId,
      ticket_code: code,
      student_id: studentId,
      class_id: cId,
      category: 'lesson',
      title: `Kênh trao đổi học tập · ${sName}`,
      description: `Kênh nhắn tin trực tiếp giữa giáo viên phụ trách và học viên ${sName}.`,
      priority: 'medium',
      status: 'in_progress',
      assigned_to: teacherId,
      created_at: new Date().toISOString(),
      first_response_at: new Date().toISOString(),
      sla_deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      is_sla_breached: false,
    };
    ticketData.unshift(ticket);

    // Initial welcoming message from Teacher
    const welcomeContent = `Chào em ${sName}! Thầy/Cô mở kênh tin nhắn này để trao đổi và hỗ trợ em trong quá trình học tập. Em có câu hỏi hoặc cần giải đáp bài học thì nhắn cho Thầy/Cô tại đây nhé!`;
    const initMsg: SupportMessage = {
      message_id: `MSG${String(messageData.length + 1).padStart(3, '0')}`,
      ticket_id: newId,
      sender_id: teacherId,
      sender_name: state.currentUser?.full_name || 'Lê Minh Cường',
      sender_role: state.currentUser?.role || 'teacher',
      content: welcomeContent,
      sent_at: new Date().toISOString(),
      is_internal_note: false,
    };
    messageData.push(initMsg);

    createTicketApi({
      ticket_id: newId,
      student_id: studentId,
      class_id: ticket.class_id,
      category: 'lesson',
      title: ticket.title,
      description: welcomeContent,
      priority: 'medium',
      assigned_to: teacherId,
      sender_id: initMsg.sender_id,
      sender_name: initMsg.sender_name,
      sender_role: initMsg.sender_role,
    }).then(apiRes => {
      if (apiRes?.ticket_id && apiRes.ticket_id !== ticket!.ticket_id) {
        ticket!.ticket_id = apiRes.ticket_id;
        ticket!.ticket_code = apiRes.ticket_code || ticket!.ticket_code;
        initMsg.ticket_id = apiRes.ticket_id;
      }
    }).catch(() => { });
  }
  return ticket;
}

export function getStudentMessages(studentId: string): SupportMessage[] {
  const state = getState();
  const user = state.currentUser;
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';
  let studentTickets = ticketData.filter(t => t.student_id === studentId);
  if (isTeacher || isTA) {
    const myClassIds = getStaffAssignedClassIds(user);
    studentTickets = studentTickets.filter(t => t.class_id && myClassIds.has(t.class_id));
  }
  const ticketIds = new Set(studentTickets.map(t => t.ticket_id));
  return messageData.filter(m => ticketIds.has(m.ticket_id));
}

// ============================================
// Center Operating Hours SLA Engine (07:00 - 21:00)
// Mốc 4 giờ (Cảnh báo Gấp) & Mốc 12 giờ (Hạn chót phản hồi đầu tiên)
// ============================================
const CENTER_OPEN_HOUR = 7;
const CENTER_CLOSE_HOUR = 21;
const SLA_URGENT_MINUTES = 4 * 60; // 4 giờ hoạt động
const SLA_LIMIT_MINUTES = 12 * 60; // 12 giờ hoạt động

export function calculateOperatingMinutesBetween(startIso: string, endIso: string): number {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) return 0;

  let totalMinutes = 0;
  const startDate = new Date(startMs);
  const endDate = new Date(endMs);

  const curDay = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const lastDay = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());

  while (curDay.getTime() <= lastDay.getTime()) {
    const opStart = new Date(curDay.getFullYear(), curDay.getMonth(), curDay.getDate(), CENTER_OPEN_HOUR, 0, 0, 0).getTime();
    const opEnd = new Date(curDay.getFullYear(), curDay.getMonth(), curDay.getDate(), CENTER_CLOSE_HOUR, 0, 0, 0).getTime();

    const segStart = Math.max(startMs, opStart);
    const segEnd = Math.min(endMs, opEnd);
    if (segEnd > segStart) {
      totalMinutes += (segEnd - segStart) / 60000;
    }

    curDay.setDate(curDay.getDate() + 1);
  }

  return Math.round(totalMinutes);
}

export function addOperatingHours(startIso: string, hoursToAdd: number): Date {
  let remainingMs = Math.max(0, hoursToAdd * 3600000);
  let cursor = new Date(startIso).getTime();
  if (isNaN(cursor)) cursor = Date.now();

  const curDate = new Date(cursor);
  let dayPtr = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate());

  while (remainingMs > 0) {
    const opStart = new Date(dayPtr.getFullYear(), dayPtr.getMonth(), dayPtr.getDate(), CENTER_OPEN_HOUR, 0, 0, 0).getTime();
    const opEnd = new Date(dayPtr.getFullYear(), dayPtr.getMonth(), dayPtr.getDate(), CENTER_CLOSE_HOUR, 0, 0, 0).getTime();

    const effectiveStart = Math.max(cursor, opStart);
    if (effectiveStart < opEnd) {
      const available = opEnd - effectiveStart;
      if (available >= remainingMs) {
        return new Date(effectiveStart + remainingMs);
      }
      remainingMs -= available;
    }
    dayPtr.setDate(dayPtr.getDate() + 1);
    cursor = new Date(dayPtr.getFullYear(), dayPtr.getMonth(), dayPtr.getDate(), CENTER_OPEN_HOUR, 0, 0, 0).getTime();
  }

  return new Date(cursor);
}

export function formatOperatingDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}p`;
}

export interface TicketSLAInfo {
  isAwaitingFirstResponse: boolean;
  elapsedMinutes: number;
  remainingTo12hMinutes: number;
  isUrgent: boolean;
  isBreached: boolean;
  metTier: '4h' | '12h' | 'breached' | 'pending';
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  badgeBorder: string;
  detailText: string;
}

export function getTicketSLAInfo(ticket: SupportTicket, nowIso?: string): TicketSLAInfo {
  const nowStr = nowIso || new Date().toISOString();
  const isWaiting = ticket.status === 'new' || ticket.status === 'reopened';
  const hasFirstResp = Boolean(ticket.first_response_at);

  // Đồng hồ 12h bắt đầu khi học viên tạo ticket (created_at), tính theo giờ hoạt động 7h-21h
  if (isWaiting && !hasFirstResp) {
    const elapsedMinutes = calculateOperatingMinutesBetween(ticket.created_at, nowStr);
    const remainingTo12hMinutes = Math.max(0, SLA_LIMIT_MINUTES - elapsedMinutes);
    const isBreached = elapsedMinutes >= SLA_LIMIT_MINUTES;
    const isUrgent = elapsedMinutes >= SLA_URGENT_MINUTES; // >= 4h hoạt động -> mục Gấp

    if (isBreached) {
      const overdueMins = elapsedMinutes - SLA_LIMIT_MINUTES;
      return {
        isAwaitingFirstResponse: true,
        elapsedMinutes,
        remainingTo12hMinutes: 0,
        isUrgent: true,
        isBreached: true,
        metTier: 'breached',
        badgeLabel: `🚨 Gấp · Quá hạn 12h`,
        badgeBg: '#FEF2F2',
        badgeColor: '#B91C1C',
        badgeBorder: '#FECACA',
        detailText: `Quá hạn SLA 12h (+${formatOperatingDuration(overdueMins)} · giờ HĐ 7h–21h)`,
      };
    }

    if (isUrgent) {
      return {
        isAwaitingFirstResponse: true,
        elapsedMinutes,
        remainingTo12hMinutes,
        isUrgent: true,
        isBreached: false,
        metTier: 'pending',
        badgeLabel: `🔥 Gấp · Còn ${formatOperatingDuration(remainingTo12hMinutes)}`,
        badgeBg: '#FFF7ED',
        badgeColor: '#C2410C',
        badgeBorder: '#FED7AA',
        detailText: `Đã chờ ${formatOperatingDuration(elapsedMinutes)} (vượt mốc 4h) · Còn ${formatOperatingDuration(remainingTo12hMinutes)} hạn 12h (7h–21h)`,
      };
    }

    return {
      isAwaitingFirstResponse: true,
      elapsedMinutes,
      remainingTo12hMinutes,
      isUrgent: false,
      isBreached: false,
      metTier: 'pending',
      badgeLabel: `⏱️ ${formatOperatingDuration(elapsedMinutes)} / 12h`,
      badgeBg: '#FEFCE8',
      badgeColor: '#A16207',
      badgeBorder: '#FEF08A',
      detailText: `Đồng hồ 12h: Đã chờ ${formatOperatingDuration(elapsedMinutes)} · Mốc 4h còn ${formatOperatingDuration(SLA_URGENT_MINUTES - elapsedMinutes)} (7h–21h)`,
    };
  }

  // Đã có phản hồi đầu tiên -> dừng đồng hồ & hiển thị kết quả SLA (4h / 12h)
  const endRef = ticket.first_response_at || ticket.resolved_at || ticket.created_at;
  const frtMinutes = calculateOperatingMinutesBetween(ticket.created_at, endRef);

  if (frtMinutes <= SLA_URGENT_MINUTES) {
    return {
      isAwaitingFirstResponse: false,
      elapsedMinutes: frtMinutes,
      remainingTo12hMinutes: SLA_LIMIT_MINUTES - frtMinutes,
      isUrgent: false,
      isBreached: false,
      metTier: '4h',
      badgeLabel: `✓ SLA 4h (${formatOperatingDuration(frtMinutes)})`,
      badgeBg: '#F0FDF4',
      badgeColor: '#15803D',
      badgeBorder: '#BBF7D0',
      detailText: `Phản hồi đầu tiên trong ${formatOperatingDuration(frtMinutes)} · Đạt chuẩn 4h (7h–21h)`,
    };
  }

  if (frtMinutes <= SLA_LIMIT_MINUTES) {
    return {
      isAwaitingFirstResponse: false,
      elapsedMinutes: frtMinutes,
      remainingTo12hMinutes: SLA_LIMIT_MINUTES - frtMinutes,
      isUrgent: false,
      isBreached: false,
      metTier: '12h',
      badgeLabel: `✓ SLA 12h (${formatOperatingDuration(frtMinutes)})`,
      badgeBg: '#ECFDF5',
      badgeColor: '#047857',
      badgeBorder: '#A7F3D0',
      detailText: `Phản hồi đầu tiên trong ${formatOperatingDuration(frtMinutes)} · Đạt hạn 12h (7h–21h)`,
    };
  }

  return {
    isAwaitingFirstResponse: false,
    elapsedMinutes: frtMinutes,
    remainingTo12hMinutes: 0,
    isUrgent: false,
    isBreached: true,
    metTier: 'breached',
    badgeLabel: `⚠️ Trễ SLA (${formatOperatingDuration(frtMinutes)})`,
    badgeBg: '#FEF2F2',
    badgeColor: '#B91C1C',
    badgeBorder: '#FECACA',
    detailText: `Phản hồi đầu tiên sau ${formatOperatingDuration(frtMinutes)} (vượt hạn 12h · 7h–21h)`,
  };
}

function getFilteredTickets(): SupportTicket[] {
  const state = getState();
  const user = state.currentUser;
  const isStudent = user?.role === 'student';
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';

  let list = [...ticketData];

  // 1. Strict role permission (RBAC Scoping: chỉ xem học viên lớp mình)
  if (isStudent) {
    const studentId = state.currentStudentView || user?.staff_id;
    list = list.filter(t => t.student_id === studentId);
  } else if (isTeacher || isTA) {
    list = getBaseTicketsForStaff(user);
  }

  // 2. Filter by status (đồng bộ chính xác với 4 thẻ KPI & mục Gấp)
  if (activeStatusFilter !== 'all') {
    if (activeStatusFilter === 'urgent') {
      list = list.filter(t => getTicketSLAInfo(t).isUrgent);
    } else if (activeStatusFilter === 'new') {
      list = list.filter(t => t.status === 'new' || t.status === 'reopened');
    } else if (activeStatusFilter === 'in_progress') {
      list = list.filter(t => ['in_progress', 'assigned', 'escalated', 'waiting_student'].includes(t.status));
    } else if (activeStatusFilter === 'resolved') {
      list = list.filter(t => ['resolved', 'closed'].includes(t.status));
    }
  }

  // 3. Filter by category (popular issues)
  if (activeCategoryFilter !== 'all') {
    const catCfg = categoryConfig.find(c => c.key === activeCategoryFilter);
    if (catCfg) {
      list = list.filter(catCfg.match);
    }
  }

  // 4. Filter by student
  if (selectedStudentFilter !== 'all') {
    list = list.filter(t => t.student_id === selectedStudentFilter);
  }

  // 5. Filter by class
  if (selectedClassFilter !== 'all') {
    list = list.filter(t => t.class_id === selectedClassFilter);
  }

  // 6. Search keyword
  if (searchKeyword.trim()) {
    const q = searchKeyword.toLowerCase().trim();
    list = list.filter(t => {
      const studentName = getStudentName(t.student_id).toLowerCase();
      const code = (t.ticket_code || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      const desc = (t.description || '').toLowerCase();
      const hasMatchingMsg = messageData.some(m => m.ticket_id === t.ticket_id && m.content.toLowerCase().includes(q));
      return studentName.includes(q) || code.includes(q) || title.includes(q) || desc.includes(q) || hasMatchingMsg;
    });
  }

  // 7. Sắp xếp hội thoại: Nếu đang lọc Gấp thì ưu tiên ca chờ lâu nhất lên đầu, còn lại ưu tiên tin nhắn mới nhất
  list.sort((a, b) => {
    if (activeStatusFilter === 'urgent') {
      return getTicketSLAInfo(b).elapsedMinutes - getTicketSLAInfo(a).elapsedMinutes;
    }
    const lastA = getLatestMessage(a.ticket_id);
    const lastB = getLatestMessage(b.ticket_id);
    const timeA = new Date(lastA?.sent_at || a.created_at).getTime();
    const timeB = new Date(lastB?.sent_at || b.created_at).getTime();
    return timeB - timeA;
  });

  return list;
}

function computeKPIs() {
  const state = getState();
  const user = state.currentUser;
  const isStudent = user?.role === 'student';
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';

  let baseTickets = [...ticketData];
  if (isStudent) {
    const currentStudentId = state.currentStudentView || user?.staff_id;
    baseTickets = baseTickets.filter(t => t.student_id === currentStudentId);
  } else if (isTeacher || isTA) {
    baseTickets = getBaseTicketsForStaff(user);
  }

  const total = baseTickets.length;
  const waiting = baseTickets.filter(t => t.status === 'new' || t.status === 'reopened').length;
  const inProgress = baseTickets.filter(t => ['in_progress', 'assigned', 'escalated', 'waiting_student'].includes(t.status)).length;
  const resolved = baseTickets.filter(t => ['resolved', 'closed'].includes(t.status)).length;
  const urgent = baseTickets.filter(t => getTicketSLAInfo(t).isUrgent).length;

  return { total, waiting, inProgress, resolved, urgent };
}

function getLatestMessage(ticketId: string, hideInternalNotes = false): SupportMessage | undefined {
  const msgs = messageData.filter(m => m.ticket_id === ticketId && (!hideInternalNotes || !m.is_internal_note));
  return msgs.length > 0 ? msgs[msgs.length - 1] : undefined;
}

// ============================================
// Render Conversation List Cards (Left Column)
// ============================================
function renderConversationCards(tickets: SupportTicket[]): string {
  const isStudentView = getState().currentUser?.role === 'student';

  if (tickets.length === 0) {
    return `
      <div style="padding:48px 20px;text-align:center;color:#7F7A72">
        <div style="font-size:36px;margin-bottom:8px">💬</div>
        <div style="font-weight:700;color:#2D2824;font-size:14px;margin-bottom:4px">Chưa có cuộc trò chuyện nào</div>
        <div style="font-size:12.5px">Không tìm thấy yêu cầu hỗ trợ nào phù hợp với bộ lọc hiện tại.</div>
      </div>
    `;
  }

  return tickets.map(ticket => {
    const student = studentData.find(s => s.student_id === ticket.student_id);
    const studentName = student?.full_name ?? getStudentName(ticket.student_id);
    const assignedStaff = getStaffInfo(ticket.assigned_to);
    const className = getClassName(ticket.class_id);
    const latestMsg = getLatestMessage(ticket.ticket_id, isStudentView);
    const isActive = activeTicketId === ticket.ticket_id;

    // Contact name and avatar depending on role view
    const displayName = isStudentView ? assignedStaff.name : studentName;
    const roleBadgeHtml = isStudentView
      ? `<span style="font-size:10px;font-weight:700;background:${assignedStaff.role === 'teaching_assistant' ? '#EFF6FF' : '#F3EFFF'};color:${assignedStaff.role === 'teaching_assistant' ? '#2563EB' : '#6C47D9'};border:1px solid ${assignedStaff.role === 'teaching_assistant' ? '#BFDBFE' : '#E0D4FC'};padding:1px 6px;border-radius:4px;flex-shrink:0">${assignedStaff.roleLabel}</span>`
      : '';
    const initials = isStudentView
      ? assignedStaff.initials
      : (student?.avatar_initials || getInitials(studentName));

    // Status badge formatting
    let statusLabel = 'Đang trao đổi';
    let statusBg = '#E0F2FE';
    let statusColor = '#0369A1';

    if (ticket.status === 'new' || ticket.status === 'reopened') {
      statusLabel = ticket.status === 'reopened' ? 'Mở lại · Chờ phản hồi' : 'Chờ phản hồi';
      statusBg = '#FEE2E2';
      statusColor = '#DC2626';
    } else if (ticket.status === 'resolved' || ticket.status === 'closed') {
      statusLabel = 'Đã giải quyết';
      statusBg = '#DCFCE7';
      statusColor = '#166534';
    } else if (ticket.status === 'escalated') {
      statusLabel = 'Chuyển cấp';
      statusBg = '#FEF3C7';
      statusColor = '#B45309';
    } else if (ticket.status === 'waiting_student') {
      statusLabel = 'Đang trao đổi · Chờ HV';
      statusBg = '#E0F2FE';
      statusColor = '#0369A1';
    } else {
      statusLabel = 'Đang trao đổi';
      statusBg = '#E0F2FE';
      statusColor = '#0369A1';
    }

    // Category tag label
    let categoryBadge = 'Hỏi bài';
    if (ticket.category === 'attendance') categoryBadge = 'Xin nghỉ học';
    else if (ticket.category === 'assignment') categoryBadge = 'Bài tập';
    else if (ticket.category === 'score') categoryBadge = 'Điểm số';
    else if (ticket.category === 'schedule') categoryBadge = 'Lịch học';
    else if (ticket.category === 'other') categoryBadge = 'Tài liệu';

    const previewText = latestMsg ? latestMsg.content : (ticket.description || 'Chưa có tin nhắn');

    const activeBorder = isStudentView ? '#6C47D9' : '#A93226';
    const activeBg = isStudentView ? '#F3EFFF' : '#FDF6F5';
    const tagBg = isStudentView ? '#F3EFFF' : '#F5E6E4';
    const tagColor = isStudentView ? '#6C47D9' : '#A93226';
    const avatarBg = isStudentView ? (assignedStaff.role === 'teaching_assistant' ? '#EFF6FF' : '#F3EFFF') : '#FFF8EC';
    const avatarBorder = isStudentView ? (assignedStaff.role === 'teaching_assistant' ? '#BFDBFE' : '#E0D4FC') : '#F5DEC2';
    const avatarTextColor = isStudentView ? (assignedStaff.role === 'teaching_assistant' ? '#2563EB' : '#6C47D9') : '#A93226';

    const hasUnread = ticket.status === 'new' || ticket.status === 'reopened'
      || (!isStudentView && latestMsg?.sender_role === 'student')
      || (isStudentView && latestMsg && latestMsg.sender_role !== 'student' && ticket.status !== 'resolved' && ticket.status !== 'closed');

    const slaInfo = !isStudentView ? getTicketSLAInfo(ticket) : null;
    const urgentBg = !isActive && slaInfo?.isUrgent
      ? (slaInfo.isBreached ? '#FFF8F8' : '#FFFCF5')
      : (isActive ? activeBg : '#FFFFFF');

    return `
      <div 
        class="conversation-card ${isActive ? 'active' : ''}" 
        data-ticket-id="${ticket.ticket_id}"
        style="
          padding:14px 16px;
          border-bottom:1px solid ${isStudentView ? '#EFEAFC' : '#F5EFEB'};
          cursor:pointer;
          transition:all 0.15s ease;
          background:${urgentBg};
          border-left:${isActive ? `4px solid ${activeBorder}` : (slaInfo?.isUrgent ? `4px solid ${slaInfo.isBreached ? '#DC2626' : '#EA580C'}` : '4px solid transparent')};
        "
      >
        <div style="display:flex;align-items:flex-start;gap:12px">
          <!-- Avatar tròn -->
          <div style="position:relative;flex-shrink:0">
            <div style="width:40px;height:40px;border-radius:50%;background:${avatarBg};border:1.5px solid ${avatarBorder};display:flex;align-items:center;justify-content:center;font-weight:700;color:${avatarTextColor};font-size:13px">
              ${initials}
            </div>
            ${hasUnread ? `
              <span style="position:absolute;bottom:0;right:0;width:11px;height:11px;border-radius:50%;background:#EF4444;border:2px solid #FFFFFF" title="Có tin nhắn mới"></span>
            ` : ''}
          </div>

          <!-- Nội dung tóm tắt -->
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:2px">
              <div style="display:flex;align-items:center;gap:6px;min-width:0">
                <span style="font-weight:700;font-size:13.5px;color:#2D2824;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:145px">
                  ${displayName}
                </span>
                ${roleBadgeHtml}
              </div>
              <span style="font-size:11px;color:#9E968D;flex-shrink:0">
                ${formatTimeAgo(latestMsg?.sent_at || ticket.created_at)}
              </span>
            </div>

            <!-- Dòng tiêu đề & category -->
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
              <span style="font-size:10.5px;font-weight:700;background:${tagBg};color:${tagColor};padding:1px 6px;border-radius:4px;flex-shrink:0">
                ${categoryBadge}
              </span>
              <span style="font-size:12px;font-weight:600;color:#524B43;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${ticket.title}
              </span>
            </div>

            <!-- Dòng preview tin nhắn -->
            <div style="font-size:12px;color:${isActive ? '#2D2824' : '#7F7A72'};font-weight:${ticket.status === 'new' ? '600' : '400'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:6px">
              ${latestMsg && (isStudentView ? latestMsg.sender_role === 'student' : latestMsg.sender_role !== 'student') ? `<span style="color:${tagColor};font-weight:600">Bạn: </span>` : ''}${previewText}
            </div>

            <!-- Footer thẻ: Lớp, SLA & Trạng thái -->
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 6px;font-size:11px">
              <span style="color:#9E968D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:120px">
                ${className}
              </span>
              <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
                ${slaInfo ? `
                  <span title="${slaInfo.detailText}" style="background:${slaInfo.badgeBg};color:${slaInfo.badgeColor};border:1px solid ${slaInfo.badgeBorder};padding:1px 6px;border-radius:99px;font-weight:700;font-size:10px;white-space:nowrap">
                    ${slaInfo.badgeLabel}
                  </span>
                ` : ''}
                <span style="background:${statusBg};color:${statusColor};padding:2px 7px;border-radius:99px;font-weight:700;font-size:10px;white-space:nowrap">
                  ${statusLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ============================================
// Render Messenger Thread Pane (Right Column)
// ============================================
function renderMessengerPane(ticket?: SupportTicket | null): string {
  const isStudentMode = getState().currentUser?.role === 'student';
  const accentColor = isStudentMode ? '#6C47D9' : '#A93226';
  const softBg = isStudentMode ? '#F3EFFF' : '#F5E6E4';
  const softBorder = isStudentMode ? '#E0D4FC' : '#E8C9C5';
  const paneBorder = isStudentMode ? '#E8E2F8' : '#EAE4D8';
  const bodyBg = isStudentMode ? '#F8F6FF' : '#FAF7F2';

  if (!ticket) {
    return `
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:40px;color:#7F7A72;text-align:center">
        <div style="width:72px;height:72px;background:${softBg};border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:32px;color:${accentColor};margin-bottom:16px">
          💬
        </div>
        <h3 style="font-size:18px;font-weight:800;color:#2D2824;margin:0 0 6px 0">Chọn một cuộc trò chuyện</h3>
        <p style="font-size:13.5px;max-width:380px;line-height:1.5;margin:0 0 20px 0">
          ${isStudentMode
            ? 'Chọn cuộc trò chuyện bên trái hoặc bấm nút bên dưới để gửi câu hỏi mới cho Thầy/Cô.'
            : 'Chọn một cuộc hội thoại ở danh sách bên trái hoặc bấm nút "Nhắn tin với học viên" để khởi tạo trao đổi mới.'}
        </p>
        <button class="btn-open-new-chat" style="background:${accentColor};color:#FFFFFF;border:none;border-radius:99px;font-weight:700;padding:9px 20px;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px">
          <span>+</span>
          <span>${isStudentMode ? 'Gửi câu hỏi mới' : 'Nhắn tin với học viên'}</span>
        </button>
      </div>
    `;
  }

  const state = getState();
  const currentUser = state.currentUser;
  const isStudent = currentUser?.role === 'student';
  const student = studentData.find(s => s.student_id === ticket.student_id);
  const studentName = student?.full_name ?? getStudentName(ticket.student_id);
  const assignedStaff = getStaffInfo(ticket.assigned_to);
  const studentInitials = student?.avatar_initials || getInitials(studentName);
  const staffInitials = assignedStaff.initials;
  const className = getClassName(ticket.class_id);
  const messages = messageData.filter(m => m.ticket_id === ticket.ticket_id && (!isStudent || !m.is_internal_note));

  const isResolved = ticket.status === 'resolved' || ticket.status === 'closed';

  const avatarDisplayInitials = isStudent ? staffInitials : studentInitials;
  const avatarDisplayBg = isStudent ? (assignedStaff.role === 'teaching_assistant' ? '#EFF6FF' : '#F3EFFF') : softBg;
  const avatarDisplayBorder = isStudent ? (assignedStaff.role === 'teaching_assistant' ? '#BFDBFE' : '#E0D4FC') : softBorder;
  const avatarDisplayText = isStudent ? (assignedStaff.role === 'teaching_assistant' ? '#2563EB' : '#6C47D9') : accentColor;
  const slaInfo = !isStudent ? getTicketSLAInfo(ticket) : null;

  return `
    <div style="flex:1;display:flex;flex-direction:column;height:100%;min-width:0;background:#FFFFFF">
      
      <!-- 1. Header Messenger -->
      <div class="support-messenger-header" style="border-bottom:1px solid ${paneBorder};background:${isStudentMode ? '#FAF8FF' : '#FFFDFB'}">
        <div style="display:flex;align-items:center;gap:12px;min-width:0">
          <div style="position:relative;flex-shrink:0">
            <div style="width:42px;height:42px;border-radius:50%;background:${avatarDisplayBg};border:1.5px solid ${avatarDisplayBorder};display:flex;align-items:center;justify-content:center;font-weight:800;color:${avatarDisplayText};font-size:14px">
              ${avatarDisplayInitials}
            </div>
            <span style="position:absolute;bottom:0;right:0;width:11px;height:11px;border-radius:50%;background:#10B981;border:2px solid #FFFFFF" title="Đang trực tuyến"></span>
          </div>
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:8px">
              <h2 style="font-size:15px;font-weight:800;color:#2D2824;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${isStudentMode ? assignedStaff.name : studentName}
              </h2>
              ${isStudentMode ? `
                <span style="font-size:11px;font-weight:700;color:${assignedStaff.role === 'teaching_assistant' ? '#2563EB' : '#6C47D9'};background:${assignedStaff.role === 'teaching_assistant' ? '#EFF6FF' : '#F3EFFF'};border:1px solid ${assignedStaff.role === 'teaching_assistant' ? '#BFDBFE' : '#E0D4FC'};border-radius:6px;padding:1px 8px">
                  ${assignedStaff.roleLabel} phụ trách
                </span>
              ` : `
                <span style="font-size:11px;font-weight:700;color:#7F7A72;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:6px;padding:1px 6px">
                  ${student?.student_code || ticket.student_id}
                </span>
              `}
            </div>
            <div style="font-size:12px;color:#7F7A72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">
              <span style="font-weight:600;color:${accentColor}">${ticket.title}</span> · <span>${className}</span>
            </div>
          </div>
        </div>

        <!-- Cụm công cụ trạng thái bên phải -->
        <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
          ${!isStudent ? `
            ${!isResolved ? `
              <button 
                id="btn-quick-resolve" 
                class="btn-messenger-action" 
                data-ticket-id="${ticket.ticket_id}"
                style="background:#DCFCE7;color:#166534;border:1px solid #BBF7D0;border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px"
                title="Đánh dấu đã giải đáp và đóng ticket"
              >
                <span>✓</span>
                <span>Đã xử lý xong</span>
              </button>
            ` : `
              <button 
                id="btn-quick-reopen" 
                class="btn-messenger-action" 
                data-ticket-id="${ticket.ticket_id}"
                style="background:#FAF7F2;color:#7F7A72;border:1px solid #EAE4D8;border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px"
                title="Mở lại cuộc trò chuyện này"
              >
                <span>↻</span>
                <span>Mở lại</span>
              </button>
            `}
            <a 
              href="#/students" 
              style="background:#FAF7F2;color:#2D2824;border:1px solid #EAE4D8;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:4px"
              title="Xem hồ sơ chi tiết của học viên này"
            >
              <span>👤 Hồ sơ HV</span>
            </a>
          ` : `
            ${isResolved ? `
              <button 
                id="btn-student-reopen" 
                data-ticket-id="${ticket.ticket_id}"
                style="background:#FEF3C7;color:#92400E;border:1px solid #FDE68A;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer"
              >
                Yêu cầu hỗ trợ thêm (48h)
              </button>
            ` : ''}
          `}
        </div>
      </div>

      ${slaInfo ? `
        <!-- Thanh trạng thái SLA phản hồi đầu tiên (Giờ hoạt động 7h-21h · Mốc 4h & 12h) -->
        <div style="padding:7px 22px;background:${slaInfo.badgeBg};border-bottom:1px solid ${slaInfo.badgeBorder};display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px;color:${slaInfo.badgeColor};font-weight:700;flex-shrink:0">
          <div style="display:flex;align-items:center;gap:8px">
            <span>${slaInfo.badgeLabel}</span>
            <span style="font-weight:500;opacity:0.9">· ${slaInfo.detailText}</span>
          </div>
          <span style="font-size:11px;font-weight:600;opacity:0.85">Giờ hoạt động trung tâm: 07:00 – 21:00</span>
        </div>
      ` : ''}

      <!-- 2. Thân hội thoại Messenger (Scrollable) -->
      <div 
        id="messenger-body-container"
        style="flex:1;overflow-y:auto;padding:20px 24px;background:${bodyBg};display:flex;flex-direction:column;gap:14px"
      >
        <!-- Khung mô tả vấn đề ban đầu -->
        <div style="background:#FFFFFF;border:1px solid ${paneBorder};border-radius:14px;padding:14px 18px;margin-bottom:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;gap:8px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:11px;font-weight:700;background:${softBg};color:${accentColor};padding:2px 8px;border-radius:4px">
                ${className}
              </span>
              <span style="font-size:12.5px;font-weight:700;color:#2D2824">
                ${ticket.title}
              </span>
            </div>
            <span style="font-size:11px;color:#9E968D">
              ${formatDateTime(ticket.created_at)}
            </span>
          </div>
          <div style="font-size:13px;color:#524B43;line-height:1.5">
            ${escapeHtml(ticket.description || '')}
          </div>
        </div>

        <div style="text-align:center;margin:4px 0">
          <span style="font-size:11px;font-weight:600;color:#9E968D;background:${paneBorder};padding:2px 10px;border-radius:99px">
            Lịch sử trao đổi
          </span>
        </div>

        <!-- Render danh sách tin nhắn Messenger -->
        ${renderMessageBubbles(messages, isStudent)}
      </div>

      <!-- 3. Thanh Quick Response Chips (Gợi ý câu trả lời nhanh) -->
      ${!isStudent ? `
        <div style="background:#FFFDFB;border-top:1px solid #F0EAE1;padding:8px 16px;display:flex;align-items:center;gap:8px;overflow-x:auto;white-space:nowrap;flex-shrink:0">
          <span style="font-size:11px;font-weight:700;color:#7F7A72;flex-shrink:0">⚡ Trả lời nhanh:</span>
          <button class="btn-quick-reply" data-text="Thầy/Cô đã nhận được thông tin, sẽ kiểm tra và phản hồi em ngay nhé! 👌" style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:99px;padding:3px 10px;font-size:11.5px;color:#2D2824;cursor:pointer;transition:all 0.1s ease">
            👌 Đã nhận thông tin
          </button>
          <button class="btn-quick-reply" data-text="Đã duyệt đơn xin nghỉ học & Thầy/Cô đã xếp lịch học bù vào ca tiếp theo cho em nhé! ✅" style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:99px;padding:3px 10px;font-size:11.5px;color:#2D2824;cursor:pointer;transition:all 0.1s ease">
            ✅ Duyệt nghỉ & học bù
          </button>
          <button class="btn-quick-reply" data-text="Em nhớ hoàn thành và nộp bài tập đúng hạn trước 23h hôm nay nhé ⏰" style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:99px;padding:3px 10px;font-size:11.5px;color:#2D2824;cursor:pointer;transition:all 0.1s ease">
            ⏰ Nhắc nộp bài tập
          </button>
          <button class="btn-quick-reply" data-text="Thầy/Cô đã chấm xong và để lại nhận xét chi tiết trong bài nộp của em rồi nhé 📝" style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:99px;padding:3px 10px;font-size:11.5px;color:#2D2824;cursor:pointer;transition:all 0.1s ease">
            📝 Đã chấm bài tập
          </button>
        </div>
      ` : ''}

      <!-- 4. Footer nhập tin nhắn Messenger -->
      ${isResolved ? `
        <div style="padding:16px 20px;border-top:1px solid ${paneBorder};background:${isStudent ? '#FAF8FF' : '#FFFDFB'};flex-shrink:0">
          <div style="background:#F0FDF4;border:1.5px solid #BBF7D0;border-radius:14px;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-size:22px;color:#16A34A">✓</span>
              <div>
                <div style="font-size:13px;font-weight:700;color:#166534">Chủ đề này đã được hoàn tất giải quyết</div>
                <div style="font-size:11.5px;color:#15803D;margin-top:2px">
                  ${isStudent ? 'Nếu em cần trao đổi thêm về chủ đề này, hãy bấm "Mở lại trao đổi", hoặc tạo một chủ đề mới ở góc trên.' : 'Cuộc trò chuyện đã hoàn tất. Có thể mở lại bất cứ lúc nào.'}
                </div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              ${isStudent ? `
                <button id="btn-student-reopen" data-ticket-id="${ticket.ticket_id}" style="background:#6C47D9;color:#FFFFFF;border:none;border-radius:99px;padding:7px 18px;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(108,71,217,0.25)">
                  ↻ Mở lại trao đổi
                </button>
              ` : `
                <button id="btn-quick-reopen" class="btn-messenger-action" data-ticket-id="${ticket.ticket_id}" style="background:#FAF7F2;color:#7F7A72;border:1px solid #EAE4D8;border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:600;cursor:pointer">
                  ↻ Mở lại ticket
                </button>
              `}
            </div>
          </div>
        </div>
      ` : `
        <div style="padding:14px 20px;border-top:1px solid ${paneBorder};background:#FFFFFF;flex-shrink:0">
          <!-- Thanh ngữ cảnh rõ ràng giúp học viên biết đang gõ vào đâu và gửi cho ai -->
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-size:12px">
            <div style="display:flex;align-items:center;gap:6px;color:#524B43;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
              <span style="color:${accentColor}">💬</span>
              <span>Đang phản hồi trong: <b style="color:#2D2824">${ticket.title}</b></span>
              <span style="color:#9E968D">·</span>
              <span>Gửi tới: <b style="color:${isStudent ? (assignedStaff.role === 'teaching_assistant' ? '#2563EB' : '#6C47D9') : '#2D2824'}">${isStudent ? `${assignedStaff.roleLabel} ${assignedStaff.name}` : studentName}</b></span>
            </div>
            ${isStudent ? `
              <span style="font-size:11px;color:#736B7C;flex-shrink:0">
                💡 Vấn đề khác? Bấm <a href="javascript:void(0)" class="btn-open-new-chat" style="color:#6C47D9;font-weight:700;text-decoration:none">+ Mở chủ đề mới</a>
              </span>
            ` : ''}
          </div>

          <div style="border:1.5px solid ${paneBorder};border-radius:16px;background:${bodyBg};padding:8px 12px;transition:border-color 0.15s ease">
            <textarea 
              id="messenger-reply-input" 
              placeholder="${isStudent ? `Nhập tin nhắn phản hồi tiếp tới ${assignedStaff.roleLabel} ${assignedStaff.name}... (Enter để gửi, Shift+Enter xuống dòng)` : 'Nhập tin nhắn trao đổi với học viên... (Enter để gửi, Shift+Enter xuống dòng)'}" 
              style="width:100%;min-height:56px;max-height:120px;border:none;background:transparent;outline:none;font-size:13.5px;color:#2D2824;resize:none;line-height:1.45;font-family:inherit"
            ></textarea>
            
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;border-top:1px solid ${paneBorder};padding-top:6px">
              <div>
                ${!isStudent ? `
                  <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#7F7A72;cursor:pointer;user-select:none">
                    <input type="checkbox" id="messenger-internal-check" style="accent-color:#A93226;cursor:pointer" />
                    <span>🔒 Lưu dạng ghi chú nội bộ (chỉ GV/TG thấy)</span>
                  </label>
                ` : `
                  <span style="font-size:11.5px;color:#736B7C">Kênh phản hồi trực tiếp</span>
                `}
              </div>

              <button 
                id="btn-messenger-send"
                style="background:${accentColor};color:#FFFFFF;border:none;border-radius:99px;padding:7px 18px;font-size:13px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 8px ${isStudent ? 'rgba(108,71,217,0.25)' : 'rgba(169,50,38,0.2)'};transition:all 0.15s ease"
              >
                <span>Gửi tin</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13"></line>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                </svg>
              </button>
            </div>
          </div>
        </div>
      `}

    </div>
  `;
}

// Render message bubbles in Messenger
function renderMessageBubbles(messages: SupportMessage[], isStudentView = false): string {
  if (messages.length === 0) {
    return `
      <div style="text-align:center;padding:24px;color:#9E968D;font-size:13px">
        Chưa có tin nhắn phản hồi nào. Hãy gửi lời chào đầu tiên!
      </div>
    `;
  }

  return messages.map(msg => {
    const isSenderStudent = msg.sender_role === 'student';
    const isMyOwnMessage = isStudentView ? isSenderStudent : !isSenderStudent;

    // 1. Ghi chú nội bộ
    if (msg.is_internal_note) {
      if (isStudentView) return ''; // Hide from student
      return `
        <div style="align-self:center;max-width:85%;background:#FFFBEB;border:1px dashed #D97706;border-radius:12px;padding:10px 14px;font-size:12.5px;color:#92400E;margin:4px 0">
          <div style="display:flex;align-items:center;gap:6px;font-weight:700;margin-bottom:3px">
            <span>🔒 Ghi chú nội bộ</span>
            <span style="font-weight:400;color:#B45309">· ${msg.sender_name} (${roleLabels[msg.sender_role] || 'Nhân sự'}) · ${formatDateTime(msg.sent_at)}</span>
          </div>
          <div style="line-height:1.45">${escapeHtml(msg.content)}</div>
        </div>
      `;
    }

    const initials = getInitials(msg.sender_name);
    const bubbleAccent = isStudentView ? '#6C47D9' : '#A93226';
    const otherAvatarBg = isStudentView ? '#F3EFFF' : '#FFF8EC';
    const otherAvatarBorder = isStudentView ? '#E0D4FC' : '#F5DEC2';
    const otherBubbleBorder = isStudentView ? '#E8E2F8' : '#EAE4D8';

    // 2. Tin nhắn của người đối diện (Căn bên trái)
    if (!isMyOwnMessage) {
      return `
        <div style="display:flex;align-items:flex-start;gap:10px;max-width:76%;align-self:flex-start">
          <div style="width:34px;height:34px;border-radius:50%;background:${otherAvatarBg};border:1px solid ${otherAvatarBorder};color:${bubbleAccent};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11.5px;flex-shrink:0">
            ${initials}
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
              <span style="font-size:12px;font-weight:700;color:#2D2824">${msg.sender_name}</span>
              <span style="font-size:11px;color:#9E968D">${formatTimeAgo(msg.sent_at)}</span>
            </div>
            <div style="background:#FFFFFF;border:1px solid ${otherBubbleBorder};border-radius:16px 16px 16px 4px;padding:11px 15px;color:#2D2824;font-size:13.5px;line-height:1.5;box-shadow:0 1px 4px rgba(45,40,36,0.03);word-break:break-word">
              ${escapeHtml(msg.content)}
            </div>
          </div>
        </div>
      `;
    }

    // 3. Tin nhắn của chính người đang đăng nhập (Căn bên phải)
    return `
      <div style="display:flex;align-items:flex-start;gap:10px;max-width:76%;align-self:flex-end;flex-direction:row-reverse">
        <div style="width:34px;height:34px;border-radius:50%;background:${bubbleAccent};color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11.5px;flex-shrink:0">
          ${initials}
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
            <span style="font-size:11px;color:#9E968D">${formatTimeAgo(msg.sent_at)}</span>
            <span style="font-size:12px;font-weight:700;color:${bubbleAccent}">${msg.sender_name}</span>
          </div>
          <div style="background:${bubbleAccent};color:#FFFFFF;border-radius:16px 16px 4px 16px;padding:11px 15px;font-size:13.5px;line-height:1.5;box-shadow:0 2px 8px ${isStudentView ? 'rgba(108,71,217,0.22)' : 'rgba(169,50,38,0.18)'};word-break:break-word">
            ${escapeHtml(msg.content)}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ============================================
// Main Support Page Render
// ============================================
export function renderSupportPage(): string {
  const state = getState();
  const user = state.currentUser;
  const isStudent = user?.role === 'student';

  // Tự động reset bộ lọc khi đổi tài khoản / đổi vai trò (tránh bị kẹt trạng thái cũ giữa Học viên và Thầy Cường)
  if (user && (user.role !== lastUserRole || user.staff_id !== lastUserId)) {
    lastUserRole = user.role;
    lastUserId = user.staff_id;
    activeStatusFilter = 'all';
    selectedStudentFilter = 'all';
    selectedClassFilter = 'all';
    activeCategoryFilter = 'all';
    searchKeyword = '';
    activeTicketId = null;
  }

  // Check URL query params from hash, e.g. #/support?studentId=SV002 or #/support?ticketId=TK008
  const hash = window.location.hash;
  if (hash.includes('?')) {
    const queryStr = hash.split('?')[1];
    const params = new URLSearchParams(queryStr);
    const paramStudentId = params.get('studentId');
    const paramTicketId = params.get('ticketId');
    if (paramStudentId) {
      selectedStudentFilter = paramStudentId;
      activeStatusFilter = 'all';
      activeCategoryFilter = 'all';
      selectedClassFilter = 'all';
      searchKeyword = '';

      const ticket = getOrCreateTicketForStudent(paramStudentId);
      activeTicketId = ticket.ticket_id;
    }
    if (paramTicketId) {
      activeTicketId = paramTicketId;
      activeStatusFilter = 'all';
      activeCategoryFilter = 'all';
      searchKeyword = '';
    }
  }

  const tickets = getFilteredTickets();
  const kpis = computeKPIs();

  // Ensure activeTicketId belongs to current filtered tickets
  if (!activeTicketId || !tickets.some(t => t.ticket_id === activeTicketId)) {
    activeTicketId = tickets.length > 0 ? tickets[0].ticket_id : null;
  }

  const activeTicket = activeTicketId ? ticketData.find(t => t.ticket_id === activeTicketId) : undefined;

  // Available students and classes for dropdowns
  const currentStudentId = state.currentStudentView || user?.staff_id || null;
  const availableClasses = getAvailableClasses(user, currentStudentId);
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';
  let availableStudents = studentData.filter(s => s.status === 'active');
  if (isTeacher || isTA) {
    const myClassIds = getStaffAssignedClassIds(user);
    const enrolledIds = new Set(enrollmentData.filter(e => myClassIds.has(e.class_id)).map(e => e.student_id));
    availableStudents = availableStudents.filter(s => enrolledIds.has(s.student_id));
  } else if (isTA && user?.staff_id) {
    const myClassIds = new Set<string>();
    classAssignmentData.filter(ca => ca.teaching_assistant_id === user.staff_id).forEach(ca => myClassIds.add(ca.class_id));
    const enrolledIds = new Set(enrollmentData.filter(e => myClassIds.has(e.class_id)).map(e => e.student_id));
    availableStudents = availableStudents.filter(s => enrolledIds.has(s.student_id));
  }

  // Counts for popular issues
  const baseTicketsForCat = isStudent
    ? ticketData.filter(t => t.student_id === (state.currentStudentView || user?.staff_id))
    : (isTeacher || isTA)
      ? getBaseTicketsForStaff(user)
      : ticketData;

  const countAll = baseTicketsForCat.length;
  const countAttendance = baseTicketsForCat.filter(t => t.category === 'attendance').length;
  const countAssignment = baseTicketsForCat.filter(t => t.category === 'assignment' || t.category === 'score').length;
  const countLesson = baseTicketsForCat.filter(t => t.category === 'lesson').length;
  const countSchedule = baseTicketsForCat.filter(t => t.category === 'schedule').length;
  const countOther = baseTicketsForCat.filter(t => t.category === 'other').length;

  if (isStudent) {
    return `
      <div class="support-page-container" style="background:#F8F6FF;min-height:calc(100vh - 72px);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
        <!-- Header tím tối giản cho Học viên -->
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;flex-wrap:wrap;gap:12px">
          <div>
            <h1 style="font-size:26px;font-weight:800;color:#2D2824;margin:0 0 4px 0;letter-spacing:-0.02em;display:flex;align-items:center;gap:10px">
              <span>💬</span>
              <span>Hỗ trợ &amp; Tin nhắn Học tập</span>
            </h1>
            <div style="font-size:13.5px;color:#736B7C;font-weight:500">
              Trao đổi trực tiếp theo từng chủ đề với Giáo viên và Trợ giảng lớp của bạn.
            </div>
          </div>

          <button 
            id="btn-open-new-chat" 
            class="btn-open-new-chat"
            style="background:#6C47D9;color:#FFFFFF;border:none;border-radius:99px;font-weight:700;padding:10px 22px;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(108,71,217,0.28);transition:all 0.15s ease"
            title="Tạo một chủ đề hoặc câu hỏi hỗ trợ mới"
          >
            <span style="font-size:16px;line-height:1">+</span>
            <span>Mở chủ đề hỏi mới</span>
          </button>
        </div>

        <!-- Khung Messenger 2 cột đồng bộ giao diện Tím -->
        <div 
          id="messenger-container"
          class="support-messenger-container"
          style="border:1.5px solid #E8E2F8;border-radius:24px;box-shadow:0 4px 20px rgba(108,71,217,0.06)"
        >
          <!-- Cột Trái: Danh sách hội thoại của riêng học viên -->
          <div class="support-thread-list" style="border-right:1.5px solid #E8E2F8;background:#FAF8FF">
            <div style="padding:14px 16px;border-bottom:1px solid #E8E2F8;display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;align-items:center;justify-content:space-between">
                <span style="font-size:14px;font-weight:800;color:#2D2824">Hộp thư của bạn</span>
                <span style="font-size:11px;font-weight:700;background:#F3EFFF;color:#6C47D9;padding:2px 8px;border-radius:99px">
                  ${tickets.length}
                </span>
              </div>

              <div style="position:relative">
                <input 
                  type="text" 
                  id="support-search-input"
                  value="${searchKeyword}"
                  placeholder="Tìm kiếm tin nhắn hoặc chủ đề..." 
                  style="width:100%;height:36px;padding:0 12px 0 32px;background:#FFFFFF;border:1px solid #E8E2F8;border-radius:10px;font-size:12.5px;color:#2D2824;outline:none;box-sizing:border-box"
                />
                <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:#9E968D;font-size:12px">🔍</span>
              </div>

              <!-- Pills lọc trạng thái gọn nhẹ -->
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${[
                  { key: 'all', label: `Tất cả (${kpis.total})` },
                  { key: 'new', label: `Chờ phản hồi (${kpis.waiting})` },
                  { key: 'in_progress', label: `Đang trao đổi (${kpis.inProgress})` },
                  { key: 'resolved', label: `Đã giải quyết (${kpis.resolved})` },
                ].map(tab => {
                  const isTabActive = activeStatusFilter === tab.key;
                  return `
                    <button
                      type="button"
                      class="dash-kpi-card ${isTabActive ? 'active' : ''}"
                      data-status="${tab.key}"
                      style="
                        border-radius:99px;
                        padding:4px 10px;
                        font-size:11.5px;
                        font-weight:700;
                        cursor:pointer;
                        border:1px solid ${isTabActive ? '#6C47D9' : '#E8E2F8'};
                        background:${isTabActive ? '#6C47D9' : '#FFFFFF'};
                        color:${isTabActive ? '#FFFFFF' : '#736B7C'};
                        transition:all 0.15s ease;
                      "
                    >
                      ${tab.label}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div id="conversation-list-container" style="flex:1;overflow-y:auto">
              ${renderConversationCards(tickets)}
            </div>
          </div>

          <!-- Cột Phải: Khung Trò Chuyện -->
          <div id="messenger-pane-wrapper" style="flex:1;display:flex;flex-direction:column;min-width:0">
            ${renderMessengerPane(activeTicket)}
          </div>
        </div>

        <div id="support-modal-container"></div>
      </div>
    `;
  }

  return `
    <div class="support-page-container" style="background:#FAF7F2;min-height:calc(100vh - 72px);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
      
      <!-- 1. Header Trang đồng nhất Bento Warm Minimalist -->
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;flex-wrap:wrap;gap:12px">
        <div>
          <h1 style="font-size:28px;font-weight:800;color:#2D2824;margin:0 0 6px 0;letter-spacing:-0.02em;display:flex;align-items:center;gap:10px">
            <span>💬</span>
            <span>${isStudent ? 'Hỗ trợ & Tin nhắn học tập' : 'Hỗ trợ & Tin nhắn học viên'}</span>
          </h1>
          <div style="font-size:14px;color:#7F7A72;font-weight:500">
            ${isStudent ? 'Kênh giải đáp học tập, xin nghỉ học & trao đổi trực tiếp với Thầy Cô.' : 'Kênh liên lạc, giải đáp học tập và chăm sóc học viên trực tiếp theo thời gian thực.'}
          </div>
        </div>

        <button 
          id="btn-open-new-chat" 
          class="btn-open-new-chat"
          style="background:#A93226;color:#FFFFFF;border:none;border-radius:99px;font-weight:700;padding:10px 22px;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(169,50,38,0.2);transition:all 0.15s ease"
        >
          <span style="font-size:16px;line-height:1">+</span>
          <span>${isStudent ? 'Gửi yêu cầu / Nhắn tin mới' : 'Nhắn tin với học viên'}</span>
        </button>
      </div>

      <!-- 2. Hàng 4 Thẻ KPI Clickable (Responsive 4 -> 2 -> 1 cột) -->
      <div class="support-kpi-grid">
        
        <!-- Thẻ 1: Tổng cuộc trò chuyện -->
        <div 
          class="dash-kpi-card ${activeStatusFilter === 'all' ? 'active' : ''}" 
          data-status="all"
          style="
            background:${activeStatusFilter === 'all' ? '#FDF2F0' : '#FFFFFF'};
            border:${activeStatusFilter === 'all' ? '2px solid #A93226' : '1px solid #EAE4D8'};
            border-radius:18px;
            padding:18px 22px;
            cursor:pointer;
            transition:all 0.15s ease;
            box-shadow:${activeStatusFilter === 'all' ? '0 4px 16px rgba(169,50,38,0.12)' : '0 2px 8px rgba(45,40,36,0.02)'};
            transform:${activeStatusFilter === 'all' ? 'translateY(-2px)' : 'none'};
          "
        >
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:32px;font-weight:900;color:#A93226;line-height:1">
              ${kpis.total}
            </div>
            ${activeStatusFilter === 'all' ? `
              <span style="font-size:11px;font-weight:700;color:#A93226;background:#F5E6E4;padding:2px 8px;border-radius:12px;border:1px solid #E8C9C5">
                ● Đang xem
              </span>
            ` : ''}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:${activeStatusFilter === 'all' ? '#A93226' : '#7F7A72'}">
            <span>Cuộc hội thoại</span>
            <span style="color:#A93226">›</span>
          </div>
        </div>

        <!-- Thẻ 2: Chờ phản hồi -->
        <div 
          class="dash-kpi-card ${activeStatusFilter === 'new' ? 'active' : ''}" 
          data-status="new"
          style="
            background:${activeStatusFilter === 'new' ? '#FEF2F2' : '#FFFFFF'};
            border:${activeStatusFilter === 'new' ? '2px solid #DC2626' : '1px solid #EAE4D8'};
            border-radius:18px;
            padding:18px 22px;
            cursor:pointer;
            transition:all 0.15s ease;
            box-shadow:${activeStatusFilter === 'new' ? '0 4px 16px rgba(220,38,38,0.15)' : '0 2px 8px rgba(45,40,36,0.02)'};
            transform:${activeStatusFilter === 'new' ? 'translateY(-2px)' : 'none'};
          "
        >
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:32px;font-weight:900;color:#DC2626;line-height:1">
              ${kpis.waiting}
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              ${kpis.urgent > 0 ? `
                <span style="font-size:11px;font-weight:800;color:#C2410C;background:#FFF7ED;padding:2px 8px;border-radius:12px;border:1px solid #FED7AA" title="Các yêu cầu đã chờ từ 4 giờ hoạt động trở lên (cần phản hồi gấp trong SLA 12h)">
                  🔥 ${kpis.urgent} Gấp
                </span>
              ` : ''}
              ${activeStatusFilter === 'new' ? `
                <span style="font-size:11px;font-weight:700;color:#DC2626;background:#FEE2E2;padding:2px 8px;border-radius:12px;border:1px solid #FECACA">
                  ● Đang lọc
                </span>
              ` : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:${activeStatusFilter === 'new' ? '#DC2626' : '#7F7A72'}">
            <span>Chờ phản hồi</span>
            <span style="color:#DC2626">›</span>
          </div>
        </div>

        <!-- Thẻ 3: Đang trao đổi -->
        <div 
          class="dash-kpi-card ${activeStatusFilter === 'in_progress' ? 'active' : ''}" 
          data-status="in_progress"
          style="
            background:${activeStatusFilter === 'in_progress' ? '#FFFBEB' : '#FFFFFF'};
            border:${activeStatusFilter === 'in_progress' ? '2px solid #D97706' : '1px solid #EAE4D8'};
            border-radius:18px;
            padding:18px 22px;
            cursor:pointer;
            transition:all 0.15s ease;
            box-shadow:${activeStatusFilter === 'in_progress' ? '0 4px 16px rgba(217,119,6,0.15)' : '0 2px 8px rgba(45,40,36,0.02)'};
            transform:${activeStatusFilter === 'in_progress' ? 'translateY(-2px)' : 'none'};
          "
        >
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:32px;font-weight:900;color:#D97706;line-height:1">
              ${kpis.inProgress}
            </div>
            ${activeStatusFilter === 'in_progress' ? `
              <span style="font-size:11px;font-weight:700;color:#D97706;background:#FEF3C7;padding:2px 8px;border-radius:12px;border:1px solid #FDE68A">
                ● Đang lọc
              </span>
            ` : ''}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:${activeStatusFilter === 'in_progress' ? '#D97706' : '#7F7A72'}">
            <span>Đang trao đổi</span>
            <span style="color:#D97706">›</span>
          </div>
        </div>

        <!-- Thẻ 4: Đã giải quyết -->
        <div 
          class="dash-kpi-card ${activeStatusFilter === 'resolved' ? 'active' : ''}" 
          data-status="resolved"
          style="
            background:${activeStatusFilter === 'resolved' ? '#F0FDF4' : '#FFFFFF'};
            border:${activeStatusFilter === 'resolved' ? '2px solid #166534' : '1px solid #EAE4D8'};
            border-radius:18px;
            padding:18px 22px;
            cursor:pointer;
            transition:all 0.15s ease;
            box-shadow:${activeStatusFilter === 'resolved' ? '0 4px 16px rgba(22,101,52,0.15)' : '0 2px 8px rgba(45,40,36,0.02)'};
            transform:${activeStatusFilter === 'resolved' ? 'translateY(-2px)' : 'none'};
          "
        >
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:32px;font-weight:900;color:#166534;line-height:1">
              ${kpis.resolved}
            </div>
            ${activeStatusFilter === 'resolved' ? `
              <span style="font-size:11px;font-weight:700;color:#166534;background:#DCFCE7;padding:2px 8px;border-radius:12px;border:1px solid #BBF7D0">
                ● Đang lọc
              </span>
            ` : ''}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:${activeStatusFilter === 'resolved' ? '#166534' : '#7F7A72'}">
            <span>Đã giải quyết</span>
            <span style="color:#166534">›</span>
          </div>
        </div>

      </div>

      <!-- 3. Khối Bộ Lọc Toàn Diện (Học viên & Vấn đề gặp nhiều) -->
      <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:16px 20px;margin-bottom:20px;box-shadow:0 2px 8px rgba(45,40,36,0.02)">
        
        <!-- Hàng 1: Ô tìm kiếm + Lọc học viên + Lọc lớp -->
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
          <!-- Ô tìm kiếm -->
          <div style="flex:1;min-width:240px;position:relative">
            <input 
              type="text" 
              id="support-search-input"
              value="${searchKeyword}"
              placeholder="${isStudent ? 'Tìm kiếm nội dung tin nhắn hoặc chủ đề trao đổi...' : 'Tìm theo tên học viên, mã HV hoặc nội dung tin nhắn...'}" 
              style="width:100%;height:38px;padding:0 14px 0 34px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none;box-sizing:border-box"
            />
            <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#9E968D;font-size:13px">🔍</span>
          </div>

          ${!isStudent ? `
            <!-- Dropdown chọn học viên cụ thể -->
            <div style="min-width:180px">
              <select 
                id="filter-student-select"
                style="width:100%;height:38px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none;cursor:pointer"
              >
                <option value="all" ${selectedStudentFilter === 'all' ? 'selected' : ''}>Tất cả học viên</option>
                ${availableStudents.map(s => `
                  <option value="${s.student_id}" ${selectedStudentFilter === s.student_id ? 'selected' : ''}>
                    ${s.full_name} (${s.student_code})
                  </option>
                `).join('')}
              </select>
            </div>

            <!-- Dropdown chọn lớp -->
            <div style="min-width:180px">
              <select 
                id="filter-class-select"
                style="width:100%;height:38px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none;cursor:pointer"
              >
                <option value="all" ${selectedClassFilter === 'all' ? 'selected' : ''}>Tất cả lớp học</option>
                ${availableClasses.map(c => `
                  <option value="${c.class_id}" ${selectedClassFilter === c.class_id ? 'selected' : ''}>
                    ${c.class_name}
                  </option>
                `).join('')}
              </select>
            </div>
          ` : ''}
        </div>

        <!-- Hàng 2: Vấn đề gặp nhiều & Mục Gấp (SLA 4h/12h) -->
        <div class="support-filter-pills">
          ${!isStudent ? `
            <button 
              class="btn-status-quick-urgent ${activeStatusFilter === 'urgent' ? 'active' : ''}" 
              type="button"
              title="Lọc nhanh các tin nhắn Gấp (đã chờ từ 4h hoặc sắp/quá hạn SLA 12h theo giờ 7h-21h)"
              style="${activeStatusFilter === 'urgent' 
                ? 'background:#EA580C;border:1.5px solid #C2410C;color:#FFFFFF;font-weight:800;box-shadow:0 2px 8px rgba(234,88,12,0.25);' 
                : (kpis.urgent > 0 ? 'background:#FFF7ED;border:1.5px solid #FDBA74;color:#C2410C;font-weight:800;' : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;')}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;flex-shrink:0"
            >
              <span>🔥</span>
              <span>Gấp · SLA (${kpis.urgent})</span>
            </button>
            <span style="width:1px;height:18px;background:#EAE4D8;flex-shrink:0"></span>
          ` : ''}
          <span style="font-size:12px;font-weight:700;color:#7F7A72;flex-shrink:0">Vấn đề gặp nhiều:</span>
          
          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'all' ? 'active' : ''}" 
            data-cat="all"
            style="${activeCategoryFilter === 'all' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            Tất cả (${countAll})
          </button>

          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'attendance' ? 'active' : ''}" 
            data-cat="attendance"
            style="${activeCategoryFilter === 'attendance' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            ● Xin nghỉ học & Học bù (${countAttendance})
          </button>

          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'assignment' ? 'active' : ''}" 
            data-cat="assignment"
            style="${activeCategoryFilter === 'assignment' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            ● Bài tập & Chấm điểm (${countAssignment})
          </button>

          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'lesson' ? 'active' : ''}" 
            data-cat="lesson"
            style="${activeCategoryFilter === 'lesson' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            ● Hỏi bài & Ngữ pháp (${countLesson})
          </button>

          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'schedule' ? 'active' : ''}" 
            data-cat="schedule"
            style="${activeCategoryFilter === 'schedule' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            ● Lịch học & Đổi ca (${countSchedule})
          </button>

          <button 
            class="btn-cat-filter ${activeCategoryFilter === 'other' ? 'active' : ''}" 
            data-cat="other"
            style="${activeCategoryFilter === 'other' 
              ? 'background:#F5E6E4;border:1.5px solid #A93226;color:#A93226;font-weight:700;' 
              : 'background:#FAF7F2;border:1px solid #EAE4D8;color:#7F7A72;font-weight:600;'}border-radius:99px;padding:5px 14px;font-size:12.5px;cursor:pointer;white-space:nowrap"
          >
            ● Học phí & Tài liệu (${countOther})
          </button>
        </div>

      </div>

      <!-- 4. Giao diện 2 Cột chuẩn Messenger (Responsive Dual-Pane Layout) -->
      <div 
        id="messenger-container"
        class="support-messenger-container"
      >
        <!-- Cột Trái: Danh sách cuộc trò chuyện -->
        <div class="support-thread-list">
          <!-- Header danh sách -->
          <div style="padding:14px 18px;border-bottom:1px solid #EAE4D8;display:flex;align-items:center;justify-content:space-between">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span style="font-size:14px;font-weight:800;color:#2D2824">Hộp thư học viên</span>
              ${activeStatusFilter !== 'all' ? `
                <span style="font-size:11px;font-weight:700;background:${activeStatusFilter === 'urgent' ? '#FFF7ED' : activeStatusFilter === 'new' ? '#FEE2E2' : activeStatusFilter === 'in_progress' ? '#FEF3C7' : '#DCFCE7'};color:${activeStatusFilter === 'urgent' ? '#C2410C' : activeStatusFilter === 'new' ? '#DC2626' : activeStatusFilter === 'in_progress' ? '#D97706' : '#166534'};padding:1px 8px;border-radius:10px">
                  ${activeStatusFilter === 'urgent' ? '🔥 Gấp (SLA)' : activeStatusFilter === 'new' ? 'Chờ phản hồi' : activeStatusFilter === 'in_progress' ? 'Đang trao đổi' : 'Đã giải quyết'}
                </span>
              ` : ''}
              <span style="font-size:11px;font-weight:700;background:#F5E6E4;color:#A93226;padding:1px 7px;border-radius:99px">
                ${tickets.length}
              </span>
            </div>
            ${activeStatusFilter !== 'all' ? `
              <button 
                id="btn-reset-status-filter" 
                type="button" 
                title="Xem tất cả cuộc trò chuyện"
                style="background:none;border:none;font-size:11.5px;font-weight:700;color:#A93226;cursor:pointer;padding:2px 4px;text-decoration:underline"
              >
                Xem tất cả
              </button>
            ` : ''}
          </div>

          <!-- Danh sách thẻ cuộc hội thoại cuộn được -->
          <div 
            id="conversation-list-container"
            style="flex:1;overflow-y:auto"
          >
            ${renderConversationCards(tickets)}
          </div>
        </div>

        <!-- Cột Phải: Khung Trò Chuyện Messenger (Flex: 1) -->
        <div 
          id="messenger-pane-wrapper" 
          style="flex:1;display:flex;flex-direction:column;min-width:0"
        >
          ${renderMessengerPane(activeTicket)}
        </div>
      </div>

      <!-- Modal Container -->
      <div id="support-modal-container"></div>

    </div>
  `;
}

// ============================================
// Event Binding & Page Controller
// ============================================
export function initSupportPage(): void {
  // 1. KPI Cards click to filter status
  document.querySelectorAll<HTMLElement>('.dash-kpi-card').forEach(card => {
    card.addEventListener('click', () => {
      const status = card.dataset.status;
      if (status) {
        if (activeStatusFilter === status && status !== 'all') {
          activeStatusFilter = 'all';
        } else {
          activeStatusFilter = status;
        }

        // Reset conflicting sub-filters so the conversation list matches the exact count of this status
        selectedStudentFilter = 'all';
        selectedClassFilter = 'all';
        activeCategoryFilter = 'all';
        searchKeyword = '';

        // Clear query parameters in URL hash so hash doesn't re-lock studentId
        if (window.location.hash.includes('?')) {
          history.replaceState(null, '', '#/support');
        }

        // Auto select the first ticket of the newly filtered list
        const filtered = getFilteredTickets();
        activeTicketId = filtered.length > 0 ? filtered[0].ticket_id : null;

        reRenderSupportPage();
      }
    });
  });

  // Reset filter link in conversation list header
  document.getElementById('btn-reset-status-filter')?.addEventListener('click', () => {
    activeStatusFilter = 'all';
    selectedStudentFilter = 'all';
    selectedClassFilter = 'all';
    activeCategoryFilter = 'all';
    searchKeyword = '';
    const filtered = getFilteredTickets();
    activeTicketId = filtered.length > 0 ? filtered[0].ticket_id : null;
    reRenderSupportPage();
  });

  // 2. Search input handler
  const searchInput = document.getElementById('support-search-input') as HTMLInputElement | null;
  searchInput?.addEventListener('input', () => {
    searchKeyword = searchInput.value;
    updateConversationList();
  });

  // 3. Student select filter
  const studentSelect = document.getElementById('filter-student-select') as HTMLSelectElement | null;
  studentSelect?.addEventListener('change', () => {
    selectedStudentFilter = studentSelect.value;
    reRenderSupportPage();
  });

  // 4. Class select filter
  const classSelect = document.getElementById('filter-class-select') as HTMLSelectElement | null;
  classSelect?.addEventListener('change', () => {
    selectedClassFilter = classSelect.value;
    reRenderSupportPage();
  });

  // 5. Popular category filters & Urgent SLA filter
  document.querySelectorAll<HTMLButtonElement>('.btn-status-quick-urgent').forEach(btn => {
    btn.addEventListener('click', () => {
      activeStatusFilter = activeStatusFilter === 'urgent' ? 'all' : 'urgent';
      const filtered = getFilteredTickets();
      activeTicketId = filtered.length > 0 ? filtered[0].ticket_id : null;
      reRenderSupportPage();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-cat-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.cat;
      if (cat) {
        activeCategoryFilter = cat;
        reRenderSupportPage();
      }
    });
  });

  // 6. Open "+ Nhắn tin với học viên" Modal
  document.querySelectorAll('.btn-open-new-chat').forEach(btn => {
    btn.addEventListener('click', openNewConversationModal);
  });

  // 7. Attach card selection & messenger events
  attachConversationCardEvents();
  attachMessengerPaneEvents();

  // 8. Auto-scroll messenger body to bottom
  scrollMessengerToBottom();

  // 9. Background sync tickets & messages from SQLite (+ 5s live polling while on #/support)
  const syncTicketsFromDb = async () => {
    if (isSyncingTicketsFromApi) return;
    isSyncingTicketsFromApi = true;
    try {
      const dbTickets = await fetchTicketsApi();
      if (!Array.isArray(dbTickets)) return;
      let changed = false;
      for (const dt of dbTickets) {
        if (!dt?.ticket_id) continue;
        const existing = ticketData.find(t => t.ticket_id === dt.ticket_id);
        if (!existing) {
          ticketData.unshift({
            ticket_id: dt.ticket_id,
            ticket_code: dt.ticket_code || dt.ticket_id,
            student_id: dt.student_id,
            class_id: dt.class_id || 'CLS_NN01',
            category: dt.category || 'other',
            title: dt.title || 'Yêu cầu hỗ trợ',
            description: dt.description || '',
            priority: dt.priority || 'medium',
            status: dt.status || 'new',
            assigned_to: dt.assigned_to || 'STF003',
            created_at: dt.created_at || new Date().toISOString(),
            first_response_at: dt.first_response_at,
            resolved_at: dt.resolved_at,
            sla_deadline: dt.sla_deadline || new Date().toISOString(),
            is_sla_breached: Boolean(dt.is_sla_breached),
            ...(dt.teacher_id ? { teacher_id: dt.teacher_id } : {}),
            ...(dt.teaching_assistant_id ? { teaching_assistant_id: dt.teaching_assistant_id } : {}),
          } as any);
          changed = true;
        } else if (dt.status && existing.status !== dt.status) {
          existing.status = dt.status;
          changed = true;
        }
        try {
          const msgs = await fetchTicketMessagesApi(dt.ticket_id);
          if (Array.isArray(msgs)) {
            msgs.forEach((m: any) => {
              if (m?.message_id && !messageData.some(em => em.message_id === m.message_id)) {
                messageData.push({
                  message_id: m.message_id,
                  ticket_id: m.ticket_id || dt.ticket_id,
                  sender_id: m.sender_id,
                  sender_name: m.sender_name,
                  sender_role: m.sender_role,
                  content: m.content,
                  sent_at: m.sent_at,
                  is_internal_note: Boolean(m.is_internal_note),
                });
                changed = true;
              }
            });
          }
        } catch { /* ignore */ }
      }
      if (changed && window.location.hash.startsWith('#/support')) {
        const activeInput = document.activeElement?.id;
        const draftVal = (document.getElementById('messenger-reply-input') as HTMLTextAreaElement | null)?.value || '';
        const container = document.getElementById('page-content');
        if (container) {
          container.innerHTML = renderSupportPage();
          initSupportPage();
          const newInput = document.getElementById('messenger-reply-input') as HTMLTextAreaElement | null;
          if (newInput && draftVal) newInput.value = draftVal;
          if (activeInput === 'messenger-reply-input') newInput?.focus();
        }
      }
    } catch { /* ignore */ } finally {
      isSyncingTicketsFromApi = false;
    }
  };

  syncTicketsFromDb();
  if (supportPollTimer !== null) {
    window.clearInterval(supportPollTimer);
    supportPollTimer = null;
  }
  supportPollTimer = window.setInterval(() => {
    if (!window.location.hash.startsWith('#/support')) {
      if (supportPollTimer !== null) {
        window.clearInterval(supportPollTimer);
        supportPollTimer = null;
      }
      return;
    }
    syncTicketsFromDb();
  }, 5000);
}

function attachConversationCardEvents(): void {
  const isStudentView = getState().currentUser?.role === 'student';
  const activeBorder = isStudentView ? '#6C47D9' : '#A93226';
  const activeBg = isStudentView ? '#F3EFFF' : '#FDF6F5';

  document.querySelectorAll<HTMLElement>('.conversation-card').forEach(card => {
    card.addEventListener('click', () => {
      const ticketId = card.dataset.ticketId;
      if (ticketId && ticketId !== activeTicketId) {
        activeTicketId = ticketId;
        
        // Update active class on cards
        document.querySelectorAll('.conversation-card').forEach(c => {
          c.classList.remove('active');
          (c as HTMLElement).style.background = '#FFFFFF';
          (c as HTMLElement).style.borderLeft = '4px solid transparent';
        });
        card.classList.add('active');
        card.style.background = activeBg;
        card.style.borderLeft = `4px solid ${activeBorder}`;

        // Re-render right pane
        const activeTicket = ticketData.find(t => t.ticket_id === activeTicketId);
        const wrapper = document.getElementById('messenger-pane-wrapper');
        if (wrapper) {
          wrapper.innerHTML = renderMessengerPane(activeTicket);
          attachMessengerPaneEvents();
          scrollMessengerToBottom();
        }
      }
    });
  });
}

function attachMessengerPaneEvents(): void {
  // Send message button
  const sendBtn = document.getElementById('btn-messenger-send');
  sendBtn?.addEventListener('click', sendMessengerReply);

  // Enter to send
  const replyInput = document.getElementById('messenger-reply-input') as HTMLTextAreaElement | null;
  replyInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessengerReply();
    }
  });

  // Quick reply chips
  document.querySelectorAll<HTMLButtonElement>('.btn-quick-reply').forEach(btn => {
    btn.addEventListener('click', () => {
      const text = btn.dataset.text;
      if (text && replyInput) {
        replyInput.value = text;
        replyInput.focus();
      }
    });
  });

  // Open new chat button inside messenger pane (if any)
  document.querySelectorAll('.btn-open-new-chat').forEach(btn => {
    btn.removeEventListener('click', openNewConversationModal);
    btn.addEventListener('click', openNewConversationModal);
  });

  // Action buttons: Resolve ticket
  document.getElementById('btn-quick-resolve')?.addEventListener('click', () => {
    if (!activeTicketId) return;
    const ticket = ticketData.find(t => t.ticket_id === activeTicketId);
    if (ticket) {
      ticket.status = 'resolved';
      ticket.resolved_at = new Date().toISOString();
      showToast(`Đã đánh dấu cuộc trò chuyện ${ticket.ticket_code} là Đã xử lý!`, 'success');
      reRenderSupportPage();
    }
  });

  // Action buttons: Reopen ticket
  document.getElementById('btn-quick-reopen')?.addEventListener('click', () => {
    if (!activeTicketId) return;
    const ticket = ticketData.find(t => t.ticket_id === activeTicketId);
    if (ticket) {
      ticket.status = 'in_progress';
      showToast(`Đã mở lại cuộc trò chuyện ${ticket.ticket_code}!`, 'info');
      reRenderSupportPage();
    }
  });

  // Student reopen handler (48h)
  document.getElementById('btn-student-reopen')?.addEventListener('click', () => {
    if (!activeTicketId) return;
    const ticket = ticketData.find(t => t.ticket_id === activeTicketId);
    if (ticket) {
      ticket.status = 'reopened';
      ticket.reopen_count = (ticket.reopen_count || 0) + 1;
      ticket.reopened_at = new Date().toISOString();
      const state = getState();
      const user = state.currentUser;
      messageData.push({
        message_id: `MSG${String(messageData.length + 1).padStart(3, '0')}`,
        ticket_id: activeTicketId,
        sender_id: user?.staff_id || 'SV001',
        sender_name: user?.full_name || 'Học viên',
        sender_role: 'student',
        content: '[Yêu cầu Hỗ trợ thêm] Em vẫn còn thắc mắc về vấn đề này và mong muốn được Thầy/Cô hỗ trợ giải đáp thêm ạ.',
        sent_at: new Date().toISOString(),
        is_internal_note: false,
      });
      showToast('Đã gửi yêu cầu mở lại cuộc trò chuyện thành công!', 'info');
      reRenderSupportPage();
    }
  });
}

function sendMessengerReply(): void {
  const input = document.getElementById('messenger-reply-input') as HTMLTextAreaElement | null;
  const isInternalCheck = document.getElementById('messenger-internal-check') as HTMLInputElement | null;
  const content = input?.value.trim();
  if (!content || !activeTicketId) return;

  const ticket = ticketData.find(t => t.ticket_id === activeTicketId);
  if (!ticket) return;

  const state = getState();
  const user = state.currentUser;
  const isStudent = user?.role === 'student';
  const isInternal = isStudent ? false : (isInternalCheck?.checked || false);

  const currentStudentId = state.currentStudentView || user?.staff_id || 'SV001';
  const newMsgId = `MSG${String(messageData.length + 1).padStart(3, '0')}`;
  const newMsg: SupportMessage = {
    message_id: newMsgId,
    ticket_id: activeTicketId,
    sender_id: isStudent ? currentStudentId : (user?.staff_id || 'STF003'),
    sender_name: isStudent ? (user?.full_name || getStudentName(currentStudentId)) : (user?.full_name || 'Giáo viên'),
    sender_role: isStudent ? 'student' : (user?.role || 'teacher'),
    content: content,
    sent_at: new Date().toISOString(),
    is_internal_note: isInternal,
  };

  messageData.push(newMsg);

  replyTicketApi(activeTicketId, {
    sender_id: newMsg.sender_id,
    sender_name: newMsg.sender_name,
    sender_role: newMsg.sender_role,
    content: newMsg.content,
    is_internal_note: isInternal,
    student_id: ticket.student_id,
    class_id: ticket.class_id,
    title: ticket.title,
  }).catch(() => { });

  // Update ticket status tightly based on sender role & message type
  if (!isInternal) {
    if (isStudent) {
      // Học viên nhắn tin thì luôn đưa ticket về trạng thái cần giáo viên phản hồi ('new' hoặc 'reopened')
      if (ticket.status === 'resolved' || ticket.status === 'closed') {
        ticket.status = 'reopened';
        ticket.reopen_count = (ticket.reopen_count || 0) + 1;
        ticket.reopened_at = new Date().toISOString();
      } else {
        ticket.status = 'new';
      }
    } else {
      // Staff replying moves ticket from "Chờ phản hồi" / "Gấp" (new/reopened) -> "Đang trao đổi" (in_progress)
      if (ticket.status === 'new' || ticket.status === 'reopened') {
        ticket.status = 'in_progress';
      }
      if (!ticket.first_response_at) {
        ticket.first_response_at = new Date().toISOString();
        const frtMins = calculateOperatingMinutesBetween(ticket.created_at, ticket.first_response_at);
        ticket.is_sla_breached = frtMins > SLA_LIMIT_MINUTES;
      }
    }
  }

  // Clear inputs
  if (input) input.value = '';
  if (isInternalCheck) isInternalCheck.checked = false;

  // Re-render so KPI cards, conversation badges, and messenger pane stay 100% in sync
  reRenderSupportPage();
  const nextInput = document.getElementById('messenger-reply-input') as HTMLTextAreaElement | null;
  nextInput?.focus();
  showToast('Đã gửi tin nhắn thành công!', 'success');
}

function scrollMessengerToBottom(): void {
  const container = document.getElementById('messenger-body-container');
  if (container) {
    setTimeout(() => {
      container.scrollTop = container.scrollHeight;
    }, 50);
  }
}

function updateConversationList(): void {
  const tickets = getFilteredTickets();
  const listContainer = document.getElementById('conversation-list-container');
  if (listContainer) {
    listContainer.innerHTML = renderConversationCards(tickets);
    attachConversationCardEvents();
  }
}

function reRenderSupportPage(): void {
  const container = document.getElementById('page-content');
  if (container) {
    container.innerHTML = renderSupportPage();
    initSupportPage();
  }
}

// ============================================
// Modal "+ Nhắn tin với học viên" / "+ Mở chủ đề hỏi mới" (New Chat Modal)
// ============================================
function openNewConversationModal(): void {
  const modalContainer = document.getElementById('support-modal-container');
  if (!modalContainer) return;

  const state = getState();
  const user = state.currentUser;
  const isStudent = user?.role === 'student';
  const currentStudentId = state.currentStudentView || user?.staff_id;
  const currentStudent = studentData.find(s => s.student_id === currentStudentId);

  const availableClasses = getAvailableClasses(user, currentStudentId || null);
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';
  let availableStudents = studentData.filter(s => s.status === 'active');
  if (isTeacher || isTA) {
    const myClassIds = getStaffAssignedClassIds(user);
    const enrolledIds = new Set(enrollmentData.filter(e => myClassIds.has(e.class_id)).map(e => e.student_id));
    availableStudents = availableStudents.filter(s => enrolledIds.has(s.student_id));
  } else if (isTA && user?.staff_id) {
    const myClassIds = new Set<string>();
    classAssignmentData.filter(ca => ca.teaching_assistant_id === user.staff_id).forEach(ca => myClassIds.add(ca.class_id));
    const enrolledIds = new Set(enrollmentData.filter(e => myClassIds.has(e.class_id)).map(e => e.student_id));
    availableStudents = availableStudents.filter(s => enrolledIds.has(s.student_id));
  }

  const initialClassId = availableClasses[0]?.class_id || 'CLS_NN01';
  const initialStaff = getClassStaff(initialClassId);

  modalContainer.innerHTML = `
    <div 
      id="new-chat-backdrop" 
      style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(45,40,36,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;padding:20px"
    >
      <div 
        style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:24px;width:100%;max-width:580px;box-shadow:0 20px 40px rgba(45,40,36,0.15);overflow:hidden;animation:fadeInUp 0.2s ease"
      >
        <!-- Modal Header -->
        <div style="padding:20px 24px;border-bottom:1px solid #EAE4D8;background:#FFFDFB;display:flex;align-items:center;justify-content:space-between">
          <div style="display:flex;align-items:center;gap:10px">
            <span style="font-size:22px">💬</span>
            <div>
              <h3 style="font-size:17px;font-weight:800;color:#2D2824;margin:0">
                ${isStudent ? 'Mở chủ đề hỗ trợ mới' : 'Bắt đầu cuộc trò chuyện với học viên'}
              </h3>
              <div style="font-size:12px;color:#7F7A72;margin-top:2px">
                ${isStudent ? 'Gửi câu hỏi hoặc yêu cầu trực tiếp tới Giáo viên hoặc Trợ giảng lớp của em.' : 'Khởi tạo kênh trao đổi trực tiếp với học viên theo lớp học.'}
              </div>
            </div>
          </div>
          <button id="btn-close-new-chat-modal" style="background:none;border:none;font-size:20px;color:#7F7A72;cursor:pointer;padding:4px">
            ✕
          </button>
        </div>

        <!-- Modal Form -->
        <form id="new-chat-form" style="padding:24px;display:flex;flex-direction:column;gap:16px">
          
          <!-- Field 1: Học viên -->
          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
              Học viên ${isStudent ? 'gửi câu hỏi' : 'nhận tin nhắn'} <span style="color:#A93226">*</span>
            </label>
            ${isStudent && currentStudent ? `
              <input type="hidden" id="modal-chat-student" value="${currentStudent.student_id}" />
              <input type="text" value="${currentStudent.full_name} (${currentStudent.student_code})" disabled style="width:100%;height:40px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#7F7A72" />
            ` : `
              <select id="modal-chat-student" required style="width:100%;height:40px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none">
                ${availableStudents.map(s => `
                  <option value="${s.student_id}">
                    ${s.full_name} (${s.student_code}) · ${s.campus || 'CS1'}
                  </option>
                `).join('')}
              </select>
            `}
          </div>

          <!-- Field 2: Lớp học & Vấn đề -->
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
                Lớp học liên quan <span style="color:${isStudent ? '#6C47D9' : '#A93226'}">*</span>
              </label>
              <select id="modal-chat-class" required style="width:100%;height:40px;padding:0 12px;background:#FAF7F2;border:1px solid ${isStudent ? '#D8CFF7' : '#EAE4D8'};border-radius:10px;font-size:13px;color:#2D2824;outline:none">
                ${availableClasses.map(c => `
                  <option value="${c.class_id}">${c.class_name}</option>
                `).join('')}
              </select>
            </div>

            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
                Vấn đề / Chủ đề <span style="color:${isStudent ? '#6C47D9' : '#A93226'}">*</span>
              </label>
              <select id="modal-chat-category" required style="width:100%;height:40px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none">
                <option value="attendance">Xin nghỉ học &amp; Học bù</option>
                <option value="assignment" selected>Bài tập &amp; Chấm điểm</option>
                <option value="lesson">Hỏi bài &amp; Ngữ pháp</option>
                <option value="score">Điểm số &amp; Đánh giá</option>
                <option value="schedule">Lịch học &amp; Đổi ca</option>
                <option value="other">Học phí &amp; Tài liệu</option>
              </select>
            </div>
          </div>

          <!-- Field 3: Người nhận hỗ trợ (Dành cho Học viên) -->
          ${isStudent ? `
            <div>
              <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
                Người nhận hỗ trợ (Gửi tới ai?) <span style="color:#6C47D9">*</span>
              </label>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px" id="modal-recipient-container">
                <label id="lbl-rec-teacher" style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1.5px solid #6C47D9;background:#F3EFFF;border-radius:12px;cursor:pointer;transition:all 0.15s ease">
                  <input type="radio" name="modal-chat-recipient" id="rec-radio-teacher" value="${initialStaff.teacher.staff_id}" checked style="margin-top:2px;accent-color:#6C47D9;cursor:pointer" />
                  <div style="min-width:0">
                    <div style="font-size:13px;font-weight:700;color:#2D2824" id="rec-teacher-name">👨‍🏫 ${initialStaff.teacher.full_name}</div>
                    <div style="font-size:11px;font-weight:700;color:#6C47D9;margin-top:1px">Giáo viên bộ môn</div>
                    <div style="font-size:11px;color:#736B7C;margin-top:3px;line-height:1.3">Hỏi bài học, ngữ pháp, bài tập &amp; điểm số</div>
                  </div>
                </label>
                <label id="lbl-rec-ta" style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1.5px solid #EAE4D8;background:#FFFFFF;border-radius:12px;cursor:pointer;transition:all 0.15s ease">
                  <input type="radio" name="modal-chat-recipient" id="rec-radio-ta" value="${initialStaff.ta.staff_id}" style="margin-top:2px;accent-color:#6C47D9;cursor:pointer" />
                  <div style="min-width:0">
                    <div style="font-size:13px;font-weight:700;color:#2D2824" id="rec-ta-name">🧑‍💼 ${initialStaff.ta.full_name}</div>
                    <div style="font-size:11px;font-weight:700;color:#2563EB;margin-top:1px">Trợ giảng lớp học</div>
                    <div style="font-size:11px;color:#736B7C;margin-top:3px;line-height:1.3">Xin nghỉ học, học bù, điểm danh, tài liệu</div>
                  </div>
                </label>
              </div>
            </div>
          ` : ''}

          <!-- Field 4: Tiêu đề cuộc trò chuyện -->
          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
              Tiêu đề chủ đề câu hỏi <span style="color:#A93226">*</span>
            </label>
            <input 
              type="text" 
              id="modal-chat-title" 
              placeholder="${isStudent ? 'VD: Xin nghỉ học buổi 4 ngày 02/12, Giải thích câu 3 phần Reading...' : 'VD: Nhắc nhở nộp bài Writing Task 1, Hướng dẫn phát âm...'}" 
              required
              style="width:100%;height:40px;padding:0 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none"
            />
          </div>

          <!-- Field 5: Nội dung tin nhắn đầu tiên -->
          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:6px">
              ${isStudent ? 'Nội dung tin nhắn / câu hỏi gửi Thầy Cô' : 'Nội dung tin nhắn gửi tới học viên'} <span style="color:#A93226">*</span>
            </label>
            <textarea 
              id="modal-chat-message" 
              placeholder="${isStudent ? 'Nhập chi tiết câu hỏi hoặc vấn đề em cần hỗ trợ...' : 'Nhập nội dung tin nhắn chi tiết...'}" 
              required
              style="width:100%;min-height:90px;padding:10px 12px;background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;font-size:13px;color:#2D2824;outline:none;resize:vertical;font-family:inherit"
            ></textarea>
          </div>

          <!-- Modal Footer -->
          <div style="display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:8px">
            <button 
              type="button" 
              id="btn-cancel-new-chat"
              style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:99px;padding:8px 18px;font-size:13px;font-weight:600;color:#7F7A72;cursor:pointer"
            >
              Hủy
            </button>
            <button 
              type="submit"
              style="background:${isStudent ? '#6C47D9' : '#A93226'};color:#FFFFFF;border:none;border-radius:99px;padding:8px 22px;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 2px 8px ${isStudent ? 'rgba(108,71,217,0.25)' : 'rgba(169,50,38,0.2)'}"
            >
              ${isStudent ? 'Gửi câu hỏi ngay' : 'Bắt đầu cuộc trò chuyện'}
            </button>
          </div>

        </form>
      </div>
    </div>
  `;

  // Close modal handlers
  const closeModal = () => { modalContainer.innerHTML = ''; };
  document.getElementById('btn-close-new-chat-modal')?.addEventListener('click', closeModal);
  document.getElementById('btn-cancel-new-chat')?.addEventListener('click', closeModal);
  document.getElementById('new-chat-backdrop')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('new-chat-backdrop')) closeModal();
  });

  // Dynamic recipient switching in modal for student
  if (isStudent) {
    const classSelect = document.getElementById('modal-chat-class') as HTMLSelectElement | null;
    const categorySelect = document.getElementById('modal-chat-category') as HTMLSelectElement | null;

    const selectRecipient = (target: 'teacher' | 'ta') => {
      const radioTeacher = document.getElementById('rec-radio-teacher') as HTMLInputElement | null;
      const radioTa = document.getElementById('rec-radio-ta') as HTMLInputElement | null;
      const lblTeacher = document.getElementById('lbl-rec-teacher');
      const lblTa = document.getElementById('lbl-rec-ta');
      if (target === 'teacher') {
        if (radioTeacher) radioTeacher.checked = true;
        if (lblTeacher) {
          lblTeacher.style.borderColor = '#6C47D9';
          lblTeacher.style.background = '#F3EFFF';
        }
        if (lblTa) {
          lblTa.style.borderColor = '#EAE4D8';
          lblTa.style.background = '#FFFFFF';
        }
      } else {
        if (radioTa) radioTa.checked = true;
        if (lblTa) {
          lblTa.style.borderColor = '#2563EB';
          lblTa.style.background = '#EFF6FF';
        }
        if (lblTeacher) {
          lblTeacher.style.borderColor = '#EAE4D8';
          lblTeacher.style.background = '#FFFFFF';
        }
      }
    };

    document.getElementById('lbl-rec-teacher')?.addEventListener('click', () => selectRecipient('teacher'));
    document.getElementById('lbl-rec-ta')?.addEventListener('click', () => selectRecipient('ta'));

    classSelect?.addEventListener('change', () => {
      const selectedClassId = classSelect.value;
      const staff = getClassStaff(selectedClassId);
      const recTeacherName = document.getElementById('rec-teacher-name');
      const recTaName = document.getElementById('rec-ta-name');
      const recRadioTeacher = document.getElementById('rec-radio-teacher') as HTMLInputElement | null;
      const recRadioTa = document.getElementById('rec-radio-ta') as HTMLInputElement | null;
      if (recTeacherName) recTeacherName.innerHTML = `👨‍🏫 ${staff.teacher.full_name}`;
      if (recTaName) recTaName.innerHTML = `🧑‍💼 ${staff.ta.full_name}`;
      if (recRadioTeacher) recRadioTeacher.value = staff.teacher.staff_id;
      if (recRadioTa) recRadioTa.value = staff.ta.staff_id;
    });

    categorySelect?.addEventListener('change', () => {
      const cat = categorySelect.value;
      const isTaCat = cat === 'attendance' || cat === 'schedule' || cat === 'other';
      selectRecipient(isTaCat ? 'ta' : 'teacher');
    });
  }

  // Submit form handler
  const form = document.getElementById('new-chat-form') as HTMLFormElement | null;
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const studentId = (document.getElementById('modal-chat-student') as HTMLSelectElement).value;
    const classId = (document.getElementById('modal-chat-class') as HTMLSelectElement).value;
    const category = (document.getElementById('modal-chat-category') as HTMLSelectElement).value as TicketCategory;
    const title = (document.getElementById('modal-chat-title') as HTMLInputElement).value.trim();
    const content = (document.getElementById('modal-chat-message') as HTMLTextAreaElement).value.trim();

    if (!title || !content) return;

    const now = new Date();
    const deadline = addOperatingHours(now.toISOString(), 12);
    const nextTicketNum = ticketData.length + 1;
    const newTicketId = `TK${String(nextTicketNum).padStart(3, '0')}`;
    const newTicketCode = `SUP-2026-${String(nextTicketNum).padStart(3, '0')}`;

    let targetStaffId = classAssignmentData.find(ca => ca.class_id === classId)?.teacher_id
      || centerClassData.find(c => c.class_id === classId)?.teacher_id
      || (classId.includes('003') || classId.includes('005') ? 'STF004' : 'STF003');

    if (isStudent) {
      const checkedRadio = document.querySelector('input[name="modal-chat-recipient"]:checked') as HTMLInputElement | null;
      if (checkedRadio && checkedRadio.value) {
        targetStaffId = checkedRadio.value;
      }
    }

    const newTicket: SupportTicket = {
      ticket_id: newTicketId,
      ticket_code: newTicketCode,
      student_id: studentId,
      class_id: classId,
      category: category,
      title: title,
      description: content,
      priority: 'medium',
      status: isStudent ? 'new' : 'in_progress',
      assigned_to: targetStaffId,
      created_at: now.toISOString(),
      first_response_at: isStudent ? undefined : now.toISOString(),
      sla_deadline: deadline.toISOString(),
      is_sla_breached: false,
    };

    // First message in thread
    const newMsgId = `MSG${String(messageData.length + 1).padStart(3, '0')}`;
    const newMsg: SupportMessage = {
      message_id: newMsgId,
      ticket_id: newTicketId,
      sender_id: isStudent ? studentId : (user?.staff_id || 'STF003'),
      sender_name: isStudent ? (user?.full_name || getStudentName(studentId)) : (user?.full_name || 'Giáo viên'),
      sender_role: isStudent ? 'student' : (user?.role || 'teacher'),
      content: content,
      sent_at: now.toISOString(),
      is_internal_note: false,
    };

    ticketData.unshift(newTicket);
    messageData.push(newMsg);

    createTicketApi({
      ticket_id: newTicketId,
      student_id: studentId,
      class_id: classId,
      category: category,
      title: title,
      description: content,
      priority: 'medium',
      assigned_to: targetStaffId,
      sender_id: newMsg.sender_id,
      sender_name: newMsg.sender_name,
      sender_role: newMsg.sender_role,
    }).then(apiRes => {
      if (apiRes?.ticket_id && apiRes.ticket_id !== newTicket.ticket_id) {
        const oldId = newTicket.ticket_id;
        newTicket.ticket_id = apiRes.ticket_id;
        newTicket.ticket_code = apiRes.ticket_code || newTicket.ticket_code;
        newMsg.ticket_id = apiRes.ticket_id;
        if (activeTicketId === oldId) activeTicketId = apiRes.ticket_id;
      }
    }).catch(() => { });

    activeTicketId = newTicketId;
    closeModal();
    reRenderSupportPage();
    const recipientStaff = getStaffInfo(targetStaffId);
    showToast(isStudent ? `Đã gửi chủ đề mới tới ${recipientStaff.name} (${recipientStaff.roleLabel}) thành công!` : `Đã bắt đầu cuộc trò chuyện mới với ${getStudentName(studentId)}!`, 'success');
  });
}

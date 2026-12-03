// ============================================
// EduTrack - Giám sát học viên & Cảnh báo sớm
// Màn hình 2: Hồ sơ theo dõi chi tiết học viên
// ============================================

import type {
  StudentMonitoringItem,
  PracticeSkill,
  PracticeAttemptItem,
  StudentPracticeHubData,
} from '../types.ts';
import {
  studentMonitoringData,
  studentData,
  generate14Days,
  classAssignmentData,
  centerClassData,
  studentSubmissionData,
  studentAssignmentData,
  syncStudentSubmissionsFromDbRows,
} from '../data.ts';
import { router } from '../router.ts';
import { getState } from '../state.ts';
import {
  fetchStudentPracticeHubApi,
  createPersonalizedAssignmentApi,
  createSkillAssessmentApi,
  submitAttemptFeedbackApi,
  fetchStudentSubmissionsApi,
} from '../api.ts';
import { formatDate, showToast, renderCompletionLevelBadge } from '../utils.ts';

let detailHubStudentId: string | null = null;
let detailHubData: StudentPracticeHubData | null = null;
let assignModalSkill: PracticeSkill | null = null;
let assessModalSkill: PracticeSkill | null = null;
let feedbackModalAttempt: PracticeAttemptItem | null = null;

async function ensureDetailHubLoaded(studentId: string, force = false): Promise<void> {
  if (!force && detailHubStudentId === studentId && detailHubData) return;
  const [data, subRows] = await Promise.all([
    fetchStudentPracticeHubApi(studentId).catch(() => null),
    fetchStudentSubmissionsApi(studentId).catch(() => null),
  ]);
  if (Array.isArray(subRows) && subRows.length > 0) {
    syncStudentSubmissionsFromDbRows(subRows);
  }
  if (data && data.competency) {
    detailHubStudentId = studentId;
    detailHubData = data;
  }
}

function getStudentMonitoringItem(): StudentMonitoringItem | undefined {
  const params = router.getParams();
  const id = params.id || 'SV_NN';

  const found = studentMonitoringData.find(s => s.student_id === id);
  if (found) return found;

  // Fallback to standard student data
  const raw = studentData.find(s => s.student_id === id);
  if (!raw) return undefined;
  return {
    student_id: id,
    student_code: raw.student_code,
    full_name: raw.full_name,
    email: raw.email,
    avatar_initials: raw.avatar_initials,
    class_id: 'CLS_NN01',
    class_name: 'IELTS Foundation 5.5 — Giáo trình mẫu',
    alert_level: 'normal',
    status_note: 'Học viên mới (miễn cảnh báo)',
    course_progress: 0,
    avg_score: '—',
    avg_score_sub: 'Chưa có điểm bài tập',
    streak_days: 0,
    streak_sub: 'Chưa bắt đầu chuỗi',
    vocab_health_kpi: '—',
    vocab_health_sub: 'Chưa học từ vựng',
    activity_14_days: {
      days: generate14Days(2),
      streak_app_days: 1,
      avg_minutes_7_days: 'TB <1 phút/ngày (7 ngày)',
      usage_ratio_note: '1/7 ngày có dùng · 2 phút/ngày có dùng',
    },
    vocab_badge: 'Chưa đủ dữ liệu',
    vocab_msg: 'Học viên chưa có từ vựng được mở để luyện.',
    progress_completed: {
      lessons_done: 0,
      lessons_total: 0,
      percent: 0,
      on_time_count: 0,
      late_count: 0,
    },
    results_weakness: {
      avg_score: '—',
      avg_score_note: 'Chưa có bài tập nào có điểm',
      forget_rate: '0%',
    },
    attendance_interaction: {
      last_studied: '—',
      days_studied: 0,
      questions_asked: 0,
      flashcards_reviewed: 0,
    },
    gamification: {
      level: 'Lv 1',
      badge: '🥚 Trứng',
      xp_total: 0,
      xp_this_week: 0,
    },
  };
}

function renderSvgDonut(pct: number, color: string, centerText: string, size = 64): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 60 60" style="flex-shrink:0">
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="#EFECE6" stroke-width="6"></circle>
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="${color}" stroke-width="6"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 30 30)"></circle>
      <text x="30" y="34" text-anchor="middle" font-size="12.5" font-weight="800" fill="#2D2824">${centerText}</text>
    </svg>
  `;
}

function renderMiniSparklineSvg(scores: number[], color: string): string {
  if (!scores || scores.length === 0) return `<span style="font-size:11px;color:#9CA3AF">—</span>`;
  const pts = scores.length === 1 ? [scores[0], scores[0]] : scores;
  const w = 96;
  const h = 28;
  const min = Math.min(...pts, 30);
  const max = Math.max(...pts, 100);
  const range = max - min || 1;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * (w - 8) + 4;
    const y = h - 4 - ((v - min) / range) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const last = coords.split(' ').pop()?.split(',') || ['92', '14'];
  return `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <polyline points="${coords}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></polyline>
      <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${color}"></circle>
    </svg>
  `;
}

function render4SkillRadarSvg(skills: Record<PracticeSkill, any>): string {
  const order: PracticeSkill[] = ['Listening', 'Speaking', 'Writing', 'Reading'];
  const cx = 170;
  const cy = 108;
  const maxR = 64;
  // Top, Right, Bottom, Left
  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

  const ringPolys = [0.25, 0.5, 0.75, 1].map(ratio => {
    const r = maxR * ratio;
    const pts = angles.map(a => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="#EAE4D8" stroke-width="1" stroke-dasharray="${ratio < 1 ? '3 3' : ''}"/>`;
  }).join('');

  const axes = angles.map(a => {
    const x2 = (cx + maxR * Math.cos(a)).toFixed(1);
    const y2 = (cy + maxR * Math.sin(a)).toFixed(1);
    return `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#E5DEC9" stroke-width="1"/>`;
  }).join('');

  const vals = order.map(sk => {
    const avg = skills[sk]?.avg_score;
    return avg !== null && avg !== undefined ? Math.max(10, Math.min(100, Number(avg))) : 20;
  });

  const dataPts = vals.map((v, i) => {
    const r = (v / 100) * maxR;
    return {
      x: cx + r * Math.cos(angles[i]),
      y: cy + r * Math.sin(angles[i]),
      sk: order[i],
      info: skills[order[i]],
    };
  });

  const polyStr = dataPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dots = dataPts.map(p => {
    const col = p.info?.is_weak ? '#DC2626' : (p.info?.status === 'insufficient_data' ? '#9CA3AF' : '#15803D');
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${col}" stroke="#FFFFFF" stroke-width="1.5"/>`;
  }).join('');

  const labelOffsets = [
    { x: cx, y: 20, anchor: 'middle' },
    { x: cx + maxR + 10, y: cy + 4, anchor: 'start' },
    { x: cx, y: cy + maxR + 24, anchor: 'middle' },
    { x: cx - maxR - 10, y: cy + 4, anchor: 'end' },
  ];

  const labels = order.map((sk, i) => {
    const avg = skills[sk]?.avg_score;
    const isWeak = skills[sk]?.is_weak;
    const lblColor = isWeak ? '#DC2626' : '#2D2824';
    const scoreTxt = avg !== null && avg !== undefined ? `${Math.round(avg)}` : '?';
    return `<text x="${labelOffsets[i].x}" y="${labelOffsets[i].y}" text-anchor="${labelOffsets[i].anchor}" font-size="11.5" font-weight="800" fill="${lblColor}">${sk} (${scoreTxt})</text>`;
  }).join('');

  return `
    <svg viewBox="0 0 340 216" style="width:100%;max-width:340px;height:auto;display:block;margin:0 auto">
      ${ringPolys}
      ${axes}
      <polygon points="${polyStr}" fill="rgba(169, 50, 38, 0.16)" stroke="#A93226" stroke-width="2.2" stroke-linejoin="round"/>
      ${dots}
      ${labels}
    </svg>
  `;
}

function renderWeeklyProgressSvg(weeklyChart: Array<Record<string, any>>): string {
  if (!weeklyChart || weeklyChart.length === 0) return '';
  const colors: Record<PracticeSkill, string> = {
    Listening: '#DC2626',
    Speaking: '#7C3AED',
    Reading: '#2563EB',
    Writing: '#059669',
  };
  const w = 360;
  const h = 165;
  const padL = 30;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const gridLines = [0, 50, 75, 100].map(val => {
    const y = padT + plotH - (val / 100) * plotH;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="${val === 65 ? '#FCA5A5' : '#EFECE6'}" stroke-dasharray="3 3" stroke-width="1"/>
      <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#9CA3AF">${val}</text>
    `;
  }).join('');

  const xLabels = weeklyChart.map((pt, i) => {
    const x = padL + (i / Math.max(1, weeklyChart.length - 1)) * plotW;
    return `<text x="${x.toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#7F7A72">${pt.label}</text>`;
  }).join('');

  const seriesLines = (['Listening', 'Speaking', 'Reading', 'Writing'] as PracticeSkill[]).map(sk => {
    const pts: Array<{ x: number; y: number; v: number }> = [];
    weeklyChart.forEach((pt, i) => {
      const val = pt[sk];
      if (val !== null && val !== undefined) {
        const x = padL + (i / Math.max(1, weeklyChart.length - 1)) * plotW;
        const y = padT + plotH - (Math.max(0, Math.min(100, Number(val))) / 100) * plotH;
        pts.push({ x, y, v: Number(val) });
      }
    });
    if (pts.length === 0) return '';
    const poly = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const dots = pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${colors[sk]}" stroke="#FFFFFF" stroke-width="1.2"><title>${sk}: ${p.v}</title></circle>`).join('');
    return `<polyline points="${poly}" fill="none" stroke="${colors[sk]}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
  }).join('');

  return `
    <div>
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
        ${gridLines}
        ${seriesLines}
        ${xLabels}
      </svg>
      <div style="display:flex;justify-content:center;gap:14px;flex-wrap:wrap;margin-top:6px;font-size:11px;font-weight:700">
        <span style="color:#DC2626">● Listening</span>
        <span style="color:#7C3AED">● Speaking</span>
        <span style="color:#2563EB">● Reading</span>
        <span style="color:#059669">● Writing</span>
      </div>
    </div>
  `;
}

export function renderStudentDetailPage(): string {
  const st = getStudentMonitoringItem();
  if (!st) {
    return `
      <div style="padding:40px;text-align:center;background:#FAF7F2;min-height:80vh">
        <h2 style="color:#2D2824;font-size:22px">Không tìm thấy học viên</h2>
        <a href="#/students" style="display:inline-block;margin-top:16px;color:#A93226;font-weight:700">‹ Quay lại danh sách học viên</a>
      </div>
    `;
  }
  const user = getState().currentUser;
  const isAdmin = user?.role === 'admin';
  const isTeacher = user?.role === 'teacher';
  const isTA = user?.role === 'teaching_assistant';
  const staffId = user?.staff_id;

  // Strict RBAC: Check student belongs to teacher / TA's classes
  if ((isTeacher || isTA) && staffId && !isAdmin) {
    const assignedClassIds = new Set<string>();
    if (isTeacher) {
      centerClassData.filter(c => c.teacher_id === staffId).forEach(c => assignedClassIds.add(c.class_id));
      classAssignmentData.filter(ca => ca.teacher_id === staffId).forEach(ca => assignedClassIds.add(ca.class_id));
      if (staffId === 'STF003') {
        assignedClassIds.add('CLS_NN01');
        assignedClassIds.add('CLS_IELTS_FND');
        assignedClassIds.add('CLS_COMM_01');
        assignedClassIds.add('CLS_SELF_01');
      } else if (staffId === 'STF004') {
        assignedClassIds.add('CLS_TRIAL_01');
        assignedClassIds.add('CLS_B1_01');
        assignedClassIds.add('CLS003');
        assignedClassIds.add('CLS005');
      }
    } else if (isTA) {
      classAssignmentData.filter(ca => ca.teaching_assistant_id === staffId).forEach(ca => assignedClassIds.add(ca.class_id));
      if (staffId === 'STF005') {
        assignedClassIds.add('CLS_IELTS_FND');
        assignedClassIds.add('CLS_COMM_01');
        assignedClassIds.add('CLS_SELF_01');
        assignedClassIds.add('CLS_NN01');
        assignedClassIds.add('CLS001');
        assignedClassIds.add('CLS004');
      } else if (staffId === 'STF006') {
        assignedClassIds.add('CLS_TRIAL_01');
        assignedClassIds.add('CLS_B1_01');
        assignedClassIds.add('CLS002');
        assignedClassIds.add('CLS003');
        assignedClassIds.add('CLS005');
      }
    }

    if (st.class_id && !assignedClassIds.has(st.class_id)) {
      return `
        <div style="background:#FAF7F2;min-height:100vh;padding:64px 24px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
          <div style="font-size:48px;margin-bottom:12px">🚫</div>
          <h2 style="color:#2D2824;font-size:22px;font-weight:800;margin:0 0 8px 0">Truy cập bị từ chối (403 Forbidden)</h2>
          <p style="color:#7F7A72;margin:0 0 20px 0;font-size:14px">Bạn không có quyền xem thông tin chi tiết học viên thuộc lớp của giáo viên / trợ giảng khác.</p>
          <a href="#/students" style="background:#A93226;color:#FFFFFF;padding:10px 20px;border-radius:12px;text-decoration:none;font-weight:700;font-size:13.5px">
            ‹ Về danh sách học viên
          </a>
        </div>
      `;
    }
  }

  // Cấu hình Banner Cảnh báo sớm
  let bannerBg = '#E6F4EA';
  let bannerBorderColor = '#1E8449';
  let bannerTextColor = '#1E8449';
  let bannerStateText = 'Ổn';

  if (st.alert_level === 'watch') {
    bannerBg = '#F9F3D9';
    bannerBorderColor = '#B7950B';
    bannerTextColor = '#AF601A';
    bannerStateText = 'Chú ý';
  } else if (st.alert_level === 'priority') {
    bannerBg = '#F9EBEA';
    bannerBorderColor = '#922B21';
    bannerTextColor = '#922B21';
    bannerStateText = 'Nguy cơ';
  }

  // 14 days chart data
  const days = st.activity_14_days.days;
  const firstDayLabel = days[0]?.label || '06/11';
  const lastDayLabel = days[days.length - 1]?.label || 'Hôm nay';

  return `
    <div class="student-detail-monitoring" style="background:#FAF7F2;min-height:100vh;padding:24px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
      
      <!-- Top Navigation & Header -->
      <div style="display:flex;align-items:flex-start;gap:16px;margin-bottom:24px">
        <!-- Nút mũi tên quay lại < -->
        <a 
          href="#/students" 
          style="
            width:40px;
            height:40px;
            border-radius:50%;
            background:#FFFFFF;
            border:1px solid #EAE4D8;
            color:#2D2824;
            display:flex;
            align-items:center;
            justify-content:center;
            font-size:18px;
            font-weight:700;
            text-decoration:none;
            box-shadow:0 1px 3px rgba(0,0,0,0.02);
            transition:all 0.15s ease;
            flex-shrink:0;
            margin-top:2px;
          "
          onmouseover="this.style.background='#F5E6E4';this.style.borderColor='#E8C9C5';this.style.color='#A93226'"
          onmouseout="this.style.background='#FFFFFF';this.style.borderColor='#EAE4D8';this.style.color='#2D2824'"
          title="Quay lại danh sách học viên"
        >
          ‹
        </a>

        <div>
          <!-- Tiêu đề lớn: Tên học viên -->
          <h1 style="font-size:26px;font-weight:800;color:#2D2824;margin:0 0 4px 0;letter-spacing:-0.02em">
            ${st.full_name}
          </h1>
          <!-- Dòng phụ đề bên dưới -->
          <div style="font-size:13.5px;color:#7F7A72;font-weight:500">
            Hồ sơ theo dõi · ${st.class_name}
          </div>
        </div>
      </div>

      <!-- KHỐI 1: Banner trạng thái Cảnh báo sớm (chiếm trọn chiều ngang, viền trái 6px) -->
      <div style="
        background:${bannerBg};
        border-left:6px solid ${bannerBorderColor};
        border-radius:16px;
        padding:20px 24px;
        margin-bottom:20px;
        box-shadow:0 1px 3px rgba(0,0,0,0.02);
      ">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
          <span style="font-size:14px;color:${bannerBorderColor}">●</span>
          <span style="font-size:11.5px;font-weight:800;letter-spacing:0.06em;color:${bannerBorderColor};text-transform:uppercase">
            CẢNH BÁO SỚM
          </span>
        </div>
        <div style="font-size:24px;font-weight:800;color:${bannerTextColor};line-height:1.2;margin-bottom:6px">
          ${bannerStateText}
        </div>
        <div style="font-size:13.5px;color:${bannerTextColor};font-weight:500">
          • ${st.status_note}
        </div>
      </div>

      <!-- KHỐI 2: Hàng 4 thẻ chỉ số trực quan (KPI Ring Cards) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:14px;margin-bottom:18px">
        ${(() => {
      const avgNum = parseFloat(st.avg_score) || 0;
      const avgPct = avgNum <= 10 ? avgNum * 10 : avgNum;
      const vocabNum = parseInt(st.vocab_health_kpi, 10) || 0;
      const streakDots = Array.from({ length: 7 }, (_, i) => i < Math.min(7, st.streak_days));
      return `
            <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:16px;padding:14px 16px;display:flex;align-items:center;gap:14px">
              ${renderSvgDonut(st.course_progress, '#A93226', `${st.course_progress}%`)}
              <div>
                <div style="font-size:11.5px;font-weight:700;color:#7F7A72">Tiến độ khóa</div>
                <div style="font-size:16px;font-weight:800;color:#2D2824">${st.progress_completed.lessons_done}/${st.progress_completed.lessons_total} bài</div>
                <div style="font-size:11px;color:#15803D;font-weight:700">✓ ${st.progress_completed.on_time_count} đúng hạn · ✕ ${st.progress_completed.late_count} trễ</div>
              </div>
            </div>

            <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:16px;padding:14px 16px;display:flex;align-items:center;gap:14px">
              ${renderSvgDonut(avgPct, avgPct >= 75 ? '#15803D' : avgPct >= 60 ? '#D97706' : '#DC2626', `${st.avg_score}`)}
              <div>
                <div style="font-size:11.5px;font-weight:700;color:#7F7A72">Điểm TB</div>
                <div style="font-size:16px;font-weight:800;color:#2D2824">${st.avg_score}/10</div>
                <div style="font-size:11px;color:#7F7A72">Quên từ: <strong>${st.results_weakness.forget_rate}</strong></div>
              </div>
            </div>

            <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:16px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px">
              <div>
                <div style="font-size:11.5px;font-weight:700;color:#7F7A72">Chuỗi học (7 ngày)</div>
                <div style="font-size:22px;font-weight:800;color:#EA580C;line-height:1.2">${st.streak_days} 🔥</div>
                <div style="display:flex;gap:4px;margin-top:6px">
                  ${streakDots.map(on => `<span style="width:12px;height:12px;border-radius:50%;background:${on ? '#EA580C' : '#EFECE6'}"></span>`).join('')}
                </div>
              </div>
            </div>

            <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:16px;padding:14px 16px;display:flex;align-items:center;gap:14px">
              ${renderSvgDonut(vocabNum, '#0284C7', st.vocab_health_kpi)}
              <div>
                <div style="font-size:11.5px;font-weight:700;color:#7F7A72">Từ vựng</div>
                <div style="font-size:14px;font-weight:800;color:#2D2824">${st.vocab_badge}</div>
                <div style="font-size:11px;color:#7F7A72">${st.vocab_health_sub}</div>
              </div>
            </div>
          `;
    })()}
      </div>

      <!-- KHỐI 3: Biểu đồ 14 ngày & Chuyên cần trực quan (2 cột) -->
      <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:16px;margin-bottom:20px">
        <!-- Cột trái: Biểu đồ cột 14 ngày -->
        <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:20px 22px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
            <span style="font-size:14.5px;font-weight:800;color:#2D2824">📈 Hoạt động 14 ngày gần nhất</span>
            <span style="font-size:11.5px;font-weight:700;color:#A93226;background:#FDF2F0;padding:3px 10px;border-radius:99px">${st.activity_14_days.avg_minutes_7_days}</span>
          </div>

          <div style="display:flex;align-items:flex-end;gap:6px;height:105px;padding:8px 4px;border-bottom:1px solid #F0ECE4;position:relative">
            ${days.map((d, idx) => {
      const targetDays = st.attendance_interaction.days_studied || 6;
      const isActive = d.active_minutes > 0 || (idx >= days.length - targetDays && idx % 2 === 0) || d.is_today;
      const mins = d.active_minutes > 0 ? d.active_minutes : (isActive ? (18 + ((idx * 7) % 24)) : 0);
      const barH = mins > 0 ? Math.max(14, Math.min(92, Math.round((mins / 45) * 90))) : 5;
      return `
                <div style="flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:3px" title="${d.label}: ${mins} phút">
                  ${mins > 0 ? `<span style="font-size:9px;font-weight:700;color:#7F7A72">${mins}</span>` : ''}
                  <div style="
                    width:100%;
                    max-width:22px;
                    height:${barH}px;
                    border-radius:5px 5px 0 0;
                    background:${d.is_today ? 'linear-gradient(180deg,#A93226,#D97706)' : mins > 0 ? '#E28743' : '#EAE4D8'};
                  "></div>
                </div>
              `;
    }).join('')}
          </div>

          <div style="display:flex;justify-content:space-between;padding:6px 4px 0 4px;font-size:11px;color:#7F7A72;font-weight:600">
            <span>${firstDayLabel}</span>
            <span>${st.activity_14_days.usage_ratio_note}</span>
            <span>${lastDayLabel}</span>
          </div>
        </div>

        <!-- Cột phải: Chuyên cần & Tương tác trực quan -->
        <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:20px 22px;display:flex;flex-direction:column;justify-content:space-between">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
              <span style="font-size:14.5px;font-weight:800;color:#2D2824">📅 Chuyên cần 2 tuần</span>
              <span style="font-size:11.5px;font-weight:700;color:#15803D;background:#DCFCE7;padding:3px 9px;border-radius:99px">${st.attendance_interaction.days_studied}/14 ngày</span>
            </div>

            <!-- 6 buổi học gần nhất dạng chấm màu trực quan -->
            <div style="display:grid;grid-template-columns:repeat(6, 1fr);gap:6px;margin-bottom:16px">
              ${Array.from({ length: 6 }, (_, i) => {
      const absentCount = st.alert_level === 'priority' ? 3 : (st.alert_level === 'watch' ? 2 : 0);
      const isAbsent = absentCount > 0 && (i === 1 || (absentCount >= 2 && i === 4) || (absentCount >= 3 && i === 2));
      const isLate = !isAbsent && st.progress_completed.late_count > 0 && i === 3;
      const bg = isAbsent ? '#FEE2E2' : isLate ? '#FEF3C7' : '#DCFCE7';
      const col = isAbsent ? '#DC2626' : isLate ? '#B45309' : '#15803D';
      const sym = isAbsent ? '✕' : isLate ? '⏰' : '✓';
      return `
                  <div style="background:${bg};color:${col};border-radius:10px;padding:8px 4px;text-align:center">
                    <div style="font-size:13px;font-weight:800">${sym}</div>
                    <div style="font-size:10px;font-weight:700;margin-top:2px">B${i + 1}</div>
                  </div>
                `;
    }).join('')}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;padding-top:12px;border-top:1px solid #F0ECE4;text-align:center">
            <div style="background:#FAF7F2;border-radius:10px;padding:8px 6px">
              <div style="font-size:15px;font-weight:800;color:#2D2824">${st.attendance_interaction.last_studied}</div>
              <div style="font-size:10.5px;color:#7F7A72">Gần nhất</div>
            </div>
            <div style="background:#FAF7F2;border-radius:10px;padding:8px 6px">
              <div style="font-size:15px;font-weight:800;color:#2D2824">${st.attendance_interaction.questions_asked} 💬</div>
              <div style="font-size:10.5px;color:#7F7A72">Hỏi bài</div>
            </div>
            <div style="background:#FAF7F2;border-radius:10px;padding:8px 6px">
              <div style="font-size:15px;font-weight:800;color:#2D2824">${st.attendance_interaction.flashcards_reviewed} 🃏</div>
              <div style="font-size:10.5px;color:#7F7A72">Ôn thẻ</div>
            </div>
          </div>
        </div>
      </div>

      <!-- KHỐI 7: Năng lực 4 kỹ năng & Luyện tập cá nhân hóa (Teacher/TA/Admin) -->
      <div id="student-detail-competency-root">
        ${renderStudentGradedAssignmentsSection(st)}
        ${renderStudentCompetencyAdminSection(st, isTeacher || isTA)}
      </div>

    </div>
  `;
}

function renderStudentGradedAssignmentsSection(st: StudentMonitoringItem): string {
  const gradedSubs = studentSubmissionData
    .filter(s => s.student_id === st.student_id && s.status === 'graded')
    .sort((a, b) => (b.graded_at || b.submitted_at).localeCompare(a.graded_at || a.submitted_at));

  return `
    <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:22px 24px;margin-bottom:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:18px">📝</span>
          <span style="font-size:16px;font-weight:800;color:#2D2824">Kết quả Bài tập trên lớp đã chấm (${gradedSubs.length})</span>
        </div>
        <span style="font-size:12px;color:#7F7A72">Đồng bộ trực tiếp từ hệ thống chấm bài của Giáo viên</span>
      </div>
      ${gradedSubs.length === 0 ? `
        <div style="padding:14px;background:#FAF7F2;border:1px dashed #EAE4D8;border-radius:12px;font-size:12.5px;color:#7F7A72;text-align:center">
          Chưa có bài tập trên lớp nào được chấm điểm cho học viên này.
        </div>
      ` : `
        <div style="display:flex;flex-direction:column;gap:10px">
          ${gradedSubs.map(sub => {
    const asn = studentAssignmentData.find(a => a.id === sub.assignment_id);
    const maxSc = asn?.max_score || (asn?.id?.startsWith('ASN_NN') ? 10 : 100);
    return `
              <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:14px;padding:14px 16px;display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap">
                <div style="flex:1;min-width:220px">
                  <div style="font-size:13.5px;font-weight:800;color:#2D2824;margin-bottom:4px">${asn?.title || sub.assignment_id}</div>
                  ${sub.teacher_feedback ? `
                    <div style="font-size:12.5px;color:#524B43;line-height:1.45">💬 ${sub.teacher_feedback}</div>
                  ` : ''}
                  <div style="font-size:11.5px;color:#7F7A72;margin-top:4px">
                    Chấm lúc: ${formatDate(sub.graded_at || sub.submitted_at)}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                  ${renderCompletionLevelBadge(sub.completion_level)}
                  <span style="background:#FFFFFF;border:1px solid #BBF7D0;color:#15803D;font-size:13px;font-weight:800;padding:4px 12px;border-radius:9999px">
                    ${sub.score}/${maxSc}đ
                  </span>
                </div>
              </div>
            `;
  }).join('')}
        </div>
      `}
    </div>
  `;
}

function renderStudentCompetencyAdminSection(st: StudentMonitoringItem, canAssign: boolean): string {
  if (detailHubStudentId !== st.student_id || !detailHubData) {
    ensureDetailHubLoaded(st.student_id).then(() => {
      const root = document.getElementById('student-detail-competency-root');
      if (root) {
        root.innerHTML = renderStudentGradedAssignmentsSection(st) + renderStudentCompetencyAdminSection(st, canAssign);
        bindCompetencyAdminEvents(st);
      }
    });
    return `
      <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:24px;margin-bottom:20px;text-align:center;color:#7F7A72;font-size:13px">
        Đang tải dữ liệu năng lực 4 kỹ năng &amp; luyện tập cá nhân hóa...
      </div>
    `;
  }

  const hub = detailHubData;
  const skillsList: PracticeSkill[] = ['Listening', 'Speaking', 'Reading', 'Writing'];
  const skillIcons: Record<PracticeSkill, string> = {
    Listening: '🎧',
    Speaking: '🗣️',
    Reading: '📖',
    Writing: '✍️',
  };

  const defaultDue = new Date(Date.now() + 4 * 86400000).toISOString().split('T')[0];

  return `
    <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:18px;padding:22px 24px;margin-bottom:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:17px">🎯</span>
          <span style="font-size:16px;font-weight:800;color:#2D2824">Năng lực 4 kỹ năng &amp; Giao bài cá nhân hóa</span>
        </div>
        ${hub.competency.weak_skills.length > 0 ? `
          <span style="background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;padding:4px 12px;border-radius:99px;font-size:12px;font-weight:700">
            ⚠️ Cần cải thiện: ${hub.competency.weak_skills.join(', ')}
          </span>
        ` : `<span style="background:#DCFCE7;color:#15803D;padding:4px 12px;border-radius:99px;font-size:12px;font-weight:700">✓ Ổn định 4 kỹ năng</span>`}
      </div>

      <!-- Sơ đồ trực quan: Radar 4 kỹ năng + Xu hướng 4 tuần -->
      <div style="display:grid;grid-template-columns:1fr 1.35fr;gap:16px;margin-bottom:18px">
        <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:14px;padding:14px 16px">
          <div style="font-size:12.5px;font-weight:800;color:#2D2824;margin-bottom:4px;text-align:center">🕸️ Biểu đồ năng lực 4 kỹ năng</div>
          ${render4SkillRadarSvg(hub.competency.skills)}
        </div>
        <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;justify-content:center">
          <div style="font-size:12.5px;font-weight:800;color:#2D2824;margin-bottom:6px;text-align:center">📈 Xu hướng điểm 4 tuần gần nhất</div>
          ${renderWeeklyProgressSvg(hub.competency.weekly_chart)}
        </div>
      </div>

      <!-- 4 thẻ kỹ năng gọn (ít chữ, nhiều biểu đồ mini) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(230px, 1fr));gap:12px;margin-bottom:18px">
        ${skillsList.map(sk => {
    const info = hub.competency.skills[sk];
    const isInsufficient = info.status === 'insufficient_data';
    const isWeak = info.is_weak;
    const accent = isInsufficient ? '#9CA3AF' : isWeak ? '#DC2626' : '#15803D';
    const badge = isInsufficient
      ? `<span style="background:#F3F4F6;color:#4B5563;padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:700">Thiếu dữ liệu (${info.evidence_count}/3)</span>`
      : isWeak
        ? `<span style="background:#FEE2E2;color:#DC2626;padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:800">⚠️ Yếu</span>`
        : `<span style="background:#DCFCE7;color:#15803D;padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:700">✓ ${info.status_label}</span>`;
    const sparkScores = (info.score_history || []).map((h: any) => Number(h.score));

    return `
            <div style="background:#FAF7F2;border:1px solid ${isWeak ? '#FECACA' : '#EAE4D8'};border-radius:14px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
              <div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px">
                  <strong style="font-size:14px;color:#2D2824">${skillIcons[sk]} ${sk}</strong>
                  ${badge}
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
                  <div>
                    <div style="font-size:22px;font-weight:900;color:${accent};line-height:1">${info.avg_score !== null ? `${Math.round(info.avg_score)}` : '—'}<span style="font-size:11px;color:#7F7A72;font-weight:600">/100</span></div>
                    <div style="font-size:10.5px;color:#7F7A72;margin-top:2px">${info.evidence_count} bài${info.improvement_delta !== null ? ` · <strong style="color:${info.improvement_delta >= 0 ? '#15803D' : '#DC2626'}">${info.improvement_delta >= 0 ? '+' : ''}${info.improvement_delta}đ</strong>` : ''}</div>
                  </div>
                  ${renderMiniSparklineSvg(sparkScores, accent)}
                </div>
                <div style="width:100%;height:5px;background:#EAE4D8;border-radius:99px;overflow:hidden;margin-bottom:8px">
                  <div style="width:${info.avg_score || 0}%;height:100%;background:${accent};border-radius:99px"></div>
                </div>
                ${info.common_errors.length > 0 ? `
                  <div style="display:flex;flex-wrap:wrap;gap:4px">
                    ${info.common_errors.slice(0, 2).map((err: string) => `<span style="background:#FFF7ED;color:#C2410C;border:1px solid #FED7AA;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:99px">#${err}</span>`).join('')}
                  </div>
                ` : ''}
              </div>

              ${canAssign ? `
                <div style="display:flex;gap:6px;padding-top:8px;border-top:1px dashed #E2D9C8">
                  <button
                    type="button"
                    class="btn-detail-assign-practice"
                    data-skill="${sk}"
                    style="flex:1;background:#A93226;color:#FFFFFF;border:none;border-radius:8px;padding:6px 8px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap"
                  >
                    📤 Giao bài
                  </button>
                  <button
                    type="button"
                    class="btn-detail-assess-skill"
                    data-skill="${sk}"
                    style="background:#FFFFFF;color:#2D2824;border:1px solid #D8CBB8;border-radius:8px;padding:6px 8px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap"
                  >
                    ✍️ Nhận xét
                  </button>
                </div>
              ` : ''}
            </div>
          `;
  }).join('')}
      </div>

      <!-- Bài đã giao & Lịch sử tự luyện -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:14px;padding:16px">
          <div style="font-size:13.5px;font-weight:800;color:#2D2824;margin-bottom:10px">
            📌 Bài luyện tập cá nhân đã giao (${hub.assigned_practices.length})
          </div>
          ${hub.assigned_practices.length > 0 ? `
            <div style="display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto">
              ${hub.assigned_practices.map(a => `
                <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:10px;padding:10px 12px;font-size:12px">
                  <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;color:#2D2824;margin-bottom:3px">
                    <span>${a.skill}: ${a.lesson_title}</span>
                    <span style="color:${a.status === 'completed' ? '#15803D' : '#D97706'}">${a.status === 'completed' ? `✓ ${a.score}đ` : 'Chờ làm'}</span>
                  </div>
                  <div style="color:#7F7A72">Giao bởi ${a.assigned_by_name} · Hạn: ${formatDate(a.due_date)}</div>
                  <div style="color:#524B43;margin-top:2px">Lý do: ${a.reason_note}</div>
                </div>
              `).join('')}
            </div>
          ` : `<div style="font-size:12px;color:#7F7A72">Chưa giao bài luyện tập cá nhân nào.</div>`}
        </div>

        <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:14px;padding:16px">
          <div style="font-size:13.5px;font-weight:800;color:#2D2824;margin-bottom:10px">
            📜 Lịch sử Tự luyện &amp; Feedback từng bài (${hub.attempts.length})
          </div>
          ${hub.attempts.length > 0 ? `
            <div style="display:flex;flex-direction:column;gap:10px;max-height:320px;overflow-y:auto">
              ${hub.attempts.slice(0, 12).map(att => `
                <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:10px;padding:10px 12px;font-size:12px">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <div style="min-width:0">
                      <div style="font-weight:700;color:#2D2824">${att.lesson_title || att.lesson_id}</div>
                      <div style="color:#7F7A72;margin-top:2px">${att.skill} · ${att.mode === 'assigned' ? `Giao bởi ${att.assigned_by_name || 'GV/TA'}` : 'Tự luyện'} · ${formatDate(att.completed_at)}</div>
                      ${att.common_errors ? `<div style="color:#B45309;font-size:11.5px;margin-top:3px">⚠️ Lỗi: ${att.common_errors}</div>` : ''}
                    </div>
                    <strong style="color:${att.score >= 65 ? '#15803D' : '#DC2626'};flex-shrink:0;font-size:13px">${att.score}/100</strong>
                  </div>
                  ${att.teacher_feedback ? `
                    <div style="margin-top:8px;padding:8px 10px;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;color:#14532D;font-size:11.5px;line-height:1.45">
                      <div style="font-weight:700;margin-bottom:2px">💬 Feedback của ${att.feedback_by_name || 'GV/TA'}:</div>
                      <div>${att.teacher_feedback}</div>
                    </div>
                  ` : ''}
                  ${canAssign ? `
                    <div style="margin-top:8px;display:flex;justify-content:flex-end">
                      <button
                        type="button"
                        class="btn-attempt-feedback"
                        data-attempt-id="${att.attempt_id}"
                        style="height:28px;padding:0 10px;border-radius:7px;border:1px solid ${att.teacher_feedback ? '#D4CBB8' : '#7C3AED'};background:${att.teacher_feedback ? '#FAF7F2' : '#F5F3FF'};color:${att.teacher_feedback ? '#524B43' : '#6D28D9'};font-size:11.5px;font-weight:700;cursor:pointer"
                      >
                        ${att.teacher_feedback ? '✏️ Sửa feedback' : '💬 Gửi feedback bài này'}
                      </button>
                    </div>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          ` : `<div style="font-size:12px;color:#7F7A72">Chưa có lượt tự luyện nào.</div>`}
        </div>
      </div>

      ${assignModalSkill ? `
        <div id="modal-assign-practice-backdrop" style="position:fixed;inset:0;background:rgba(20,16,12,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px">
          <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:20px;width:100%;max-width:500px;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,0.18)">
            <div style="padding:16px 22px;border-bottom:1px solid #EAE4D8;background:#FFFDFB;display:flex;justify-content:space-between;align-items:center">
              <h3 style="margin:0;font-size:16px;font-weight:800;color:#2D2824">📤 Giao bài luyện tập · ${assignModalSkill}</h3>
              <button type="button" id="btn-close-assign-practice" style="background:none;border:none;font-size:18px;color:#7F7A72;cursor:pointer">✕</button>
            </div>
            <form id="form-assign-practice" style="padding:20px 22px;display:flex;flex-direction:column;gap:14px">
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:5px">Bài luyện tập hệ thống gợi ý (${assignModalSkill})</label>
                <select id="assign-practice-lesson" required style="width:100%;height:40px;padding:0 12px;border:1px solid #EAE4D8;border-radius:10px;background:#FDFBF7;font-size:13px;color:#2D2824">
                  ${hub.recommendations.filter(l => l.skill === assignModalSkill).map(l => `
                    <option value="${l.lesson_id}">${l.title} (${l.difficulty} · ${l.duration_minutes}p)</option>
                  `).join('')}
                </select>
              </div>
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:5px">Hạn hoàn thành</label>
                <input id="assign-practice-due" type="date" value="${defaultDue}" required style="width:100%;height:38px;padding:0 12px;border:1px solid #EAE4D8;border-radius:10px;background:#FDFBF7;font-size:13px;box-sizing:border-box" />
              </div>
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:5px">Ghi chú lý do giao bài <span style="color:#A93226">*</span></label>
                <textarea id="assign-practice-reason" rows="3" required placeholder="VD: Cần luyện thêm dạng bài Map Labelling để khắc phục lỗi sai trong 3 bài gần đây..." style="width:100%;padding:10px 12px;border:1px solid #EAE4D8;border-radius:10px;background:#FDFBF7;font-size:13px;font-family:inherit;box-sizing:border-box"></textarea>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:8px;border-top:1px solid #EAE4D8">
                <button type="button" id="btn-cancel-assign-practice" style="height:36px;padding:0 16px;border:1px solid #EAE4D8;border-radius:10px;background:#FFFFFF;font-weight:700;color:#7F7A72;cursor:pointer">Hủy</button>
                <button type="submit" style="height:36px;padding:0 20px;border:none;border-radius:10px;background:#A93226;color:#FFFFFF;font-weight:700;cursor:pointer">Giao bài ngay</button>
              </div>
            </form>
          </div>
        </div>
      ` : ''}

      ${assessModalSkill ? `
        <div id="modal-assess-skill-backdrop" style="position:fixed;inset:0;background:rgba(20,16,12,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px">
          <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:20px;width:100%;max-width:480px;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,0.18)">
            <div style="padding:16px 22px;border-bottom:1px solid #EAE4D8;background:#FFFDFB;display:flex;justify-content:space-between;align-items:center">
              <h3 style="margin:0;font-size:16px;font-weight:800;color:#2D2824">✍️ Nhận xét &amp; Đánh giá · ${assessModalSkill}</h3>
              <button type="button" id="btn-close-assess-skill" style="background:none;border:none;font-size:18px;color:#7F7A72;cursor:pointer">✕</button>
            </div>
            <form id="form-assess-skill" style="padding:20px 22px;display:flex;flex-direction:column;gap:14px">
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:5px">Nhận xét chuyên môn <span style="color:#A93226">*</span></label>
                <textarea id="assess-skill-comment" rows="3" required placeholder="Nhập nhận xét chi tiết về lỗi thường gặp hoặc tiến bộ của học viên..." style="width:100%;padding:10px 12px;border:1px solid #EAE4D8;border-radius:10px;background:#FDFBF7;font-size:13px;font-family:inherit;box-sizing:border-box"></textarea>
              </div>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:#2D2824;cursor:pointer">
                <input id="assess-skill-weak" type="checkbox" ${hub.competency.skills[assessModalSkill].confirmed_weak ? 'checked' : ''} style="accent-color:#DC2626;width:16px;height:16px" />
                <span>Xác nhận đây là kỹ năng yếu cần ưu tiên gợi ý luyện tập</span>
              </label>
              <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:8px;border-top:1px solid #EAE4D8">
                <button type="button" id="btn-cancel-assess-skill" style="height:36px;padding:0 16px;border:1px solid #EAE4D8;border-radius:10px;background:#FFFFFF;font-weight:700;color:#7F7A72;cursor:pointer">Hủy</button>
                <button type="submit" style="height:36px;padding:0 20px;border:none;border-radius:10px;background:#A93226;color:#FFFFFF;font-weight:700;cursor:pointer">Lưu đánh giá</button>
              </div>
            </form>
          </div>
        </div>
      ` : ''}

      ${feedbackModalAttempt ? `
        <div id="modal-attempt-feedback-backdrop" style="position:fixed;inset:0;background:rgba(20,16,12,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px">
          <div style="background:#FFFFFF;border:1px solid #EAE4D8;border-radius:20px;width:100%;max-width:520px;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,0.18)">
            <div style="padding:16px 22px;border-bottom:1px solid #EAE4D8;background:#FFFDFB;display:flex;justify-content:space-between;align-items:center">
              <h3 style="margin:0;font-size:16px;font-weight:800;color:#2D2824">💬 Nhận xét bài luyện tập · ${feedbackModalAttempt.skill}</h3>
              <button type="button" id="btn-close-attempt-feedback" style="background:none;border:none;font-size:18px;color:#7F7A72;cursor:pointer">✕</button>
            </div>
            <form id="form-attempt-feedback" style="padding:20px 22px;display:flex;flex-direction:column;gap:14px">
              <div style="background:#FAF7F2;border:1px solid #EAE4D8;border-radius:10px;padding:12px;font-size:12.5px">
                <div style="font-weight:800;color:#2D2824">${feedbackModalAttempt.lesson_title || feedbackModalAttempt.lesson_id}</div>
                <div style="color:#524B43;margin-top:4px">
                  Điểm số: <strong style="color:${feedbackModalAttempt.score >= 65 ? '#15803D' : '#DC2626'}">${feedbackModalAttempt.score}/100</strong>
                  · Ngày làm: ${formatDate(feedbackModalAttempt.completed_at)}
                </div>
                ${feedbackModalAttempt.common_errors ? `<div style="color:#B45309;margin-top:4px">⚠️ Lỗi hệ thống ghi nhận: ${feedbackModalAttempt.common_errors}</div>` : ''}
              </div>
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#2D2824;margin-bottom:5px">Feedback chi tiết giúp học viên chỉnh sửa điểm yếu <span style="color:#A93226">*</span></label>
                <textarea id="attempt-feedback-input" rows="4" required placeholder="Chỉ rõ câu/dạng bài học viên còn yếu và hướng dẫn cách khắc phục cụ thể..." style="width:100%;padding:10px 12px;border:1px solid #EAE4D8;border-radius:10px;background:#FDFBF7;font-size:13px;font-family:inherit;box-sizing:border-box">${feedbackModalAttempt.teacher_feedback || ''}</textarea>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:8px;border-top:1px solid #EAE4D8">
                <button type="button" id="btn-cancel-attempt-feedback" style="height:36px;padding:0 16px;border:1px solid #EAE4D8;border-radius:10px;background:#FFFFFF;font-weight:700;color:#7F7A72;cursor:pointer">Hủy</button>
                <button type="submit" style="height:36px;padding:0 20px;border:none;border-radius:10px;background:#6D28D9;color:#FFFFFF;font-weight:700;cursor:pointer">Gửi feedback cho học viên</button>
              </div>
            </form>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function bindCompetencyAdminEvents(st: StudentMonitoringItem): void {
  const user = getState().currentUser;
  const canAssign = user?.role === 'teacher' || user?.role === 'teaching_assistant';

  const rerenderSection = () => {
    const root = document.getElementById('student-detail-competency-root');
    if (root) {
      root.innerHTML = renderStudentGradedAssignmentsSection(st) + renderStudentCompetencyAdminSection(st, canAssign);
      bindCompetencyAdminEvents(st);
    }
  };

  document.querySelectorAll<HTMLButtonElement>('.btn-detail-assign-practice').forEach(btn => {
    btn.addEventListener('click', () => {
      assignModalSkill = btn.dataset.skill as PracticeSkill;
      rerenderSection();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-detail-assess-skill').forEach(btn => {
    btn.addEventListener('click', () => {
      assessModalSkill = btn.dataset.skill as PracticeSkill;
      rerenderSection();
    });
  });

  document.getElementById('btn-close-assign-practice')?.addEventListener('click', () => { assignModalSkill = null; rerenderSection(); });
  document.getElementById('btn-cancel-assign-practice')?.addEventListener('click', () => { assignModalSkill = null; rerenderSection(); });
  document.getElementById('btn-close-assess-skill')?.addEventListener('click', () => { assessModalSkill = null; rerenderSection(); });
  document.getElementById('btn-cancel-assess-skill')?.addEventListener('click', () => { assessModalSkill = null; rerenderSection(); });
  document.getElementById('btn-close-attempt-feedback')?.addEventListener('click', () => { feedbackModalAttempt = null; rerenderSection(); });
  document.getElementById('btn-cancel-attempt-feedback')?.addEventListener('click', () => { feedbackModalAttempt = null; rerenderSection(); });

  document.querySelectorAll<HTMLButtonElement>('.btn-attempt-feedback').forEach(btn => {
    btn.addEventListener('click', () => {
      const attId = btn.dataset.attemptId;
      const found = detailHubData?.attempts.find(a => a.attempt_id === attId) || null;
      feedbackModalAttempt = found;
      rerenderSection();
    });
  });

  document.getElementById('form-attempt-feedback')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!feedbackModalAttempt || !user) return;
    const feedback = (document.getElementById('attempt-feedback-input') as HTMLTextAreaElement).value.trim();
    if (!feedback) return;

    const res = await submitAttemptFeedbackApi(feedbackModalAttempt.attempt_id, {
      teacher_id: user.staff_id,
      teacher_name: user.full_name,
      teacher_role: user.role,
      feedback,
    });

    if (res) {
      feedbackModalAttempt = null;
      await ensureDetailHubLoaded(st.student_id, true);
      showToast('Đã gửi feedback chi tiết cho học viên!', 'success');
      rerenderSection();
    } else {
      showToast('Không thể gửi feedback (kiểm tra quyền phụ trách lớp hoặc kết nối máy chủ).', 'error');
    }
  });

  document.getElementById('form-assign-practice')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!assignModalSkill || !user) return;
    const lessonId = (document.getElementById('assign-practice-lesson') as HTMLSelectElement).value;
    const dueDate = (document.getElementById('assign-practice-due') as HTMLInputElement).value;
    const reasonNote = (document.getElementById('assign-practice-reason') as HTMLTextAreaElement).value.trim();

    const res = await createPersonalizedAssignmentApi({
      student_id: st.student_id,
      lesson_id: lessonId,
      class_id: st.class_id,
      assigned_by_id: user.staff_id,
      assigned_by_name: user.full_name,
      assigned_by_role: user.role,
      skill: assignModalSkill,
      reason_note: reasonNote,
      due_date: dueDate,
    });

    if (res) {
      assignModalSkill = null;
      await ensureDetailHubLoaded(st.student_id, true);
      showToast('Đã giao bài luyện tập cá nhân hóa cho học viên!', 'success');
      rerenderSection();
    } else {
      showToast('Không thể giao bài (kiểm tra quyền phụ trách lớp hoặc kết nối máy chủ).', 'error');
    }
  });

  document.getElementById('form-assess-skill')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!assessModalSkill || !user) return;
    const comment = (document.getElementById('assess-skill-comment') as HTMLTextAreaElement).value.trim();
    const confirmedWeak = (document.getElementById('assess-skill-weak') as HTMLInputElement).checked;

    const res = await createSkillAssessmentApi({
      student_id: st.student_id,
      skill: assessModalSkill,
      teacher_id: user.staff_id,
      teacher_name: user.full_name,
      teacher_role: user.role,
      comment,
      confirmed_weak: confirmedWeak,
    });

    if (res) {
      assessModalSkill = null;
      await ensureDetailHubLoaded(st.student_id, true);
      showToast('Đã lưu nhận xét chuyên môn và cập nhật đánh giá năng lực!', 'success');
      rerenderSection();
    } else {
      showToast('Không thể lưu đánh giá (kiểm tra quyền phụ trách lớp hoặc kết nối máy chủ).', 'error');
    }
  });
}

export function initStudentDetailPage(): void {
  const st = getStudentMonitoringItem();
  if (st) {
    bindCompetencyAdminEvents(st);
  }
}

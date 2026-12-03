// ============================================
// EduTrack - Personalized Self-Study Practice & Competency Dashboard
// Phân hệ tự học độc lập (không tính vào điểm tổng kết khóa học)
// Bảng màu Tím Pastel Gamified (#F8F6FF, #E8E2F8, #6C47D9)
// ============================================

import { getState } from '../state.ts';
import { studentData } from '../data.ts';
import {
  fetchStudentPracticeHubApi,
  submitPracticeAttemptApi,
} from '../api.ts';
import { formatDate, showToast } from '../utils.ts';
import type {
  PracticeLesson,
  PersonalizedAssignmentItem,
  PracticeSkill,
  StudentPracticeHubData,
  SkillCompetencyDetail,
} from '../types.ts';

const SKILL_META: Record<PracticeSkill, { icon: string; color: string; bg: string; border: string }> = {
  Listening: { icon: '🎧', color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE' },
  Speaking: { icon: '🗣️', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
  Reading: { icon: '📖', color: '#059669', bg: '#ECFDF5', border: '#A7F3D0' },
  Writing: { icon: '✍️', color: '#6C47D9', bg: '#F3EFFF', border: '#D8CCF8' },
};

let cachedHubStudentId: string | null = null;
let cachedHubData: StudentPracticeHubData | null = null;
let isLoadingHub = false;
let selectedSkillFilter: 'all' | PracticeSkill = 'all';
let activeSubView: 'practice' | 'competency' | 'history' = 'practice';

// Active practice session modal state
let activePracticeSession: {
  lesson: PracticeLesson;
  mode: 'self_study' | 'assigned';
  assignment?: PersonalizedAssignmentItem;
  answers: Record<string, number>;
  submittedResult?: {
    score: number;
    correctCount: number;
    totalCount: number;
    errors: string[];
  };
  startedAt: number;
} | null = null;

function buildFallbackHub(studentId: string): StudentPracticeHubData {
  const emptySkill = (sk: PracticeSkill): SkillCompetencyDetail => ({
    skill: sk,
    status: 'insufficient_data',
    status_label: 'Chưa đủ dữ liệu đánh giá',
    is_weak: false,
    evidence_count: 0,
    min_required: 3,
    avg_score: null,
    fail_rate: null,
    trend: 'insufficient',
    before_avg: null,
    after_avg: null,
    improvement_delta: null,
    common_errors: [],
    score_history: [],
    teacher_comments: [],
    confirmed_weak: false,
    explanation: `Đang tải dữ liệu đánh giá kỹ năng ${sk} từ máy chủ...`,
  });

  return {
    competency: {
      student_id: studentId,
      weak_skills: [],
      skills: {
        Listening: emptySkill('Listening'),
        Speaking: emptySkill('Speaking'),
        Reading: emptySkill('Reading'),
        Writing: emptySkill('Writing'),
      },
      weekly_chart: [],
      total_practice_attempts: 0,
    },
    recommendations: [],
    assigned_practices: [],
    attempts: [],
  };
}

export async function loadPracticeHub(studentId: string, force = false): Promise<void> {
  if (isLoadingHub) return;
  if (!force && cachedHubStudentId === studentId && cachedHubData) return;

  isLoadingHub = true;
  try {
    const data = await fetchStudentPracticeHubApi(studentId);
    if (data && data.competency) {
      cachedHubStudentId = studentId;
      cachedHubData = data;
    }
  } finally {
    isLoadingHub = false;
  }
}

export function invalidatePracticeHubCache(): void {
  cachedHubData = null;
  cachedHubStudentId = null;
}

function renderProgressChartSvg(weeklyChart: Array<Record<string, any>>): string {
  if (!weeklyChart || weeklyChart.length === 0) {
    return `<div style="padding:28px;text-align:center;color:#736B7C;font-size:13px">Chưa có đủ dữ liệu biểu đồ tiến bộ theo tuần.</div>`;
  }

  const width = 560;
  const height = 190;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xStep = weeklyChart.length > 1 ? plotW / (weeklyChart.length - 1) : plotW / 2;

  const yGrid = [0, 25, 50, 75, 100].map(val => {
    const y = padT + plotH - (val / 100) * plotH;
    return `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#EFEAFC" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#8C8396">${val}</text>
    `;
  }).join('');

  const xLabels = weeklyChart.map((pt, i) => {
    const x = padL + i * xStep;
    return `<text x="${x}" y="${height - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="#736B7C">${pt.label}</text>`;
  }).join('');

  const skillLines = (['Listening', 'Speaking', 'Reading', 'Writing'] as PracticeSkill[]).map(sk => {
    const color = SKILL_META[sk].color;
    const pts: Array<{ x: number; y: number; val: number }> = [];
    weeklyChart.forEach((pt, idx) => {
      const v = pt[sk];
      if (typeof v === 'number' && !isNaN(v)) {
        const x = padL + idx * xStep;
        const y = padT + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
        pts.push({ x, y, val: v });
      }
    });
    if (pts.length === 0) return '';
    const pathD = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const dots = pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"><title>${sk}: ${p.val}</title></circle>`).join('');
    return `${pts.length > 1 ? `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}${dots}`;
  }).join('');

  return `
    <div style="width:100%;overflow-x:auto">
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:620px;height:auto;display:block;margin:0 auto">
        ${yGrid}
        ${xLabels}
        ${skillLines}
      </svg>
      <div style="display:flex;justify-content:center;gap:16px;flex-wrap:wrap;margin-top:8px;font-size:12px;font-weight:700">
        ${(['Listening', 'Speaking', 'Reading', 'Writing'] as PracticeSkill[]).map(sk => `
          <span style="display:inline-flex;align-items:center;gap:6px;color:${SKILL_META[sk].color}">
            <span style="width:10px;height:10px;border-radius:50%;background:${SKILL_META[sk].color}"></span>
            <span>${SKILL_META[sk].icon} ${sk}</span>
          </span>
        `).join('')}
      </div>
    </div>
  `;
}

function renderSkillCompetencyCards(hub: StudentPracticeHubData): string {
  const skills = hub.competency.skills;
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(260px, 1fr));gap:16px">
      ${(['Listening', 'Speaking', 'Reading', 'Writing'] as PracticeSkill[]).map(sk => {
        const info = skills[sk];
        const meta = SKILL_META[sk];
        const isWeak = info.is_weak;
        const isInsufficient = info.status === 'insufficient_data';

        const statusBadge = isInsufficient
          ? `<span style="background:#F3F4F6;color:#4B5563;border:1px solid #E5E7EB;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700">Chưa đủ dữ liệu đánh giá</span>`
          : isWeak
            ? `<span style="background:#FEE2E2;color:#DC2626;border:1px solid #FECACA;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:800">⚠️ Cần cải thiện</span>`
            : info.status === 'strong'
              ? `<span style="background:#DCFCE7;color:#15803D;border:1px solid #BBF7D0;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700">✓ Vững vàng</span>`
              : `<span style="background:#EDE7FB;color:#6C47D9;border:1px solid #D8CCF8;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700">↗ Đang tiến bộ</span>`;

        const trendText = info.trend === 'up'
          ? '<span style="color:#15803D;font-weight:700">↗ Xu hướng tăng</span>'
          : info.trend === 'down'
            ? '<span style="color:#DC2626;font-weight:700">↘ Xu hướng giảm</span>'
            : info.trend === 'stable'
              ? '<span style="color:#6B7280;font-weight:700">→ Ổn định</span>'
              : '<span style="color:#6B7280">Chưa đủ dữ liệu</span>';

        return `
          <div style="background:#FFFFFF;border:1.5px solid ${isWeak ? '#FECACA' : '#E8E2F8'};border-radius:20px;padding:18px 20px;box-shadow:0 2px 10px rgba(108,71,217,0.04);display:flex;flex-direction:column;gap:12px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:800;color:#2D2824">
                <span>${meta.icon}</span>
                <span>${sk}</span>
              </div>
              ${statusBadge}
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#FAF8FF;border:1px solid #EFEAFC;border-radius:12px;padding:10px 12px">
              <div>
                <div style="font-size:11px;color:#736B7C">Điểm trung bình</div>
                <div style="font-size:20px;font-weight:900;color:${meta.color}">
                  ${info.avg_score !== null ? `${info.avg_score}/100` : '—'}
                </div>
              </div>
              <div>
                <div style="font-size:11px;color:#736B7C">Minh chứng (${info.evidence_count} bài)</div>
                <div style="font-size:12px;margin-top:3px">${trendText}</div>
                ${info.fail_rate !== null ? `<div style="font-size:11px;color:#736B7C">Chưa đạt: <strong>${info.fail_rate}%</strong></div>` : ''}
              </div>
            </div>

            ${info.before_avg !== null && info.after_avg !== null ? `
              <div style="font-size:12px;background:#F3EFFF;border-radius:10px;padding:8px 12px;color:#2D2824;display:flex;align-items:center;justify-content:space-between">
                <span>Trước → Sau luyện tập:</span>
                <strong style="color:${(info.improvement_delta || 0) >= 0 ? '#15803D' : '#DC2626'}">
                  ${info.before_avg} → ${info.after_avg} (${(info.improvement_delta || 0) >= 0 ? '+' : ''}${info.improvement_delta}đ)
                </strong>
              </div>
            ` : ''}

            <div style="font-size:12px;color:#524B43;line-height:1.45">
              ${info.explanation}
            </div>

            ${info.common_errors && info.common_errors.length > 0 ? `
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${info.common_errors.map(err => `
                  <span style="font-size:11px;background:#FFF7ED;color:#C2410C;border:1px solid #FED7AA;padding:2px 8px;border-radius:99px;font-weight:600">
                    Lỗi: ${err}
                  </span>
                `).join('')}
              </div>
            ` : ''}

            ${info.teacher_comments && info.teacher_comments.length > 0 ? `
              <div style="background:#FFFDFB;border-left:3px solid #6C47D9;padding:8px 10px;border-radius:6px;font-size:11.5px;color:#4A443E">
                <div style="font-weight:700;color:#6C47D9;margin-bottom:2px">💬 ${info.teacher_comments[0].teacher_name}:</div>
                <div>"${info.teacher_comments[0].comment}"</div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderPracticeModal(): string {
  if (!activePracticeSession) return '';
  const { lesson, mode, assignment, answers, submittedResult } = activePracticeSession;
  const meta = SKILL_META[lesson.skill];

  return `
    <div id="practice-player-backdrop" style="position:fixed;inset:0;background:rgba(30,22,48,0.55);backdrop-filter:blur(4px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px">
      <div style="background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:24px;width:100%;max-width:680px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 48px rgba(108,71,217,0.2)">
        <!-- Header -->
        <div style="padding:18px 24px;background:#FAF8FF;border-bottom:1.5px solid #E8E2F8;display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
              <span style="font-size:11px;font-weight:800;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};padding:2px 9px;border-radius:99px">
                ${meta.icon} ${lesson.skill} · ${lesson.difficulty}
              </span>
              <span style="font-size:11px;font-weight:700;background:${mode === 'assigned' ? '#FEF3C7' : '#EDE7FB'};color:${mode === 'assigned' ? '#B45309' : '#6C47D9'};padding:2px 9px;border-radius:99px">
                ${mode === 'assigned' ? `📌 Giao bởi ${assignment?.assigned_by_name || 'GV/TA'}` : '✨ Tự luyện cá nhân'}
              </span>
            </div>
            <h3 style="margin:0;font-size:16.5px;font-weight:800;color:#2D2824">${lesson.title}</h3>
          </div>
          <button id="btn-close-practice-modal" type="button" style="background:none;border:none;font-size:20px;color:#736B7C;cursor:pointer;padding:4px">✕</button>
        </div>

        <!-- Body -->
        <div style="padding:20px 24px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:16px">
          ${assignment?.reason_note ? `
            <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:10px 14px;font-size:12.5px;color:#92400E">
              <strong>Lời nhắn từ ${assignment.assigned_by_name}:</strong> ${assignment.reason_note}
            </div>
          ` : ''}

          <div style="font-size:12.5px;color:#736B7C;background:#FAF8FF;padding:10px 14px;border-radius:12px;border:1px solid #EFEAFC">
            ℹ️ Đây là bài luyện tập cá nhân hóa ngoài giờ học — <strong>không tính vào điểm tổng kết khóa học</strong>.
          </div>

          ${submittedResult ? `
            <div style="background:${submittedResult.score >= 65 ? '#F0FDF4' : '#FEF2F2'};border:1.5px solid ${submittedResult.score >= 65 ? '#BBF7D0' : '#FECACA'};border-radius:16px;padding:16px 20px;text-align:center">
              <div style="font-size:28px;font-weight:900;color:${submittedResult.score >= 65 ? '#15803D' : '#DC2626'}">
                ${submittedResult.score}/100 điểm
              </div>
              <div style="font-size:13px;font-weight:700;color:#2D2824;margin-top:4px">
                Đúng ${submittedResult.correctCount}/${submittedResult.totalCount} câu · Kết quả đã được lưu vào Dashboard năng lực!
              </div>
              ${submittedResult.errors.length > 0 ? `
                <div style="margin-top:8px;font-size:12px;color:#C2410C">
                  Lỗi cần chú ý: <strong>${submittedResult.errors.join(', ')}</strong>
                </div>
              ` : ''}
            </div>
          ` : ''}

          ${lesson.questions.map((q, qIdx) => {
            const chosen = answers[q.id];
            return `
              <div style="background:#FFFFFF;border:1.5px solid #EFEAFC;border-radius:16px;padding:16px">
                <div style="font-size:13.5px;font-weight:700;color:#2D2824;margin-bottom:10px;line-height:1.45">
                  Câu ${qIdx + 1}: ${q.prompt}
                </div>
                <div style="display:flex;flex-direction:column;gap:8px">
                  ${q.options.map((opt, oIdx) => {
                    const isSelected = chosen === oIdx;
                    let borderCol = isSelected ? '#6C47D9' : '#E8E2F8';
                    let bgCol = isSelected ? '#F3EFFF' : '#FFFFFF';
                    if (submittedResult) {
                      if (oIdx === q.correct_index) {
                        borderCol = '#10B981';
                        bgCol = '#ECFDF5';
                      } else if (isSelected && oIdx !== q.correct_index) {
                        borderCol = '#EF4444';
                        bgCol = '#FEF2F2';
                      }
                    }
                    return `
                      <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid ${borderCol};background:${bgCol};border-radius:10px;cursor:${submittedResult ? 'default' : 'pointer'};font-size:13px;color:#2D2824">
                        <input 
                          type="radio" 
                          name="prac_q_${q.id}" 
                          class="practice-option-radio" 
                          data-qid="${q.id}" 
                          value="${oIdx}" 
                          ${isSelected ? 'checked' : ''} 
                          ${submittedResult ? 'disabled' : ''} 
                          style="accent-color:#6C47D9" 
                        />
                        <span>${opt}</span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Footer -->
        <div style="padding:14px 24px;border-top:1.5px solid #E8E2F8;background:#FAF8FF;display:flex;justify-content:flex-end;gap:10px">
          ${submittedResult ? `
            <button id="btn-finish-practice-modal" type="button" style="background:#6C47D9;color:#FFFFFF;border:none;border-radius:99px;padding:9px 24px;font-size:13px;font-weight:700;cursor:pointer">
              Hoàn tất &amp; Xem tiến bộ
            </button>
          ` : `
            <button id="btn-cancel-practice-modal" type="button" style="background:#FFFFFF;color:#736B7C;border:1px solid #E8E2F8;border-radius:99px;padding:9px 18px;font-size:13px;font-weight:700;cursor:pointer">
              Đóng
            </button>
            <button id="btn-submit-practice-modal" type="button" style="background:#6C47D9;color:#FFFFFF;border:none;border-radius:99px;padding:9px 24px;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(108,71,217,0.25)">
              Nộp bài &amp; Chấm điểm
            </button>
          `}
        </div>
      </div>
    </div>
  `;
}

export function renderStudentPracticeSection(): string {
  const state = getState();
  const studentId = state.currentStudentView || state.currentUser?.staff_id || 'SV_NN';
  const student = studentData.find(s => s.student_id === studentId) || studentData[0];

  if (cachedHubStudentId !== studentId || !cachedHubData) {
    loadPracticeHub(studentId).then(() => {
      const container = document.getElementById('student-practice-root');
      if (container) {
        container.innerHTML = renderStudentPracticeSection();
        initStudentPracticeEvents();
      }
    });
  }

  const hub = (cachedHubStudentId === studentId && cachedHubData) ? cachedHubData : buildFallbackHub(studentId);
  const weakSkills = hub.competency.weak_skills;
  const topRecommendations = hub.recommendations.slice(0, 3);
  const assignedPending = hub.assigned_practices.filter(a => a.status === 'assigned');
  const assignedDone = hub.assigned_practices.filter(a => a.status === 'completed');

  const filteredCatalog = selectedSkillFilter === 'all'
    ? hub.recommendations
    : hub.recommendations.filter(l => l.skill === selectedSkillFilter);

  return `
    <div id="student-practice-root">
      <!-- Giải thích tách bạch Bài tập trên lớp vs Luyện tập cá nhân hóa -->
      <div style="background:linear-gradient(135deg, #F3EFFF 0%, #FFFFFF 100%);border:1.5px solid #D8CCF8;border-radius:20px;padding:16px 22px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1">
          <div style="width:42px;height:42px;border-radius:14px;background:#6C47D9;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">
            🌱
          </div>
          <div>
            <div style="font-size:14.5px;font-weight:800;color:#2D2824">
              Luyện tập cá nhân hóa (Tự học độc lập) — ${student.full_name}
            </div>
            <div style="font-size:12.5px;color:#736B7C;margin-top:2px">
              Phân hệ tự học ngoài giờ giúp cải thiện kỹ năng yếu — <strong>không tính trực tiếp vào điểm tổng kết khóa học</strong>.
            </div>
          </div>
        </div>
        <a href="#/student-assignments" style="background:#FFFFFF;border:1.5px solid #E8E2F8;color:#6C47D9;border-radius:99px;padding:7px 16px;font-size:12.5px;font-weight:700;text-decoration:none;white-space:nowrap">
          📝 Xem Bài tập trên lớp ➔
        </a>
      </div>

      <!-- Sub-navigation Tabs -->
      <div style="display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap">
        ${[
          { id: 'practice', label: '✨ Gợi ý & Kho Tự luyện (4 kỹ năng)' },
          { id: 'competency', label: '📊 Dashboard Năng lực & Tiến bộ' },
          { id: 'history', label: `📜 Lịch sử luyện tập (${hub.attempts.length})` },
        ].map(t => `
          <button
            type="button"
            class="btn-practice-subview"
            data-subview="${t.id}"
            style="
              border-radius:99px;
              padding:8px 18px;
              font-size:13px;
              font-weight:700;
              cursor:pointer;
              border:1.5px solid ${activeSubView === t.id ? '#6C47D9' : '#E8E2F8'};
              background:${activeSubView === t.id ? '#6C47D9' : '#FFFFFF'};
              color:${activeSubView === t.id ? '#FFFFFF' : '#736B7C'};
              transition:all 0.15s ease;
            "
          >
            ${t.label}
          </button>
        `).join('')}
      </div>

      ${activeSubView === 'practice' ? `
        <!-- 1. KHU VỰC NỔI BẬT ĐẦU TRANG: GỢI Ý LUYỆN TẬP DÀNH CHO BẠN -->
        <div style="background:#FFFFFF;border:2px solid #D8CCF8;border-radius:22px;padding:22px 24px;margin-bottom:22px;box-shadow:0 6px 24px rgba(108,71,217,0.08)">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px">
            <div>
              <h2 style="font-size:17px;font-weight:800;color:#2D2824;margin:0 0 3px 0;display:flex;align-items:center;gap:8px">
                <span>✨</span>
                <span>Gợi ý luyện tập dành cho bạn</span>
              </h2>
              <div style="font-size:12.5px;color:#736B7C">
                ${weakSkills.length > 0
                  ? `Ưu tiên các bài cải thiện kỹ năng đang cần tập trung: <strong style="color:#DC2626">${weakSkills.join(', ')}</strong> (bạn vẫn có thể tự do học cả 4 kỹ năng bên dưới).`
                  : `Chưa phát hiện kỹ năng yếu (hoặc chưa đủ ≥3 bài đánh giá) — hệ thống gợi ý bài theo trình độ hiện tại.`}
              </div>
            </div>
            <span style="font-size:11.5px;font-weight:700;background:#F3EFFF;color:#6C47D9;padding:4px 12px;border-radius:99px">
              Tự động cập nhật theo tiến bộ
            </span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(270px, 1fr));gap:14px">
            ${topRecommendations.map(lesson => {
              const meta = SKILL_META[lesson.skill];
              return `
                <div style="background:${lesson.is_priority_weak_skill ? '#FFFDFB' : '#FAF8FF'};border:1.5px solid ${lesson.is_priority_weak_skill ? '#FDBA74' : '#E8E2F8'};border-radius:16px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px">
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap">
                      <span style="font-size:11px;font-weight:800;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};padding:2px 9px;border-radius:99px">
                        ${meta.icon} ${lesson.skill} · ${lesson.difficulty}
                      </span>
                      <span style="font-size:10.5px;font-weight:800;background:${lesson.is_priority_weak_skill ? '#FFF7ED' : '#EDE7FB'};color:${lesson.is_priority_weak_skill ? '#C2410C' : '#6C47D9'};padding:2px 8px;border-radius:99px">
                        ${lesson.recommendation_tag || 'Gợi ý'}
                      </span>
                    </div>
                    <div style="font-size:14px;font-weight:800;color:#2D2824;margin-bottom:6px;line-height:1.35">
                      ${lesson.title}
                    </div>
                    <div style="font-size:12px;color:#524B43;line-height:1.45;background:#FFFFFF;border:1px solid #F0EAE0;border-radius:10px;padding:8px 10px">
                      💡 ${lesson.recommendation_reason || lesson.description}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;padding-top:8px;border-top:1px dashed #E8E2F8">
                    <span style="font-size:11.5px;color:#736B7C;font-weight:600">⏱️ ${lesson.duration_minutes} phút</span>
                    <button
                      type="button"
                      class="btn-start-practice-lesson"
                      data-lesson-id="${lesson.lesson_id}"
                      data-mode="self_study"
                      style="background:#6C47D9;color:#FFFFFF;border:none;border-radius:99px;padding:6px 14px;font-size:12px;font-weight:700;cursor:pointer"
                    >
                      ▶ Tự luyện ngay
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- 2. MỤC RIÊNG BIỆT: LUYỆN TẬP ĐƯỢC GIAO (GIÁO VIÊN / TRỢ GIẢNG GIAO) -->
        <div style="background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:22px;padding:22px 24px;margin-bottom:22px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px">
            <div>
              <h2 style="font-size:16.5px;font-weight:800;color:#2D2824;margin:0 0 2px 0;display:flex;align-items:center;gap:8px">
                <span>📌</span>
                <span>Luyện tập được giao (${assignedPending.length} chờ làm · ${assignedDone.length} đã xong)</span>
              </h2>
              <div style="font-size:12.5px;color:#736B7C">
                Bài luyện tập do Giáo viên / Trợ giảng trực tiếp phụ trách lớp giao riêng cho bạn để cải thiện kỹ năng.
              </div>
            </div>
          </div>

          ${hub.assigned_practices.length > 0 ? `
            <div style="display:flex;flex-direction:column;gap:10px">
              ${hub.assigned_practices.map(asn => {
                const meta = SKILL_META[asn.skill];
                const isDone = asn.status === 'completed';
                return `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:14px 18px;background:${isDone ? '#F0FDF4' : '#FFFDFB'};border:1.5px solid ${isDone ? '#BBF7D0' : '#FDE68A'};border-radius:14px">
                    <div style="min-width:0;flex:1">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
                        <span style="font-size:11px;font-weight:800;background:${meta.bg};color:${meta.color};padding:2px 8px;border-radius:99px">${meta.icon} ${asn.skill}</span>
                        <span style="font-size:11px;font-weight:700;background:#FEF3C7;color:#B45309;padding:2px 8px;border-radius:99px">
                          Giáo viên/Trợ giảng giao: ${asn.assigned_by_name}
                        </span>
                        <span style="font-size:11px;color:#736B7C;font-weight:600">Hạn: ${formatDate(asn.due_date)}</span>
                      </div>
                      <div style="font-size:14px;font-weight:800;color:#2D2824;margin-bottom:3px">${asn.lesson_title}</div>
                      <div style="font-size:12px;color:#524B43">Lý do giao: ${asn.reason_note}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
                      ${isDone ? `
                        <span style="font-size:12.5px;font-weight:800;color:#15803D;background:#DCFCE7;padding:5px 12px;border-radius:99px">
                          ✓ Đã xong (${asn.score}/100)
                        </span>
                      ` : `
                        <button
                          type="button"
                          class="btn-start-practice-lesson"
                          data-lesson-id="${asn.lesson_id}"
                          data-assignment-id="${asn.assignment_id}"
                          data-mode="assigned"
                          style="background:#D97706;color:#FFFFFF;border:none;border-radius:99px;padding:7px 16px;font-size:12.5px;font-weight:700;cursor:pointer"
                        >
                          ▶ Làm bài được giao
                        </button>
                      `}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `
            <div style="padding:18px;text-align:center;background:#FAF8FF;border:1px dashed #D8CCF8;border-radius:14px;font-size:13px;color:#736B7C">
              Hiện chưa có bài luyện tập cá nhân hóa nào được Giáo viên/Trợ giảng giao. Bạn có thể tự do luyện tập bên dưới!
            </div>
          `}
        </div>

        <!-- 3. KHO BÀI TỰ LUYỆN CẢ 4 KỸ NĂNG (KHÔNG GIỚI HẠN) -->
        <div style="background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:22px;padding:22px 24px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px">
            <div>
              <h2 style="font-size:16.5px;font-weight:800;color:#2D2824;margin:0 0 2px 0">
                📚 Kho bài Tự luyện (Tự do chọn cả 4 kỹ năng)
              </h2>
              <div style="font-size:12.5px;color:#736B7C">
                Tất cả bài tập dưới đây thuộc chế độ <strong>Tự luyện</strong> — truy cập tự do ở cả Listening, Speaking, Reading, Writing.
              </div>
            </div>

            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${(['all', 'Listening', 'Speaking', 'Reading', 'Writing'] as const).map(sk => {
                const active = selectedSkillFilter === sk;
                return `
                  <button
                    type="button"
                    class="btn-practice-skill-filter"
                    data-skill="${sk}"
                    style="
                      border-radius:99px;
                      padding:5px 13px;
                      font-size:12px;
                      font-weight:700;
                      cursor:pointer;
                      border:1px solid ${active ? '#6C47D9' : '#E8E2F8'};
                      background:${active ? '#6C47D9' : '#FAF8FF'};
                      color:${active ? '#FFFFFF' : '#736B7C'};
                    "
                  >
                    ${sk === 'all' ? 'Tất cả 4 kỹ năng' : `${SKILL_META[sk].icon} ${sk}`}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(290px, 1fr));gap:14px">
            ${filteredCatalog.map(lesson => {
              const meta = SKILL_META[lesson.skill];
              return `
                <div style="background:#FAF8FF;border:1px solid #E8E2F8;border-radius:16px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:10px">
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px">
                      <span style="font-size:11px;font-weight:800;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};padding:2px 8px;border-radius:99px">
                        ${meta.icon} ${lesson.skill}
                      </span>
                      <span style="font-size:10.5px;font-weight:700;background:#EDE7FB;color:#6C47D9;padding:2px 8px;border-radius:99px">
                        Tự luyện · ${lesson.difficulty}
                      </span>
                    </div>
                    <div style="font-size:14px;font-weight:800;color:#2D2824;margin-bottom:4px;line-height:1.35">
                      ${lesson.title}
                    </div>
                    <div style="font-size:12px;color:#736B7C;line-height:1.4">
                      ${lesson.description || ''}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;padding-top:8px;border-top:1px dashed #E8E2F8">
                    <span style="font-size:11.5px;color:#736B7C">⏱️ ${lesson.duration_minutes}p · ${lesson.level}</span>
                    <button
                      type="button"
                      class="btn-start-practice-lesson"
                      data-lesson-id="${lesson.lesson_id}"
                      data-mode="self_study"
                      style="background:#FFFFFF;color:#6C47D9;border:1.5px solid #6C47D9;border-radius:99px;padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer"
                    >
                      ▶ Tự luyện
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      ${activeSubView === 'competency' ? `
        <!-- DASHBOARD NĂNG LỰC CÁ NHÂN -->
        <div style="background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:22px;padding:22px 24px;margin-bottom:20px">
          <h2 style="font-size:16.5px;font-weight:800;color:#2D2824;margin:0 0 4px 0">
            📈 Biểu đồ tiến bộ 4 kỹ năng theo tuần
          </h2>
          <div style="font-size:12.5px;color:#736B7C;margin-bottom:16px">
            Tổng hợp điểm bài kiểm tra, bài tập trên lớp và kết quả tự luyện cá nhân hóa.
          </div>
          ${renderProgressChartSvg(hub.competency.weekly_chart)}
        </div>

        ${renderSkillCompetencyCards(hub)}
      ` : ''}

      ${activeSubView === 'history' ? `
        <!-- LỊCH SỬ LUYỆN TẬP -->
        <div style="background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:22px;padding:22px 24px">
          <h2 style="font-size:16.5px;font-weight:800;color:#2D2824;margin:0 0 14px 0">
            📜 Lịch sử Tự luyện &amp; Bài được giao (${hub.attempts.length})
          </h2>
          ${hub.attempts.length > 0 ? `
            <div style="overflow-x:auto">
              <table style="width:100%;border-collapse:collapse;font-size:13px">
                <thead>
                  <tr style="background:#FAF8FF;border-bottom:1.5px solid #E8E2F8;text-align:left;color:#736B7C">
                    <th style="padding:10px 12px">Bài luyện tập</th>
                    <th style="padding:10px 12px">Kỹ năng</th>
                    <th style="padding:10px 12px">Phân loại</th>
                    <th style="padding:10px 12px">Điểm số</th>
                    <th style="padding:10px 12px">Hoàn thành lúc</th>
                    <th style="padding:10px 12px;min-width:260px">Feedback của GV/TA</th>
                  </tr>
                </thead>
                <tbody>
                  ${hub.attempts.map(att => {
                    const meta = SKILL_META[att.skill] || SKILL_META.Listening;
                    return `
                      <tr style="border-bottom:1px solid #F3EFFF;vertical-align:top">
                        <td style="padding:11px 12px;font-weight:700;color:#2D2824">
                          ${att.lesson_title || att.lesson_id}
                          ${att.common_errors ? `<div style="font-size:11.5px;font-weight:500;color:#B45309;margin-top:3px">⚠️ Lỗi: ${att.common_errors}</div>` : ''}
                        </td>
                        <td style="padding:11px 12px">
                          <span style="font-size:11px;font-weight:700;background:${meta.bg};color:${meta.color};padding:2px 8px;border-radius:99px">${meta.icon} ${att.skill}</span>
                        </td>
                        <td style="padding:11px 12px">
                          ${att.mode === 'assigned'
                            ? `<span style="font-size:11.5px;font-weight:700;color:#B45309;background:#FEF3C7;padding:2px 8px;border-radius:99px">📌 Giao bởi ${att.assigned_by_name || 'GV/TA'}</span>`
                            : `<span style="font-size:11.5px;font-weight:700;color:#6C47D9;background:#F3EFFF;padding:2px 8px;border-radius:99px">✨ Tự luyện</span>`}
                        </td>
                        <td style="padding:11px 12px;font-weight:800;color:${att.score >= 65 ? '#15803D' : '#DC2626'}">${att.score}/100</td>
                        <td style="padding:11px 12px;color:#736B7C">${formatDate(att.completed_at)}</td>
                        <td style="padding:11px 12px">
                          ${att.teacher_feedback ? `
                            <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:8px 10px;font-size:12px;color:#14532D;line-height:1.45">
                              <div style="font-weight:700;margin-bottom:2px">💬 ${att.feedback_by_name || 'GV/TA'} ${att.feedback_at ? `· ${formatDate(att.feedback_at)}` : ''}</div>
                              <div>${att.teacher_feedback}</div>
                            </div>
                          ` : `<span style="font-size:12px;color:#9CA3AF;font-style:italic">⏳ Chờ GV/TA nhận xét</span>`}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : `
            <div style="padding:24px;text-align:center;color:#736B7C;font-size:13px">Chưa có lịch sử luyện tập nào.</div>
          `}
        </div>
      ` : ''}

      ${renderPracticeModal()}
    </div>
  `;
}

function reRenderPracticeRoot(): void {
  const root = document.getElementById('student-practice-root');
  if (root) {
    root.outerHTML = renderStudentPracticeSection();
    initStudentPracticeEvents();
  }
}

export function initStudentPracticeEvents(): void {
  const state = getState();
  const studentId = state.currentStudentView || state.currentUser?.staff_id || 'SV_NN';

  document.querySelectorAll<HTMLButtonElement>('.btn-practice-subview').forEach(btn => {
    btn.addEventListener('click', () => {
      const sv = btn.dataset.subview as typeof activeSubView;
      if (sv) {
        activeSubView = sv;
        reRenderPracticeRoot();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-practice-skill-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      const sk = btn.dataset.skill as 'all' | PracticeSkill;
      if (sk) {
        selectedSkillFilter = sk;
        reRenderPracticeRoot();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.btn-start-practice-lesson').forEach(btn => {
    btn.addEventListener('click', () => {
      const lessonId = btn.dataset.lessonId;
      const assignmentId = btn.dataset.assignmentId;
      const mode = (btn.dataset.mode || 'self_study') as 'self_study' | 'assigned';
      if (!lessonId || !cachedHubData) return;

      const assignment = assignmentId
        ? cachedHubData.assigned_practices.find(a => a.assignment_id === assignmentId)
        : undefined;
      const lesson = cachedHubData.recommendations.find(l => l.lesson_id === lessonId);
      if (!lesson) return;

      activePracticeSession = {
        lesson,
        mode,
        assignment,
        answers: {},
        startedAt: Date.now(),
      };
      reRenderPracticeRoot();
    });
  });

  document.querySelectorAll<HTMLInputElement>('.practice-option-radio').forEach(radio => {
    radio.addEventListener('change', () => {
      if (!activePracticeSession) return;
      const qid = radio.dataset.qid;
      if (qid) {
        activePracticeSession.answers[qid] = Number(radio.value);
      }
    });
  });

  const closeModal = () => {
    activePracticeSession = null;
    reRenderPracticeRoot();
  };
  document.getElementById('btn-close-practice-modal')?.addEventListener('click', closeModal);
  document.getElementById('btn-cancel-practice-modal')?.addEventListener('click', closeModal);
  document.getElementById('btn-finish-practice-modal')?.addEventListener('click', closeModal);

  document.getElementById('btn-submit-practice-modal')?.addEventListener('click', async () => {
    if (!activePracticeSession) return;
    const { lesson, mode, assignment, answers, startedAt } = activePracticeSession;
    const questions = lesson.questions || [];
    let correctCount = 0;
    const errors: string[] = [];

    questions.forEach(q => {
      if (answers[q.id] === q.correct_index) {
        correctCount++;
      } else if (q.error_tag && !errors.includes(q.error_tag)) {
        errors.push(q.error_tag);
      }
    });

    const totalCount = Math.max(1, questions.length);
    const score = Math.round((correctCount / totalCount) * 100);
    const durationSeconds = Math.max(30, Math.round((Date.now() - startedAt) / 1000));

    activePracticeSession.submittedResult = {
      score,
      correctCount,
      totalCount,
      errors,
    };

    const res = await submitPracticeAttemptApi({
      student_id: studentId,
      lesson_id: lesson.lesson_id,
      assignment_id: assignment?.assignment_id || null,
      skill: lesson.skill,
      mode,
      score,
      max_score: 100,
      duration_seconds: durationSeconds,
      answers_json: JSON.stringify(answers),
      common_errors: errors.join(', '),
    });

    if (res) {
      await loadPracticeHub(studentId, true);
      showToast(`Hoàn thành bài luyện tập ${lesson.skill}: ${score}/100 điểm!`, 'success');
    } else {
      showToast('Không kết nối được máy chủ để lưu điểm!', 'error');
    }

    reRenderPracticeRoot();
  });
}

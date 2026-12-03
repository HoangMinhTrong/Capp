// ============================================
// EduTrack - Student Join Class Page (Vào lớp bằng mã)
// Gamified Purple Palette (#F8F6FF / #6C47D9 / #E8E2F8)
// ============================================

import { getState } from '../state.ts';
import { classData, centerClassData, enrollmentData, syncStudentEnrollmentsFromDb } from '../data.ts';
import { showToast, formatDate } from '../utils.ts';
import { API_BASE_URL, fetchStudentInvitationsApi, respondClassInvitationApi, fetchStudentDetailApi } from '../api.ts';
import type { ClassInvitationItem } from '../types.ts';

export function renderStudentJoinClassPage(): string {

  return `
    <div class="student-join-class-container" style="background:#F8F6FF;min-height:calc(100vh - 72px);margin:-24px;padding:32px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;display:flex;flex-direction:column;align-items:center">
      
      <!-- 1. Header: Nút quay lại "<" + Tiêu đề lớn "Vào lớp" -->
      <div style="width:100%;max-width:540px;margin-bottom:28px;display:flex;align-items:center;gap:16px">
        <a href="#/student-dashboard" class="btn-back-circle" style="width:40px;height:40px;border-radius:50%;background:#FFFFFF;border:1.5px solid #E8E2F8;display:inline-flex;align-items:center;justify-content:center;color:#6C47D9;text-decoration:none;font-weight:700;font-size:18px;box-shadow:0 2px 6px rgba(108,71,217,0.06);transition:all 0.15s ease" title="Quay lại Tổng quan">
          ‹
        </a>
        <h1 style="font-size:26px;font-weight:800;color:#2D2824;margin:0;letter-spacing:-0.02em">
          Vào lớp
        </h1>
      </div>

      <!-- 1.5. Lời mời vào lớp học từ Quản trị viên -->
      <div id="student-invitations-container" style="width:100%;max-width:540px;margin-bottom:20px;display:none"></div>

      <!-- 2. Thẻ trung tâm bo góc lớn -->
      <div class="join-class-card" style="width:100%;max-width:540px;background:#FFFFFF;border:1.5px solid #E8E2F8;border-radius:24px;padding:36px 32px;box-shadow:0 8px 30px rgba(108,71,217,0.06);box-sizing:border-box">
        
        <div style="text-align:center;margin-bottom:24px">
          <div style="width:68px;height:68px;margin:0 auto 16px;background:#F3EFFF;border:1.5px solid #E0D4FC;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:32px">
            🎒
          </div>
          <div style="font-size:15px;color:#554F5D;line-height:1.5;font-weight:500">
            Nhập mã lớp giáo viên cung cấp để tham gia.
          </div>
        </div>

        <form id="form-join-class" onsubmit="return false;" style="display:flex;flex-direction:column;gap:18px">
          <div>
            <label style="display:block;font-size:12.5px;font-weight:700;color:#6C47D9;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em">
              Mã tham gia lớp học
            </label>
            <input 
              type="text" 
              id="input-class-code" 
              placeholder="Nhập mã lớp (vd ABCDEF)" 
              maxlength="12"
              autocomplete="off"
              style="width:100%;box-sizing:border-box;background:#F8F6FF;border:1.5px solid #E8E2F8;border-radius:9999px;padding:14px 22px;font-size:16px;font-weight:700;color:#2D2824;letter-spacing:0.06em;text-align:center;text-transform:uppercase;outline:none;transition:all 0.2s ease"
            />
          </div>

          <!-- Alert message box -->
          <div id="join-class-alert" style="display:none;padding:12px 16px;border-radius:14px;font-size:13.5px;font-weight:600;line-height:1.4"></div>

          <!-- Nút full-width bo tròn màu tím đậm: "Vào lớp" -->
          <button 
            type="submit" 
            id="btn-submit-join-class"
            style="width:100%;background:#6C47D9;color:#FFFFFF;border:none;border-radius:9999px;padding:14px 20px;font-size:15px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(108,71,217,0.3);transition:all 0.15s ease"
          >
            <span>Vào lớp</span>
            <span style="font-size:16px">→</span>
          </button>
        </form>

        <!-- Suggested codes preview for quick demo -->
        <div style="margin-top:28px;padding-top:20px;border-top:1px dashed #E8E2F8;text-align:center">
          <div style="font-size:12px;color:#8E8897;margin-bottom:10px;font-weight:500">
            Gợi ý mã mẫu dành cho học viên kiểm thử:
          </div>
          <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-demo-code" data-code="ABCDEF" style="background:#F3EFFF;border:1px solid #E0D4FC;color:#6C47D9;border-radius:9999px;padding:5px 12px;font-size:12px;font-weight:700;cursor:pointer">
              ABCDEF (IELTS FND)
            </button>
            <button type="button" class="btn-demo-code" data-code="COMM82" style="background:#F3EFFF;border:1px solid #E0D4FC;color:#6C47D9;border-radius:9999px;padding:5px 12px;font-size:12px;font-weight:700;cursor:pointer">
              COMM82 (Communication)
            </button>
            <button type="button" class="btn-demo-code" data-code="SELF91" style="background:#F3EFFF;border:1px solid #E0D4FC;color:#6C47D9;border-radius:9999px;padding:5px 12px;font-size:12px;font-weight:700;cursor:pointer">
              SELF91 (TOEIC 4KN)
            </button>
          </div>
        </div>

      </div>

      <!-- Success Card (hidden initially, shown on successful join) -->
      <div id="join-success-card" style="display:none;width:100%;max-width:540px;background:#FFFFFF;border:1.5px solid #10B981;border-radius:24px;padding:28px 32px;margin-top:20px;text-align:center;box-shadow:0 8px 30px rgba(16,185,129,0.08)">
        <div style="font-size:40px;margin-bottom:10px">🎉</div>
        <h3 id="join-success-title" style="font-size:18px;font-weight:800;color:#065F46;margin:0 0 6px 0">
          Ghi danh thành công!
        </h3>
        <p id="join-success-desc" style="font-size:14px;color:#047857;margin:0 0 20px 0;line-height:1.5"></p>
        <div style="display:flex;gap:10px;justify-content:center">
          <a href="#/student-class-detail" class="btn" style="background:#6C47D9;color:#FFFFFF;border-radius:9999px;padding:10px 24px;font-size:13.5px;font-weight:800;text-decoration:none;box-shadow:0 4px 12px rgba(108,71,217,0.25)">
            Vào học ngay →
          </a>
          <a href="#/student-dashboard" class="btn" style="background:#F3EFFF;color:#6C47D9;border:1px solid #E0D4FC;border-radius:9999px;padding:10px 20px;font-size:13.5px;font-weight:700;text-decoration:none">
            Về trang chủ
          </a>
        </div>
      </div>

    </div>
  `;
}

export function initStudentJoinClassPage(): void {
  const form = document.getElementById('form-join-class') as HTMLFormElement;
  const inputCode = document.getElementById('input-class-code') as HTMLInputElement;
  const alertBox = document.getElementById('join-class-alert');
  const btnSubmit = document.getElementById('btn-submit-join-class') as HTMLButtonElement;
  const successCard = document.getElementById('join-success-card');
  const successDesc = document.getElementById('join-success-desc');
  const invitationsContainer = document.getElementById('student-invitations-container');

  const state = getState();
  const currentStudentId = state.currentStudentView || state.currentUser?.staff_id || 'SV_NN';

  async function loadAndRenderInvitations() {
    if (!invitationsContainer) return;
    try {
      const list: ClassInvitationItem[] = (await fetchStudentInvitationsApi(currentStudentId)) || [];
      const pending = Array.isArray(list) ? list.filter(i => i.status === 'pending') : [];
      if (pending.length === 0) {
        invitationsContainer.style.display = 'none';
        invitationsContainer.innerHTML = '';
        return;
      }

      invitationsContainer.style.display = 'block';
      invitationsContainer.innerHTML = `
        <div style="background:#FFFFFF;border:1.5px solid #C4B5FD;border-radius:24px;padding:22px 24px;box-shadow:0 8px 24px rgba(108,71,217,0.08)">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:20px">📩</span>
              <h2 style="margin:0;font-size:16.5px;font-weight:800;color:#2D2824">Lời mời vào lớp học</h2>
            </div>
            <span style="background:#6C47D9;color:#FFFFFF;font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:9999px">${pending.length} lời mời mới</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:12px">
            ${pending.map(inv => `
              <div style="background:#F8F6FF;border:1px solid #E0D4FC;border-radius:16px;padding:14px 16px">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:6px">
                  <div>
                    <div style="font-size:14.5px;font-weight:800;color:#2D2824">${inv.class_name}</div>
                    <div style="font-size:12px;color:#554F5D;margin-top:2px">${inv.course_name || 'Khóa học'} · Mã lớp: <strong style="color:#6C47D9">${inv.class_code}</strong></div>
                  </div>
                  <span style="font-size:11px;color:#736B7C;white-space:nowrap">${formatDate(inv.created_at)}</span>
                </div>
                <div style="font-size:12px;color:#6B6575;margin-bottom:12px">
                  Mời bởi: <strong>${inv.invited_by_name}</strong>${inv.schedule ? ` · Lịch: ${inv.schedule}` : ''}
                </div>
                <div style="display:flex;gap:8px;justify-content:flex-end">
                  <button type="button" class="btn-decline-invitation" data-inv-id="${inv.invitation_id}" style="height:34px;padding:0 14px;border-radius:9999px;border:1px solid #E0D4FC;background:#FFFFFF;color:#554F5D;font-size:12.5px;font-weight:700;cursor:pointer">
                    Từ chối
                  </button>
                  <button type="button" class="btn-accept-invitation" data-inv-id="${inv.invitation_id}" style="height:34px;padding:0 16px;border-radius:9999px;border:none;background:#6C47D9;color:#FFFFFF;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 3px 10px rgba(108,71,217,0.25)">
                    ✓ Chấp nhận tham gia
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      invitationsContainer.querySelectorAll<HTMLButtonElement>('.btn-accept-invitation').forEach(btn => {
        btn.addEventListener('click', async () => {
          const invId = btn.dataset.invId || '';
          btn.disabled = true;
          btn.textContent = 'Đang tham gia...';
          try {
            const res = await respondClassInvitationApi(invId, { student_id: currentStudentId, action: 'accept' });
            if (res?.class_id) {
              // Mỗi học viên chỉ tham gia 1 lớp 1 khóa -> chuyển các lớp active cũ sang transferred
              enrollmentData.forEach(e => {
                if (e.student_id === currentStudentId && e.status === 'active' && e.class_id !== res.class_id) {
                  e.status = 'transferred';
                }
              });
              if (!enrollmentData.some(e => e.student_id === currentStudentId && e.class_id === res.class_id && e.status === 'active')) {
                enrollmentData.unshift({
                  enrollment_id: `ENR_${Date.now()}`,
                  student_id: currentStudentId,
                  class_id: res.class_id,
                  start_date: new Date().toISOString().slice(0, 10),
                  end_date: '2027-02-28',
                  status: 'active',
                });
              }
              const localCls = classData.find(c => c.class_id === res.class_id) || centerClassData.find(c => c.class_id === res.class_id);
              if (localCls) localCls.current_students = (localCls.current_students || 0) + 1;
              if (!classData.some(c => c.class_id === res.class_id)) {
                const centerMatch = centerClassData.find(c => c.class_id === res.class_id);
                classData.unshift({
                  class_id: res.class_id,
                  class_code: centerMatch?.class_code || res.class_code || res.class_id,
                  class_name: centerMatch?.class_name || res.class_name || 'Lớp học mới',
                  course_name: centerMatch?.course_name || res.course_name || 'EduTrack English',
                  schedule: centerMatch?.schedule || 'T2/T4/T6 - 19:00-21:00',
                  campus: 'CS1',
                  status: 'in_progress',
                  start_date: centerMatch?.start_date || new Date().toISOString().slice(0, 10),
                  end_date: '2027-03-31',
                  total_sessions: centerMatch?.total_sessions || 24,
                  completed_sessions: centerMatch?.completed_sessions || 0,
                  max_students: centerMatch?.max_students || 20,
                  current_students: centerMatch?.current_students || 1,
                  author_name: centerMatch?.teacher_name || 'GV. EduTrack',
                });
              }
              try {
                const detail = await fetchStudentDetailApi(currentStudentId);
                syncStudentEnrollmentsFromDb(currentStudentId, detail?.enrolled_classes || detail?.classes || []);
              } catch { /* ignore */ }
              const goBtn = successCard?.querySelector('a[href^="#/student-class-detail"]') as HTMLAnchorElement | null;
              if (goBtn) goBtn.href = `#/student-class-detail?classId=${encodeURIComponent(res.class_id)}`;
            }
            showToast(res?.message || 'Đã tham gia lớp học thành công!', 'success');
            if (successCard && successDesc) {
              successDesc.textContent = res?.message || 'Bạn đã chấp nhận lời mời và tham gia lớp học thành công!';
              successCard.style.display = 'block';
            }
            await loadAndRenderInvitations();
          } catch {
            btn.disabled = false;
            btn.textContent = '✓ Chấp nhận tham gia';
            showToast('Không thể phản hồi lời mời lúc này.', 'error');
          }
        });
      });

      invitationsContainer.querySelectorAll<HTMLButtonElement>('.btn-decline-invitation').forEach(btn => {
        btn.addEventListener('click', async () => {
          const invId = btn.dataset.invId || '';
          btn.disabled = true;
          try {
            const res = await respondClassInvitationApi(invId, { student_id: currentStudentId, action: 'decline' });
            showToast(res?.message || 'Đã từ chối lời mời.', 'info');
            await loadAndRenderInvitations();
          } catch {
            btn.disabled = false;
            showToast('Không thể phản hồi lời mời lúc này.', 'error');
          }
        });
      });
    } catch { /* ignore if offline */ }
  }

  loadAndRenderInvitations();

  if (!form || !inputCode) return;

  // Auto uppercase
  inputCode.addEventListener('input', () => {
    inputCode.value = inputCode.value.toUpperCase();
    if (alertBox) alertBox.style.display = 'none';
  });

  // Demo code chips
  document.querySelectorAll('.btn-demo-code').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = (btn as HTMLElement).dataset.code || '';
      inputCode.value = code;
      inputCode.focus();
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawCode = inputCode.value.trim().toUpperCase();

    if (!rawCode) {
      if (alertBox) {
        alertBox.style.display = 'block';
        alertBox.style.background = '#FEE2E2';
        alertBox.style.color = '#B91C1C';
        alertBox.style.border = '1px solid #FCA5A5';
        alertBox.textContent = 'Vui lòng nhập mã lớp do giáo viên cung cấp!';
      }
      inputCode.focus();
      return;
    }

    const state = getState();
    const studentId = state.currentStudentView || state.currentUser?.staff_id || 'SV_NN';

    // Disable button during call
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = `<span>Đang kiểm tra...</span>`;

    try {
      // 1. Try FastAPI backend first
      let resJson: any = null;
      try {
        const resp = await fetch(`${API_BASE_URL}/students/join-class`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ student_id: studentId, class_code: rawCode })
        });
        if (resp.ok) {
          resJson = await resp.json();
        } else {
          const errData = await resp.json().catch(() => ({}));
          throw new Error(errData.detail || 'Không thể tham gia lớp học');
        }
      } catch (backendErr: any) {
        // If network issue with backend, fallback client validation
        if (backendErr.message && !backendErr.message.includes('fetch')) {
          throw backendErr;
        }

        // Local fallback logic matching requirements
        let matchedClass = classData.find(c =>
          c.class_code.toUpperCase() === rawCode ||
          c.class_id.toUpperCase() === rawCode ||
          c.class_code.replace(/-/g, '').toUpperCase() === rawCode
        );

        if (!matchedClass && (rawCode === 'ABCDEF' || rawCode === 'IELTS5' || rawCode === 'FND550')) {
          matchedClass = classData.find(c => c.class_id === 'CLS_NN01') || classData[0];
        }

        if (!matchedClass) {
          throw new Error('Mã lớp không tồn tại hoặc đã nhập sai. Vui lòng kiểm tra lại!');
        }

        if ((matchedClass.status as string) === 'closed' || matchedClass.status === 'completed') {
          throw new Error('Lớp học này đã kết thúc hoặc đóng tiếp nhận học viên.');
        }

        if (matchedClass.class_name.toLowerCase().includes('học thử') || matchedClass.class_id === 'CLS_TRIAL_01') {
          throw new Error('Không thể tự ghi danh vào lớp học thử. Vui lòng liên hệ trung tâm để được xếp lớp!');
        }

        // Check if student already enrolled
        const already = enrollmentData.some(e => e.student_id === studentId && e.class_id === matchedClass?.class_id);
        if (already) {
          resJson = {
            success: true,
            already_joined: true,
            class_id: matchedClass.class_id,
            class_name: matchedClass.class_name,
            message: `Bạn đã tham gia lớp '${matchedClass.class_name}' từ trước!`
          };
        } else {
          // Add enrollment locally
          enrollmentData.push({
            enrollment_id: `ENR_${Date.now()}`,
            student_id: studentId,
            class_id: matchedClass.class_id,
            start_date: new Date().toISOString().slice(0, 10),
            end_date: matchedClass.end_date || '2027-02-28',
            status: 'active'
          });
          matchedClass.current_students = (matchedClass.current_students || 0) + 1;
          resJson = {
            success: true,
            already_joined: false,
            class_id: matchedClass.class_id,
            class_name: matchedClass.class_name,
            message: `Chúc mừng bạn đã gia nhập lớp '${matchedClass.class_name}' thành công!`
          };
        }
      }

      // 2. Synchronize local classData & enrollmentData (1 học viên 1 lớp 1 khóa)
      if (resJson && resJson.class_id) {
        const localClass = classData.find(c => c.class_id === resJson.class_id);
        if (localClass && !resJson.already_joined) {
          localClass.current_students = (localClass.current_students || 0) + 1;
        }
        enrollmentData.forEach(e => {
          if (e.student_id === studentId && e.status === 'active' && e.class_id !== resJson.class_id) {
            e.status = 'transferred';
          }
        });
        if (!enrollmentData.some(e => e.student_id === studentId && e.class_id === resJson.class_id && e.status === 'active')) {
          enrollmentData.unshift({
            enrollment_id: resJson.enrollment_id || `ENR_${Date.now()}`,
            student_id: studentId,
            class_id: resJson.class_id,
            start_date: new Date().toISOString().slice(0, 10),
            end_date: localClass?.end_date || '2027-02-28',
            status: 'active'
          });
        }
        fetchStudentDetailApi(studentId).then(detail => {
          syncStudentEnrollmentsFromDb(studentId, detail?.enrolled_classes || detail?.classes || []);
        }).catch(() => { });
        const goBtn = successCard?.querySelector('a[href^="#/student-class-detail"]') as HTMLAnchorElement | null;
        if (goBtn) goBtn.href = `#/student-class-detail?classId=${encodeURIComponent(resJson.class_id)}`;
      }

      // Success Display
      showToast(resJson.message, 'success');
      if (alertBox) alertBox.style.display = 'none';

      if (successCard && successDesc) {
        successCard.style.display = 'block';
        successDesc.textContent = resJson.message;
        form.style.display = 'none';
      }

    } catch (err: any) {
      if (alertBox) {
        alertBox.style.display = 'block';
        alertBox.style.background = '#FEE2E2';
        alertBox.style.color = '#B91C1C';
        alertBox.style.border = '1px solid #FCA5A5';
        alertBox.textContent = err.message || 'Mã lớp không hợp lệ';
      }
      showToast(err.message || 'Lỗi khi vào lớp', 'error');
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = `<span>Vào lớp</span><span style="font-size:16px">→</span>`;
    }
  });
}

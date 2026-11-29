import { useState, useEffect, useCallback } from 'react';
import type { SupervisorJoinRequest, SupervisorUser } from '../types';
import { toArabicDigits } from '../data/constants';
import {
  approveSupervisorRequestApi,
  createSupervisorApi,
  deleteSupervisorApi,
  fetchSupervisorRequestsApi,
  fetchSupervisorsApi,
  rejectSupervisorRequestApi,
  updateSupervisorApi,
} from '../utils/api';

interface SupervisorManagementTabProps {
  authToken: string;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

export function SupervisorManagementTab({
  authToken,
  onShowToast,
}: SupervisorManagementTabProps) {
  const [supervisors, setSupervisors] = useState<SupervisorUser[]>([]);
  const [requests, setRequests] = useState<SupervisorJoinRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Manual create form
  const [newFullName, setNewFullName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Approve join request modal/inline state
  const [approvingReqId, setApprovingReqId] = useState<string | null>(null);
  const [approveUsername, setApproveUsername] = useState('');
  const [approvePassword, setApprovePassword] = useState('');

  // Edit supervisor inline state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [supRes, reqRes] = await Promise.all([
        fetchSupervisorsApi(authToken),
        fetchSupervisorRequestsApi(authToken),
      ]);
      setSupervisors(supRes.supervisors);
      setRequests(reqRes.requests);
    } catch (err) {
      onShowToast(
        'تعذر تحميل بيانات المشرفين',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, onShowToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createSupervisorApi(authToken, {
        fullName: newFullName.trim(),
        phone: newPhone.trim(),
        username: newUsername.trim(),
        password: newPassword,
      });
      setNewFullName('');
      setNewPhone('');
      setNewUsername('');
      setNewPassword('');
      onShowToast('تم إنشاء حساب المشرف', 'يمكن للمشرف الآن تسجيل الدخول ببياناته.', 'person_add');
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر إنشاء الحساب',
        err instanceof Error ? err.message : 'تحقق من المدخلات.',
        'error'
      );
    }
  };

  const handleApproveRequest = async (reqId: string) => {
    try {
      await approveSupervisorRequestApi(authToken, reqId, {
        username: approveUsername.trim(),
        password: approvePassword,
      });
      setApprovingReqId(null);
      setApproveUsername('');
      setApprovePassword('');
      onShowToast(
        'تم قبول الطلب وإنشاء الحساب',
        'تم تفعيل حساب المشرف الجديد بنجاح.',
        'verified_user'
      );
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر قبول الطلب',
        err instanceof Error ? err.message : 'تحقق من اسم المستخدم وكلمة المرور.',
        'error'
      );
    }
  };

  const handleRejectRequest = async (reqId: string) => {
    try {
      await rejectSupervisorRequestApi(authToken, reqId);
      onShowToast('تم رفض الطلب', 'تم تحديث حالة طلب الانضمام.', 'info');
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر رفض الطلب',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    }
  };

  const startEdit = (sup: SupervisorUser) => {
    setEditingId(sup.id);
    setEditFullName(sup.fullName);
    setEditPhone(sup.phone);
    setEditUsername(sup.username);
    setEditPassword('');
  };

  const handleSaveEdit = async (supId: string) => {
    try {
      await updateSupervisorApi(authToken, supId, {
        fullName: editFullName.trim(),
        phone: editPhone.trim(),
        username: editUsername.trim(),
        ...(editPassword.trim() ? { password: editPassword } : {}),
      });
      setEditingId(null);
      setEditPassword('');
      onShowToast('تم تحديث بيانات المشرف', 'تم حفظ التعديلات بنجاح.', 'check_circle');
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر التحديث',
        err instanceof Error ? err.message : 'تحقق من البيانات.',
        'error'
      );
    }
  };

  const handleToggleStatus = async (sup: SupervisorUser) => {
    const nextStatus = sup.status === 'active' ? 'disabled' : 'active';
    try {
      await updateSupervisorApi(authToken, sup.id, { status: nextStatus });
      onShowToast(
        nextStatus === 'active' ? 'تم تفعيل الحساب' : 'تم تعطيل الحساب',
        `حساب ${sup.fullName} الآن ${nextStatus === 'active' ? 'نشط' : 'معطّل'}.`,
        'admin_panel_settings'
      );
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر تغيير الحالة',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    }
  };

  const handleDeleteSupervisor = async (sup: SupervisorUser) => {
    try {
      await deleteSupervisorApi(authToken, sup.id);
      onShowToast('تم حذف المشرف', `تمت إزالة حساب ${sup.fullName}.`, 'delete');
      loadAll();
    } catch (err) {
      onShowToast(
        'تعذر الحذف',
        err instanceof Error ? err.message : 'حدث خطأ.',
        'error'
      );
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-space-lg">
      {/* Top Grid: Pending Requests + Manual Creation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Pending Join Requests */}
        <div className="lg:col-span-7 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">person_search</span>
                <span>طلبات الانضمام كمشرف جديد ({toArabicDigits(pendingRequests.length)})</span>
              </h2>
              <p className="text-xs text-on-surface-variant">
                مراجعة طلبات المتقدمين عبر بوابة الدخول وقبولهم مع تحديد اسم المستخدم وكلمة المرور.
              </p>
            </div>
            <button
              type="button"
              onClick={loadAll}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-low hover:bg-surface-container-high text-primary cursor-pointer"
            >
              تحديث
            </button>
          </div>

          {loading ? (
            <div className="text-xs text-on-surface-variant py-6 text-center">جاري التحميل...</div>
          ) : requests.length === 0 ? (
            <div className="text-xs text-on-surface-variant py-6 text-center bg-surface-container-low rounded-xl">
              لا توجد طلبات انضمام حتى الآن.
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto custom-scrollbar pr-1">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-primary">{req.fullName}</div>
                      <div className="text-xs text-on-surface-variant flex items-center gap-2 mt-0.5 tabular-nums">
                        <span>الهاتف: {req.phone}</span>
                        {req.assignedUsername && (
                          <span className="text-secondary font-semibold">
                            · اسم المستخدم: {req.assignedUsername}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg ${
                          req.status === 'pending'
                            ? 'bg-secondary-container text-on-secondary-fixed'
                            : req.status === 'approved'
                            ? 'bg-primary-fixed/40 text-primary'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {req.status === 'pending'
                          ? 'بانتظار المراجعة'
                          : req.status === 'approved'
                          ? 'مقبول'
                          : 'مرفوض'}
                      </span>

                      {req.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setApprovingReqId(approvingReqId === req.id ? null : req.id);
                              setApproveUsername('');
                              setApprovePassword('');
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary hover:bg-primary-container text-on-primary cursor-pointer"
                          >
                            قبول الطلب
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectRequest(req.id)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error-container text-on-error-container hover:bg-error hover:text-on-error cursor-pointer"
                          >
                            رفض
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {approvingReqId === req.id && (
                    <div className="bg-surface-container-lowest p-3 rounded-xl border border-primary/25 space-y-2.5">
                      <span className="text-xs font-bold text-primary block">
                        إنشاء حساب دخول للمشرف الجديد ({req.fullName}):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={approveUsername}
                          onChange={(e) => setApproveUsername(e.target.value)}
                          placeholder="اسم المستخدم للدخول"
                          className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                        <input
                          type="password"
                          value={approvePassword}
                          onChange={(e) => setApprovePassword(e.target.value)}
                          placeholder="كلمة المرور (٦ أحرف فأكثر)"
                          className="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setApprovingReqId(null)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-high text-on-surface cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApproveRequest(req.id)}
                          className="px-4 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                        >
                          اعتماد وإنشاء الحساب
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Manual Add Supervisor */}
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20">
          <h2 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2 mb-3">
            <span className="material-symbols-outlined text-secondary">person_add</span>
            <span>إضافة مشرف جديد يدوياً</span>
          </h2>

          <form onSubmit={handleCreateManual} className="space-y-3">
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">الاسم الكامل</label>
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="مثال: الشيخ أحمد بن عبد الله"
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">رقم الهاتف</label>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="05XXXXXXXX"
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">اسم المستخدم</label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="username"
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">كلمة المرور</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="٦ أحرف فأكثر"
                className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-primary hover:bg-primary-container text-on-primary py-2.5 rounded-xl font-bold text-sm shadow-sm cursor-pointer transition-colors"
            >
              إضافة المشرف الآن
            </button>
          </form>
        </div>
      </div>

      {/* Supervisors List */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-outline-variant/20 space-y-space-md">
        <h2 className="font-headline-sm text-lg font-bold text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-secondary">manage_accounts</span>
          <span>حسابات المشرفين ({toArabicDigits(supervisors.length)})</span>
        </h2>

        <div className="space-y-3">
          {supervisors.map((sup) => {
            const isSuperAdmin = sup.role === 'super_admin';
            const isEditing = editingId === sup.id;

            return (
              <div
                key={sup.id}
                className="bg-surface-container-low rounded-xl p-space-md border border-outline-variant/20 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm sm:text-base text-primary">
                        {sup.fullName}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          isSuperAdmin
                            ? 'bg-primary text-on-primary'
                            : 'bg-secondary-container text-on-secondary-fixed'
                        }`}
                      >
                        {isSuperAdmin ? 'المشرف العام' : 'مشرف'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          sup.status === 'active'
                            ? 'bg-primary-fixed/40 text-primary'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {sup.status === 'active' ? 'نشط' : 'معطّل'}
                      </span>
                    </div>
                    <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-3">
                      <span>اسم المستخدم: {sup.username}</span>
                      {sup.phone && <span className="tabular-nums">الهاتف: {sup.phone}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (isEditing ? setEditingId(null) : startEdit(sup))}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-lowest border border-outline-variant/40 text-primary hover:bg-surface-container-high cursor-pointer"
                    >
                      {isEditing ? 'إلغاء التعديل' : 'تعديل / تغيير كلمة المرور'}
                    </button>

                    {!isSuperAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(sup)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            sup.status === 'active'
                              ? 'bg-secondary-container text-on-secondary-fixed'
                              : 'bg-primary text-on-primary'
                          }`}
                        >
                          {sup.status === 'active' ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSupervisor(sup)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error-container text-on-error-container hover:bg-error hover:text-on-error cursor-pointer"
                        >
                          حذف
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="bg-surface-container-lowest p-space-md rounded-xl border border-primary/25 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-on-surface-variant block mb-1">
                          الاسم الكامل
                        </label>
                        <input
                          type="text"
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-on-surface-variant block mb-1">
                          الهاتف
                        </label>
                        <input
                          type="text"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-on-surface-variant block mb-1">
                          اسم المستخدم
                        </label>
                        <input
                          type="text"
                          value={editUsername}
                          disabled={isSuperAdmin}
                          onChange={(e) => setEditUsername(e.target.value)}
                          className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-on-surface-variant block mb-1">
                          كلمة مرور جديدة (اختياري)
                        </label>
                        <input
                          type="password"
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          placeholder="اتركه فارغاً للإبقاء"
                          className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(sup.id)}
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                      >
                        حفظ التعديلات
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

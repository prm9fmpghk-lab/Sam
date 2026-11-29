import { useState, useRef } from 'react';
import type { ViewRoute } from '../types';
import { PARTNER_LOGOS, toArabicDigits } from '../data/constants';
import { submitSupervisorJoinRequestApi } from '../utils/api';
import { ResilientImage } from './ResilientImage';

interface PortalViewProps {
  onNavigate: (route: ViewRoute) => void;
  onNavigateStudentSection: (section: 'curriculum' | 'training' | 'exams') => void;
  onOpenPreviewModal: () => void;
  onAdminLogin: (username: string, password: string) => Promise<void>;
  onShowToast: (title: string, description: string, icon?: string) => void;
  isAdminLoggedIn: boolean;
  chaptersCount: number;
  hadithsCount: number;
}

export function PortalView({
  onNavigate,
  onNavigateStudentSection,
  onOpenPreviewModal,
  onAdminLogin,
  onShowToast,
  isAdminLoggedIn,
  chaptersCount,
  hadithsCount,
}: PortalViewProps) {
  const [activeRoleTab, setActiveRoleTab] = useState<'student' | 'admin'>('student');
  const [highlightedCard, setHighlightedCard] = useState<'student' | 'admin' | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginState, setLoginState] = useState<'idle' | 'verifying' | 'verified'>('idle');
  const [loginError, setLoginError] = useState('');

  // Supervisor Join Request state
  const [adminCardMode, setAdminCardMode] = useState<'login' | 'join-request'>('login');
  const [joinFullName, setJoinFullName] = useState('');
  const [joinPhone, setJoinPhone] = useState('');
  const [joinSubmitting, setJoinSubmitting] = useState(false);
  const [joinSubmittedSuccess, setJoinSubmittedSuccess] = useState(false);

  const studentCardRef = useRef<HTMLDivElement>(null);
  const adminCardRef = useRef<HTMLDivElement>(null);

  const switchRoleFocus = (role: 'student' | 'admin') => {
    setActiveRoleTab(role);
    setHighlightedCard(role);
    const target = role === 'student' ? studentCardRef.current : adminCardRef.current;
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setHighlightedCard(null), 1200);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginState !== 'idle') return;
    if (!username.trim() || !password) {
      onShowToast('تنبيه', 'يرجى إدخال اسم المستخدم وكلمة المرور للمتابعة.', 'info');
      return;
    }

    setLoginError('');
    setLoginState('verifying');
    try {
      await onAdminLogin(username.trim(), password);
      setLoginState('verified');
      setPassword('');
      onShowToast(
        'تم التحقق والاعتماد',
        'مرحباً بكم في لوحة الإشراف والاعتماد العلمي.',
        'check_circle'
      );
      setTimeout(() => {
        setLoginState('idle');
        onNavigate('admin-dashboard');
      }, 450);
    } catch (err) {
      setLoginState('idle');
      const msg = err instanceof Error ? err.message : 'اسم المستخدم أو كلمة المرور غير صحيحة.';
      setLoginError(msg);
      onShowToast('تعذر تسجيل الدخول', msg, 'error');
    }
  };

  const handleJoinRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinSubmitting) return;
    if (!joinFullName.trim() || !joinPhone.trim()) {
      onShowToast('حقول مطلوبة', 'يرجى إدخال الاسم الكامل ورقم الهاتف.', 'info');
      return;
    }
    setJoinSubmitting(true);
    try {
      await submitSupervisorJoinRequestApi(joinFullName.trim(), joinPhone.trim());
      setJoinSubmittedSuccess(true);
      setJoinFullName('');
      setJoinPhone('');
      onShowToast(
        'تم إرسال الطلب بنجاح',
        'وصل طلب الانضمام إلى المشرف العام للمراجعة والاعتماد.',
        'mark_email_read'
      );
    } catch (err) {
      onShowToast(
        'تعذر إرسال الطلب',
        err instanceof Error ? err.message : 'حاول مرة أخرى.',
        'error'
      );
    } finally {
      setJoinSubmitting(false);
    }
  };

  const handleForgotPassword = () => {
    onShowToast(
      'استعادة بيانات الدخول',
      'يرجى التواصل مع المشرف العام لإعادة تعيين كلمة المرور من لوحة إدارة المشرفين.',
      'admin_panel_settings'
    );
  };

  return (
    <div className="flex flex-col w-full">
      <div className="w-full relative overflow-hidden py-space-xl lg:py-16 px-margin">
        {/* Soft Ambient Blurs */}
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-secondary-container/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none" />

        <div className="max-w-6xl mx-auto flex flex-col items-center relative z-10">
          {/* Institutional Sponsors Bar */}
          <div className="w-full max-w-2xl bg-surface-container-low rounded-xl px-space-lg py-space-md shadow-sm mb-space-xl flex flex-wrap items-center justify-around gap-space-md">
            <button
              type="button"
              onClick={() => onNavigate('institutional-partners')}
              className="flex items-center gap-space-sm group cursor-pointer"
            >
              <ResilientImage
                alt="مجموعة الرسوخ"
                className="w-12 h-12 object-contain rounded-lg p-1 bg-surface-container-lowest dark:bg-[#f5f1e8] shadow-sm transition-transform group-hover:scale-105"
                src={PARTNER_LOGOS.rusookh}
                fallbackText="الرسوخ"
              />
              <div className="flex flex-col text-right">
                <span className="font-label-md text-label-md text-primary font-bold">
                  مجموعة الرسوخ
                </span>
              </div>
            </button>

            <div className="h-8 w-px bg-outline-variant/30 hidden sm:block" />

            <button
              type="button"
              onClick={() => onNavigate('institutional-partners')}
              className="flex items-center gap-space-sm group cursor-pointer"
            >
              <ResilientImage
                alt="إثراء المعرفة بالمشعلية"
                className="w-14 h-10 object-contain rounded-lg p-1 bg-surface-container-lowest dark:bg-[#f5f1e8] shadow-sm transition-transform group-hover:scale-105"
                src={PARTNER_LOGOS.ithra}
                fallbackText="إثراء"
              />
              <div className="flex flex-col text-right">
                <span className="font-label-md text-label-md text-primary font-bold">
                  إثراء المعرفة بالمشعلية
                </span>
              </div>
            </button>

            <div className="h-8 w-px bg-outline-variant/30 hidden sm:block" />

            <button
              type="button"
              onClick={() => onNavigate('institutional-partners')}
              className="flex items-center gap-space-sm group cursor-pointer"
            >
              <ResilientImage
                alt="تأصيل"
                className="w-11 h-11 object-contain rounded-lg p-1 bg-surface-container-lowest dark:bg-[#f5f1e8] shadow-sm transition-transform group-hover:scale-105"
                src={PARTNER_LOGOS.taseel}
                fallbackText="تأصيل"
              />
              <div className="flex flex-col text-right">
                <span className="font-label-md text-label-md text-primary font-bold">
                  تأصيل
                </span>
              </div>
            </button>
          </div>

          {/* Scholarly Hero Introduction */}
          <div className="text-center max-w-3xl mb-space-xl">
            <div className="inline-flex items-center gap-space-xs bg-secondary-container/50 text-on-secondary-fixed px-space-md py-space-xs rounded-full shadow-sm mb-space-sm">
              <span className="material-symbols-outlined text-secondary text-base">
                auto_stories
              </span>
              <span className="font-label-md text-label-md font-semibold">
                بوابة الدخول الموحدة للمنظومة التفاعلية
              </span>
            </div>

            <h1 className="font-headline-xl text-3xl sm:text-[32px] lg:text-[36px] text-primary font-bold tracking-tight mb-space-sm leading-snug text-balance">
              مرحباً بكم في منظومة أحاديث العقيدة المعتمدة
            </h1>

            <p className="font-body-lg text-body-lg text-on-surface-variant max-w-2xl mx-auto leading-relaxed">
              منصة تأصيلية متخصصة لحفظ وضبط {toArabicDigits(hadithsCount)} حديثاً نبوياً مسنداً في أصول
              التوحيد والإيمان، بتلاوات متقنة، ونظام تسميع ذكي متطور.
            </p>

            {/* Quick Switch Indicator */}
            <div className="mt-space-lg flex justify-center items-center gap-space-sm">
              <div className="bg-surface-container-high p-1 rounded-xl flex items-center shadow-sm flex-wrap justify-center gap-1">
                <button
                  type="button"
                  onClick={() => switchRoleFocus('student')}
                  className={`px-space-md py-space-xs rounded-lg font-label-md text-label-md transition-all flex items-center gap-space-xs cursor-pointer whitespace-nowrap ${
                    activeRoleTab === 'student'
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">school</span>
                  <span>دخول الطالب والمستفيد</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchRoleFocus('admin')}
                  className={`px-space-md py-space-xs rounded-lg font-label-md text-label-md transition-all flex items-center gap-space-xs cursor-pointer whitespace-nowrap ${
                    activeRoleTab === 'admin'
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">admin_panel_settings</span>
                  <span>بوابة المعلمين والمشرفين</span>
                </button>
                <div className="h-5 w-px bg-outline-variant/30 mx-1 hidden sm:block" />
                <button
                  type="button"
                  onClick={onOpenPreviewModal}
                  title="تجربة فورية لواجهة الطالب والتسميع"
                  className="px-space-sm py-space-xs rounded-lg font-label-md text-label-md transition-all flex items-center gap-1 bg-secondary-container text-on-secondary-fixed hover:bg-secondary hover:text-on-secondary shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base">play_circle</span>
                  <span>تجربة فورية كطالب</span>
                </button>
              </div>
            </div>
          </div>

          {/* Dual Cards Bento Container */}
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-stretch">
            {/* Card 1: Fast Student Direct Entry */}
            <div
              ref={studentCardRef}
              id="student-portal-card"
              className={`lg:col-span-7 bg-surface-container-lowest rounded-xl p-space-xl shadow-xl flex flex-col justify-between relative overflow-hidden transition-all duration-300 ${
                highlightedCard === 'student' ? 'ring-2 ring-primary' : ''
              }`}
            >
              <div className="absolute top-0 right-0 w-full h-2 bg-gradient-to-l from-secondary via-secondary-container to-primary" />
              <div className="relative z-10">
                {/* Header */}
                <div className="flex items-center justify-between mb-space-lg gap-2">
                  <div className="flex items-center gap-space-sm">
                    <div className="w-14 h-14 rounded-xl bg-secondary-container flex items-center justify-center text-on-secondary-container shadow-md shrink-0">
                      <span className="material-symbols-outlined text-3xl">local_library</span>
                    </div>
                    <div>
                      <span className="font-label-sm text-label-sm text-secondary font-bold tracking-wider block">
                        دخول فوري مباشر
                      </span>
                      <h2 className="font-headline-lg text-2xl text-primary font-bold">
                        بوابة الطالب والمتعلّم
                      </h2>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center gap-1 bg-surface-container-low px-space-sm py-1 rounded-full text-secondary shrink-0">
                    <span className="material-symbols-outlined text-sm">lock_open_right</span>
                    <span className="font-label-sm text-label-sm font-semibold">
                      بدون كلمة مرور
                    </span>
                  </div>
                </div>

                <p className="font-body-md text-body-md text-on-surface-variant mb-space-lg leading-relaxed">
                  ابدأ رحلة الحفظ والمراجعة فوراً دون الحاجة لتسجيل حساب مسبق أو إدخال بيانات. استفد
                  من أدوات التحفيظ التفاعلية المصممة خصيصاً لطلبة العلم.
                </p>

                {/* Feature Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md mb-space-xl">
                  <button
                    type="button"
                    onClick={() => onNavigateStudentSection('curriculum')}
                    className="bg-surface-container-low hover:bg-surface-container p-space-md rounded-lg flex items-start gap-space-sm text-right transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary-container/60 flex items-center justify-center text-on-secondary-container shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-base">auto_stories</span>
                    </div>
                    <div>
                      <span className="font-headline-sm text-primary block text-base font-bold tabular-nums">
                        {toArabicDigits(hadithsCount)} حديثاً نبوياً
                      </span>
                      <span className="font-label-sm text-xs text-on-surface-variant leading-tight block mt-0.5">
                        مرتبة ومبوبة في أبواب العقيدة الإسلامية مع المتون المشكولة.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenPreviewModal}
                    className="bg-surface-container-low hover:bg-surface-container p-space-md rounded-lg flex items-start gap-space-sm text-right transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary-container/60 flex items-center justify-center text-on-secondary-container shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-base">mic</span>
                    </div>
                    <div>
                      <span className="font-headline-sm text-primary block text-base font-bold">
                        التسميع الصوتي الذكي
                      </span>
                      <span className="font-label-sm text-xs text-on-surface-variant leading-tight block mt-0.5">
                        تسميع فوري وتقييم دقيق لنطق الألفاظ وتماسك الحفظ.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateStudentSection('curriculum')}
                    className="bg-surface-container-low hover:bg-surface-container p-space-md rounded-lg flex items-start gap-space-sm text-right transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary-container/60 flex items-center justify-center text-on-secondary-container shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-base">record_voice_over</span>
                    </div>
                    <div>
                      <span className="font-headline-sm text-primary block text-base font-bold">
                        تلاوات المشايخ
                      </span>
                      <span className="font-label-sm text-xs text-on-surface-variant leading-tight block mt-0.5">
                        تسجيلات صوتية وقورة ومضبوطة مخارج الحروف بأعلى نقاء.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateStudentSection('training')}
                    className="bg-surface-container-low hover:bg-surface-container p-space-md rounded-lg flex items-start gap-space-sm text-right transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary-container/60 flex items-center justify-center text-on-secondary-container shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-base">fitness_center</span>
                    </div>
                    <div>
                      <span className="font-headline-sm text-primary block text-base font-bold">
                        التدريب التفاعلي الذكي
                      </span>
                      <span className="font-label-sm text-xs text-on-surface-variant leading-tight block mt-0.5">
                        أسئلة متجددة ومختارة ضمن نطاق الأحاديث الذي تحدده لترسيخ الحفظ والفهم.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateStudentSection('exams')}
                    className="sm:col-span-2 bg-surface-container-low hover:bg-surface-container p-space-md rounded-lg flex items-start gap-space-sm text-right transition-colors cursor-pointer border border-secondary/25"
                  >
                    <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-base">assignment</span>
                    </div>
                    <div>
                      <span className="font-headline-sm text-primary block text-base font-bold">
                        الاختبارات المعتمدة
                      </span>
                      <span className="font-label-sm text-xs text-on-surface-variant leading-tight block mt-0.5">
                        اختبارات دورية مجدولة بمؤقت زمني وحفظ تلقائي للإجابات لقياس الإتقان الشامل وإصدار الدرجات الرسمية.
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Fast Action CTA Button */}
              <div className="pt-space-md mt-auto">
                <button
                  type="button"
                  id="student-direct-btn"
                  onClick={() => onNavigate('curriculum-overview')}
                  className="w-full group bg-primary hover:bg-primary-container text-on-primary py-space-lg px-space-xl rounded-xl shadow-lg flex items-center justify-between transition-all transform active:scale-95 text-right cursor-pointer"
                >
                  <div className="flex items-center gap-space-md">
                    <div className="w-12 h-12 rounded-lg bg-white/15 flex items-center justify-center text-primary-fixed group-hover:scale-110 transition-transform shrink-0">
                      <span className="material-symbols-outlined text-2xl">arrow_forward</span>
                    </div>
                    <div className="text-right">
                      <span className="font-headline-sm text-base sm:text-lg block font-bold leading-tight">
                        الدخول المباشر إلى المنصة والبدء بالتعلّم
                      </span>
                      <span className="font-label-sm text-xs text-primary-fixed opacity-90 block mt-0.5">
                        تصفح فوري، استماع وتسميع بدون أي قيود
                      </span>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-2xl group-hover:-translate-x-2 transition-transform shrink-0">
                    play_arrow
                  </span>
                </button>

                <div className="mt-space-md flex flex-wrap items-center justify-center gap-space-md font-label-sm text-xs text-on-surface-variant">
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs text-secondary">verified</span>
                    متوافق مع الهواتف الذكية
                  </span>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={onOpenPreviewModal}
                    className="flex items-center gap-1 text-secondary font-semibold hover:underline cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-xs text-secondary">flash_on</span>
                    معاينة التسميع الفوري للحديث الأول
                  </button>
                </div>
              </div>
            </div>

            {/* Card 2: Teacher & Supervisor Login Portal */}
            <div
              ref={adminCardRef}
              id="admin-portal-card"
              className={`lg:col-span-5 bg-surface-container-lowest rounded-xl p-space-xl shadow-xl flex flex-col justify-between relative overflow-hidden transition-all duration-300 ${
                highlightedCard === 'admin' ? 'ring-2 ring-primary' : ''
              }`}
            >
              <div className="absolute top-0 right-0 w-full h-2 bg-primary-container" />
              <div>
                {/* Header */}
                <div className="flex items-center justify-between mb-space-lg gap-2">
                  <div className="flex items-center gap-space-sm">
                    <div className="w-14 h-14 rounded-xl bg-primary-container flex items-center justify-center text-primary-fixed shadow-md shrink-0">
                      <span className="material-symbols-outlined text-3xl">verified_user</span>
                    </div>
                    <div>
                      <span className="font-label-sm text-label-sm text-secondary font-bold tracking-wider block">
                        الإشراف والاعتماد
                      </span>
                      <h2 className="font-headline-lg text-2xl text-primary font-bold">
                        دخول المشرف / المعلم
                      </h2>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center gap-1 bg-surface-container-low px-space-sm py-1 rounded-full text-primary shrink-0">
                    <span className="material-symbols-outlined text-sm">shield</span>
                    <span className="font-label-sm text-label-sm font-semibold">صلاحيات رسمية</span>
                  </div>
                </div>

                <p className="font-body-md text-body-md text-on-surface-variant mb-space-lg leading-relaxed">
                  خاص بالمعلمين وأعضاء اللجنة العلمية لمتابعة سجلات الطلاب، مراجعة التسجيلات
                  الصوتية، وإصدار شهادات الإتقان المعتمدة.
                </p>

                {isAdminLoggedIn ? (
                  <div className="bg-surface-container-low rounded-xl p-space-lg text-center space-y-space-md border border-primary/20">
                    <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center mx-auto">
                      <span className="material-symbols-outlined text-2xl">verified</span>
                    </div>
                    <div>
                      <h3 className="font-headline-sm text-base font-bold text-primary">
                        جلسة الإشراف نشطة حالياً
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-1">
                        يمكنك الانتقال مباشرة إلى لوحة مراجعة التسميع وإدارة المناهج والاختبارات.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('admin-dashboard')}
                      className="w-full bg-primary hover:bg-primary-container text-on-primary font-semibold py-space-md px-space-lg rounded-xl shadow-md flex items-center justify-center gap-space-sm transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-xl">dashboard</span>
                      <span>فتح لوحة الإشراف والاعتماد</span>
                    </button>
                  </div>
                ) : adminCardMode === 'join-request' ? (
                  <div className="space-y-space-md bg-surface-container-low/70 rounded-xl p-space-md border border-outline-variant/30">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-headline-sm text-base font-bold text-primary">
                          طلب الانضمام كمشرف جديد
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          أدخل بياناتك لإرسال الطلب إلى المشرف العام للمراجعة والاعتماد.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAdminCardMode('login');
                          setJoinSubmittedSuccess(false);
                        }}
                        className="text-xs font-bold text-secondary hover:underline cursor-pointer shrink-0"
                      >
                        العودة لتسجيل الدخول
                      </button>
                    </div>

                    {joinSubmittedSuccess ? (
                      <div className="bg-surface-container-lowest rounded-xl p-space-md border border-primary/25 text-center space-y-2">
                        <span className="material-symbols-outlined text-3xl text-primary">
                          mark_email_read
                        </span>
                        <h4 className="text-sm font-bold text-primary">
                          تم إرسال طلب الانضمام بنجاح
                        </h4>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          تم رفع طلبك للمشرف العام. بعد قبول الطلب وتزويدك باسم المستخدم وكلمة المرور
                          يمكنك تسجيل الدخول من بوابة المشرفين.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminCardMode('login');
                            setJoinSubmittedSuccess(false);
                          }}
                          className="mt-2 px-4 py-2 rounded-lg text-xs font-bold bg-primary text-on-primary cursor-pointer"
                        >
                          العودة إلى بوابة الدخول
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleJoinRequestSubmit} className="space-y-space-md">
                        <div className="space-y-1">
                          <label
                            htmlFor="join-full-name"
                            className="font-label-md text-xs text-on-surface font-semibold block"
                          >
                            الاسم الكامل
                          </label>
                          <div className="relative flex items-center">
                            <span className="material-symbols-outlined absolute right-3 text-on-surface-variant text-lg pointer-events-none">
                              person
                            </span>
                            <input
                              id="join-full-name"
                              type="text"
                              required
                              value={joinFullName}
                              onChange={(e) => setJoinFullName(e.target.value)}
                              placeholder="أدخل الاسم الثلاثي كاملاً..."
                              className="w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg py-2.5 pr-10 pl-3 border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="join-phone"
                            className="font-label-md text-xs text-on-surface font-semibold block"
                          >
                            رقم الهاتف
                          </label>
                          <div className="relative flex items-center">
                            <span className="material-symbols-outlined absolute right-3 text-on-surface-variant text-lg pointer-events-none">
                              call
                            </span>
                            <input
                              id="join-phone"
                              type="tel"
                              required
                              dir="ltr"
                              value={joinPhone}
                              onChange={(e) => setJoinPhone(e.target.value)}
                              placeholder="05XXXXXXXX"
                              className="w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg py-2.5 pr-10 pl-3 border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-primary text-right"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={joinSubmitting}
                          className="w-full bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-semibold py-2.5 px-4 rounded-xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-lg">
                            {joinSubmitting ? 'sync' : 'send'}
                          </span>
                          <span>{joinSubmitting ? 'جاري إرسال الطلب...' : 'إرسال طلب الانضمام'}</span>
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <div className="space-y-space-md">
                    <form className="space-y-space-md" onSubmit={handleFormSubmit}>
                      {loginError && (
                        <div className="bg-error-container/70 text-on-error-container text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-2">
                          <span className="material-symbols-outlined text-base shrink-0">
                            error
                          </span>
                          <span>{loginError}</span>
                        </div>
                      )}

                      {/* Username */}
                      <div className="space-y-space-xs">
                        <label
                          className="font-label-md text-label-md text-on-surface font-semibold flex items-center justify-between"
                          htmlFor="username"
                        >
                          <span>اسم المستخدم</span>
                          <span className="font-label-sm text-xs text-on-surface-variant font-normal">
                            مطلوب
                          </span>
                        </label>
                        <div className="relative flex items-center">
                          <span className="material-symbols-outlined absolute right-space-md text-on-surface-variant text-xl pointer-events-none">
                            badge
                          </span>
                          <input
                            id="username"
                            type="text"
                            required
                            autoComplete="username"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="أدخل اسم المستخدم..."
                            className="w-full bg-surface-container-low text-on-surface font-body-md text-sm rounded-lg py-3 pr-11 pl-4 shadow-inner focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary transition-all"
                          />
                        </div>
                      </div>

                      {/* Password */}
                      <div className="space-y-space-xs">
                        <div className="flex items-center justify-between">
                          <label
                            className="font-label-md text-label-md text-on-surface font-semibold"
                            htmlFor="password"
                          >
                            كلمة المرور
                          </label>
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            className="font-label-sm text-xs text-secondary hover:underline cursor-pointer"
                          >
                            نسيت كلمة المرور؟
                          </button>
                        </div>
                        <div className="relative flex items-center">
                          <span className="material-symbols-outlined absolute right-space-md text-on-surface-variant text-xl pointer-events-none">
                            lock
                          </span>
                          <input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••••••"
                            className="w-full bg-surface-container-low text-on-surface font-body-md text-sm rounded-lg py-3 pr-11 pl-11 shadow-inner focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary transition-all"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            title="إظهار / إخفاء كلمة المرور"
                            className="absolute left-space-md text-on-surface-variant hover:text-on-surface p-1 rounded-md transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-lg">
                              {showPassword ? 'visibility_off' : 'visibility'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Submit Button */}
                      <div className="pt-space-xs">
                        <button
                          type="submit"
                          id="submit-btn"
                          disabled={loginState !== 'idle'}
                          className={`w-full font-headline-sm text-base font-semibold py-space-md px-space-lg rounded-xl shadow-md flex items-center justify-center gap-space-sm transition-all active:scale-95 cursor-pointer ${
                            loginState === 'verified'
                              ? 'bg-primary text-on-primary'
                              : 'bg-primary-container hover:bg-primary text-primary-fixed'
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined text-xl ${
                              loginState === 'verifying' ? 'animate-spin' : ''
                            }`}
                          >
                            {loginState === 'verifying'
                              ? 'sync'
                              : loginState === 'verified'
                              ? 'check_circle'
                              : 'login'}
                          </span>
                          <span>
                            {loginState === 'verifying'
                              ? 'جاري التحقق من الصلاحيات...'
                              : loginState === 'verified'
                              ? 'تم الاعتماد بنجاح'
                              : 'تسجيل الدخول إلى لوحة الإشراف'}
                          </span>
                        </button>
                      </div>
                    </form>

                    {/* Join Request Trigger */}
                    <div className="pt-2 border-t border-outline-variant/25">
                      <button
                        type="button"
                        onClick={() => {
                          setAdminCardMode('join-request');
                          setJoinSubmittedSuccess(false);
                        }}
                        className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-surface-container-low hover:bg-secondary-container text-primary hover:text-on-secondary-fixed border border-outline-variant/30 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-lg">person_add</span>
                        <span>طلب الانضمام كمشرف جديد</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Security Accreditation Footer note */}
              <div className="mt-space-lg pt-space-md bg-surface-container-low rounded-lg p-space-md flex items-center gap-space-sm text-right">
                <span className="material-symbols-outlined text-primary text-xl shrink-0">
                  policy
                </span>
                <div className="font-label-sm text-xs text-on-surface-variant leading-relaxed">
                  <span className="font-semibold text-on-surface">أمان البيانات والاعتماد: </span>
                  جميع صلاحيات المراجعة والتقييم خاضعة لمصادقة اللجنة العلمية بمجموعة الرسوخ
                  وإثراء المعرفة وتأصيل.
                </div>
              </div>
            </div>
          </div>

          {/* Additional Platform Metrics & Heritage Footnote */}
          <div className="w-full max-w-5xl mt-space-xl grid grid-cols-2 md:grid-cols-4 gap-space-md">
            <button
              type="button"
              onClick={() => onNavigate('curriculum-overview')}
              className="bg-surface-container-low hover:bg-surface-container rounded-xl p-space-md text-center shadow-sm transition-colors cursor-pointer"
            >
              <span className="font-headline-lg text-2xl text-primary font-bold block tabular-nums">
                {toArabicDigits(hadithsCount)}
              </span>
              <span className="font-label-sm text-xs text-secondary font-semibold">
                حديثاً مسنداً ومحققاً
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('curriculum-overview')}
              className="bg-surface-container-low hover:bg-surface-container rounded-xl p-space-md text-center shadow-sm transition-colors cursor-pointer"
            >
              <span className="font-headline-lg text-2xl text-primary font-bold block tabular-nums">
                {toArabicDigits(chaptersCount)}
              </span>
              <span className="font-label-sm text-xs text-secondary font-semibold">
                أبواب عقدية منهجية
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('curriculum-overview')}
              className="bg-surface-container-low hover:bg-surface-container rounded-xl p-space-md text-center shadow-sm transition-colors cursor-pointer"
            >
              <span className="font-headline-lg text-2xl text-primary font-bold block tabular-nums">
                ١٠٠٪
              </span>
              <span className="font-label-sm text-xs text-secondary font-semibold">
                ضبط بالتشكيل وتخريج السند
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPreviewModal}
              className="bg-surface-container-low hover:bg-surface-container rounded-xl p-space-md text-center shadow-sm transition-colors cursor-pointer"
            >
              <span className="font-headline-lg text-2xl text-primary font-bold block">مباشر</span>
              <span className="font-label-sm text-xs text-secondary font-semibold">
                تدريب وتسميع صوتي آلي
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

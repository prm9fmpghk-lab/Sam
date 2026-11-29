import { useState } from 'react';
import { PARTNER_LOGOS } from '../data/constants';
import type { ViewRoute } from '../types';
import { ResilientImage } from './ResilientImage';

interface PartnersViewProps {
  onNavigate: (route: ViewRoute) => void;
  onShowToast: (title: string, description: string, icon?: string) => void;
}

export function PartnersView({ onNavigate, onShowToast }: PartnersViewProps) {
  const [orgName, setOrgName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [message, setMessage] = useState('');

  const partners = [
    {
      name: 'مجموعة الرسوخ التعليمية',
      role: 'الإشراف العلمي والتربوي',
      logo: PARTNER_LOGOS.rusookh,
      fallback: 'الرسوخ',
      description:
        'تتولى الإشراف المنهجي على اختيار الأحاديث المسندة في أبواب العقيدة، وتدقيق الشروح المختصرة، واعتماد معايير الإتقان والتسميع.',
      highlights: ['لجنة علمية متخصصة في السنة والعقيدة', 'اعتماد نصوص المتون بالتشكيل الكامل'],
    },
    {
      name: 'إثراء المعرفة التعليمية بالمشعلية',
      role: 'التطوير والمبادرات الرقمية',
      logo: PARTNER_LOGOS.ithra,
      fallback: 'إثراء',
      description:
        'شريك التطوير التعليمي وبناء البيئة الرقمية التفاعلية، وتصميم مسارات التحفيظ الميسرة لطلبة العلم في الحلقات الحضورية وعن بُعد.',
      highlights: ['تطوير أدوات التسميع والتدريب الذكي', 'إدارة المبادرات المجتمعية والمسابقات'],
    },
    {
      name: 'مركز تأصيل للتعليم والتأهيل العلمي',
      role: 'الاعتماد والتأهيل والإجازات',
      logo: PARTNER_LOGOS.taseel,
      fallback: 'تأصيل',
      description:
        'يتولى تأهيل المعلمين والمشرفين، وإدارة اختبارات الإجازة النهائية، وتوثيق شهادات الإتقان وإتاحتها عبر بوابة التحقق.',
      highlights: ['توثيق الشهادات برموز تحقق مرجعية', 'تأهيل المشرفين وإدارة حلقات الإقراء'],
    },
  ];

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !contactEmail.trim()) return;
    setOrgName('');
    setContactEmail('');
    setMessage('');
    onShowToast(
      'تم استلام طلب الشراكة',
      'سيتواصل معكم منسق الشراكات المؤسسية في مجموعة الرسوخ خلال يومي عمل.',
      'mark_email_read'
    );
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-margin py-space-xl space-y-space-xl">
      {/* Intro */}
      <div className="text-center max-w-3xl mx-auto space-y-space-sm">
        <span className="inline-block text-xs font-bold text-secondary">
          الشراكة العلمية والتكامل المؤسسي
        </span>
        <h1 className="font-headline-xl text-3xl sm:text-4xl font-bold text-primary">
          الجهات الراعية واللجنة العلمية المشرفة
        </h1>
        <p className="text-base text-on-surface-variant leading-relaxed">
          تُدار منصة أحاديث العقيدة المعتمدة بتكامل علمي وتقني بين ثلاث مؤسسات متخصصة لضمان
          أصالة المحتوى وجودة المخرجات التعليمية.
        </p>
      </div>

      {/* Three Partner Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-space-lg">
        {partners.map((partner) => (
          <div
            key={partner.name}
            className="bg-surface-container-lowest rounded-2xl p-space-xl shadow-md border border-outline-variant/20 flex flex-col justify-between space-y-space-md"
          >
            <div className="space-y-space-md">
              <div className="flex items-center gap-space-md">
                <ResilientImage
                  src={partner.logo}
                  alt={partner.name}
                  fallbackText={partner.fallback}
                  className="w-16 h-16 object-contain rounded-xl p-1.5 bg-surface-container-low dark:bg-[#f5f1e8] border border-outline-variant/20 shrink-0"
                />
                <div>
                  <span className="text-xs font-bold text-secondary block">{partner.role}</span>
                  <h2 className="font-headline-sm text-lg font-bold text-primary leading-snug">
                    {partner.name}
                  </h2>
                </div>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {partner.description}
              </p>
            </div>

            <div className="pt-space-sm border-t border-outline-variant/20 space-y-1.5">
              {partner.highlights.map((hl) => (
                <div key={hl} className="flex items-center gap-2 text-xs text-primary font-medium">
                  <span className="material-symbols-outlined text-sm text-secondary">verified</span>
                  <span>{hl}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Methodology & Partnership Inquiry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-stretch">
        <div className="lg:col-span-6 bg-surface-container-low rounded-2xl p-space-xl border border-outline-variant/20 space-y-space-md">
          <h2 className="font-headline-lg text-2xl font-bold text-primary">
            منهجية الضبط العلمي والتحكيم
          </h2>
          <div className="space-y-space-md text-sm text-on-surface-variant">
            <div className="flex items-start gap-3">
              <span className="font-bold text-primary tabular-nums">٠١.</span>
              <div>
                <span className="font-bold text-primary block">الاعتماد على الصحيحين والسنن</span>
                انتقاء الأحاديث من صحيح البخاري ومسلم والسنن المعتمدة مع توثيق أرقام الأحاديث.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-bold text-primary tabular-nums">٠٢.</span>
              <div>
                <span className="font-bold text-primary block">الضبط الكامل بالشكل</span>
                مراجعة التشكيل الحرفي لكل متن لتفادي اللحن وتسهيل الحفظ الصحيح.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-bold text-primary tabular-nums">٠٣.</span>
              <div>
                <span className="font-bold text-primary block">ربط الحفظ بالفهم العقدي</span>
                تذييل كل حديث بفائدة عقدية مركزة تربط النص بأصول التوحيد والإيمان.
              </div>
            </div>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('curriculum-overview')}
              className="bg-primary hover:bg-primary-container text-on-primary px-space-lg py-space-xs rounded-lg text-sm font-semibold cursor-pointer transition-colors"
            >
              استعراض المنهج والمسارات
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 bg-surface-container-lowest rounded-2xl p-space-xl shadow-sm border border-outline-variant/20">
          <h2 className="font-headline-lg text-2xl font-bold text-primary mb-2">
            طلب اعتماد حلقة أو شراكة تعليمية
          </h2>
          <p className="text-sm text-on-surface-variant mb-space-md">
            للمدارس والحلقات والمراكز القرآنية الراغبة في الانضمام للمنظومة.
          </p>
          <form onSubmit={handleInquirySubmit} className="space-y-3">
            <input
              type="text"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="اسم الجهة أو الحلقة التعليمية"
              className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <input
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="البريد الإلكتروني الرسمي"
              className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="عدد الطلاب المتوقع ومجال التعاون..."
              className="w-full bg-surface-container-low rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              type="submit"
              className="w-full bg-primary-container hover:bg-primary text-primary-fixed font-semibold py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              إرسال طلب الانضمام
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

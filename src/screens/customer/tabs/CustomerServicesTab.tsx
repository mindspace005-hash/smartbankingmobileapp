import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import {
  Home,
  HandCoins,
  Landmark,
  FileText,
  X,
  Send,
  Clock,
  ShieldCheck,
  UserCheck,
  FileDown,
  Printer,
  Calculator,
} from 'lucide-react-native';
import { useAuth } from '../../../context/AuthContext';
import { useThemeColors } from '../../../context/ThemeContext';
import { useToast } from '../../../components/ui/ToastProvider';
import { StatusPill } from '../../../components/ui/StatusPill';
import { SectionHeader } from '../../../components/ui/AppCard';
import {
  CustomerServiceRequest,
  CustomerServiceRequestType,
  LoanApplicationData,
} from '../../../types';
import { RADIUS, TABULAR_NUMS } from '../../../theme/tokens';
import { triggerLightHaptic, triggerSuccessHaptic, triggerErrorHaptic } from '../../../utils/haptics';
import {
  inferLoanCalculationMethod,
  getLoanMethodShortTag,
  getLoanMethodLabelMr,
  calculateLoanByScheme,
} from '../../../utils/loanCalculator';
import {
  PdfExportAction,
  parseStructuredSubtitle,
  exportLoanApplicationPdf,
} from '../../../utils/statementPdf';
import { useCustomerDashboard } from '../CustomerDashboardContext';

const LOAN_PURPOSE_PRESETS = [
  'व्यवसाय वाढ',
  'शेती / शेतीपूरक',
  'घर बांधकाम / दुरुस्ती',
  'शिक्षण / वैद्यकीय',
  'वाहन खरेदी',
  'वैयक्तिक गरज',
];

const OCCUPATION_PRESETS = [
  'व्यवसाय / दुकान',
  'शेती',
  'नोकरी (पगारदार)',
  'स्वयंरोजगार',
  'इतर',
];

const SECURITY_PRESETS = [
  'ठेव तारण (FD/RD)',
  'सुवर्ण तारण (Gold)',
  'जामीनदार (Guarantor)',
  'वाहन / मालमत्ता',
  'विनातारण',
];

const LOAN_TENURE_OPTIONS = [6, 12, 24, 36, 48, 60];
const LOAN_QUICK_AMOUNTS = [25000, 50000, 100000, 200000, 500000];

const parseRateNumber = (rateStr?: string): number => {
  const m = String(rateStr || '').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 12;
};

const inferDefaultSecurity = (schemeName: string): string => {
  const lower = String(schemeName || '').toLowerCase();
  if (lower.includes('ठेव') || lower.includes('fd') || lower.includes('deposit') || lower.includes('rd')) {
    return 'ठेव तारण (FD/RD)';
  }
  if (lower.includes('सुवर्ण') || lower.includes('सोन') || lower.includes('gold')) {
    return 'सुवर्ण तारण (Gold)';
  }
  if (lower.includes('वाहन') || lower.includes('vehicle') || lower.includes('गृह') || lower.includes('home') || lower.includes('मालमत्ता')) {
    return 'वाहन / मालमत्ता';
  }
  return 'जामीनदार (Guarantor)';
};

export const CustomerServicesTab: React.FC = () => {
  const { isDemoMode, submitCustomerServiceRequest } = useAuth();
  const { colors } = useThemeColors();
  const { showToast } = useToast();
  const {
    data,
    refreshing,
    reloadData,
    serviceModalPrefill,
    clearServiceModalPrefill,
  } = useCustomerDashboard();

  const [activeType, setActiveType] = useState<CustomerServiceRequestType | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [slotInput, setSlotInput] = useState('सकाळ (९ ते १२)');
  const [notesInput, setNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Dedicated Structured Loan Application Fields
  const [loanTenureMonths, setLoanTenureMonths] = useState<number>(24);
  const [loanPurpose, setLoanPurpose] = useState<string>('व्यवसाय वाढ');
  const [occupation, setOccupation] = useState<string>('व्यवसाय / दुकान');
  const [monthlyIncome, setMonthlyIncome] = useState<string>('');
  const [securityType, setSecurityType] = useState<string>('ठेव तारण (FD/RD)');
  const [collateralDetail, setCollateralDetail] = useState<string>('');
  const [guarantorName, setGuarantorName] = useState<string>('');
  const [guarantorMobile, setGuarantorMobile] = useState<string>('');
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);

  const loanRateItems = useMemo(
    () => (data?.interestRates || []).filter((r) => r.category === 'LOAN' && r.tenureOrScheme?.trim()),
    [data?.interestRates]
  );

  const liveLoanSchemes = useMemo(
    () => Array.from(new Set(loanRateItems.map((r) => r.tenureOrScheme.trim()))),
    [loanRateItems]
  );

  const liveDepositSchemes = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.interestRates || [])
            .filter(
              (r) =>
                (r.category === 'FD' || r.category === 'RD' || r.category === 'PIGMY') &&
                r.tenureOrScheme?.trim()
            )
            .map((r) => r.tenureOrScheme.trim())
        )
      ),
    [data?.interestRates]
  );

  const depositCollateralOptions = useMemo(() => {
    const fds = data?.accounts.fdAccounts || [];
    const rds = data?.accounts.rdAccounts || [];
    return [...fds, ...rds];
  }, [data?.accounts.fdAccounts, data?.accounts.rdAccounts]);

  const selectedLoanRateItem = useMemo(
    () => loanRateItems.find((r) => r.tenureOrScheme.trim() === selectedOption) || null,
    [loanRateItems, selectedOption]
  );

  const loanCalculationPreview = useMemo(() => {
    if (activeType !== 'LOAN_APPLY') return null;
    const principal = parseFloat(amountInput) || 0;
    if (principal <= 0) return null;
    const rate = selectedLoanRateItem ? parseRateNumber(selectedLoanRateItem.generalRate) : 12;
    const method = inferLoanCalculationMethod(
      selectedOption,
      selectedLoanRateItem?.calculationMethod,
      loanTenureMonths
    );
    const calc = calculateLoanByScheme({
      principal,
      annualRate: rate,
      months: loanTenureMonths,
      method,
    });
    return { rate, method, calc };
  }, [activeType, amountInput, selectedLoanRateItem, selectedOption, loanTenureMonths]);

  const handleSelectLoanScheme = (scheme: string) => {
    setSelectedOption(scheme);
    const inferredSec = inferDefaultSecurity(scheme);
    setSecurityType(inferredSec);
    if (inferredSec === 'ठेव तारण (FD/RD)' && depositCollateralOptions.length > 0 && !collateralDetail) {
      const firstDep = depositCollateralOptions[0];
      const cleanAcc = String(firstDep.accountNo || '').replace(/\s+/g, ' ').trim();
      setCollateralDetail(`${firstDep.productType} क्र. ${cleanAcc} (₹${Math.round(firstDep.balance).toLocaleString('en-IN')})`);
    }
  };

  const openModalFor = (
    type: CustomerServiceRequestType,
    prefill?: { title?: string; amount?: string; subtitle?: string }
  ) => {
    setActiveType(type);
    setNotesInput(prefill?.subtitle || '');
    if (type === 'DOORSTEP_PICKUP') {
      setSelectedOption(prefill?.title || 'दैनिक पिग्मी ठेव');
      setAmountInput(prefill?.amount || '500');
      setSlotInput('सकाळ (९ ते १२)');
      setTitleInput('');
    } else if (type === 'LOAN_APPLY') {
      const defaultScheme = prefill?.title || liveLoanSchemes[0] || 'सुवर्ण तारण कर्ज';
      setSelectedOption(defaultScheme);
      setAmountInput(prefill?.amount || '100000');
      setLoanTenureMonths(24);
      setLoanPurpose('व्यवसाय वाढ');
      setOccupation('व्यवसाय / दुकान');
      setMonthlyIncome('');
      const defSec = inferDefaultSecurity(defaultScheme);
      setSecurityType(defSec);
      if (defSec === 'ठेव तारण (FD/RD)' && depositCollateralOptions.length > 0) {
        const firstDep = depositCollateralOptions[0];
        const cleanAcc = String(firstDep.accountNo || '').replace(/\s+/g, ' ').trim();
        setCollateralDetail(`${firstDep.productType} क्र. ${cleanAcc} (₹${Math.round(firstDep.balance).toLocaleString('en-IN')})`);
      } else {
        setCollateralDetail('');
      }
      setGuarantorName('');
      setGuarantorMobile('');
      setTitleInput('');
    } else if (type === 'DEPOSIT_OPEN') {
      setSelectedOption(prefill?.title || liveDepositSchemes[0] || 'मुदत ठेव (FD)');
      setAmountInput(prefill?.amount || '50000');
      setSlotInput('२४ महिने');
      setTitleInput('');
    } else if (type === 'CERTIFICATE') {
      setSelectedOption(prefill?.title || 'वार्षिक व्याज प्रमाणपत्र');
      setAmountInput('');
      setTitleInput('');
    } else {
      setSelectedOption('खाते / व्यवहार मदत');
      setAmountInput('');
      setTitleInput(prefill?.title || '');
    }
  };

  useEffect(() => {
    if (serviceModalPrefill) {
      openModalFor(serviceModalPrefill.type, serviceModalPrefill);
      clearServiceModalPrefill();
    }
  }, [serviceModalPrefill, clearServiceModalPrefill]);

  const handleExportRequestPdf = async (req: CustomerServiceRequest, action: PdfExportAction) => {
    const busyKey = `${req.id}_${action}`;
    if (pdfBusyKey) return;
    triggerLightHaptic();
    setPdfBusyKey(busyKey);
    try {
      const details =
        Array.isArray(req.details) && req.details.length > 0
          ? req.details
          : parseStructuredSubtitle(req.subtitle);
      const fallbackDetails =
        details.length > 0
          ? details
          : [
              { label: 'तपशील', value: req.subtitle || '-' },
              ...(req.preferredSlot ? [{ label: 'कालावधी', value: req.preferredSlot }] : []),
            ];

      await exportLoanApplicationPdf(
        {
          referenceNo: req.referenceNo,
          createdAt: req.createdAt,
          status: req.status,
          title: req.title,
          amount: req.amount,
          customerName: req.loanApplication?.customerName || data?.summary.customerName || 'खातेदार',
          cifNo: req.loanApplication?.cifNo || data?.summary.cifNo,
          memberNo: req.loanApplication?.memberNo || data?.shareAccount?.memberNo,
          mobileNo: req.loanApplication?.mobileNo || data?.summary.mobileNo,
          branchName: req.loanApplication?.branchName || data?.summary.branchName,
          details: fallbackDetails,
        },
        action
      );
      triggerSuccessHaptic();
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'कर्ज अर्ज PDF तयार करताना अडचण आली.', 'error', 'PDF त्रुटी');
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleSubmit = async () => {
    if (!activeType) return;
    const numericAmt = parseFloat(amountInput) || undefined;
    if ((activeType === 'LOAN_APPLY' || activeType === 'DEPOSIT_OPEN') && (!numericAmt || numericAmt <= 0)) {
      triggerErrorHaptic();
      showToast('कृपया वैध रक्कम प्रविष्ट करा.', 'warning');
      return;
    }

    if (activeType === 'LOAN_APPLY') {
      if (!loanPurpose.trim()) {
        triggerErrorHaptic();
        showToast('कृपया कर्जाचा उद्देश प्रविष्ट करा.', 'warning');
        return;
      }
      if (securityType === 'जामीनदार (Guarantor)' && !guarantorName.trim()) {
        triggerErrorHaptic();
        showToast('जामीनदार निवडल्यामुळे कृपया जामीनदाराचे नाव प्रविष्ट करा.', 'warning');
        return;
      }
      if (guarantorMobile.trim() && !/^\d{10}$/.test(guarantorMobile.trim())) {
        triggerErrorHaptic();
        showToast('जामीनदार मोबाईल क्रमांक १० अंकी असावा.', 'warning');
        return;
      }
    }

    setSubmitting(true);
    try {
      let reqTitle = selectedOption || titleInput.trim() || 'ग्राहक सेवा विनंती';
      let reqSub = notesInput.trim();
      let preferredSlotVal = slotInput;
      let details: { label: string; value: string }[] | undefined;
      let loanAppPayload: LoanApplicationData | undefined;

      if (activeType === 'DOORSTEP_PICKUP') {
        reqTitle = `एजंट घरी बोलवा — ${selectedOption}`;
        reqSub = `वेळ: ${slotInput}${numericAmt ? ` • अंदाजे ₹${numericAmt.toLocaleString('en-IN')}` : ''}`;
      } else if (activeType === 'LOAN_APPLY') {
        const rate = loanCalculationPreview?.rate ?? 12;
        const method = loanCalculationPreview?.method ?? inferLoanCalculationMethod(selectedOption, undefined, loanTenureMonths);
        const estInstallment = loanCalculationPreview?.calc.primaryValue ?? 0;
        const estTotalPayable = loanCalculationPreview?.calc.totalPayable ?? 0;
        const incomeNum = parseFloat(monthlyIncome) || undefined;
        const tenureLabel = `${loanTenureMonths} महिने`;
        preferredSlotVal = tenureLabel;

        const secDisplay = collateralDetail.trim()
          ? `${securityType} (${collateralDetail.trim()})`
          : securityType;
        const guarDisplay = guarantorName.trim()
          ? `${guarantorName.trim()}${guarantorMobile.trim() ? ` (${guarantorMobile.trim()})` : ''}`
          : '';

        reqTitle = `नवीन कर्ज अर्ज — ${selectedOption}`;

        // Clean pipe-delimited structured format so Smart Banking Web Software & Manager App display all fields clearly
        const subParts: string[] = [
          `योजना: ${selectedOption}`,
          `कालावधी: ${tenureLabel}`,
          `व्याजदर: ${rate}%`,
          ...(estInstallment > 0
            ? [
                `${method === 'BULLET' ? 'अंदाजित देय' : 'अंदाजित EMI'}: ₹${Math.round(estInstallment).toLocaleString('en-IN')}`,
              ]
            : []),
          `उद्देश: ${loanPurpose.trim()}`,
          `व्यवसाय: ${occupation}${incomeNum ? ` (₹${Math.round(incomeNum).toLocaleString('en-IN')}/महिना)` : ''}`,
          `तारण: ${secDisplay}`,
          ...(guarDisplay ? [`जामीनदार: ${guarDisplay}`] : []),
          ...(notesInput.trim() ? [`शेरा: ${notesInput.trim()}`] : []),
        ];
        reqSub = subParts.join(' | ');

        details = [
          { label: 'कर्ज योजना', value: selectedOption },
          { label: 'व्याज गणना पद्धत', value: getLoanMethodLabelMr(method) },
          { label: 'मागितलेली रक्कम', value: `₹${Math.round(numericAmt || 0).toLocaleString('en-IN')}` },
          { label: 'कालावधी (Tenure)', value: tenureLabel },
          { label: 'व्याजदर (अंदाजित)', value: `${rate}% वार्षिक` },
          ...(estInstallment > 0
            ? [
                {
                  label: method === 'BULLET' ? 'मुदतअंती अंदाजित देय' : 'अंदाजित मासिक हप्ता',
                  value: `₹${Math.round(estInstallment).toLocaleString('en-IN')}`,
                },
              ]
            : []),
          { label: 'कर्जाचा उद्देश', value: loanPurpose.trim() },
          {
            label: 'व्यवसाय व उत्पन्न',
            value: `${occupation}${incomeNum ? ` • ₹${Math.round(incomeNum).toLocaleString('en-IN')}/महिना` : ''}`,
          },
          { label: 'तारण / हमी प्रकार', value: secDisplay },
          ...(guarDisplay ? [{ label: 'जामीनदार तपशील', value: guarDisplay }] : []),
          { label: 'अतिरिक्त शेरा', value: notesInput.trim() || 'खातेदार मोबाईल अ‍ॅपवरून अधिकृत अर्ज' },
        ];

        loanAppPayload = {
          schemeName: selectedOption,
          interestRate: rate,
          calculationMethod: method,
          requestedAmount: Math.round(numericAmt || 0),
          tenureMonths: loanTenureMonths,
          estimatedInstallment: estInstallment > 0 ? Math.round(estInstallment) : undefined,
          estimatedTotalPayable: estTotalPayable > 0 ? Math.round(estTotalPayable) : undefined,
          repaymentFrequency: method === 'BULLET' ? 'BULLET' : method === 'DAILY_REDUCING' ? 'DAILY' : 'MONTHLY',
          purpose: loanPurpose.trim(),
          occupation,
          monthlyIncome: incomeNum ? Math.round(incomeNum) : undefined,
          securityType,
          collateralDetail: collateralDetail.trim() || undefined,
          guarantorName: guarantorName.trim() || undefined,
          guarantorMobile: guarantorMobile.trim() || undefined,
          remarks: notesInput.trim() || undefined,
          customerName: data?.summary.customerName,
          cifNo: data?.summary.cifNo,
          memberNo: data?.shareAccount?.memberNo,
          mobileNo: data?.summary.mobileNo,
          branchName: data?.summary.branchName,
        };
      } else if (activeType === 'DEPOSIT_OPEN') {
        reqTitle = `नवीन ${selectedOption} विनंती`;
        reqSub = `कालावधी: ${slotInput} • रक्कम: ₹${(numericAmt || 0).toLocaleString('en-IN')}`;
        details = [
          { label: 'ठेव योजना', value: selectedOption },
          { label: 'ठेव रक्कम', value: `₹${(numericAmt || 0).toLocaleString('en-IN')}` },
          { label: 'कालावधी', value: slotInput },
          { label: 'शेरा', value: notesInput.trim() || 'नवीन ठेव खाते विनंती' },
        ];
      } else if (activeType === 'CERTIFICATE') {
        reqTitle = selectedOption;
        reqSub = notesInput.trim() || 'शाखेकडून डिजिटल / प्रिंट प्रत विनंती';
      } else {
        reqTitle = titleInput.trim() || selectedOption;
        reqSub = notesInput.trim() || 'ग्राहक तक्रार / मदत विनंती';
      }

      const created = await submitCustomerServiceRequest({
        type: activeType,
        title: reqTitle,
        subtitle: reqSub,
        amount: numericAmt,
        preferredSlot: preferredSlotVal,
        details,
        loanApplication: loanAppPayload,
      });

      triggerSuccessHaptic();
      showToast(
        activeType === 'LOAN_APPLY'
          ? `कर्ज अर्ज क्र. ${created.referenceNo} संपूर्ण तपशीलासह मंजुरीसाठी पाठवला!`
          : activeType === 'DEPOSIT_OPEN'
          ? `अर्ज क्र. ${created.referenceNo} मॅनेजर मंजुरीसाठी पाठवला!`
          : `विनंती क्र. ${created.referenceNo} यशस्वीरीत्या नोंदवली!`,
        'success',
        'अर्ज सादर झाला'
      );
      setActiveType(null);
      if (!isDemoMode) {
        await reloadData();
      }
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'विनंती पाठवताना त्रुटी आली.', 'error', 'सर्व्हर त्रुटी');
    } finally {
      setSubmitting(false);
    }
  };

  const serviceCards: {
    type: CustomerServiceRequestType;
    title: string;
    desc: string;
    bg: string;
    icon: React.ReactNode;
  }[] = [
    {
      type: 'DOORSTEP_PICKUP',
      title: 'एजंटला घरी बोलवा',
      desc: 'पिग्मी, RD किंवा कर्ज हप्ता वसुलीसाठी एजंटची वेळ बुक करा',
      bg: '#DCFCE7',
      icon: <Home size={20} color="#047857" />,
    },
    {
      type: 'LOAN_APPLY',
      title: 'नवीन कर्ज अर्ज',
      desc: 'योजना, उद्देश, उत्पन्न, तारण व जामीनदार तपशीलासह अधिकृत अर्ज',
      bg: '#FEF3C7',
      icon: <HandCoins size={20} color="#B45309" />,
    },
    {
      type: 'DEPOSIT_OPEN',
      title: 'नवीन FD / RD खाते',
      desc: 'उच्च व्याजदराची मुदत ठेव किंवा आवर्ती ठेव सुरू करण्याची विनंती',
      bg: colors.infoBg,
      icon: <Landmark size={20} color={colors.primaryDark} />,
    },
    {
      type: 'CERTIFICATE',
      title: 'प्रमाणपत्र व सेवा',
      desc: 'व्याज प्रमाणपत्र, पासबुक प्रिंट, स्टेटमेंट किंवा KYC अपडेट',
      bg: '#EDE9FE',
      icon: <FileText size={20} color="#6D28D9" />,
    },
  ];

  const requests = data?.serviceRequests || [];

  const getOptionPresets = (): string[] => {
    if (activeType === 'DOORSTEP_PICKUP') return ['दैनिक पिग्मी ठेव', 'मासिक RD हप्ता', 'कर्ज EMI हप्ता', 'बचत ठेव'];
    if (activeType === 'LOAN_APPLY') {
      return liveLoanSchemes.length > 0
        ? liveLoanSchemes
        : ['ठेव तारण कर्ज', 'सुवर्ण तारण कर्ज', 'व्यवसाय कर्ज', 'वाहन कर्ज', 'वैयक्तिक कर्ज'];
    }
    if (activeType === 'DEPOSIT_OPEN') {
      return liveDepositSchemes.length > 0
        ? liveDepositSchemes
        : ['मुदत ठेव (FD)', 'आवर्ती ठेव (RD)', 'दामदुप्पट FD', 'नवीन पिग्मी'];
    }
    if (activeType === 'CERTIFICATE') return ['वार्षिक व्याज प्रमाणपत्र', 'नवीन पासबुक प्रिंट', 'खाते स्टेटमेंट (PDF)', 'पत्ता / मोबाईल बदल'];
    return ['व्यवहार चौकशी', 'व्याज संबंधित', 'अ‍ॅप तांत्रिक मदत'];
  };

  const getSlotPresets = (): string[] => {
    if (activeType === 'DOORSTEP_PICKUP') return ['सकाळ (९ ते १२)', 'दुपार (१२ ते ४)', 'संध्याकाळ (४ ते ७)'];
    return ['१२ महिने', '२४ महिने', '३६ महिने', '६० महिने'];
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reloadData} />}
        showsVerticalScrollIndicator={false}
      >
        <SectionHeader title="ऑनलाइन खातेदार सेवा (Self-Service)" />
        <View style={styles.cardsGrid}>
          {serviceCards.map((s) => (
            <TouchableOpacity
              key={s.type}
              style={[styles.serviceCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => {
                triggerLightHaptic();
                openModalFor(s.type);
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.iconBox, { backgroundColor: s.bg }]}>{s.icon}</View>
              <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text, marginTop: 8 }}>{s.title}</Text>
              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 3, lineHeight: 15 }}>{s.desc}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <SectionHeader title={`माझ्या अर्जांची स्थिती (${requests.length})`} />
        {requests.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={{ fontSize: 13, color: colors.textMuted, fontWeight: '600' }}>
              अजून कोणतीही विनंती पाठवलेली नाही.
            </Text>
          </View>
        ) : (
          requests.map((req) => {
            const isLoanReq = req.type === 'LOAN_APPLY';
            const parsedMeta = isLoanReq
              ? Array.isArray(req.details) && req.details.length > 0
                ? req.details
                : parseStructuredSubtitle(req.subtitle)
              : [];

            return (
              <View
                key={req.id}
                style={[styles.reqCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.reqTopRow}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.primary }}>{req.referenceNo}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Clock size={10} color={colors.textMuted} />
                        <Text style={{ fontSize: 10.5, color: colors.textMuted }}>{req.createdAt}</Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>{req.title}</Text>
                    {parsedMeta.length === 0 && (
                      <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>{req.subtitle}</Text>
                    )}
                    {req.assignedAgentName ? (
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primaryDark, marginTop: 3 }}>
                        नेमलेले एजंट: {req.assignedAgentName}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <StatusPill
                      label={
                        req.status === 'APPROVED'
                          ? 'मंजूर'
                          : req.status === 'COMPLETED'
                          ? 'पूर्ण'
                          : req.status === 'ASSIGNED'
                          ? 'एजंटकडे पाठवले'
                          : req.status === 'REJECTED'
                          ? 'नाकारले'
                          : 'प्रलंबित'
                      }
                      tone={
                        req.status === 'APPROVED' || req.status === 'COMPLETED'
                          ? 'success'
                          : req.status === 'ASSIGNED'
                          ? 'primary'
                          : req.status === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                      }
                    />
                    {req.amount ? (
                      <Text style={[TABULAR_NUMS, { fontSize: 13, fontWeight: '900', color: colors.primaryDark }]}>
                        ₹{req.amount.toLocaleString('en-IN')}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* Structured Loan Application Details Grid */}
                {parsedMeta.length > 0 && (
                  <View style={[styles.reqMetaGrid, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    {parsedMeta.slice(0, 6).map((m, i) => (
                      <View key={`${req.id}_m_${i}`} style={styles.reqMetaCell}>
                        <Text style={{ fontSize: 9.8, color: colors.textMuted, fontWeight: '600' }}>{m.label}</Text>
                        <Text style={{ fontSize: 11.2, color: colors.text, fontWeight: '700', marginTop: 1 }} numberOfLines={2}>
                          {m.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Official Loan Application Form PDF Actions */}
                {isLoanReq && (
                  <View style={styles.reqPdfRow}>
                    <TouchableOpacity
                      style={[styles.reqPdfBtn, { backgroundColor: colors.infoBg, borderColor: colors.border }]}
                      onPress={() => handleExportRequestPdf(req, 'SHARE')}
                      disabled={!!pdfBusyKey}
                    >
                      {pdfBusyKey === `${req.id}_SHARE` ? (
                        <ActivityIndicator size="small" color={colors.primaryDark} />
                      ) : (
                        <FileDown size={13} color={colors.primaryDark} />
                      )}
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>अर्ज PDF शेअर करा</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.reqPdfBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, flex: 0.7 }]}
                      onPress={() => handleExportRequestPdf(req, 'PRINT')}
                      disabled={!!pdfBusyKey}
                    >
                      {pdfBusyKey === `${req.id}_PRINT` ? (
                        <ActivityIndicator size="small" color={colors.textSecondary} />
                      ) : (
                        <Printer size={13} color={colors.textSecondary} />
                      )}
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.textSecondary }}>प्रिंट</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Request Submission Bottom Sheet */}
      {activeType && (
        <Modal visible={true} animationType="slide" transparent onRequestClose={() => setActiveType(null)}>
          <KeyboardAvoidingView
            style={styles.sheetOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={[styles.sheetContainer, { backgroundColor: colors.card, maxHeight: activeType === 'LOAN_APPLY' ? '93%' : '88%' }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  {activeType === 'LOAN_APPLY' && (
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.primary }}>
                      OFFICIAL LOAN APPLICATION FORM
                    </Text>
                  )}
                  <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.text }}>
                    {activeType === 'DOORSTEP_PICKUP'
                      ? 'एजंटला घरी बोलवा'
                      : activeType === 'LOAN_APPLY'
                      ? 'नवीन कर्ज मागणी अर्ज'
                      : activeType === 'DEPOSIT_OPEN'
                      ? 'नवीन FD / RD खाते विनंती'
                      : activeType === 'CERTIFICATE'
                      ? 'प्रमाणपत्र व खाते सेवा'
                      : 'तक्रार / सपोर्ट तिकीट'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.closeCircle, { backgroundColor: colors.surfaceMuted }]}
                  onPress={() => setActiveType(null)}
                >
                  <X size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {activeType === 'LOAN_APPLY' ? (
                  <>
                    {/* Applicant KYC Auto-Summary Card */}
                    <View style={[styles.kycStrip, { backgroundColor: colors.infoBg, borderColor: colors.border }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <UserCheck size={14} color={colors.primaryDark} />
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>
                          अर्जदार तपशील (KYC संलग्न)
                        </Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                        {data?.summary.customerName || 'खातेदार'}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 1 }}>
                        CIF: {data?.summary.cifNo || '-'} • मोबाईल: {data?.summary.mobileNo || '-'} • शाखा: {data?.summary.branchName || 'मुख्य शाखा'}
                      </Text>
                    </View>

                    {/* 1. Loan Scheme Picker */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>१. कर्ज योजना निवडा *</Text>
                    <View style={styles.presetWrap}>
                      {getOptionPresets().map((opt) => {
                        const active = selectedOption === opt;
                        const rateInfo = loanRateItems.find((r) => r.tenureOrScheme.trim() === opt);
                        return (
                          <TouchableOpacity
                            key={opt}
                            style={[
                              styles.presetChip,
                              {
                                backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                                borderColor: active ? colors.primaryDark : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              handleSelectLoanScheme(opt);
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {opt}
                              {rateInfo?.generalRate ? ` • ${rateInfo.generalRate}` : ''}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* 2. Loan Amount + Quick Amounts */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>२. अपेक्षित कर्ज रक्कम (₹) *</Text>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={amountInput}
                      onChangeText={setAmountInput}
                      keyboardType="numeric"
                      placeholder="उदा. 100000"
                      placeholderTextColor={colors.textMuted}
                    />
                    <View style={styles.presetWrap}>
                      {LOAN_QUICK_AMOUNTS.map((amt) => {
                        const active = Number(amountInput) === amt;
                        return (
                          <TouchableOpacity
                            key={amt}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? colors.primary : colors.surfaceMuted,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setAmountInput(String(amt));
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              ₹{amt >= 100000 ? `${amt / 100000}L` : `${amt / 1000}K`}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* 3. Tenure */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>३. परतफेड कालावधी (महिने) *</Text>
                    <View style={styles.presetWrap}>
                      {LOAN_TENURE_OPTIONS.map((m) => {
                        const active = loanTenureMonths === m;
                        return (
                          <TouchableOpacity
                            key={m}
                            style={[
                              styles.presetChip,
                              {
                                backgroundColor: active ? colors.primary : colors.surfaceMuted,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setLoanTenureMonths(m);
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {m} महिने
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* Live Estimated Repayment Preview */}
                    {loanCalculationPreview && (
                      <View style={[styles.estimateCard, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <Calculator size={13} color="#B45309" />
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#92400E' }}>
                              अंदाजित परतफेड ({getLoanMethodShortTag(loanCalculationPreview.method)})
                            </Text>
                          </View>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309' }}>
                            दर: {loanCalculationPreview.rate}% वार्षिक
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <View>
                            <Text style={{ fontSize: 10, color: '#92400E', fontWeight: '600' }}>
                              {loanCalculationPreview.calc.primaryLabel}
                            </Text>
                            <Text style={[TABULAR_NUMS, { fontSize: 15.5, fontWeight: '900', color: '#78350F' }]}>
                              ₹{Math.round(loanCalculationPreview.calc.primaryValue).toLocaleString('en-IN')}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ fontSize: 10, color: '#92400E', fontWeight: '600' }}>
                              अंदाजित एकूण व्याज / परतफेड
                            </Text>
                            <Text style={[TABULAR_NUMS, { fontSize: 12.5, fontWeight: '800', color: '#92400E' }]}>
                              ₹{Math.round(loanCalculationPreview.calc.totalInterest).toLocaleString('en-IN')} • एकूण ₹
                              {Math.round(loanCalculationPreview.calc.totalPayable).toLocaleString('en-IN')}
                            </Text>
                          </View>
                        </View>
                      </View>
                    )}

                    {/* 4. Loan Purpose */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>४. कर्जाचा उद्देश (Purpose) *</Text>
                    <View style={styles.presetWrap}>
                      {LOAN_PURPOSE_PRESETS.map((p) => {
                        const active = loanPurpose === p;
                        return (
                          <TouchableOpacity
                            key={p}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                                borderColor: active ? colors.primaryDark : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setLoanPurpose(p);
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {p}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={loanPurpose}
                      onChangeText={setLoanPurpose}
                      placeholder="कर्जाचा उद्देश लिहा..."
                      placeholderTextColor={colors.textMuted}
                    />

                    {/* 5. Occupation & Monthly Income */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>५. व्यवसाय व मासिक उत्पन्न</Text>
                    <View style={styles.presetWrap}>
                      {OCCUPATION_PRESETS.map((occ) => {
                        const active = occupation === occ;
                        return (
                          <TouchableOpacity
                            key={occ}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? colors.primary : colors.surfaceMuted,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setOccupation(occ);
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {occ}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={monthlyIncome}
                      onChangeText={setMonthlyIncome}
                      keyboardType="numeric"
                      placeholder="अंदाजित मासिक उत्पन्न (₹) — उदा. 35000"
                      placeholderTextColor={colors.textMuted}
                    />

                    {/* 6. Security / Collateral */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>६. तारण / हमी तपशील (Security)</Text>
                    <View style={styles.presetWrap}>
                      {SECURITY_PRESETS.map((sec) => {
                        const active = securityType === sec;
                        return (
                          <TouchableOpacity
                            key={sec}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                                borderColor: active ? colors.primaryDark : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setSecurityType(sec);
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {sec}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* Existing FD/RD Accounts Quick Selector for Deposit Loan */}
                    {securityType === 'ठेव तारण (FD/RD)' && depositCollateralOptions.length > 0 && (
                      <View style={{ marginBottom: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primaryDark, marginBottom: 5 }}>
                          तुमचे ठेव खाते निवडा (तारणासाठी):
                        </Text>
                        <View style={styles.presetWrap}>
                          {depositCollateralOptions.map((dep) => {
                            const cleanAcc = String(dep.accountNo || '').replace(/\s+/g, ' ').trim();
                            const label = `${dep.productType} क्र. ${cleanAcc} (₹${Math.round(dep.balance).toLocaleString('en-IN')})`;
                            const active = collateralDetail === label;
                            return (
                              <TouchableOpacity
                                key={`${dep.productType}_${dep.accountId}`}
                                style={[
                                  styles.miniChip,
                                  {
                                    backgroundColor: active ? colors.infoBg : colors.surfaceMuted,
                                    borderColor: active ? colors.primaryDark : colors.border,
                                  },
                                ]}
                                onPress={() => {
                                  triggerLightHaptic();
                                  setCollateralDetail(label);
                                }}
                              >
                                <Text style={{ fontSize: 10.8, fontWeight: '800', color: active ? colors.primaryDark : colors.text }}>
                                  {label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    )}

                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={collateralDetail}
                      onChangeText={setCollateralDetail}
                      placeholder="तारण तपशील (उदा. FD खाते क्र. / सोन्याचे वजन / मालमत्ता)"
                      placeholderTextColor={colors.textMuted}
                    />

                    {/* 7. Guarantor Details */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>
                      ७. जामीनदार तपशील ({securityType === 'जामीनदार (Guarantor)' ? 'आवश्यक *' : 'ऐच्छिक'})
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={guarantorName}
                      onChangeText={setGuarantorName}
                      placeholder="जामीनदाराचे पूर्ण नाव"
                      placeholderTextColor={colors.textMuted}
                    />
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={guarantorMobile}
                      onChangeText={setGuarantorMobile}
                      keyboardType="phone-pad"
                      maxLength={10}
                      placeholder="जामीनदार मोबाईल क्रमांक (१० अंकी)"
                      placeholderTextColor={colors.textMuted}
                    />

                    {/* 8. Optional Remarks */}
                    <Text style={[styles.label, { color: colors.textSecondary }]}>८. अतिरिक्त माहिती / शेरा (ऐच्छिक)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={notesInput}
                      onChangeText={setNotesInput}
                      placeholder="इतर कोणतीही महत्त्वाची माहिती..."
                      placeholderTextColor={colors.textMuted}
                    />

                    {/* Self Declaration */}
                    <View style={[styles.declNote, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                      <ShieldCheck size={14} color={colors.successText} />
                      <Text style={{ flex: 1, fontSize: 10.5, color: colors.textSecondary, lineHeight: 15 }}>
                        वरील सर्व माहिती खरी असून संस्थेच्या कर्ज धोरण, व्याजदर व परतफेड अटी मला मान्य आहेत. हा अर्ज थेट संस्थेच्या CBS सॉफ्टवेअर व शाखा व्यवस्थापकांकडे मंजुरीसाठी जाईल.
                      </Text>
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>प्रकार निवडा</Text>
                    <View style={styles.presetWrap}>
                      {getOptionPresets().map((opt) => {
                        const active = selectedOption === opt;
                        return (
                          <TouchableOpacity
                            key={opt}
                            style={[
                              styles.presetChip,
                              {
                                backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                                borderColor: active ? colors.primaryDark : colors.border,
                              },
                            ]}
                            onPress={() => {
                              triggerLightHaptic();
                              setSelectedOption(opt);
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                              {opt}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {(activeType === 'DOORSTEP_PICKUP' || activeType === 'DEPOSIT_OPEN') && (
                      <>
                        <Text style={[styles.label, { color: colors.textSecondary }]}>अपेक्षित रक्कम (₹)</Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                          ]}
                          value={amountInput}
                          onChangeText={setAmountInput}
                          keyboardType="numeric"
                          placeholder="उदा. 50000"
                          placeholderTextColor={colors.textMuted}
                        />

                        <Text style={[styles.label, { color: colors.textSecondary }]}>
                          {activeType === 'DOORSTEP_PICKUP' ? 'सोयीची वेळ निवडा' : 'अपेक्षित कालावधी'}
                        </Text>
                        <View style={styles.presetWrap}>
                          {getSlotPresets().map((sl) => {
                            const active = slotInput === sl;
                            return (
                              <TouchableOpacity
                                key={sl}
                                style={[
                                  styles.presetChip,
                                  {
                                    backgroundColor: active ? colors.primary : colors.surfaceMuted,
                                    borderColor: active ? colors.primary : colors.border,
                                  },
                                ]}
                                onPress={() => {
                                  triggerLightHaptic();
                                  setSlotInput(sl);
                                }}
                              >
                                <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                                  {sl}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </>
                    )}

                    <Text style={[styles.label, { color: colors.textSecondary }]}>अतिरिक्त माहिती / शेरा (ऐच्छिक)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.text },
                      ]}
                      value={notesInput}
                      onChangeText={setNotesInput}
                      placeholder="तुमचा संदेश इथे लिहा..."
                      placeholderTextColor={colors.textMuted}
                    />
                  </>
                )}

                <TouchableOpacity
                  style={[styles.submitBtn, { backgroundColor: colors.primaryDark, opacity: submitting ? 0.7 : 1 }]}
                  onPress={handleSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  <Send size={15} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' }}>
                    {submitting
                      ? 'पाठवत आहे...'
                      : activeType === 'LOAN_APPLY'
                      ? 'अधिकृत कर्ज अर्ज सादर करा'
                      : 'विनंती पाठवा'}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 14, paddingBottom: 28 },
  cardsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  serviceCard: {
    width: '48.3%',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 13,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  reqCard: {
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginBottom: 10,
  },
  reqTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  reqMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 8,
    marginTop: 9,
    gap: 8,
  },
  reqMetaCell: {
    width: '47.5%',
  },
  reqPdfRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 9,
  },
  reqPdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '88%',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kycStrip: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  estimateCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  declNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 9,
    marginBottom: 10,
  },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  presetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 9 },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 9,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 48,
    borderRadius: RADIUS.md,
    marginTop: 6,
    marginBottom: 8,
  },
});

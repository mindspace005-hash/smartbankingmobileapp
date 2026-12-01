import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  X,
  MessageCircle,
  Landmark,
  ShieldCheck,
  RefreshCw,
  CalendarClock,
  BookOpen,
  Home,
  FileDown,
  Printer,
} from 'lucide-react-native';
import { useThemeColors } from '../../context/ThemeContext';
import { useToast } from '../../components/ui/ToastProvider';
import { CONFIG } from '../../config';
import {
  CustomerDueReminder,
  CustomerPortalAccountItem,
  CustomerLoanEmiItem,
} from '../../types';
import { StatusPill } from '../../components/ui/StatusPill';
import { RADIUS, TABULAR_NUMS } from '../../theme/tokens';
import { openWhatsAppMessage } from '../../utils/communication';
import { triggerLightHaptic, triggerSuccessHaptic, triggerErrorHaptic } from '../../utils/haptics';
import {
  inferLoanCalculationMethod,
  getLoanMethodLabelMr,
  getLoanMethodShortTag,
} from '../../utils/loanCalculator';
import {
  StatementPeriodKey,
  PdfExportAction,
  filterTransactionsByPeriod,
  exportPassbookStatementPdf,
  exportLoanStatementPdf,
  exportFdCertificatePdf,
} from '../../utils/statementPdf';

// 1. Enhanced Customer Passbook Modal (with A4 PDF Share/Save-Print, Period Filter & WhatsApp Mini-Statement)
interface CustomerPassbookModalProps {
  visible: boolean;
  loading: boolean;
  customerName: string;
  cifNo?: string;
  memberNo?: string;
  branchName?: string;
  accountMeta?: CustomerPortalAccountItem | null;
  siblingAccounts?: CustomerPortalAccountItem[];
  onSwitchAccount?: (accountId: number) => void;
  loanSchedule?: CustomerLoanEmiItem[];
  dueReminder?: CustomerDueReminder | null;
  passbookData: {
    productType: string;
    accountNo: string;
    currentBalance: number;
    transactions: {
      id: number;
      date: string;
      type: string;
      crAmount: number;
      drAmount: number;
      balance: number;
      narration: string;
      reference: string;
    }[];
  } | null;
  onClose: () => void;
}

export const CustomerPassbookModal: React.FC<CustomerPassbookModalProps> = ({
  visible,
  loading,
  customerName,
  cifNo,
  memberNo,
  branchName,
  accountMeta,
  siblingAccounts = [],
  onSwitchAccount,
  loanSchedule = [],
  dueReminder,
  passbookData,
  onClose,
}) => {
  const { colors } = useThemeColors();
  const { showToast } = useToast();
  const [period, setPeriod] = useState<StatementPeriodKey>('ALL');
  const [pdfBusy, setPdfBusy] = useState<PdfExportAction | null>(null);

  useEffect(() => {
    setPeriod('ALL');
  }, [passbookData?.accountNo, passbookData?.productType, visible]);

  const { filtered: visibleTransactions, periodLabel } = useMemo(
    () => filterTransactionsByPeriod(passbookData?.transactions || [], period),
    [passbookData?.transactions, period]
  );

  if (!visible || !passbookData) return null;

  const normType = String(passbookData.productType || '').toUpperCase();
  const isLoanPassbook = normType === 'LOAN';
  const passbookHeaderLabel =
    normType === 'SAVING'
      ? 'सेव्हिंग पासबुक (SAVING PASSBOOK)'
      : normType === 'LOAN'
      ? 'कर्ज स्टेटमेंट व पासबुक (LOAN PASSBOOK)'
      : normType === 'PIGMY'
      ? 'पिग्मी पासबुक (PIGMY PASSBOOK)'
      : normType === 'RD'
      ? 'आवर्ती ठेव पासबुक (RD PASSBOOK)'
      : `${passbookData.productType} DIGITAL PASSBOOK`;
  const cleanAccNo = String(passbookData.accountNo || accountMeta?.accountNo || '').replace(/\s+/g, ' ').trim();

  const handleExportPdf = async (action: PdfExportAction) => {
    if (pdfBusy) return;
    triggerLightHaptic();
    setPdfBusy(action);
    try {
      const txRows = visibleTransactions.map((t) => ({
        date: t.date,
        narration: t.narration || t.type,
        reference: t.reference,
        drAmount: Number(t.drAmount || 0),
        crAmount: Number(t.crAmount || 0),
        balance: Number(t.balance || 0),
      }));

      if (isLoanPassbook && accountMeta) {
        await exportLoanStatementPdf(
          {
            customerName,
            cifNo,
            memberNo,
            branchName,
            loan: accountMeta,
            due: dueReminder,
            transactions: txRows,
            schedule: loanSchedule,
            periodLabel,
          },
          action
        );
      } else {
        await exportPassbookStatementPdf(
          {
            productType: passbookData.productType,
            accountNo: cleanAccNo || String(accountMeta?.accountNo || ''),
            oldAccountNo: accountMeta?.oldAccountNo,
            schemeName: accountMeta?.schemeName,
            customerName,
            cifNo,
            memberNo,
            branchName,
            interestRate: accountMeta?.interestRate,
            currentBalance: Number(passbookData.currentBalance || 0),
            periodLabel,
            transactions: txRows,
          },
          action
        );
      }
      triggerSuccessHaptic();
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'PDF तयार करताना अडचण आली. कृपया पुन्हा प्रयत्न करा.', 'error', 'PDF त्रुटी');
    } finally {
      setPdfBusy(null);
    }
  };

  const shareMiniStatement = () => {
    const top5 = visibleTransactions.slice(0, 5);
    const lines = [
      `*${CONFIG.SANSTHA_NAME}*`,
      `📘 *डिजिटल मिनी-स्टेटमेंट (${passbookData.productType})*`,
      `खातेदार: ${customerName}`,
      `खाते क्र.: ${cleanAccNo}`,
      `चालू शिल्लक: ₹${Number(passbookData.currentBalance || 0).toLocaleString('en-IN')}`,
      `-------------------------`,
      ...top5.map(
        (t) =>
          `• ${t.date}: ${t.drAmount > 0 ? `-₹${t.drAmount}` : `+₹${t.crAmount}`}${
            Number(t.balance || 0) > 0 ? ` (Bal: ₹${Number(t.balance).toLocaleString('en-IN')})` : ''
          }`
      ),
    ].join('\n');
    openWhatsAppMessage(lines);
  };

  const periodOptions: { key: StatementPeriodKey; label: string }[] = [
    { key: 'ALL', label: 'सर्व' },
    { key: '1M', label: '१ महिना' },
    { key: '3M', label: '३ महिने' },
    { key: '6M', label: '६ महिने' },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetContainer, { backgroundColor: colors.card }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                {passbookHeaderLabel}
              </Text>
              <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.text, marginTop: 1 }}>
                खाते क्र: {cleanAccNo || '...'}
              </Text>
              {accountMeta?.schemeName ? (
                <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                  {accountMeta.schemeName}
                  {accountMeta.interestRate && accountMeta.interestRate > 0 ? ` • व्याजदर ${accountMeta.interestRate}%` : ''}
                </Text>
              ) : null}
              <Text style={[TABULAR_NUMS, { fontSize: 13.5, fontWeight: '800', color: isLoanPassbook ? colors.dangerText : colors.successText, marginTop: 2 }]}>
                {isLoanPassbook ? 'बाकी मुद्दल' : 'चालू शिल्लक'}: ₹{Number(passbookData.currentBalance || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <TouchableOpacity style={[styles.closeCircle, { backgroundColor: colors.surfaceMuted }]} onPress={onClose}>
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {siblingAccounts.length > 1 && onSwitchAccount && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 8 }}
              contentContainerStyle={{ gap: 6 }}
            >
              {siblingAccounts.map((acc) => {
                const active = accountMeta?.accountId === acc.accountId;
                const shortNo = String(acc.accountNo || '').replace(/\s+/g, ' ').trim();
                return (
                  <TouchableOpacity
                    key={`${acc.productType}_${acc.accountId}`}
                    style={[
                      styles.periodChip,
                      {
                        flex: 0,
                        paddingHorizontal: 10,
                        backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                        borderColor: active ? colors.primaryDark : colors.border,
                      },
                    ]}
                    onPress={() => {
                      if (!active) {
                        triggerLightHaptic();
                        onSwitchAccount(acc.accountId);
                      }
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                      A/c {shortNo}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {!loading && (
            <>
              {/* Period Filter Chips */}
              <View style={styles.periodChipRow}>
                {periodOptions.map((opt) => {
                  const active = period === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.periodChip,
                        {
                          backgroundColor: active ? colors.primaryDark : colors.surfaceMuted,
                          borderColor: active ? colors.primaryDark : colors.border,
                        },
                      ]}
                      onPress={() => {
                        triggerLightHaptic();
                        setPeriod(opt.key);
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : colors.textSecondary }}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* PDF Share / Save-Print / WhatsApp Text Action Strip */}
              <View style={styles.pdfActionRow}>
                <TouchableOpacity
                  style={[styles.pdfPrimaryBtn, { backgroundColor: colors.primaryDark, opacity: pdfBusy ? 0.7 : 1 }]}
                  onPress={() => handleExportPdf('SHARE')}
                  disabled={!!pdfBusy}
                  activeOpacity={0.82}
                >
                  {pdfBusy === 'SHARE' ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <FileDown size={14} color="#FFFFFF" />
                  )}
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                    {isLoanPassbook ? 'लोन PDF शेअर' : 'PDF शेअर करा'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.pdfSecondaryBtn,
                    { backgroundColor: colors.infoBg, borderColor: colors.border, opacity: pdfBusy ? 0.7 : 1 },
                  ]}
                  onPress={() => handleExportPdf('PRINT')}
                  disabled={!!pdfBusy}
                  activeOpacity={0.82}
                >
                  {pdfBusy === 'PRINT' ? (
                    <ActivityIndicator size="small" color={colors.primaryDark} />
                  ) : (
                    <Printer size={14} color={colors.primaryDark} />
                  )}
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>सेव्ह / प्रिंट</Text>
                </TouchableOpacity>

                {visibleTransactions.length > 0 && (
                  <TouchableOpacity
                    style={[styles.pdfWaBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}
                    onPress={shareMiniStatement}
                    activeOpacity={0.82}
                  >
                    <MessageCircle size={15} color="#047857" />
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}

          {loading ? (
            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 350 }} showsVerticalScrollIndicator={false}>
              {visibleTransactions.length === 0 ? (
                <Text style={{ textAlign: 'center', paddingVertical: 28, color: colors.textMuted }}>
                  निवडलेल्या कालावधीत कोणतेही व्यवहार आढळले नाहीत.
                </Text>
              ) : (
                visibleTransactions.map((tx, idx) => (
                  <View key={`${tx.id}_${idx}`} style={[styles.pbRow, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                        {tx.narration || tx.type}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                        {tx.date} {tx.reference ? `• ${tx.reference}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        style={[
                          TABULAR_NUMS,
                          {
                            fontSize: 14,
                            fontWeight: '900',
                            color: tx.drAmount > 0 ? colors.dangerText : colors.successText,
                          },
                        ]}
                      >
                        {tx.drAmount > 0 ? `-₹${tx.drAmount.toLocaleString('en-IN')}` : `+₹${tx.crAmount.toLocaleString('en-IN')}`}
                      </Text>
                      {tx.balance > 0 ? (
                        <Text style={[TABULAR_NUMS, { fontSize: 11, color: colors.textMuted }]}>
                          शिल्लक: ₹{Number(tx.balance).toLocaleString('en-IN')}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

// 2. Official Digital FD Receipt / Certificate Modal
interface FdCertificateModalProps {
  visible: boolean;
  fd: CustomerPortalAccountItem | null;
  customerName: string;
  cifNo: string;
  memberNo?: string;
  branchName?: string;
  onClose: () => void;
  onRequestRenewal: (fd: CustomerPortalAccountItem) => void;
}

export const FdCertificateModal: React.FC<FdCertificateModalProps> = ({
  visible,
  fd,
  customerName,
  cifNo,
  memberNo,
  branchName,
  onClose,
  onRequestRenewal,
}) => {
  const { colors } = useThemeColors();
  const { showToast } = useToast();
  const [pdfBusy, setPdfBusy] = useState<PdfExportAction | null>(null);

  if (!visible || !fd) return null;

  const hasMaturity = typeof fd.maturityAmount === 'number' && fd.maturityAmount > 0;
  const maturityDisplay = hasMaturity ? `₹${Math.round(fd.maturityAmount!).toLocaleString('en-IN')}` : '-';
  const rateDisplay = fd.interestRate && fd.interestRate > 0 ? `${fd.interestRate}%` : '-';

  const handleExportFdPdf = async (action: PdfExportAction) => {
    if (pdfBusy) return;
    triggerLightHaptic();
    setPdfBusy(action);
    try {
      await exportFdCertificatePdf(
        {
          customerName,
          cifNo,
          memberNo,
          branchName,
          fd,
        },
        action
      );
      triggerSuccessHaptic();
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'FD प्रमाणपत्र PDF तयार करताना अडचण आली.', 'error', 'PDF त्रुटी');
    } finally {
      setPdfBusy(null);
    }
  };

  const shareCertificate = () => {
    const msg = [
      `*${CONFIG.SANSTHA_NAME}*`,
      `📜 *डिजिटल मुदत ठेव पावती (FD Receipt)*`,
      `पावती क्र.: ${fd.receiptNo || fd.accountNo}`,
      `खातेदार: ${customerName} (${cifNo})`,
      `योजना: ${fd.schemeName}`,
      `ठेव रक्कम: ₹${fd.balance.toLocaleString('en-IN')}`,
      ...(rateDisplay !== '-' ? [`व्याजदर: ${rateDisplay} p.a.`] : []),
      ...(hasMaturity ? [`मॅच्युरिटी रक्कम: ${maturityDisplay}`] : []),
      `मॅच्युरिटी दिनांक: ${fd.maturityDate || '-'}`,
    ].join('\n');
    openWhatsAppMessage(msg);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetContainer, { backgroundColor: colors.card }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                FIXED DEPOSIT CERTIFICATE
              </Text>
              <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.text, marginTop: 1 }}>
                डिजिटल मुदत ठेव पावती
              </Text>
            </View>
            <TouchableOpacity style={[styles.closeCircle, { backgroundColor: colors.surfaceMuted }]} onPress={onClose}>
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <LinearGradient
              colors={colors.gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fdBanner}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Landmark size={16} color="#FDE68A" />
                  <Text style={{ color: '#FEF3C7', fontSize: 11.5, fontWeight: '800' }}>
                    {fd.receiptNo || fd.accountNo}
                  </Text>
                </View>
                <View style={styles.verifiedPill}>
                  <ShieldCheck size={11} color="#A7F3D0" />
                  <Text style={{ color: '#A7F3D0', fontSize: 10, fontWeight: '800' }}>VERIFIED</Text>
                </View>
              </View>

              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 10 }}>
                {fd.schemeName}
              </Text>

              <View style={styles.fdBannerGrid}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 11 }}>ठेव मुद्दल</Text>
                  <Text style={[TABULAR_NUMS, { color: '#FFFFFF', fontSize: 19, fontWeight: '900' }]}>
                    ₹{fd.balance.toLocaleString('en-IN')}
                  </Text>
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={{ color: '#FDE68A', fontSize: 11, fontWeight: '700' }}>मॅच्युरिटी रक्कम</Text>
                  <Text style={[TABULAR_NUMS, { color: '#FEF3C7', fontSize: 19, fontWeight: '900' }]}>
                    {maturityDisplay}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            <View style={[styles.detailTable, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              {[
                { l: 'खातेदार नाव', v: `${customerName} (${cifNo})` },
                { l: 'खाते क्रमांक', v: fd.accountNo },
                { l: 'व्याजदर (Interest Rate)', v: rateDisplay !== '-' ? `${rateDisplay} वार्षिक` : '-' },
                { l: 'सुरुवात दिनांक', v: fd.startDate || '-' },
                { l: 'मॅच्युरिटी दिनांक', v: fd.maturityDate || '-' },
                { l: 'वारसदार (Nominee)', v: fd.nomineeName || 'नोंदणीकृत' },
                { l: 'Auto-Renew स्थिती', v: fd.autoRenew ? 'चालू (Enabled)' : 'बंद' },
              ].map((row, i) => (
                <View
                  key={i}
                  style={[styles.detailRow, i < 6 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
                >
                  <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>{row.l}</Text>
                  <Text style={{ fontSize: 12.5, color: colors.text, fontWeight: '800', flex: 1, textAlign: 'right' }}>
                    {row.v}
                  </Text>
                </View>
              ))}
            </View>

            {/* Official A4 FD Certificate PDF Export Row */}
            <View style={styles.pdfActionRow}>
              <TouchableOpacity
                style={[styles.pdfPrimaryBtn, { backgroundColor: colors.primaryDark, opacity: pdfBusy ? 0.7 : 1 }]}
                onPress={() => handleExportFdPdf('SHARE')}
                disabled={!!pdfBusy}
                activeOpacity={0.82}
              >
                {pdfBusy === 'SHARE' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <FileDown size={14} color="#FFFFFF" />
                )}
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                  FD प्रमाणपत्र PDF शेअर करा
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.pdfSecondaryBtn,
                  { backgroundColor: colors.infoBg, borderColor: colors.border, opacity: pdfBusy ? 0.7 : 1 },
                ]}
                onPress={() => handleExportFdPdf('PRINT')}
                disabled={!!pdfBusy}
                activeOpacity={0.82}
              >
                {pdfBusy === 'PRINT' ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : (
                  <Printer size={14} color={colors.primaryDark} />
                )}
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>सेव्ह / प्रिंट</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, flex: 1.2 }]}
                onPress={() => {
                  triggerLightHaptic();
                  onRequestRenewal(fd);
                }}
              >
                <RefreshCw size={14} color={colors.primaryDark} />
                <Text style={{ color: colors.primaryDark, fontSize: 12.5, fontWeight: '800' }}>नूतनीकरण विनंती</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86EFAC' }]}
                onPress={shareCertificate}
              >
                <MessageCircle size={14} color="#047857" />
                <Text style={{ color: '#047857', fontSize: 12.5, fontWeight: '800' }}>WhatsApp</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

// 3. Loan EMI Schedule Modal
interface LoanEmiScheduleModalProps {
  visible: boolean;
  loan: CustomerPortalAccountItem | null;
  schedule: CustomerLoanEmiItem[];
  pdfBusy?: PdfExportAction | null;
  onExportLoanPdf?: (action: PdfExportAction) => Promise<void>;
  onClose: () => void;
  onOpenPassbook: (loanId: number) => void;
}

export const LoanEmiScheduleModal: React.FC<LoanEmiScheduleModalProps> = ({
  visible,
  loan,
  schedule,
  pdfBusy,
  onExportLoanPdf,
  onClose,
  onOpenPassbook,
}) => {
  const { colors } = useThemeColors();
  if (!visible || !loan) return null;

  const sanctioned = loan.sanctionedAmount || loan.balance;
  const paidPrincipal = Math.max(0, sanctioned - loan.balance);
  const progressPct = sanctioned > 0 ? Math.min(100, Math.round((paidPrincipal / sanctioned) * 100)) : 0;
  const loanMethod = inferLoanCalculationMethod(
    loan.schemeName,
    loan.calculationMethod,
    loan.totalInstallments
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetContainer, { backgroundColor: colors.card }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>LOAN EMI SCHEDULE</Text>
                <StatusPill label={getLoanMethodShortTag(loanMethod)} tone="neutral" />
              </View>
              <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.text, marginTop: 1 }}>
                {loan.schemeName}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                A/c {String(loan.accountNo || '').replace(/\s+/g, ' ').trim()}
                {loan.interestRate && loan.interestRate > 0 ? ` • व्याजदर ${loan.interestRate}%` : ''}
              </Text>
            </View>
            <TouchableOpacity style={[styles.closeCircle, { backgroundColor: colors.surfaceMuted }]} onPress={onClose}>
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={[styles.loanSummaryBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>
                {loan.totalInstallments && loan.totalInstallments > 0
                  ? `परतफेड प्रगती (${loan.paidInstallments || 0}/${loan.totalInstallments} हप्ते)`
                  : 'परतफेड प्रगती'}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '900', color: colors.primaryDark }}>{progressPct}%</Text>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
              <View style={{ width: `${progressPct}%`, height: '100%', backgroundColor: colors.primary, borderRadius: 4 }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <Text style={{ fontSize: 11.5, color: colors.textMuted, fontWeight: '600' }}>
                मंजूर: ₹{sanctioned.toLocaleString('en-IN')}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.dangerText, fontWeight: '800' }}>
                बाकी मुद्दल: ₹{loan.balance.toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          {onExportLoanPdf && (
            <View style={styles.pdfActionRow}>
              <TouchableOpacity
                style={[styles.pdfPrimaryBtn, { backgroundColor: colors.primaryDark, opacity: pdfBusy ? 0.7 : 1 }]}
                onPress={() => onExportLoanPdf('SHARE')}
                disabled={!!pdfBusy}
                activeOpacity={0.82}
              >
                {pdfBusy === 'SHARE' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <FileDown size={14} color="#FFFFFF" />
                )}
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                  लोन स्टेटमेंट PDF शेअर करा
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.pdfSecondaryBtn,
                  { backgroundColor: colors.infoBg, borderColor: colors.border, opacity: pdfBusy ? 0.7 : 1 },
                ]}
                onPress={() => onExportLoanPdf('PRINT')}
                disabled={!!pdfBusy}
                activeOpacity={0.82}
              >
                {pdfBusy === 'PRINT' ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : (
                  <Printer size={14} color={colors.primaryDark} />
                )}
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>सेव्ह / प्रिंट</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <CalendarClock size={14} color={colors.primaryDark} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                हप्ता वेळापत्रक ({schedule.length} हप्ते)
              </Text>
            </View>
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              onPress={() => {
                onClose();
                onOpenPassbook(loan.accountId);
              }}
            >
              <BookOpen size={13} color={colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>पासबुक पहा</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
            {schedule.length === 0 ? (
              <Text style={{ textAlign: 'center', color: colors.textMuted, paddingVertical: 24, fontSize: 12.5 }}>
                या कर्जाचे EMI वेळापत्रक सध्या उपलब्ध नाही — व्यवहार पाहण्यासाठी 'पासबुक पहा' वर टॅप करा.
              </Text>
            ) : (
              schedule.map((row) => {
                const pillLabel =
                  row.status === 'PAID'
                    ? 'भरला'
                    : row.status === 'OVERDUE'
                    ? 'थकीत'
                    : row.status === 'DUE'
                    ? 'पुढील देय'
                    : 'आगामी';
                const pillTone =
                  row.status === 'PAID'
                    ? 'success'
                    : row.status === 'OVERDUE'
                    ? 'danger'
                    : row.status === 'DUE'
                    ? 'warning'
                    : 'neutral';
                return (
                  <View key={row.installmentNo} style={[styles.emiRow, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                          हप्ता #{row.installmentNo} • {row.dueDate}
                        </Text>
                        <StatusPill label={pillLabel} tone={pillTone} />
                      </View>
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                        मुद्दल ₹{row.principalPart.toLocaleString('en-IN')} + व्याज ₹{row.interestPart.toLocaleString('en-IN')}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[TABULAR_NUMS, { fontSize: 14, fontWeight: '900', color: colors.primaryDark }]}>
                        ₹{row.emiAmount.toLocaleString('en-IN')}
                      </Text>
                      <Text style={[TABULAR_NUMS, { fontSize: 10.5, color: colors.textMuted }]}>
                        शिल्लक ₹{row.remainingBalance.toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

// 4. Due / Overdue Account & Loan Full Details Modal (with Bottom Overdue/Due Strip + Call Agent CTA)
interface DueDetailsModalProps {
  visible: boolean;
  due: CustomerDueReminder | null;
  account: CustomerPortalAccountItem | null;
  schedule: CustomerLoanEmiItem[];
  scheduleLoading: boolean;
  pdfBusy?: PdfExportAction | null;
  onExportLoanPdf?: (action: PdfExportAction) => Promise<void>;
  onClose: () => void;
  onOpenPassbook: (productType: string, accountId: number) => void;
  onCallAgent: (due: CustomerDueReminder, account: CustomerPortalAccountItem | null) => void;
}

export const DueDetailsModal: React.FC<DueDetailsModalProps> = ({
  visible,
  due,
  account,
  schedule,
  scheduleLoading,
  pdfBusy,
  onExportLoanPdf,
  onClose,
  onOpenPassbook,
  onCallAgent,
}) => {
  const { colors } = useThemeColors();
  if (!visible || !due) return null;

  const isLoan = due.productType === 'LOAN';
  const isOverdue = due.daysLeft < 0 || due.status === 'OVERDUE';
  const cleanAccNo = String(account?.accountNo || due.accountNo || '').replace(/\s+/g, ' ').trim();
  const daysText =
    due.daysLeft < 0
      ? `${Math.abs(due.daysLeft)} दिवस थकीत (Overdue)`
      : due.daysLeft === 0
      ? 'आज देय'
      : `${due.daysLeft} दिवस बाकी`;

  const sanctioned = account?.sanctionedAmount || account?.balance || 0;
  const paidPrincipal = isLoan && account ? Math.max(0, sanctioned - account.balance) : 0;
  const progressPct =
    isLoan && sanctioned > 0 ? Math.min(100, Math.round((paidPrincipal / sanctioned) * 100)) : 0;
  const loanMethod = inferLoanCalculationMethod(
    account?.schemeName || due.title,
    account?.calculationMethod || due.calculationMethod,
    account?.totalInstallments
  );
  const isBulletLoan = isLoan && loanMethod === 'BULLET';
  const effRate = account?.interestRate || due.interestRate || 0;
  const effPenalty = account?.penaltyInterestRate || due.penaltyInterestRate || 0;

  const breakupParts: string[] = [];
  if (due.principalDue && due.principalDue > 0) {
    breakupParts.push(`मुद्दल ₹${Math.round(due.principalDue).toLocaleString('en-IN')}`);
  }
  const regInt = due.regularInterestDue ?? account?.accruedInterest ?? 0;
  if (regInt > 0) {
    breakupParts.push(`व्याज ₹${Math.round(regInt).toLocaleString('en-IN')}`);
  }
  const penInt = due.penalInterestDue ?? account?.penalInterest ?? 0;
  if (penInt > 0) {
    breakupParts.push(`दंडव्याज ₹${Math.round(penInt).toLocaleString('en-IN')}`);
  }

  const dueBg = isOverdue ? colors.dangerBg : colors.warningBg;
  const dueBorder = isOverdue ? '#FCA5A5' : '#FCD34D';
  const dueText = isOverdue ? colors.dangerText : colors.warningText;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetContainer, { backgroundColor: colors.card, maxHeight: '90%' }]}>
          <View style={styles.sheetHandle} />

          {/* Header */}
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                  {isLoan ? 'LOAN ACCOUNT DETAILS' : `${due.productType} ACCOUNT DETAILS`}
                </Text>
                <StatusPill
                  label={isOverdue ? 'थकीत' : 'देय'}
                  tone={isOverdue ? 'danger' : 'warning'}
                />
                {isLoan && <StatusPill label={getLoanMethodShortTag(loanMethod)} tone="neutral" />}
              </View>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, marginTop: 2 }}>
                {account?.schemeName || due.title}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                खाते क्र. {cleanAccNo || '-'}
                {effRate > 0 ? ` • व्याजदर ${effRate}%` : ''}
              </Text>
            </View>
            <TouchableOpacity style={[styles.closeCircle, { backgroundColor: colors.surfaceMuted }]} onPress={onClose}>
              <X size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Scrollable Loan / Account Full Details */}
          <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
            {isLoan && account ? (
              <>
                {/* 2x2 Key Loan Metrics Grid */}
                <View style={styles.dueMetricGrid}>
                  <View style={[styles.dueMetricCell, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 10.5, color: colors.textMuted, fontWeight: '600' }}>मंजूर कर्ज रक्कम</Text>
                    <Text style={[TABULAR_NUMS, { fontSize: 15, fontWeight: '900', color: colors.text, marginTop: 2 }]}>
                      {account.sanctionedAmount && account.sanctionedAmount > 0
                        ? `₹${Math.round(account.sanctionedAmount).toLocaleString('en-IN')}`
                        : '-'}
                    </Text>
                  </View>
                  <View style={[styles.dueMetricCell, { backgroundColor: colors.dangerBg, borderColor: '#FCA5A5' }]}>
                    <Text style={{ fontSize: 10.5, color: colors.dangerText, fontWeight: '700' }}>बाकी मुद्दल (Outstanding)</Text>
                    <Text style={[TABULAR_NUMS, { fontSize: 15, fontWeight: '900', color: colors.dangerText, marginTop: 2 }]}>
                      ₹{Math.round(Number(account.balance || 0)).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={[styles.dueMetricCell, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 10.5, color: colors.textMuted, fontWeight: '600' }}>
                      {isBulletLoan ? 'मुदतअंती / आजचे देय' : 'नियमित हप्ता (EMI)'}
                    </Text>
                    <Text style={[TABULAR_NUMS, { fontSize: 14.5, fontWeight: '800', color: colors.primaryDark, marginTop: 2 }]}>
                      {isBulletLoan
                        ? `₹${Math.round(Number(account.totalPayableToday || due.amount || 0)).toLocaleString('en-IN')}`
                        : account.targetAmount && account.targetAmount > 0
                        ? `₹${Math.round(account.targetAmount).toLocaleString('en-IN')}`
                        : '-'}
                    </Text>
                  </View>
                  <View style={[styles.dueMetricCell, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 10.5, color: colors.textMuted, fontWeight: '600' }}>देय / पुढील दिनांक</Text>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text, marginTop: 2 }}>
                      {account.nextEmiDate || due.dueDate || '-'}
                    </Text>
                  </View>
                </View>

                {/* Repayment Progress Bar */}
                {sanctioned > 0 && (
                  <View style={[styles.loanSummaryBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>
                        {account.totalInstallments && account.totalInstallments > 0
                          ? `परतफेड प्रगती (${account.paidInstallments || 0}/${account.totalInstallments} हप्ते)`
                          : 'परतफेड प्रगती'}
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: '900', color: colors.primaryDark }}>{progressPct}%</Text>
                    </View>
                    <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
                      <View style={{ width: `${progressPct}%`, height: '100%', backgroundColor: colors.primary, borderRadius: 4 }} />
                    </View>
                  </View>
                )}

                {/* Loan Metadata Table */}
                <View style={[styles.detailTable, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                  {[
                    { l: 'कर्ज योजना', v: account.schemeName || '-' },
                    { l: 'व्याज गणना पद्धत', v: getLoanMethodLabelMr(loanMethod) },
                    { l: 'खाते क्रमांक', v: cleanAccNo || '-' },
                    { l: 'खाते स्थिती', v: account.status || 'Active' },
                    { l: 'व्याजदर', v: effRate > 0 ? `${effRate}% वार्षिक` : '-' },
                    ...(effPenalty > 0 ? [{ l: 'दंडव्याज दर (Penal)', v: `+${effPenalty}% वार्षिक` }] : []),
                    ...(regInt > 0 ? [{ l: 'अर्जित नियमित व्याज', v: `₹${Math.round(regInt).toLocaleString('en-IN')}` }] : []),
                    ...(penInt > 0 ? [{ l: 'दंडव्याज (Overdue)', v: `₹${Math.round(penInt).toLocaleString('en-IN')}` }] : []),
                    { l: 'सुरुवात दिनांक', v: account.startDate || '-' },
                    ...(account.agentName ? [{ l: 'नेमलेले एजंट', v: account.agentName }] : []),
                  ].map((row, idx, arr) => (
                    <View
                      key={row.l}
                      style={[styles.detailRow, idx < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
                    >
                      <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>{row.l}</Text>
                      <Text style={{ fontSize: 12.5, color: colors.text, fontWeight: '800', flex: 1, textAlign: 'right' }}>
                        {row.v}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Loan Statement PDF Actions */}
                {onExportLoanPdf && (
                  <View style={styles.pdfActionRow}>
                    <TouchableOpacity
                      style={[styles.pdfPrimaryBtn, { backgroundColor: colors.primaryDark, opacity: pdfBusy ? 0.7 : 1 }]}
                      onPress={() => onExportLoanPdf('SHARE')}
                      disabled={!!pdfBusy}
                      activeOpacity={0.82}
                    >
                      {pdfBusy === 'SHARE' ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <FileDown size={14} color="#FFFFFF" />
                      )}
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>लोन स्टेटमेंट PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.pdfSecondaryBtn,
                        { backgroundColor: colors.infoBg, borderColor: colors.border, opacity: pdfBusy ? 0.7 : 1 },
                      ]}
                      onPress={() => onExportLoanPdf('PRINT')}
                      disabled={!!pdfBusy}
                      activeOpacity={0.82}
                    >
                      {pdfBusy === 'PRINT' ? (
                        <ActivityIndicator size="small" color={colors.primaryDark} />
                      ) : (
                        <Printer size={14} color={colors.primaryDark} />
                      )}
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>सेव्ह / प्रिंट</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* EMI Schedule Preview + Passbook Shortcut */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <CalendarClock size={14} color={colors.primaryDark} />
                    <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                      हप्ता वेळापत्रक ({schedule.length})
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                    onPress={() => {
                      triggerLightHaptic();
                      onOpenPassbook('LOAN', account.accountId);
                    }}
                  >
                    <BookOpen size={13} color={colors.primary} />
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>डिजिटल पासबुक पहा</Text>
                  </TouchableOpacity>
                </View>

                {scheduleLoading ? (
                  <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                ) : schedule.length === 0 ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted, paddingVertical: 10, textAlign: 'center' }}>
                    अधिक व्यवहारांसाठी वरच्या 'डिजिटल पासबुक पहा' वर टॅप करा.
                  </Text>
                ) : (
                  schedule.slice(0, 6).map((row) => {
                    const pillLabel =
                      row.status === 'PAID'
                        ? 'भरला'
                        : row.status === 'OVERDUE'
                        ? 'थकीत'
                        : row.status === 'DUE'
                        ? 'पुढील देय'
                        : 'आगामी';
                    const pillTone =
                      row.status === 'PAID'
                        ? 'success'
                        : row.status === 'OVERDUE'
                        ? 'danger'
                        : row.status === 'DUE'
                        ? 'warning'
                        : 'neutral';
                    return (
                      <View key={row.installmentNo} style={[styles.emiRow, { borderBottomColor: colors.border }]}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.text }}>
                              हप्ता #{row.installmentNo} • {row.dueDate}
                            </Text>
                            <StatusPill label={pillLabel} tone={pillTone} />
                          </View>
                          <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                            मुद्दल ₹{row.principalPart.toLocaleString('en-IN')} + व्याज ₹{row.interestPart.toLocaleString('en-IN')}
                          </Text>
                        </View>
                        <Text style={[TABULAR_NUMS, { fontSize: 13.5, fontWeight: '900', color: colors.primaryDark }]}>
                          ₹{row.emiAmount.toLocaleString('en-IN')}
                        </Text>
                      </View>
                    );
                  })
                )}
              </>
            ) : (
              /* RD / Pigmy or Fallback Account Details */
              <>
                <View style={[styles.detailTable, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                  {[
                    { l: 'खाते प्रकार', v: due.productType },
                    { l: 'योजना', v: account?.schemeName || due.title },
                    { l: 'खाते क्रमांक', v: cleanAccNo || '-' },
                    ...(account
                      ? [
                          { l: 'चालू शिल्लक', v: `₹${Math.round(Number(account.balance || 0)).toLocaleString('en-IN')}` },
                          ...(account.targetAmount
                            ? [{ l: 'हप्ता रक्कम', v: `₹${Math.round(account.targetAmount).toLocaleString('en-IN')}` }]
                            : []),
                          ...(account.maturityDate ? [{ l: 'मॅच्युरिटी दिनांक', v: account.maturityDate }] : []),
                          ...(account.agentName ? [{ l: 'नेमलेले एजंट', v: account.agentName }] : []),
                        ]
                      : []),
                  ].map((row, idx, arr) => (
                    <View
                      key={row.l}
                      style={[styles.detailRow, idx < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
                    >
                      <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>{row.l}</Text>
                      <Text style={{ fontSize: 12.5, color: colors.text, fontWeight: '800', flex: 1, textAlign: 'right' }}>
                        {row.v}
                      </Text>
                    </View>
                  ))}
                </View>

                {account && (
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: colors.infoBg, borderWidth: 1, borderColor: colors.border, marginBottom: 10 }]}
                    onPress={() => {
                      triggerLightHaptic();
                      onOpenPassbook(account.productType, account.accountId);
                    }}
                  >
                    <BookOpen size={14} color={colors.primaryDark} />
                    <Text style={{ color: colors.primaryDark, fontSize: 12.5, fontWeight: '800' }}>
                      डिजिटल पासबुक पहा
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </ScrollView>

          {/* Sticky Bottom Highlight: Auto-populated येणे बाकी / थकीत हप्ता + एजंट बोलवा */}
          <View style={[styles.dueBottomBar, { backgroundColor: dueBg, borderColor: dueBorder }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: dueText }}>
                {isOverdue ? 'थकीत हप्ता (येणे बाकी)' : 'येणे बाकी हप्ता'}
              </Text>
              <Text style={[TABULAR_NUMS, { fontSize: 18, fontWeight: '900', color: dueText, marginTop: 1 }]}>
                ₹{Math.round(Number(due.amount || 0)).toLocaleString('en-IN')}
              </Text>
              {breakupParts.length > 0 ? (
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: dueText, marginTop: 1 }} numberOfLines={2}>
                  {breakupParts.join(' + ')}
                </Text>
              ) : null}
              <Text style={{ fontSize: 11, fontWeight: '700', color: dueText, opacity: 0.9, marginTop: 1 }}>
                दि. {due.dueDate} • {daysText}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.callAgentCta, { backgroundColor: dueText }]}
              onPress={() => {
                triggerLightHaptic();
                onCallAgent(due, account);
              }}
              activeOpacity={0.85}
            >
              <Home size={14} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>एजंट बोलवा</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '88%',
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 10,
  },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareStripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: 10,
  },
  periodChipRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  periodChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  pdfActionRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 10,
  },
  pdfPrimaryBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9.5,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
  },
  pdfSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9.5,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  pdfWaBtn: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  pbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    gap: 10,
  },
  fdBanner: {
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  fdBannerGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  detailTable: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    gap: 10,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 6,
  },
  modalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
  },
  loanSummaryBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  emiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  dueMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  dueMetricCell: {
    width: '48.5%',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
  },
  dueBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1.2,
  },
  callAgentCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
  },
});

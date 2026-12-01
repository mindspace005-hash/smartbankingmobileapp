import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { BookText, FileSpreadsheet, Percent, FileDown, Printer } from 'lucide-react-native';
import { useThemeColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/ToastProvider';
import { PigmyBookScreen } from './PigmyBookScreen';
import { CollectionReport, CommissionReport } from '../../types';
import { RADIUS, TABULAR_NUMS } from '../../theme/tokens';
import { StatCard } from '../../components/StatCard';
import { triggerLightHaptic, triggerSuccessHaptic, triggerErrorHaptic } from '../../utils/haptics';
import { PdfExportAction, exportAgentCollectionReportPdf } from '../../utils/statementPdf';

type ReportSubTab = 'PIGMY_BOOK' | 'COLLECTIONS' | 'COMMISSION';
type ReportRangeKey = 'TODAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH';

const getDateRangeForKey = (range: ReportRangeKey): { from: string; to: string; label: string } => {
  const today = new Date();
  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const todayIso = fmt(today);
  if (range === 'TODAY') {
    return { from: todayIso, to: todayIso, label: 'आज' };
  }
  if (range === 'LAST_7_DAYS') {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { from: fmt(start), to: todayIso, label: 'मागील ७ दिवस' };
  }
  if (range === 'LAST_MONTH') {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    return { from: fmt(start), to: fmt(end), label: 'मागील महिना' };
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: fmt(monthStart), to: todayIso, label: 'हा महिना' };
};

export const ReportsHubScreen: React.FC = () => {
  const { colors, t } = useThemeColors();
  const { currentUser, fetchCollectionReport, fetchCommissionReport } = useAuth();
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<ReportSubTab>('PIGMY_BOOK');
  const [rangeKey, setRangeKey] = useState<ReportRangeKey>('THIS_MONTH');
  const [collectionReport, setCollectionReport] = useState<CollectionReport | null>(null);
  const [commissionReport, setCommissionReport] = useState<CommissionReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<PdfExportAction | null>(null);

  const fetchCollectionRef = useRef(fetchCollectionReport);
  fetchCollectionRef.current = fetchCollectionReport;
  const fetchCommissionRef = useRef(fetchCommissionReport);
  fetchCommissionRef.current = fetchCommissionReport;

  const loadReport = useCallback(async (tab: ReportSubTab, range: ReportRangeKey, isPullRefresh = false) => {
    if (tab === 'PIGMY_BOOK') return;
    const { from, to } = getDateRangeForKey(range);

    if (isPullRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      if (tab === 'COLLECTIONS') {
        const rep = await fetchCollectionRef.current(from, to);
        setCollectionReport(rep);
      } else {
        const comm = await fetchCommissionRef.current(from, to);
        setCommissionReport(comm);
      }
    } finally {
      if (isPullRefresh) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (subTab === 'PIGMY_BOOK') return;
    loadReport(subTab, rangeKey, false);
  }, [subTab, rangeKey, loadReport]);

  const handleExportReportPdf = async (action: PdfExportAction) => {
    if (!collectionReport || pdfBusy) return;
    triggerLightHaptic();
    setPdfBusy(action);
    try {
      const { label } = getDateRangeForKey(rangeKey);
      await exportAgentCollectionReportPdf(collectionReport, label, currentUser.name || 'एजंट', action);
      triggerSuccessHaptic();
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'अहवाल PDF तयार करताना अडचण आली.', 'error', 'PDF त्रुटी');
    } finally {
      setPdfBusy(null);
    }
  };

  const tabs: { key: ReportSubTab; label: string; icon: React.ReactNode }[] = [
    {
      key: 'PIGMY_BOOK',
      label: t.pigmyBook,
      icon: <BookText size={14} color={subTab === 'PIGMY_BOOK' ? '#FFFFFF' : colors.textSecondary} />,
    },
    {
      key: 'COLLECTIONS',
      label: t.collectionReport,
      icon: <FileSpreadsheet size={14} color={subTab === 'COLLECTIONS' ? '#FFFFFF' : colors.textSecondary} />,
    },
    {
      key: 'COMMISSION',
      label: t.commissionReport,
      icon: <Percent size={14} color={subTab === 'COMMISSION' ? '#FFFFFF' : colors.textSecondary} />,
    },
  ];

  const rangeOptions: { key: ReportRangeKey; label: string }[] = [
    { key: 'TODAY', label: 'आज' },
    { key: 'LAST_7_DAYS', label: '७ दिवस' },
    { key: 'THIS_MONTH', label: 'हा महिना' },
    { key: 'LAST_MONTH', label: 'मागील महिना' },
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Sub Tab Switch */}
      <View style={[styles.tabWrap, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        {tabs.map((item) => {
          const active = subTab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.tabPill,
                { backgroundColor: active ? colors.primaryDark : colors.surfaceMuted },
              ]}
              onPress={() => {
                triggerLightHaptic();
                setSubTab(item.key);
              }}
            >
              {item.icon}
              <Text
                style={[styles.tabText, { color: active ? '#FFFFFF' : colors.textSecondary }]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {subTab === 'PIGMY_BOOK' ? (
        <PigmyBookScreen />
      ) : (
        <View style={{ flex: 1 }}>
          {/* Period Filter Bar for Collections & Commission */}
          <View style={[styles.rangeBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            {rangeOptions.map((opt) => {
              const active = rangeKey === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.rangeChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => {
                    triggerLightHaptic();
                    setRangeKey(opt.key);
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {loading ? (
            <View style={styles.centerLoad}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : subTab === 'COLLECTIONS' ? (
            <ScrollView
              contentContainerStyle={styles.scrollPad}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={() => loadReport('COLLECTIONS', rangeKey, true)} />
              }
            >
              <View style={styles.statsRow}>
                <StatCard
                  title={`संकलन (${getDateRangeForKey(rangeKey).label})`}
                  value={`₹${Number(collectionReport?.totalCollectedAmount || 0).toLocaleString('en-IN')}`}
                  accentColor={colors.primary}
                />
                <StatCard
                  title="एकूण पावत्या"
                  value={String(collectionReport?.totalReceiptsCount || 0)}
                  subtitle={`${collectionReport?.uniqueAccountsCount || 0} खाती`}
                  accentColor={colors.success}
                />
              </View>

              {/* Collection Report PDF Export */}
              {collectionReport && (
                <View style={styles.pdfActionRow}>
                  <TouchableOpacity
                    style={[styles.pdfPrimaryBtn, { backgroundColor: colors.primaryDark, opacity: pdfBusy ? 0.7 : 1 }]}
                    onPress={() => handleExportReportPdf('SHARE')}
                    disabled={!!pdfBusy}
                  >
                    {pdfBusy === 'SHARE' ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <FileDown size={14} color="#FFFFFF" />
                    )}
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>वसुली अहवाल PDF शेअर</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.pdfSecondaryBtn,
                      { backgroundColor: colors.infoBg, borderColor: colors.border, opacity: pdfBusy ? 0.7 : 1 },
                    ]}
                    onPress={() => handleExportReportPdf('PRINT')}
                    disabled={!!pdfBusy}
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

              <View style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {(collectionReport?.collections || []).map((c, idx) => (
                  <View key={`${c.collectionId}_${idx}`} style={[styles.rowItem, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.text }}>{c.memberName}</Text>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                        {c.accountNo} • {c.receiptNo}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>{c.date}</Text>
                    </View>
                    <Text style={[TABULAR_NUMS, { fontSize: 14, fontWeight: '800', color: colors.successText }]}>
                      +₹{Number(c.amount || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                ))}
                {(collectionReport?.collections?.length || 0) === 0 && (
                  <Text style={{ textAlign: 'center', color: colors.textMuted, padding: 24 }}>
                    निवडलेल्या कालावधीत कोणतेही संकलन आढळले नाही.
                  </Text>
                )}
              </View>
            </ScrollView>
          ) : (
            <ScrollView
              contentContainerStyle={styles.scrollPad}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={() => loadReport('COMMISSION', rangeKey, true)} />
              }
            >
              <View style={styles.statsRow}>
                <StatCard
                  title="कमिशन दर"
                  value={`${commissionReport?.commissionRate ?? 0}%`}
                  subtitle={commissionReport?.rateType}
                  accentColor={colors.primary}
                />
                <StatCard
                  title="अपेक्षित कमिशन"
                  value={`₹${Number(commissionReport?.calculatedCommission || 0).toLocaleString('en-IN')}`}
                  accentColor={colors.success}
                />
                <StatCard
                  title="जमा / पेड कमिशन"
                  value={`₹${Number(commissionReport?.paidCommission || 0).toLocaleString('en-IN')}`}
                  subtitle={`${commissionReport?.paidVouchersCount || 0} व्हाउचर`}
                  accentColor={colors.info}
                />
                <StatCard
                  title="येणे बाकी कमिशन"
                  value={`₹${Number(commissionReport?.pendingCommission || 0).toLocaleString('en-IN')}`}
                  accentColor={colors.warning}
                />
              </View>
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabWrap: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: RADIUS.md,
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  rangeBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  rangeChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  centerLoad: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollPad: {
    padding: 14,
    paddingBottom: 32,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  pdfActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  pdfPrimaryBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9.5,
    borderRadius: RADIUS.md,
  },
  pdfSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9.5,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  listCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
});

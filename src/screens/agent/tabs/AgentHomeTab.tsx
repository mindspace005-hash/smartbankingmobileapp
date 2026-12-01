import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import {
  ArrowDownToLine,
  RefreshCw,
  AlertTriangle,
  UserPlus,
  BookOpen,
  BookText,
  CheckCircle2,
  Clock,
  Home,
  Phone,
  MapPin,
} from 'lucide-react-native';
import { useAuth } from '../../../context/AuthContext';
import { useThemeColors } from '../../../context/ThemeContext';
import { useAgentDashboard } from '../AgentDashboardContext';
import { AgentCashWalletCard } from '../../../components/agent/AgentCashWalletCard';
import { StatusPill } from '../../../components/ui/StatusPill';
import { SectionHeader } from '../../../components/ui/AppCard';
import { useToast } from '../../../components/ui/ToastProvider';
import { AgentPickupRequest } from '../../../types';
import { PRODUCT_THEME, RADIUS, TABULAR_NUMS } from '../../../theme/tokens';
import { triggerLightHaptic, triggerSuccessHaptic, triggerErrorHaptic } from '../../../utils/haptics';
import { openPhoneDialer } from '../../../utils/communication';

export const AgentHomeTab: React.FC<any> = ({ navigation }) => {
  const {
    currentUser,
    accounts,
    collections,
    agentPickupRequests,
    updatePickupRequestStatus,
    retryFailedCollection,
    discardFailedCollection,
    getDashboardSummary,
    checkLockStatus,
    isLoadingAccounts,
    refreshAgentData,
  } = useAuth();
  const { colors, t } = useThemeColors();
  const { showToast } = useToast();
  const {
    todayCollections,
    pendingSyncCount,
    isSyncing,
    handleSyncNow,
    handleSelectCustomer,
    openCreateCustomer,
    onSelectReceipt,
  } = useAgentDashboard();

  const [busyPickupId, setBusyPickupId] = useState<string | null>(null);
  const [busyFailedId, setBusyFailedId] = useState<string | null>(null);
  const [showAllToday, setShowAllToday] = useState(false);

  const failedCollections = useMemo(
    () => collections.filter((c) => c.syncStatus === 'SYNC_FAILED'),
    [collections]
  );

  const todayCashTotal = useMemo(
    () =>
      todayCollections
        .filter((c) => c.syncStatus !== 'SYNC_FAILED' && c.paymentMode === 'CASH')
        .reduce((s, c) => s + c.amount, 0),
    [todayCollections]
  );
  const todayUpiTotal = useMemo(
    () =>
      todayCollections
        .filter((c) => c.syncStatus !== 'SYNC_FAILED' && c.paymentMode !== 'CASH')
        .reduce((s, c) => s + c.amount, 0),
    [todayCollections]
  );

  const handleRetryFailed = async (recordId: string) => {
    if (busyFailedId) return;
    setBusyFailedId(recordId);
    try {
      const res = await retryFailedCollection(recordId);
      triggerSuccessHaptic();
      showToast(res?.message || 'पावती पुन्हा सिंक झाली!', 'success', 'Retry यशस्वी');
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'पुन्हा सिंक अयशस्वी झाले.', 'error', 'Sync Error');
    } finally {
      setBusyFailedId(null);
    }
  };

  const handleDiscardFailed = async (recordId: string) => {
    if (busyFailedId) return;
    setBusyFailedId(recordId);
    try {
      await discardFailedCollection(recordId);
      triggerLightHaptic();
      showToast('नाकारलेली ऑफलाइन पावती काढून टाकली.', 'warning');
    } finally {
      setBusyFailedId(null);
    }
  };

  const pendingPickups = useMemo(
    () => agentPickupRequests.filter((p) => p.status === 'PENDING' || p.status === 'ASSIGNED'),
    [agentPickupRequests]
  );

  const handleCollectForPickup = (req: AgentPickupRequest) => {
    triggerLightHaptic();
    const normAcc = (req.accountNo || '').replace(/\s+/g, '').toLowerCase();
    const normName = (req.customerName || '').trim().toLowerCase();
    const matched = accounts.find(
      (a) =>
        (normAcc && a.accountNumber.replace(/\s+/g, '').toLowerCase() === normAcc) ||
        (normName && a.customerName.trim().toLowerCase() === normName)
    );
    if (matched) {
      handleSelectCustomer(matched);
    } else {
      navigation.navigate('Collect');
    }
  };

  const handleMarkPickupDone = async (req: AgentPickupRequest) => {
    if (busyPickupId) return;
    setBusyPickupId(req.id);
    try {
      await updatePickupRequestStatus(req.id, 'COMPLETED');
      triggerSuccessHaptic();
      showToast(`${req.customerName} यांची पिकअप विनंती पूर्ण नोंदवली!`, 'success', 'पिकअप पूर्ण');
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'पिकअप अपडेट करताना त्रुटी आली.', 'error');
    } finally {
      setBusyPickupId(null);
    }
  };

  const dashboardSummary = getDashboardSummary();
  const lockStatus = checkLockStatus();

  return (
    <ScrollView
      style={[styles.screenBg, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollPad}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={isLoadingAccounts} onRefresh={refreshAgentData} />}
    >
      {lockStatus.status === 'LOCKED' && (
        <View style={[styles.alertCard, { backgroundColor: colors.dangerBg, borderColor: '#FCA5A5' }]}>
          <AlertTriangle size={18} color={colors.dangerText} />
          <Text style={[styles.alertCardText, { color: colors.dangerText }]}>{lockStatus.message}</Text>
        </View>
      )}

      <AgentCashWalletCard
        summary={dashboardSummary}
        lockStatus={lockStatus}
        maxLimit={currentUser.limit || 20000}
      />

      {/* Cash vs UPI Split Strip */}
      {(todayCashTotal > 0 || todayUpiTotal > 0) && (
        <View style={[styles.splitStrip, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.splitCol}>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textMuted }}>आज रोख (CASH)</Text>
            <Text style={[TABULAR_NUMS, { fontSize: 14, fontWeight: '900', color: colors.successText, marginTop: 2 }]}>
              ₹{todayCashTotal.toLocaleString('en-IN')}
            </Text>
          </View>
          <View style={{ width: 1, height: 26, backgroundColor: colors.border }} />
          <View style={styles.splitCol}>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textMuted }}>आज डिजिटल (UPI)</Text>
            <Text style={[TABULAR_NUMS, { fontSize: 14, fontWeight: '900', color: colors.primaryDark, marginTop: 2 }]}>
              ₹{todayUpiTotal.toLocaleString('en-IN')}
            </Text>
          </View>
        </View>
      )}

      {pendingSyncCount > 0 && (
        <View style={[styles.syncBanner, { backgroundColor: colors.warningBg, borderColor: '#FCD34D' }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: colors.warningText }}>
              {pendingSyncCount} {t.pendingSyncAlert}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.syncNowBtn, { backgroundColor: colors.warningText }]}
            onPress={handleSyncNow}
            disabled={isSyncing}
          >
            <RefreshCw size={13} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>
              {isSyncing ? '...' : t.syncNow}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Permanently Failed Offline Sync Items (Review: Retry / Discard) */}
      {failedCollections.length > 0 && (
        <View style={[styles.failedBox, { backgroundColor: colors.dangerBg, borderColor: '#FCA5A5' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <AlertTriangle size={15} color={colors.dangerText} />
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.dangerText }}>
              सर्व्हरने नाकारलेल्या पावत्या ({failedCollections.length})
            </Text>
          </View>
          {failedCollections.map((fc) => (
            <View key={fc.id} style={[styles.failedRow, { borderTopColor: '#FCA5A5' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                  {fc.customerName} • ₹{fc.amount.toLocaleString('en-IN')}
                </Text>
                <Text style={{ fontSize: 10.5, color: colors.dangerText, marginTop: 1 }} numberOfLines={2}>
                  {fc.syncError || 'सर्व्हरने पावती नाकारली.'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  style={[styles.failedMiniBtn, { backgroundColor: colors.primaryDark }]}
                  onPress={() => handleRetryFailed(fc.id)}
                  disabled={busyFailedId === fc.id}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>Retry</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.failedMiniBtn, { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FCA5A5' }]}
                  onPress={() => handleDiscardFailed(fc.id)}
                  disabled={busyFailedId === fc.id}
                >
                  <Text style={{ color: colors.dangerText, fontSize: 11, fontWeight: '800' }}>काढा</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {pendingPickups.length > 0 && (
        <>
          <SectionHeader title={`डोरस्टेप पिकअप विनंत्या (${pendingPickups.length})`} />
          {pendingPickups.map((req) => (
            <View
              key={req.id}
              style={[
                styles.pickupCard,
                { backgroundColor: colors.card, borderColor: '#86EFAC' },
              ]}
            >
              <View style={styles.pickupHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <View style={styles.pickupIconBadge}>
                    <Home size={14} color="#047857" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                      {req.customerName}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.primary, fontWeight: '700' }}>
                      {req.referenceNo} {req.preferredSlot ? `• ${req.preferredSlot}` : ''}
                    </Text>
                  </View>
                </View>
                {req.amount ? (
                  <Text style={[TABULAR_NUMS, { fontSize: 15, fontWeight: '900', color: '#047857' }]}>
                    ₹{Math.round(req.amount).toLocaleString('en-IN')}
                  </Text>
                ) : null}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: 4 }}>
                {req.title}
              </Text>
              {req.subtitle ? (
                <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 1 }}>{req.subtitle}</Text>
              ) : null}
              {req.customerAddress ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  <MapPin size={12} color={colors.textMuted} />
                  <Text style={{ fontSize: 11, color: colors.textMuted, flex: 1 }} numberOfLines={1}>
                    {req.customerAddress}
                  </Text>
                </View>
              ) : null}

              <View style={styles.pickupActions}>
                <TouchableOpacity
                  style={[styles.pickupBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                  onPress={() => openPhoneDialer(req.customerPhone)}
                >
                  <Phone size={13} color={colors.primaryDark} />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.text }}>कॉल</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pickupBtn, { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark, flex: 1.3 }]}
                  onPress={() => handleCollectForPickup(req)}
                >
                  <ArrowDownToLine size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' }}>वसुली करा</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pickupBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}
                  onPress={() => handleMarkPickupDone(req)}
                  disabled={busyPickupId === req.id}
                >
                  <CheckCircle2 size={13} color="#047857" />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#047857' }}>पूर्ण</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}

      <SectionHeader title={t.quickActions} />
      <View style={styles.quickGrid}>
        <QuickTile
          icon={<ArrowDownToLine size={20} color={colors.primary} />}
          bg={colors.infoBg}
          label={t.collect}
          onPress={() => {
            triggerLightHaptic();
            navigation.navigate('Collect');
          }}
        />
        <QuickTile
          icon={<UserPlus size={20} color="#047857" />}
          bg="#DCFCE7"
          label={t.newCustomer}
          onPress={() => {
            triggerLightHaptic();
            openCreateCustomer();
          }}
        />
        <QuickTile
          icon={<BookOpen size={20} color={colors.primaryDark} />}
          bg={colors.surfaceMuted}
          label={t.passbook}
          onPress={() => {
            triggerLightHaptic();
            navigation.navigate('Customers');
          }}
        />
        <QuickTile
          icon={<BookText size={20} color="#B45309" />}
          bg="#FEF3C7"
          label={t.pigmyBook}
          onPress={() => {
            triggerLightHaptic();
            navigation.navigate('Reports');
          }}
        />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionHeader title={`${t.todayEntries} (${todayCollections.length})`} />
        {todayCollections.length > 15 && (
          <TouchableOpacity
            onPress={() => {
              triggerLightHaptic();
              setShowAllToday((p) => !p);
            }}
            style={{ marginBottom: 8 }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
              {showAllToday ? 'कमी पहा' : `सर्व ${todayCollections.length} पहा`}
            </Text>
          </TouchableOpacity>
        )}
      </View>
      {todayCollections.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            आज कोणतीही वसुली नोंदवलेली नाही.
          </Text>
        </View>
      ) : (
        (showAllToday ? todayCollections : todayCollections.slice(0, 15)).map((c) => {
          const prod = PRODUCT_THEME[c.productType || 'PIGMY'] || PRODUCT_THEME.PIGMY;
          const synced = c.syncStatus === 'SYNCED';
          const failed = c.syncStatus === 'SYNC_FAILED';
          return (
            <TouchableOpacity
              key={c.id}
              style={[styles.txCard, { backgroundColor: colors.card, borderColor: failed ? '#FCA5A5' : colors.border }]}
              onPress={() => {
                triggerLightHaptic();
                onSelectReceipt(c);
              }}
              activeOpacity={0.78}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.txTopRow}>
                  <View style={[styles.prodTag, { backgroundColor: prod.bg }]}>
                    <Text style={{ color: prod.accent, fontSize: 10.5, fontWeight: '800' }}>{prod.labelMr}</Text>
                  </View>
                  <StatusPill
                    label={failed ? 'Failed' : synced ? 'Synced' : 'Pending'}
                    tone={failed ? 'danger' : synced ? 'success' : 'warning'}
                    icon={
                      failed ? (
                        <AlertTriangle size={10} color="#B91C1C" />
                      ) : synced ? (
                        <CheckCircle2 size={10} color="#047857" />
                      ) : (
                        <Clock size={10} color="#B45309" />
                      )
                    }
                  />
                </View>
                <Text style={[styles.txCustName, { color: colors.text }]} numberOfLines={1}>
                  {c.customerName}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                  {c.accountNumber} • {c.receiptNo}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[TABULAR_NUMS, { fontSize: 15.5, fontWeight: '800', color: colors.successText }]}>
                  +₹{c.amount.toLocaleString('en-IN')}
                </Text>
                <Text style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 3 }}>{c.paymentMode}</Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
};

const QuickTile: React.FC<{
  icon: React.ReactNode;
  bg: string;
  label: string;
  onPress: () => void;
}> = ({ icon, bg, label, onPress }) => {
  const { colors } = useThemeColors();
  return (
    <TouchableOpacity
      style={[styles.quickTile, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.78}
    >
      <View style={[styles.quickIconBox, { backgroundColor: bg }]}>{icon}</View>
      <Text style={[styles.quickLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  screenBg: { flex: 1 },
  scrollPad: { padding: 14, paddingBottom: 28 },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: 12,
  },
  alertCardText: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: 14,
  },
  syncNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  quickTile: {
    width: '48.4%',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    paddingVertical: 15,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 8,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  quickIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 13,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginBottom: 9,
    gap: 10,
  },
  txTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  prodTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  txCustName: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyCard: {
    padding: 24,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
  },
  pickupCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.2,
    padding: 13,
    marginBottom: 12,
  },
  pickupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pickupIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickupActions: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 10,
  },
  pickupBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  splitStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  splitCol: {
    flex: 1,
    alignItems: 'center',
  },
  failedBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 11,
    marginBottom: 14,
  },
  failedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    marginTop: 6,
    borderTopWidth: 1,
  },
  failedMiniBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
});

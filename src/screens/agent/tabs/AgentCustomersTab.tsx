import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { Search, X, UserPlus, BookOpen, Phone, ArrowDownToLine } from 'lucide-react-native';
import { useAuth } from '../../../context/AuthContext';
import { useThemeColors } from '../../../context/ThemeContext';
import { useAgentDashboard } from '../AgentDashboardContext';
import { SkeletonCard } from '../../../components/ui/SkeletonCard';
import { PigmiAccount } from '../../../types';
import { RADIUS, TABULAR_NUMS } from '../../../theme/tokens';
import { triggerLightHaptic } from '../../../utils/haptics';
import { openPhoneDialer } from '../../../utils/communication';

export const AgentCustomersTab: React.FC = () => {
  const { isLoadingAccounts, refreshAgentData } = useAuth();
  const { colors, t } = useThemeColors();
  const {
    myAssignedAccounts,
    openAccountPassbook,
    handleSelectCustomer,
    openCreateCustomer,
  } = useAgentDashboard();

  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return myAssignedAccounts;
    return myAssignedAccounts
      .filter((a) => {
        const oldAcc = (a.oldAccountNo || '').toLowerCase();
        const newAcc = (a.accountNumber || '').toLowerCase();
        const name = (a.customerName || '').toLowerCase();
        const cif = (a.cifNo || '').toLowerCase();
        return oldAcc.includes(q) || newAcc.includes(q) || name.includes(q) || cif.includes(q);
      })
      .sort((a, b) => {
        const aOld = (a.oldAccountNo || '').toLowerCase();
        const bOld = (b.oldAccountNo || '').toLowerCase();
        if (aOld === q && bOld !== q) return -1;
        if (bOld === q && aOld !== q) return 1;
        return 0;
      });
  }, [myAssignedAccounts, searchQuery]);

  const renderItem = useCallback(
    ({ item: acc }: { item: PigmiAccount }) => (
      <View style={[styles.custCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <TouchableOpacity
          style={styles.custTopRow}
          onPress={() => openAccountPassbook(acc)}
          activeOpacity={0.78}
        >
          <View style={[styles.custAvatar, { backgroundColor: colors.infoBg }]}>
            <BookOpen size={18} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.custName, { color: colors.text }]} numberOfLines={1}>
              {acc.customerName}
            </Text>
            <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
              खाते क्र: {acc.accountNumber} {acc.oldAccountNo ? `• जुना #${acc.oldAccountNo}` : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[TABULAR_NUMS, { fontSize: 14, fontWeight: '800', color: colors.primaryDark }]}>
              ₹{Number(acc.currentBalance || 0).toLocaleString('en-IN')}
            </Text>
            <Text style={{ fontSize: 10.5, color: colors.textMuted, marginTop: 2 }}>
              ₹{acc.dailyTargetAmount}/day
            </Text>
          </View>
        </TouchableOpacity>

        {/* Quick Actions: Call • Collect • Passbook */}
        <View style={[styles.quickActionRow, { borderTopColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.miniActionBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            onPress={() => openPhoneDialer(acc.customerPhone)}
            activeOpacity={0.8}
          >
            <Phone size={12.5} color={colors.primaryDark} />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.text }}>कॉल</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.miniActionBtn, { backgroundColor: colors.infoBg, borderColor: colors.border }]}
            onPress={() => openAccountPassbook(acc)}
            activeOpacity={0.8}
          >
            <BookOpen size={12.5} color={colors.primaryDark} />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primaryDark }}>पासबुक</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.miniActionBtn, { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark }]}
            onPress={() => handleSelectCustomer(acc)}
            activeOpacity={0.8}
          >
            <ArrowDownToLine size={12.5} color="#FFFFFF" />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' }}>वसुली</Text>
          </TouchableOpacity>
        </View>
      </View>
    ),
    [colors, handleSelectCustomer, openAccountPassbook]
  );

  return (
    <View style={[styles.screenBg, { backgroundColor: colors.background }]}>
      <View style={[styles.searchHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.searchBar, { flex: 1, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <Search size={17} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t.searchPlaceholder}
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              blurOnSubmit={false}
              returnKeyType="search"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <X size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[styles.addCustBtn, { backgroundColor: colors.primaryDark }]}
            onPress={() => {
              triggerLightHaptic();
              openCreateCustomer();
            }}
          >
            <UserPlus size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {isLoadingAccounts && myAssignedAccounts.length === 0 ? (
        <View style={styles.scrollPad}>
          <SkeletonCard count={5} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.scrollPad}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={7}
          removeClippedSubviews
          refreshControl={<RefreshControl refreshing={isLoadingAccounts} onRefresh={refreshAgentData} />}
          ListEmptyComponent={
            <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                कोणताही खातेदार सापडला नाही
              </Text>
              <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 4, textAlign: 'center' }}>
                कृपया नाव किंवा खाते क्रमांक तपासून पुन्हा शोधा.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screenBg: { flex: 1 },
  scrollPad: { padding: 14, paddingBottom: 28 },
  searchHeader: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  addCustBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  custCard: {
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    marginBottom: 10,
  },
  custTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  custAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  custName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
  },
  miniActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  emptyCard: {
    padding: 24,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
  },
});
